import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AIJobState,
  AuthTokenPurpose,
  DataRequestStatus,
  DataRequestType,
  ExportStatus,
  GuardianLinkStatus,
  NotificationStatus,
  Prisma,
  RoleCode,
  SchoolStatus,
  SupportTicketStatus,
  UserImportStatus,
  UserStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import { assertSeatsAvailable } from '../billing/billing.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../shared/auth/tokens.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { hasRole, isSuperAdmin } from '../../shared/rbac/policies.js';
import type { StorageAdapter } from '../../shared/storage/storage.js';
import { ALLOWED_IMPORT_ROLES } from './platform.schema.js';

export interface RequestMeta {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface LinkedRecordRef {
  type:
    | 'USER'
    | 'ASSESSMENT'
    | 'ATTEMPT'
    | 'SUBMISSION'
    | 'RESOURCE'
    | 'ENROLMENT'
    | 'DATA_REQUEST';
  id: string;
}

const DISALLOWED_IMPORT_ROLES = new Set<string>([
  RoleCode.SUPER_ADMIN,
  RoleCode.SUPPORT,
  RoleCode.CONTENT_REVIEWER,
]);

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  if (phone.length <= 4) return '****';
  return `${'*'.repeat(phone.length - 4)}${phone.slice(-4)}`;
}

function maskName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts
    .map((p) => (p.length <= 1 ? '*' : `${p.slice(0, 1)}${'*'.repeat(Math.min(p.length - 1, 4))}`))
    .join(' ');
}

function primaryRole(actor: AuthContext): string {
  return actor.roles[0]?.code ?? 'USER';
}

export class PlatformService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
    private readonly storage: StorageAdapter,
  ) {}

  // ---------------------------------------------------------------------------
  // School Onboarding & Platform Admin (SUPER_ADMIN only)
  // ---------------------------------------------------------------------------

  async onboardSchool(
    actor: AuthContext,
    input: {
      code: string;
      name: string;
      campusCode: string;
      campusName: string;
      academicYearLabel: string;
      academicYearStartsAt: string;
      academicYearEndsAt: string;
      adminEmail: string;
      adminFullName: string;
    },
    meta: RequestMeta,
  ) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may onboard schools');
    }

    const normalizedEmail = input.adminEmail.trim().toLowerCase();
    const startsAt = new Date(input.academicYearStartsAt);
    const endsAt = new Date(input.academicYearEndsAt);
    if (endsAt <= startsAt) {
      throw new BadRequestError('Academic year end date must be after start date');
    }

    const adminRole = await this.prisma.role.findUnique({
      where: { code: RoleCode.SCHOOL_ADMIN },
    });
    if (!adminRole) {
      throw new NotFoundError('SCHOOL_ADMIN role not seeded');
    }

    const rawInviteToken = generateOpaqueToken();
    const inviteTokenHash = hashOpaqueToken(rawInviteToken);
    const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const result = await this.prisma.$transaction(async (tx) => {
      const school = await tx.school.create({
        data: {
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
          status: SchoolStatus.ACTIVE,
          isActive: true,
        },
      });

      const campus = await tx.campus.create({
        data: {
          schoolId: school.id,
          code: input.campusCode.trim().toUpperCase(),
          name: input.campusName.trim(),
        },
      });

      const academicYear = await tx.academicYear.create({
        data: {
          schoolId: school.id,
          label: input.academicYearLabel.trim(),
          startDate: startsAt,
          endDate: endsAt,
          isCurrent: true,
        },
      });

      const adminUser = await tx.user.create({
        data: {
          schoolId: school.id,
          campusId: campus.id,
          email: normalizedEmail,
          fullName: input.adminFullName.trim(),
          status: UserStatus.INVITED,
        },
      });

      await tx.userRole.create({
        data: {
          userId: adminUser.id,
          roleId: adminRole.id,
          schoolId: school.id,
          campusId: campus.id,
          grantedById: actor.userId,
        },
      });

      await tx.authToken.create({
        data: {
          userId: adminUser.id,
          purpose: AuthTokenPurpose.INVITE,
          tokenHash: inviteTokenHash,
          expiresAt: inviteExpiresAt,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: school.id,
        actorId: actor.userId,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'SCHOOL_ONBOARDED',
        entityType: 'School',
        entityId: school.id,
        metadata: {
          code: school.code,
          campusId: campus.id,
          academicYearId: academicYear.id,
          adminUserId: adminUser.id,
        },
        ...meta,
      });

      return { school, campus, academicYear, adminUser };
    });

    return {
      school: result.school,
      campus: result.campus,
      academicYear: result.academicYear,
      adminInvite: {
        userId: result.adminUser.id,
        email: result.adminUser.email,
        status: result.adminUser.status,
        inviteToken: this.env.NODE_ENV === 'production' ? undefined : rawInviteToken,
        expiresAt: inviteExpiresAt,
      },
    };
  }

  async listSchools(actor: AuthContext) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may list all schools');
    }
    return this.prisma.school.findMany({
      include: {
        campuses: { select: { id: true, code: true, name: true } },
        featureFlags: { select: { key: true, enabled: true, updatedAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getSchool(actor: AuthContext, schoolId: string) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may view platform school details');
    }
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        campuses: true,
        academicYears: true,
        featureFlags: true,
      },
    });
    if (!school) throw new NotFoundError('School not found');
    return school;
  }

  async suspendSchool(
    actor: AuthContext,
    schoolId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may suspend a school');
    }
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.school.findUnique({ where: { id: schoolId } });
      if (!existing) throw new NotFoundError('School not found');

      const school = await tx.school.update({
        where: { id: schoolId },
        data: {
          status: SchoolStatus.SUSPENDED,
          isActive: false,
          suspendedAt: now,
          suspendReason: reason,
        },
      });

      // Revoke all active sessions belonging to users in this school
      const revokedSessions = await tx.session.updateMany({
        where: {
          revokedAt: null,
          user: { schoolId },
        },
        data: { revokedAt: now },
      });

      // Pause queued jobs so they resume safely on reactivation
      const pausedNotifications = await tx.notification.updateMany({
        where: {
          schoolId,
          status: { in: [NotificationStatus.QUEUED, NotificationStatus.DEFERRED_QUIET_HOURS] },
        },
        data: { status: NotificationStatus.PAUSED },
      });

      const pausedAIJobs = await tx.aIJob.updateMany({
        where: {
          schoolId,
          state: { in: [AIJobState.QUEUED, AIJobState.RETRYING] },
        },
        data: { state: AIJobState.PAUSED },
      });

      const pausedExports = await tx.exportRequest.updateMany({
        where: {
          schoolId,
          status: ExportStatus.READY,
        },
        data: { status: ExportStatus.PAUSED },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'SCHOOL_SUSPENDED',
        entityType: 'School',
        entityId: schoolId,
        reason,
        metadata: {
          revokedSessions: revokedSessions.count,
          pausedNotifications: pausedNotifications.count,
          pausedAIJobs: pausedAIJobs.count,
          pausedExports: pausedExports.count,
        },
        ...meta,
      });

      return {
        school,
        revokedSessions: revokedSessions.count,
        pausedNotifications: pausedNotifications.count,
        pausedAIJobs: pausedAIJobs.count,
        pausedExports: pausedExports.count,
      };
    });
  }

  async activateSchool(actor: AuthContext, schoolId: string, meta: RequestMeta) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may activate a school');
    }
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.school.findUnique({ where: { id: schoolId } });
      if (!existing) throw new NotFoundError('School not found');

      const school = await tx.school.update({
        where: { id: schoolId },
        data: {
          status: SchoolStatus.ACTIVE,
          isActive: true,
          suspendedAt: null,
          suspendReason: null,
        },
      });

      // Safely resume previously paused jobs
      const resumedNotifications = await tx.notification.updateMany({
        where: { schoolId, status: NotificationStatus.PAUSED },
        data: { status: NotificationStatus.QUEUED },
      });

      const resumedAIJobs = await tx.aIJob.updateMany({
        where: { schoolId, state: AIJobState.PAUSED },
        data: { state: AIJobState.QUEUED },
      });

      const resumedExports = await tx.exportRequest.updateMany({
        where: {
          schoolId,
          status: ExportStatus.PAUSED,
          expiresAt: { gt: now },
        },
        data: { status: ExportStatus.READY },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'SCHOOL_ACTIVATED',
        entityType: 'School',
        entityId: schoolId,
        metadata: {
          resumedNotifications: resumedNotifications.count,
          resumedAIJobs: resumedAIJobs.count,
          resumedExports: resumedExports.count,
        },
        ...meta,
      });

      return {
        school,
        resumedNotifications: resumedNotifications.count,
        resumedAIJobs: resumedAIJobs.count,
        resumedExports: resumedExports.count,
      };
    });
  }

  async setFeatureFlag(
    actor: AuthContext,
    schoolId: string,
    key: string,
    enabled: boolean,
    meta: RequestMeta,
  ) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may manage tenant feature flags');
    }
    const normalizedKey = key.trim().toLowerCase();
    return this.prisma.$transaction(async (tx) => {
      const flag = await tx.tenantFeatureFlag.upsert({
        where: { schoolId_key: { schoolId, key: normalizedKey } },
        create: {
          schoolId,
          key: normalizedKey,
          enabled,
          updatedById: actor.userId,
        },
        update: {
          enabled,
          updatedById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'TENANT_FEATURE_FLAG_UPDATED',
        entityType: 'TenantFeatureFlag',
        entityId: flag.id,
        metadata: { key: normalizedKey, enabled },
        ...meta,
      });
      return flag;
    });
  }

  async searchAuditEvents(
    actor: AuthContext,
    query: {
      schoolId?: string;
      actorId?: string;
      action?: string;
      entityType?: string;
      limit: number;
      offset: number;
    },
  ) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may search cross-tenant audit logs');
    }
    const where: Prisma.AuditEventWhereInput = {
      ...(query.schoolId ? { schoolId: query.schoolId } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.auditEvent.count({ where }),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async getPlatformHealth(actor: AuthContext) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may view platform health');
    }
    const [schools, suspendedSchools, queuedNotifications, pausedAIJobs, pendingDataRequests] =
      await Promise.all([
        this.prisma.school.count(),
        this.prisma.school.count({ where: { status: SchoolStatus.SUSPENDED } }),
        this.prisma.notification.count({ where: { status: NotificationStatus.QUEUED } }),
        this.prisma.aIJob.count({ where: { state: AIJobState.PAUSED } }),
        this.prisma.dataRequest.count({ where: { status: DataRequestStatus.PENDING } }),
      ]);
    return {
      status: 'ok',
      schools,
      suspendedSchools,
      queuedNotifications,
      pausedAIJobs,
      pendingDataRequests,
    };
  }

  // ---------------------------------------------------------------------------
  // Bulk User Import (blocks SUPER_ADMIN, SUPPORT, CONTENT_REVIEWER)
  // ---------------------------------------------------------------------------

  getUserImportTemplate() {
    return {
      columns: ['email', 'fullName', 'role', 'campusId?', 'phone?'],
      allowedRoles: [...ALLOWED_IMPORT_ROLES],
      disallowedRoles: [...DISALLOWED_IMPORT_ROLES],
      maxRows: 500,
    };
  }

  async previewUserImport(
    actor: AuthContext,
    input: {
      schoolId?: string;
      rows: Array<{
        email: string;
        fullName: string;
        role: string;
        campusId?: string;
        phone?: string;
      }>;
      retentionDays: number;
    },
    meta: RequestMeta,
  ) {
    const isAdmin = hasRole(actor, RoleCode.SCHOOL_ADMIN);
    if (!isSuperAdmin(actor) && !isAdmin) {
      throw new ForbiddenError('Only SCHOOL_ADMIN or SUPER_ADMIN may preview user imports');
    }

    const schoolId = isSuperAdmin(actor) ? input.schoolId : actor.schoolId;
    if (!schoolId) {
      throw new BadRequestError('schoolId is required');
    }
    if (!isSuperAdmin(actor) && input.schoolId && input.schoolId !== actor.schoolId) {
      throw new ForbiddenError('Cannot import users into another school');
    }

    const errors: Array<{ row: number; email: string; message: string }> = [];
    const seenEmails = new Set<string>();
    const normalizedRows: Array<{
      email: string;
      fullName: string;
      role: string;
      campusId?: string;
      phone?: string;
    }> = [];

    for (let i = 0; i < input.rows.length; i += 1) {
      const row = input.rows[i];
      if (!row) continue;
      const email = row.email.trim().toLowerCase();
      const role = row.role.trim().toUpperCase();

      if (DISALLOWED_IMPORT_ROLES.has(role)) {
        errors.push({
          row: i + 1,
          email,
          message: `Role ${role} is forbidden in bulk user imports`,
        });
        continue;
      }

      if (!(ALLOWED_IMPORT_ROLES as readonly string[]).includes(role)) {
        errors.push({
          row: i + 1,
          email,
          message: `Unknown or unsupported role: ${role}`,
        });
        continue;
      }

      if (seenEmails.has(email)) {
        errors.push({ row: i + 1, email, message: 'Duplicate email inside import batch' });
        continue;
      }
      seenEmails.add(email);
      normalizedRows.push({
        email,
        fullName: row.fullName.trim(),
        role,
        campusId: row.campusId,
        phone: row.phone,
      });
    }

    if (seenEmails.size > 0) {
      const existingUsers = await this.prisma.user.findMany({
        where: { email: { in: [...seenEmails] } },
        select: { email: true },
      });
      const existingSet = new Set(existingUsers.map((u) => u.email));
      for (const row of normalizedRows) {
        if (existingSet.has(row.email)) {
          errors.push({ row: 0, email: row.email, message: 'Email already exists' });
        }
      }
    }

    if (errors.some((e) => e.message.includes('forbidden in bulk user imports'))) {
      throw new ForbiddenError(
        'Bulk user import cannot create SUPER_ADMIN, SUPPORT, or CONTENT_REVIEWER accounts',
        { errors },
      );
    }

    const dataExpiresAt = new Date(Date.now() + input.retentionDays * 24 * 60 * 60 * 1000);
    const job = await this.prisma.$transaction(async (tx) => {
      const created = await tx.userImportJob.create({
        data: {
          schoolId,
          status: UserImportStatus.PREVIEWED,
          payloadJson: normalizedRows,
          errorsJson: errors,
          dataExpiresAt,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'USER_IMPORT_PREVIEWED',
        entityType: 'UserImportJob',
        entityId: created.id,
        metadata: { rowCount: normalizedRows.length, errorCount: errors.length, dataExpiresAt },
        ...meta,
      });
      return created;
    });

    return {
      importId: job.id,
      status: job.status,
      validCount: normalizedRows.length - errors.filter((e) => e.row === 0).length,
      errors,
      dataExpiresAt,
    };
  }

  async approveUserImport(actor: AuthContext, importId: string, meta: RequestMeta) {
    const job = await this.prisma.userImportJob.findUnique({ where: { id: importId } });
    if (!job) throw new NotFoundError('User import job not found');

    if (!isSuperAdmin(actor) && (!hasRole(actor, RoleCode.SCHOOL_ADMIN) || actor.schoolId !== job.schoolId)) {
      throw new ForbiddenError('Not authorized to approve this import');
    }
    if (job.createdById === actor.userId) {
      throw new ForbiddenError('The creator of an import cannot approve it');
    }
    if (job.status !== UserImportStatus.PREVIEWED) {
      throw new ConflictError('Only PREVIEWED imports can be approved');
    }
    if (job.dataDeletedAt !== null || !job.payloadJson) {
      throw new ConflictError('Stored import payload has been deleted');
    }
    const errors = (job.errorsJson as Array<unknown> | null) ?? [];
    if (errors.length > 0) {
      throw new BadRequestError('Cannot approve import with validation errors');
    }

    const rows = job.payloadJson as Array<{
      email: string;
      fullName: string;
      role: string;
      campusId?: string;
      phone?: string;
    }>;

    // Re-check role guard at approval time as defense-in-depth
    for (const row of rows) {
      if (DISALLOWED_IMPORT_ROLES.has(row.role.toUpperCase())) {
        throw new ForbiddenError('Import contains disallowed platform/reviewer role');
      }
    }

    const roles = await this.prisma.role.findMany({
      where: { code: { in: ALLOWED_IMPORT_ROLES as unknown as RoleCode[] } },
    });
    const roleMap = new Map(roles.map((r) => [r.code as string, r.id]));

    return this.prisma.$transaction(async (tx) => {
      await assertSeatsAvailable(tx, job.schoolId, rows.length);
      const createdUserIds: string[] = [];
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      for (const row of rows) {
        const roleId = roleMap.get(row.role);
        if (!roleId) {
          throw new BadRequestError(`Role not seeded: ${row.role}`);
        }
        const user = await tx.user.create({
          data: {
            schoolId: job.schoolId,
            campusId: row.campusId ?? null,
            email: row.email,
            fullName: row.fullName,
            phone: row.phone ?? null,
            status: UserStatus.INVITED,
          },
        });
        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId,
            schoolId: job.schoolId,
            campusId: row.campusId ?? null,
            grantedById: job.createdById,
            approvedById: actor.userId,
          },
        });
        await tx.authToken.create({
          data: {
            userId: user.id,
            purpose: AuthTokenPurpose.INVITE,
            tokenHash: hashOpaqueToken(generateOpaqueToken()),
            expiresAt,
          },
        });
        createdUserIds.push(user.id);
      }

      const updated = await tx.userImportJob.update({
        where: { id: job.id },
        data: {
          status: UserImportStatus.APPROVED,
          approvedById: actor.userId,
          approvedAt: new Date(),
          createdUserIdsJson: createdUserIds,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: job.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'USER_IMPORT_APPROVED',
        entityType: 'UserImportJob',
        entityId: job.id,
        metadata: { createdCount: createdUserIds.length },
        ...meta,
      });

      return { importId: updated.id, status: updated.status, createdUserIds };
    });
  }

  async rollbackUserImport(actor: AuthContext, importId: string, meta: RequestMeta) {
    const job = await this.prisma.userImportJob.findUnique({ where: { id: importId } });
    if (!job) throw new NotFoundError('User import job not found');

    if (!isSuperAdmin(actor) && (!hasRole(actor, RoleCode.SCHOOL_ADMIN) || actor.schoolId !== job.schoolId)) {
      throw new ForbiddenError('Not authorized to rollback this import');
    }
    if (job.status !== UserImportStatus.APPROVED) {
      throw new ConflictError('Only APPROVED imports can be rolled back');
    }

    const userIds = (job.createdUserIdsJson as string[] | null) ?? [];
    return this.prisma.$transaction(async (tx) => {
      if (userIds.length > 0) {
        const modifiedCount = await tx.user.count({
          where: {
            id: { in: userIds },
            status: { not: UserStatus.INVITED },
          },
        });
        if (modifiedCount > 0) {
          throw new ConflictError('Cannot rollback: one or more imported users are already active or modified');
        }
        await tx.authToken.updateMany({
          where: { userId: { in: userIds }, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        await tx.user.updateMany({
          where: { id: { in: userIds } },
          data: { status: UserStatus.SUSPENDED, deletedAt: new Date() },
        });
      }

      const updated = await tx.userImportJob.update({
        where: { id: job.id },
        data: {
          status: UserImportStatus.ROLLED_BACK,
          rolledBackById: actor.userId,
          rolledBackAt: new Date(),
        },
      });

      await writeAuditEvent(tx, {
        schoolId: job.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'USER_IMPORT_ROLLED_BACK',
        entityType: 'UserImportJob',
        entityId: job.id,
        metadata: { revertedCount: userIds.length },
        ...meta,
      });

      return { importId: updated.id, status: updated.status, revertedCount: userIds.length };
    });
  }

  /**
   * Deletes expired stored import payloads (UserImportJob and CurriculumImport).
   */
  async purgeExpiredImportData(now = new Date()): Promise<{
    userImportsPurged: number;
    curriculumImportsPurged: number;
  }> {
    const userImports = await this.prisma.userImportJob.updateMany({
      where: {
        dataDeletedAt: null,
        dataExpiresAt: { lte: now },
      },
      data: {
        payloadJson: Prisma.DbNull,
        errorsJson: Prisma.DbNull,
        dataDeletedAt: now,
      },
    });

    const curriculumImports = await this.prisma.curriculumImport.updateMany({
      where: {
        dataDeletedAt: null,
        dataExpiresAt: { lte: now },
      },
      data: {
        payloadJson: Prisma.DbNull,
        validationReportJson: Prisma.DbNull,
        dataDeletedAt: now,
      },
    });

    return {
      userImportsPurged: userImports.count,
      curriculumImportsPurged: curriculumImports.count,
    };
  }

  // ---------------------------------------------------------------------------
  // Data Requests (Export, Correction, Deletion with Retention Map & File Retry)
  // ---------------------------------------------------------------------------

  private async isConsentedParentOf(parentId: string, childId: string): Promise<boolean> {
    const link = await this.prisma.guardianLink.findFirst({
      where: {
        guardianUserId: parentId,
        studentUserId: childId,
        status: GuardianLinkStatus.APPROVED,
        consents: { some: { granted: true, revokedAt: null } },
      },
      select: { id: true },
    });
    return link !== null;
  }

  async createDataRequest(
    actor: AuthContext,
    input: {
      targetUserId?: string;
      type: 'EXPORT' | 'CORRECTION' | 'DELETION';
      reason: string;
      correctionPayload?: { fullName?: string; phone?: string };
    },
    meta: RequestMeta,
  ) {
    const targetUserId = input.targetUserId ?? actor.userId;
    const isSelf = targetUserId === actor.userId;

    if (!isSelf) {
      const parentOk = await this.isConsentedParentOf(actor.userId, targetUserId);
      const adminOk =
        isSuperAdmin(actor) ||
        (hasRole(actor, RoleCode.SCHOOL_ADMIN) && actor.schoolId !== null);
      if (!parentOk && !adminOk) {
        throw new ForbiddenError('Not authorized to create a data request for this user');
      }
      if (!parentOk && !isSuperAdmin(actor)) {
        const target = await this.prisma.user.findUnique({
          where: { id: targetUserId },
          select: { schoolId: true },
        });
        if (!target || target.schoolId !== actor.schoolId) {
          throw new ForbiddenError('Cannot create data requests across schools');
        }
      }
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, schoolId: true },
    });
    if (!targetUser) throw new NotFoundError('Target user not found');

    const req = await this.prisma.$transaction(async (tx) => {
      const created = await tx.dataRequest.create({
        data: {
          schoolId: targetUser.schoolId,
          requesterId: actor.userId,
          targetUserId,
          type: input.type,
          status: DataRequestStatus.PENDING,
          reason: input.reason,
          correctionPayloadJson: input.correctionPayload ?? Prisma.DbNull,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: targetUser.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'DATA_REQUEST_CREATED',
        entityType: 'DataRequest',
        entityId: created.id,
        metadata: { type: input.type, targetUserId },
        ...meta,
      });
      return created;
    });

    return req;
  }

  async listDataRequests(actor: AuthContext) {
    if (isSuperAdmin(actor)) {
      return this.prisma.dataRequest.findMany({ orderBy: { createdAt: 'desc' } });
    }
    if (hasRole(actor, RoleCode.SCHOOL_ADMIN) && actor.schoolId) {
      return this.prisma.dataRequest.findMany({
        where: { schoolId: actor.schoolId },
        orderBy: { createdAt: 'desc' },
      });
    }
    return this.prisma.dataRequest.findMany({
      where: {
        OR: [{ requesterId: actor.userId }, { targetUserId: actor.userId }],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getDataRequest(actor: AuthContext, requestId: string) {
    const req = await this.prisma.dataRequest.findUnique({ where: { id: requestId } });
    if (!req) throw new NotFoundError('Data request not found');

    const isOwner = req.requesterId === actor.userId || req.targetUserId === actor.userId;
    const isSchoolAdmin =
      hasRole(actor, RoleCode.SCHOOL_ADMIN) && actor.schoolId === req.schoolId;
    if (!isSuperAdmin(actor) && !isSchoolAdmin && !isOwner) {
      throw new ForbiddenError('Not authorized to view this data request');
    }
    return req;
  }

  async reviewDataRequest(
    actor: AuthContext,
    requestId: string,
    decision: 'APPROVE' | 'REJECT',
    reviewNote: string | undefined,
    meta: RequestMeta,
  ) {
    const req = await this.prisma.dataRequest.findUnique({ where: { id: requestId } });
    if (!req) throw new NotFoundError('Data request not found');

    const isSchoolAdmin =
      hasRole(actor, RoleCode.SCHOOL_ADMIN) && actor.schoolId === req.schoolId;
    if (!isSuperAdmin(actor) && !isSchoolAdmin) {
      throw new ForbiddenError('Only SCHOOL_ADMIN (own school) or SUPER_ADMIN may review data requests');
    }
    if (req.status !== DataRequestStatus.PENDING) {
      throw new ConflictError('Data request has already been reviewed');
    }
    if (req.type === DataRequestType.DELETION && req.requesterId === actor.userId) {
      throw new ForbiddenError('Requester cannot self-approve a deletion request');
    }

    const now = new Date();
    if (decision === 'REJECT') {
      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.dataRequest.update({
          where: { id: req.id },
          data: {
            status: DataRequestStatus.REJECTED,
            approvedById: actor.userId,
            reviewNote: reviewNote ?? null,
            reviewedAt: now,
          },
        });
        await writeAuditEvent(tx, {
          schoolId: req.schoolId,
          actorId: actor.userId,
          actorRole: primaryRole(actor),
          action: 'DATA_REQUEST_REJECTED',
          entityType: 'DataRequest',
          entityId: req.id,
          metadata: { type: req.type, targetUserId: req.targetUserId },
          ...meta,
        });
        return updated;
      });
    }

    if (req.type === DataRequestType.CORRECTION) {
      const patch = (req.correctionPayloadJson as { fullName?: string; phone?: string } | null) ?? {};
      return this.prisma.$transaction(async (tx) => {
        const before = await tx.user.findUnique({
          where: { id: req.targetUserId },
          select: { fullName: true, phone: true },
        });
        await tx.user.update({
          where: { id: req.targetUserId },
          data: {
            ...(patch.fullName ? { fullName: patch.fullName } : {}),
            ...(patch.phone ? { phone: patch.phone } : {}),
          },
        });
        const updated = await tx.dataRequest.update({
          where: { id: req.id },
          data: {
            status: DataRequestStatus.COMPLETED,
            approvedById: actor.userId,
            reviewNote: reviewNote ?? null,
            reviewedAt: now,
            completedAt: now,
          },
        });
        await writeAuditEvent(tx, {
          schoolId: req.schoolId,
          actorId: actor.userId,
          actorRole: primaryRole(actor),
          action: 'DATA_REQUEST_CORRECTION_COMPLETED',
          entityType: 'DataRequest',
          entityId: req.id,
          metadata: { targetUserId: req.targetUserId, before, after: patch },
          ...meta,
        });
        return updated;
      });
    }

    if (req.type === DataRequestType.EXPORT) {
      // STRICTLY contains ONLY that target person's data — no internal notes, no other users' details
      const [
        profile,
        enrolments,
        topicProgress,
        bookmarks,
        learnerNotes,
        attendanceRecords,
        attempts,
        submissions,
        practicalRecords,
        portfolioItems,
        notifications,
        liveClassParticipants,
        liveClassChatMessages,
        sentChannelMessages,
        meetingRequests,
        noticeAcknowledgments,
        parentConcerns,
        billingRefunds,
      ] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: req.targetUserId },
          select: { id: true, email: true, fullName: true, phone: true, status: true, createdAt: true },
        }),
        this.prisma.enrolment.findMany({
          where: { studentUserId: req.targetUserId },
          select: { id: true, sectionId: true, status: true, enrolledAt: true, endedAt: true },
        }),
        this.prisma.topicProgress.findMany({
          where: { studentUserId: req.targetUserId },
          select: {
            topicKey: true,
            videoPositionSeconds: true,
            videoDurationSeconds: true,
            videoCompleted: true,
            notesViewed: true,
            updatedAt: true,
          },
        }),
        this.prisma.bookmark.findMany({
          where: { studentUserId: req.targetUserId },
          select: { id: true, topicKey: true, createdAt: true },
        }),
        this.prisma.learnerNote.findMany({
          where: { studentUserId: req.targetUserId },
          select: { id: true, topicKey: true, content: true, updatedAt: true },
        }),
        this.prisma.attendanceRecord.findMany({
          where: { studentUserId: req.targetUserId },
          select: { id: true, attendanceSessionId: true, status: true },
        }),
        this.prisma.attempt.findMany({
          where: { studentUserId: req.targetUserId },
          select: {
            id: true,
            assessmentId: true,
            attemptNumber: true,
            status: true,
            submittedAt: true,
            finalizedAt: true,
            scores: { select: { earnedMarks: true, maxMarks: true, isFinal: true } },
          },
        }),
        this.prisma.submission.findMany({
          where: { studentUserId: req.targetUserId },
          select: {
            id: true,
            assignmentId: true,
            status: true,
            submittedAt: true,
            feedbackPublished: true,
            earnedMarks: true,
            feedback: true,
          },
        }),
        this.prisma.practicalRecord.findMany({
          where: { studentUserId: req.targetUserId },
          select: {
            id: true,
            title: true,
            objective: true,
            result: true,
            status: true,
            earnedMarks: true,
            maxMarks: true,
            vivaMarks: true,
            vivaNotes: true,
          },
        }),
        this.prisma.portfolioItem.findMany({
          where: { studentUserId: req.targetUserId },
          select: {
            id: true,
            title: true,
            itemType: true,
            milestonesJson: true,
            description: true,
            feedback: true,
            visibility: true,
          },
        }),
        this.prisma.notification.findMany({
          where: { recipientUserId: req.targetUserId },
          select: { id: true, channel: true, templateKey: true, subject: true, status: true, createdAt: true },
        }),
        this.prisma.liveClassParticipant.findMany({
          where: { userId: req.targetUserId },
          select: { liveClassId: true, role: true, joinedAt: true, leftAt: true },
        }),
        this.prisma.liveClassChatMessage.findMany({
          where: { senderUserId: req.targetUserId },
          select: { id: true, liveClassId: true, body: true, status: true, createdAt: true },
        }),
        this.prisma.message.findMany({
          where: { senderUserId: req.targetUserId },
          select: { id: true, channelId: true, body: true, status: true, createdAt: true },
        }),
        this.prisma.meetingRequest.findMany({
          where: { OR: [{ parentUserId: req.targetUserId }, { studentUserId: req.targetUserId }] },
          select: { id: true, topic: true, proposedStartAt: true, status: true },
        }),
        this.prisma.noticeAcknowledgment.findMany({
          where: { userId: req.targetUserId },
          select: { noticeId: true, acknowledgedAt: true },
        }),
        this.prisma.parentConcern.findMany({
          where: { OR: [{ parentUserId: req.targetUserId }, { studentUserId: req.targetUserId }] },
          select: { id: true, category: true, subject: true, description: true, status: true, createdAt: true },
        }),
        this.prisma.refund.findMany({
          where: { OR: [{ requestedById: req.targetUserId }, { approvedById: req.targetUserId }] },
          select: { id: true, invoiceId: true, amountPaise: true, status: true, reason: true, createdAt: true },
        }),
      ]);

      const ownExportPayload = {
        exportedForUserId: req.targetUserId,
        generatedAt: now.toISOString(),
        profile,
        enrolments,
        topicProgress,
        bookmarks,
        learnerNotes,
        attendanceRecords,
        attempts,
        submissions: submissions.map((s) => ({
          id: s.id,
          assignmentId: s.assignmentId,
          status: s.status,
          submittedAt: s.submittedAt.toISOString(),
          earnedMarks: s.feedbackPublished && s.earnedMarks !== null ? String(s.earnedMarks) : null,
          feedback: s.feedbackPublished ? s.feedback : null,
        })),
        practicalRecords,
        portfolioItems,
        notifications,
        liveClassParticipants,
        liveClassChatMessages,
        sentChannelMessages,
        meetingRequests,
        noticeAcknowledgments,
        parentConcerns,
        billingRefunds,
        // Explicitly excluded: Intervention.internalNotes, staff/other users' emails, phones, names
      };

      const serializableExport = JSON.parse(JSON.stringify(ownExportPayload)) as Prisma.InputJsonValue;

      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.dataRequest.update({
          where: { id: req.id },
          data: {
            status: DataRequestStatus.COMPLETED,
            approvedById: actor.userId,
            reviewNote: reviewNote ?? null,
            reviewedAt: now,
            completedAt: now,
            exportPayloadJson: serializableExport,
          },
        });
        await writeAuditEvent(tx, {
          schoolId: req.schoolId,
          actorId: actor.userId,
          actorRole: primaryRole(actor),
          action: 'DATA_REQUEST_EXPORT_COMPLETED',
          entityType: 'DataRequest',
          entityId: req.id,
          metadata: { targetUserId: req.targetUserId },
          ...meta,
        });
        return updated;
      });
    }

    // DELETION workflow: list every place personal data is stored, execute deletion/anonymisation,
    // keep statutory/audit records with retention periods marked "needs legal approval",
    // and retry any failed stored-file deletions.
    const [submissionsWithFiles, portfoliosWithFiles, exportsWithFiles] = await Promise.all([
      this.prisma.submission.findMany({
        where: { studentUserId: req.targetUserId, storageKey: { not: null } },
        select: { id: true, storageKey: true },
      }),
      this.prisma.portfolioItem.findMany({
        where: { studentUserId: req.targetUserId, storageKey: { not: null } },
        select: { id: true, storageKey: true },
      }),
      this.prisma.exportRequest.findMany({
        where: { requestedById: req.targetUserId, storageKey: { not: null } },
        select: { id: true, storageKey: true },
      }),
    ]);

    const fileKeys = [
      ...submissionsWithFiles.map((s) => s.storageKey).filter((k): k is string => k !== null),
      ...portfoliosWithFiles.map((p) => p.storageKey).filter((k): k is string => k !== null),
      ...exportsWithFiles.map((e) => e.storageKey).filter((k): k is string => k !== null),
    ];

    const txSummary = await this.prisma.$transaction(async (tx) => {
      const anonymizedEmail = `deleted+${req.targetUserId}@anonymized.local`;
      await tx.user.update({
        where: { id: req.targetUserId },
        data: {
          email: anonymizedEmail,
          fullName: 'Deleted User',
          phone: null,
          passwordHash: null,
          status: UserStatus.SUSPENDED,
          isAnonymized: true,
          deletedAt: now,
        },
      });

      const sessionsRevoked = await tx.session.updateMany({
        where: { userId: req.targetUserId, revokedAt: null },
        data: { revokedAt: now },
      });
      const authTokensDeleted = await tx.authToken.deleteMany({
        where: { userId: req.targetUserId },
      });
      const notesDeleted = await tx.learnerNote.deleteMany({
        where: { studentUserId: req.targetUserId },
      });
      const bookmarksDeleted = await tx.bookmark.deleteMany({
        where: { studentUserId: req.targetUserId },
      });
      const tutorMessagesDeleted = await tx.tutorMessage.deleteMany({
        where: { studentUserId: req.targetUserId },
      });
      const notificationsDeleted = await tx.notification.deleteMany({
        where: { recipientUserId: req.targetUserId },
      });
      const notificationPrefsDeleted = await tx.notificationPreference.deleteMany({
        where: { userId: req.targetUserId },
      });
      const portfoliosAnonymized = await tx.portfolioItem.updateMany({
        where: { studentUserId: req.targetUserId },
        data: {
          title: '[Deleted Portfolio Item]',
          description: null,
          storageKey: null,
          feedback: null,
        },
      });
      const submissionsFilesCleared = await tx.submission.updateMany({
        where: { studentUserId: req.targetUserId, storageKey: { not: null } },
        data: { storageKey: null, textContent: null },
      });
      const exportsCleared = await tx.exportRequest.updateMany({
        where: { requestedById: req.targetUserId },
        data: { status: ExportStatus.EXPIRED, storageKey: null, deletedAt: now },
      });
      const importsCreatedByUser = await tx.userImportJob.updateMany({
        where: { createdById: req.targetUserId, dataDeletedAt: null },
        data: { payloadJson: Prisma.DbNull, errorsJson: Prisma.DbNull, dataDeletedAt: now },
      });
      const liveChatDeleted = await tx.liveClassChatMessage.updateMany({
        where: { senderUserId: req.targetUserId },
        data: { body: '[Deleted]' },
      });
      const channelMessagesDeleted = await tx.message.updateMany({
        where: { senderUserId: req.targetUserId },
        data: { body: '[Deleted]', deletedAt: now },
      });
      const noticeAcksDeleted = await tx.noticeAcknowledgment.deleteMany({
        where: { userId: req.targetUserId },
      });
      const concernsAnonymized = await tx.parentConcern.updateMany({
        where: { OR: [{ parentUserId: req.targetUserId }, { studentUserId: req.targetUserId }] },
        data: { subject: '[Deleted]', description: '[Deleted]' },
      });
      const [livePartCount, meetingCount, invoicesCount, paymentsCount, refundsCount] = await Promise.all([
        tx.liveClassParticipant.count({ where: { userId: req.targetUserId } }),
        tx.meetingRequest.count({
          where: { OR: [{ parentUserId: req.targetUserId }, { studentUserId: req.targetUserId }] },
        }),
        req.schoolId ? tx.invoice.count({ where: { schoolId: req.schoolId } }) : Promise.resolve(0),
        req.schoolId ? tx.payment.count({ where: { schoolId: req.schoolId } }) : Promise.resolve(0),
        tx.refund.count({
          where: { OR: [{ requestedById: req.targetUserId }, { approvedById: req.targetUserId }] },
        }),
      ]);

      const [
        guardianLinksCount,
        consentRecordsCount,
        topicProgressCount,
        practicalsCount,
        auditCount,
      ] = await Promise.all([
        tx.guardianLink.count({
          where: { OR: [{ guardianUserId: req.targetUserId }, { studentUserId: req.targetUserId }] },
        }),
        tx.consentRecord.count({
          where: {
            guardianLink: {
              OR: [{ guardianUserId: req.targetUserId }, { studentUserId: req.targetUserId }],
            },
          },
        }),
        tx.topicProgress.count({ where: { studentUserId: req.targetUserId } }),
        tx.practicalRecord.count({ where: { studentUserId: req.targetUserId } }),
        tx.auditEvent.count({ where: { actorId: req.targetUserId } }),
      ]);

      const retentionSummary = {
        executedAt: now.toISOString(),
        locations: [
          { store: 'profile', action: 'ANONYMISED', retentionPeriod: 'needs legal approval' },
          { store: 'sessions', action: 'DELETED_OR_REVOKED', count: sessionsRevoked.count, retentionPeriod: 'needs legal approval' },
          { store: 'authTokens', action: 'DELETED', count: authTokensDeleted.count, retentionPeriod: 'needs legal approval' },
          { store: 'guardianLinks', action: 'KEPT_ANONYMISED_REF', count: guardianLinksCount, retentionPeriod: 'needs legal approval' },
          { store: 'consentRecords', action: 'KEPT_FOR_COMPLIANCE', count: consentRecordsCount, retentionPeriod: 'needs legal approval' },
          { store: 'notes', action: 'DELETED', count: notesDeleted.count, retentionPeriod: 'needs legal approval' },
          { store: 'bookmarks', action: 'DELETED', count: bookmarksDeleted.count, retentionPeriod: 'needs legal approval' },
          { store: 'topicProgress', action: 'KEPT_ANONYMISED_REF', count: topicProgressCount, retentionPeriod: 'needs legal approval' },
          { store: 'tutorMessages', action: 'DELETED', count: tutorMessagesDeleted.count, retentionPeriod: 'needs legal approval' },
          { store: 'portfolios', action: 'ANONYMISED', count: portfoliosAnonymized.count, retentionPeriod: 'needs legal approval' },
          { store: 'practicals', action: 'KEPT_ANONYMISED_REF', count: practicalsCount, retentionPeriod: 'needs legal approval' },
          { store: 'submissions', action: 'FILES_AND_TEXT_CLEARED_GRADES_KEPT', count: submissionsFilesCleared.count, retentionPeriod: 'needs legal approval' },
          { store: 'files', action: 'SCHEDULED_FOR_DELETE', count: fileKeys.length, retentionPeriod: 'needs legal approval' },
          { store: 'notifications', action: 'DELETED', count: notificationsDeleted.count + notificationPrefsDeleted.count, retentionPeriod: 'needs legal approval' },
          { store: 'imports', action: 'PAYLOAD_DELETED', count: importsCreatedByUser.count, retentionPeriod: 'needs legal approval' },
          { store: 'exports', action: 'EXPIRED_AND_CLEARED', count: exportsCleared.count, retentionPeriod: 'needs legal approval' },
          { store: 'auditMetadata', action: 'KEPT_IMMUTABLE', count: auditCount, retentionPeriod: 'needs legal approval' },
          { store: 'liveClassParticipants', action: 'KEPT_ANONYMISED_REF', count: livePartCount, retentionPeriod: 'needs legal approval' },
          { store: 'liveClassChatMessages', action: 'CONTENT_REDACTED', count: liveChatDeleted.count, retentionPeriod: 'needs legal approval' },
          { store: 'messages', action: 'CONTENT_REDACTED', count: channelMessagesDeleted.count, retentionPeriod: 'needs legal approval' },
          { store: 'meetingRequests', action: 'KEPT_ANONYMISED_REF', count: meetingCount, retentionPeriod: 'needs legal approval' },
          { store: 'noticeAcknowledgments', action: 'DELETED', count: noticeAcksDeleted.count, retentionPeriod: 'needs legal approval' },
          { store: 'parentConcerns', action: 'ANONYMISED', count: concernsAnonymized.count, retentionPeriod: 'needs legal approval' },
          { store: 'invoices', action: 'KEPT_STATUTORY_ANONYMISED', count: invoicesCount, retentionPeriod: 'needs legal approval' },
          { store: 'payments', action: 'KEPT_STATUTORY_ANONYMISED', count: paymentsCount, retentionPeriod: 'needs legal approval' },
          { store: 'refunds', action: 'KEPT_STATUTORY_ANONYMISED', count: refundsCount, retentionPeriod: 'needs legal approval' },
        ],
      };

      await tx.dataRequest.update({
        where: { id: req.id },
        data: {
          status: DataRequestStatus.APPROVED,
          approvedById: actor.userId,
          reviewNote: reviewNote ?? null,
          reviewedAt: now,
          retentionSummaryJson: retentionSummary,
          pendingFileDeletesJson: fileKeys,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: req.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'DATA_REQUEST_DELETION_EXECUTED',
        entityType: 'DataRequest',
        entityId: req.id,
        metadata: { targetUserId: req.targetUserId, fileDeleteCount: fileKeys.length },
        ...meta,
      });

      return retentionSummary;
    });

    // Execute stored file deletions outside DB transaction; record any failures for retry
    const retryResult = await this.attemptFileDeletionsForRequest(req.id, fileKeys);
    const finalReq = await this.prisma.dataRequest.findUnique({ where: { id: req.id } });
    return {
      ...finalReq,
      retentionSummary: txSummary,
      fileDeletionResult: retryResult,
    };
  }

  private async attemptFileDeletionsForRequest(
    requestId: string,
    keys: string[],
  ): Promise<{ deleted: number; pending: string[]; lastError: string | null }> {
    const pending: string[] = [];
    let deleted = 0;
    let lastError: string | null = null;

    for (const key of keys) {
      try {
        await this.storage.deleteObject(key);
        deleted += 1;
      } catch (err) {
        pending.push(key);
        lastError = err instanceof Error ? err.message : 'File deletion failed';
      }
    }

    await this.prisma.dataRequest.update({
      where: { id: requestId },
      data: {
        pendingFileDeletesJson: pending,
        fileDeleteAttempts: { increment: keys.length > 0 ? 1 : 0 },
        fileDeleteLastError: lastError,
        ...(pending.length === 0
          ? { status: DataRequestStatus.COMPLETED, completedAt: new Date() }
          : {}),
      },
    });

    return { deleted, pending, lastError };
  }

  async retryPendingFileDeletions(): Promise<{ processed: number; remaining: number }> {
    const requests = await this.prisma.dataRequest.findMany({
      where: {
        type: DataRequestType.DELETION,
        status: DataRequestStatus.APPROVED,
      },
    });
    let processed = 0;
    let remaining = 0;

    for (const r of requests) {
      const pending = (r.pendingFileDeletesJson as string[] | null) ?? [];
      if (pending.length === 0) {
        await this.prisma.dataRequest.update({
          where: { id: r.id },
          data: { status: DataRequestStatus.COMPLETED, completedAt: new Date() },
        });
        continue;
      }
      processed += 1;
      const result = await this.attemptFileDeletionsForRequest(r.id, pending);
      remaining += result.pending.length;
    }

    return { processed, remaining };
  }

  // ---------------------------------------------------------------------------
  // Support Tickets (linked records only, SUPER_ADMIN assigns, school approves)
  // ---------------------------------------------------------------------------

  async createSupportTicket(
    actor: AuthContext,
    input: {
      subject: string;
      description: string;
      linkedRecords: LinkedRecordRef[];
    },
    meta: RequestMeta,
  ) {
    const schoolId = actor.schoolId;
    if (!schoolId) {
      throw new ForbiddenError('Support tickets must belong to a school');
    }
    return this.prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.create({
        data: {
          schoolId,
          createdById: actor.userId,
          subject: input.subject.trim(),
          description: input.description.trim(),
          status: SupportTicketStatus.OPEN,
          linkedRecordsJson: input.linkedRecords as unknown as Prisma.InputJsonValue,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'SUPPORT_TICKET_CREATED',
        entityType: 'SupportTicket',
        entityId: ticket.id,
        metadata: { linkedRecordCount: input.linkedRecords.length },
        ...meta,
      });
      return ticket;
    });
  }

  async assignSupportAgent(
    actor: AuthContext,
    ticketId: string,
    supportUserId: string,
    meta: RequestMeta,
  ) {
    // Only SUPER_ADMIN assigns support agents
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may assign support agents to tickets');
    }

    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundError('Support ticket not found');

    const agent = await this.prisma.user.findUnique({
      where: { id: supportUserId },
      include: { userRoles: { include: { role: true } } },
    });
    if (!agent || !agent.userRoles.some((ur) => ur.role.code === RoleCode.SUPPORT)) {
      throw new BadRequestError('Assigned user must hold the SUPPORT role');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          assignedSupportId: supportUserId,
          status: SupportTicketStatus.IN_PROGRESS,
          accessRequestedAt: new Date(),
        },
      });
      await writeAuditEvent(tx, {
        schoolId: ticket.schoolId,
        actorId: actor.userId,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'SUPPORT_AGENT_ASSIGNED',
        entityType: 'SupportTicket',
        entityId: ticketId,
        metadata: { supportUserId },
        ...meta,
      });
      return updated;
    });
  }

  async approveSupportAccess(
    actor: AuthContext,
    ticketId: string,
    durationMinutes: number,
    meta: RequestMeta,
  ) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundError('Support ticket not found');

    if (!hasRole(actor, RoleCode.SCHOOL_ADMIN) || actor.schoolId !== ticket.schoolId) {
      throw new ForbiddenError('Only the school SCHOOL_ADMIN may approve support access');
    }
    if (!ticket.assignedSupportId) {
      throw new ConflictError('A support agent must be assigned by SUPER_ADMIN before approving access');
    }

    const grantedUntil = new Date(Date.now() + durationMinutes * 60 * 1000);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          accessApprovedById: actor.userId,
          accessGrantedUntil: grantedUntil,
          accessRevokedAt: null,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: ticket.schoolId,
        actorId: actor.userId,
        actorRole: RoleCode.SCHOOL_ADMIN,
        action: 'SUPPORT_ACCESS_APPROVED',
        entityType: 'SupportTicket',
        entityId: ticketId,
        metadata: { durationMinutes, grantedUntil: grantedUntil.toISOString() },
        ...meta,
      });
      return updated;
    });
  }

  async revokeSupportAccess(actor: AuthContext, ticketId: string, meta: RequestMeta) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundError('Support ticket not found');

    if (
      !isSuperAdmin(actor) &&
      (!hasRole(actor, RoleCode.SCHOOL_ADMIN) || actor.schoolId !== ticket.schoolId)
    ) {
      throw new ForbiddenError('Not authorized to revoke support access');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.supportTicket.update({
        where: { id: ticketId },
        data: { accessRevokedAt: now },
      });
      await writeAuditEvent(tx, {
        schoolId: ticket.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'SUPPORT_ACCESS_REVOKED',
        entityType: 'SupportTicket',
        entityId: ticketId,
        ...meta,
      });
      return updated;
    });
  }

  async listSupportTickets(actor: AuthContext) {
    if (isSuperAdmin(actor)) {
      return this.prisma.supportTicket.findMany({ orderBy: { createdAt: 'desc' } });
    }
    if (hasRole(actor, RoleCode.SUPPORT)) {
      return this.prisma.supportTicket.findMany({
        where: { assignedSupportId: actor.userId },
        orderBy: { createdAt: 'desc' },
      });
    }
    if (hasRole(actor, RoleCode.SCHOOL_ADMIN) && actor.schoolId) {
      return this.prisma.supportTicket.findMany({
        where: { schoolId: actor.schoolId },
        orderBy: { createdAt: 'desc' },
      });
    }
    return this.prisma.supportTicket.findMany({
      where: { createdById: actor.userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Support sees ONLY the records explicitly linked to this ticket (NOT a school-wide snapshot),
   * read-only, PII masked, only while approved & unexpired & unrevoked, and audited on every read.
   */
  async getTicketLinkedRecords(actor: AuthContext, ticketId: string, meta: RequestMeta) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundError('Support ticket not found');

    if (!hasRole(actor, RoleCode.SUPPORT) || ticket.assignedSupportId !== actor.userId) {
      throw new ForbiddenError('Only the assigned SUPPORT agent may read ticket-linked records');
    }

    const now = new Date();
    if (ticket.accessRevokedAt !== null) {
      throw new ForbiddenError('Support access for this ticket has been revoked');
    }
    if (!ticket.accessGrantedUntil || ticket.accessGrantedUntil <= now) {
      throw new ForbiddenError('Support access for this ticket is not approved or has expired');
    }

    const refs = (ticket.linkedRecordsJson as LinkedRecordRef[] | null) ?? [];
    const records: Array<{ type: string; id: string; data: Record<string, unknown> | null }> = [];

    for (const ref of refs) {
      if (ref.type === 'USER') {
        const user = await this.prisma.user.findFirst({
          where: { id: ref.id, schoolId: ticket.schoolId },
          select: { id: true, email: true, fullName: true, phone: true, status: true },
        });
        records.push({
          type: ref.type,
          id: ref.id,
          data: user
            ? {
                id: user.id,
                email: maskEmail(user.email),
                fullName: maskName(user.fullName),
                phone: maskPhone(user.phone),
                status: user.status,
              }
            : null,
        });
      } else if (ref.type === 'ASSESSMENT') {
        const row = await this.prisma.assessment.findFirst({
          where: { id: ref.id, schoolId: ticket.schoolId },
          select: { id: true, title: true, status: true, isRequiredForProgression: true },
        });
        records.push({ type: ref.type, id: ref.id, data: row });
      } else if (ref.type === 'ATTEMPT') {
        const row = await this.prisma.attempt.findFirst({
          where: { id: ref.id, schoolId: ticket.schoolId },
          select: { id: true, assessmentId: true, status: true, submittedAt: true, finalizedAt: true },
        });
        records.push({ type: ref.type, id: ref.id, data: row });
      } else if (ref.type === 'SUBMISSION') {
        const row = await this.prisma.submission.findFirst({
          where: { id: ref.id, schoolId: ticket.schoolId },
          select: { id: true, assignmentId: true, status: true, scanStatus: true, submittedAt: true },
        });
        records.push({ type: ref.type, id: ref.id, data: row });
      } else if (ref.type === 'RESOURCE') {
        const row = await this.prisma.resource.findFirst({
          where: { id: ref.id, schoolId: ticket.schoolId },
          select: { id: true, title: true, resourceType: true, status: true, scanStatus: true },
        });
        records.push({ type: ref.type, id: ref.id, data: row });
      } else if (ref.type === 'ENROLMENT') {
        const row = await this.prisma.enrolment.findFirst({
          where: { id: ref.id, schoolId: ticket.schoolId },
          select: { id: true, sectionId: true, status: true, enrolledAt: true },
        });
        records.push({ type: ref.type, id: ref.id, data: row });
      } else {
        const row = await this.prisma.dataRequest.findFirst({
          where: { id: ref.id, schoolId: ticket.schoolId },
          select: { id: true, type: true, status: true, createdAt: true },
        });
        records.push({ type: ref.type, id: ref.id, data: row });
      }
    }

    await writeAuditEvent(this.prisma, {
      schoolId: ticket.schoolId,
      actorId: actor.userId,
      actorRole: RoleCode.SUPPORT,
      action: 'SUPPORT_TICKET_RECORDS_READ',
      entityType: 'SupportTicket',
      entityId: ticket.id,
      metadata: {
        linkedRecordCount: records.length,
        masked: true,
        readOnly: true,
      },
      ...meta,
    });

    return {
      ticketId: ticket.id,
      schoolId: ticket.schoolId,
      accessGrantedUntil: ticket.accessGrantedUntil,
      readOnly: true,
      masked: true,
      records,
    };
  }
}
