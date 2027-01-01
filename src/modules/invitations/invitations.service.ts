import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  ConsentMethod,
  EmploymentStatus,
  EnrolmentApprovalStatus,
  EnrolmentStatus,
  GuardianLinkStatus,
  InvitationStatus,
  RoleCode,
  SelectionStatus,
  UserStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import { hashPassword } from '../../shared/auth/password.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../shared/auth/tokens.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import type { AuthMessageSender } from '../../shared/notifications/auth-message-sender.js';
import {
  hasRole,
  isSchoolAdminFor,
  isSuperAdmin,
  primaryRoleCode,
} from '../../shared/rbac/policies.js';

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_INVITE_TTL_HOURS = 72;

export interface RequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface InviteFacultyInput {
  schoolId?: string;
  email: string;
  fullName: string;
  phone?: string;
  employeeId?: string;
  departmentId?: string;
  designation?: string;
  qualification?: string;
  specialization?: string;
  experienceYears?: number;
  preferredCourseIds?: string[];
  subjectIds?: string[];
  academicYearId?: string;
  campusId?: string;
  employmentStatus?: EmploymentStatus;
  expiresInHours?: number;
}

export interface InviteStudentInput {
  schoolId?: string;
  email: string;
  fullName: string;
  phone?: string;
  registrationId?: string;
  academicYearId: string;
  sectionId: string;
  courseId?: string;
  boardId?: string;
  classId?: string;
  streamId?: string;
  subjectIds: string[];
  expiresInHours?: number;
}

export interface InviteParentInput {
  schoolId?: string;
  studentUserId: string;
  email: string;
  fullName: string;
  phone?: string;
  relationship: string;
  expiresInHours?: number;
}

export interface AcceptInvitationInput {
  token: string;
  password: string;
  fullName?: string;
  phone?: string;
  acceptTerms?: boolean;
  designation?: string;
  qualification?: string;
  specialization?: string;
  experienceYears?: number;
  registrationId?: string;
  relationship?: string;
}

function sanitizeInvitation(inv: {
  id: string;
  schoolId: string;
  inviterId: string;
  recipientEmail: string;
  recipientName: string;
  recipientPhone: string | null;
  roleCode: RoleCode;
  status: InvitationStatus;
  academicYearId: string | null;
  departmentId: string | null;
  courseId: string | null;
  boardId: string | null;
  classId: string | null;
  sectionId: string | null;
  streamId: string | null;
  campusId: string | null;
  studentUserId: string | null;
  relationship: string | null;
  subjectIds: string[];
  expiresAt: Date;
  sentAt: Date | null;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  rejectedAt: Date | null;
  revokeReason: string | null;
  rejectReason: string | null;
  resendCount: number;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: inv.id,
    schoolId: inv.schoolId,
    inviterId: inv.inviterId,
    recipientEmail: inv.recipientEmail,
    recipientName: inv.recipientName,
    recipientPhone: inv.recipientPhone,
    roleCode: inv.roleCode,
    status: inv.status,
    academicYearId: inv.academicYearId,
    departmentId: inv.departmentId,
    courseId: inv.courseId,
    boardId: inv.boardId,
    classId: inv.classId,
    sectionId: inv.sectionId,
    streamId: inv.streamId,
    campusId: inv.campusId,
    studentUserId: inv.studentUserId,
    relationship: inv.relationship,
    subjectIds: inv.subjectIds,
    expiresAt: inv.expiresAt,
    sentAt: inv.sentAt,
    acceptedAt: inv.acceptedAt,
    revokedAt: inv.revokedAt,
    rejectedAt: inv.rejectedAt,
    revokeReason: inv.revokeReason,
    rejectReason: inv.rejectReason,
    resendCount: inv.resendCount,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  };
}

function resolveSchoolScope(auth: AuthContext, requestedSchoolId?: string): string {
  if (isSuperAdmin(auth)) {
    const sid = requestedSchoolId ?? auth.schoolId;
    if (!sid) {
      throw new BadRequestError('schoolId is required for platform super admin invitations');
    }
    return sid;
  }
  if (!auth.schoolId) {
    throw new ForbiddenError('School scope is required');
  }
  if (requestedSchoolId && requestedSchoolId !== auth.schoolId) {
    throw new ForbiddenError('Cross-school invitation attempts are forbidden', {
      code: 'CROSS_TENANT_FORBIDDEN',
    });
  }
  return auth.schoolId;
}

export class InvitationsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly _env: Env,
    private readonly messageSender: AuthMessageSender,
  ) {}

  async inviteFaculty(auth: AuthContext, input: InviteFacultyInput, meta: RequestMeta) {
    const schoolId = resolveSchoolScope(auth, input.schoolId);
    if (!isSuperAdmin(auth) && !isSchoolAdminFor(auth, schoolId)) {
      throw new ForbiddenError('Only school administrators can invite faculty');
    }

    const email = input.email.trim().toLowerCase();
    const existingActive = await this.prisma.invitation.findFirst({
      where: {
        schoolId,
        recipientEmail: email,
        roleCode: RoleCode.TEACHER,
        status: { in: [InvitationStatus.PENDING, InvitationStatus.SENT] },
      },
    });
    if (existingActive) {
      throw new ConflictError('An active faculty invitation already exists for this email', {
        code: 'DUPLICATE_INVITATION',
      });
    }

    const ttlHours = input.expiresInHours ?? DEFAULT_INVITE_TTL_HOURS;
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * HOUR_MS);

    const invitation = await this.prisma.$transaction(async (tx) => {
      const created = await tx.invitation.create({
        data: {
          schoolId,
          inviterId: auth.userId,
          recipientEmail: email,
          recipientName: input.fullName.trim(),
          recipientPhone: input.phone?.trim() ?? null,
          roleCode: RoleCode.TEACHER,
          tokenHash,
          status: InvitationStatus.SENT,
          academicYearId: input.academicYearId ?? null,
          departmentId: input.departmentId ?? null,
          campusId: input.campusId ?? null,
          subjectIds: input.subjectIds ?? [],
          metadataJson: {
            employeeId: input.employeeId ?? null,
            designation: input.designation ?? null,
            qualification: input.qualification ?? null,
            specialization: input.specialization ?? null,
            experienceYears: input.experienceYears ?? null,
            preferredCourseIds: input.preferredCourseIds ?? [],
            employmentStatus: input.employmentStatus ?? EmploymentStatus.FULL_TIME,
          },
          expiresAt,
          sentAt: now,
        },
      });

      await tx.invitationEvent.create({
        data: {
          schoolId,
          invitationId: created.id,
          actorId: auth.userId,
          eventType: 'INVITATION_SENT',
          fromStatus: null,
          toStatus: InvitationStatus.SENT,
          note: 'Faculty invitation created and dispatched by administrator.',
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'FACULTY_INVITATION_CREATED',
        entityType: 'Invitation',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { recipientEmail: email, roleCode: RoleCode.TEACHER, status: InvitationStatus.SENT },
      });

      return created;
    });

    await this.messageSender.send({
      to: email,
      purpose: 'INVITE',
      token: rawToken,
      expiresAt,
    });

    return { invitation: sanitizeInvitation(invitation) };
  }

  async inviteStudent(auth: AuthContext, input: InviteStudentInput, meta: RequestMeta) {
    const schoolId = resolveSchoolScope(auth, input.schoolId);
    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, schoolId);
    const isTeacher = auth.roles.some(
      (r) =>
        r.code === RoleCode.TEACHER &&
        r.schoolId === schoolId &&
        (!r.expiresAt || r.expiresAt > new Date()),
    );

    if (!isAdmin && !isTeacher) {
      throw new ForbiddenError('Only school administrators or allocated teachers can invite students');
    }

    // Verify section belongs to this tenant (prevents cross-college invitations)
    const section = await this.prisma.section.findFirst({
      where: { id: input.sectionId, schoolId },
      select: { id: true, academicYearId: true, boardId: true, classId: true, streamId: true },
    });
    if (!section) {
      throw new ForbiddenError('Section does not belong to your school', {
        code: 'CROSS_TENANT_FORBIDDEN',
      });
    }

    if (input.subjectIds.length === 0) {
      throw new BadRequestError('At least one subjectId is required for student invitation');
    }

    // Teachers may ONLY invite students into their own ACTIVE allocations (section + subjects)
    if (!isAdmin) {
      const allocations = await this.prisma.teacherAllocation.findMany({
        where: {
          schoolId,
          teacherUserId: auth.userId,
          sectionId: input.sectionId,
          academicYearId: input.academicYearId,
          status: AllocationStatus.ACTIVE,
          subjectId: { in: input.subjectIds },
        },
        select: { subjectId: true, courseId: true },
      });

      const allowedSubjects = new Set(allocations.map((a) => a.subjectId));
      const unauthorizedSubjects = input.subjectIds.filter((sid) => !allowedSubjects.has(sid));
      if (unauthorizedSubjects.length > 0) {
        throw new ForbiddenError(
          'You are not actively allocated to one or more requested subjects in this section',
          { code: 'UNAUTHORIZED_ALLOCATION' },
        );
      }
    }

    const email = input.email.trim().toLowerCase();
    const existingActive = await this.prisma.invitation.findFirst({
      where: {
        schoolId,
        recipientEmail: email,
        roleCode: RoleCode.STUDENT,
        sectionId: input.sectionId,
        courseId: input.courseId ?? null,
        status: { in: [InvitationStatus.PENDING, InvitationStatus.SENT] },
      },
    });
    if (existingActive) {
      throw new ConflictError(
        'An active student invitation already exists for this email and allocation',
        { code: 'DUPLICATE_INVITATION' },
      );
    }

    const ttlHours = input.expiresInHours ?? DEFAULT_INVITE_TTL_HOURS;
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * HOUR_MS);

    const invitation = await this.prisma.$transaction(async (tx) => {
      const created = await tx.invitation.create({
        data: {
          schoolId,
          inviterId: auth.userId,
          recipientEmail: email,
          recipientName: input.fullName.trim(),
          recipientPhone: input.phone?.trim() ?? null,
          roleCode: RoleCode.STUDENT,
          tokenHash,
          status: InvitationStatus.SENT,
          academicYearId: input.academicYearId,
          courseId: input.courseId ?? null,
          boardId: input.boardId ?? section.boardId,
          classId: input.classId ?? section.classId,
          sectionId: input.sectionId,
          streamId: input.streamId ?? section.streamId,
          subjectIds: input.subjectIds,
          metadataJson: {
            registrationId: input.registrationId ?? null,
            invitedByFacultyId: auth.userId,
          },
          expiresAt,
          sentAt: now,
        },
      });

      await tx.invitationEvent.create({
        data: {
          schoolId,
          invitationId: created.id,
          actorId: auth.userId,
          eventType: 'INVITATION_SENT',
          fromStatus: null,
          toStatus: InvitationStatus.SENT,
          note: 'Student invitation created and dispatched.',
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'STUDENT_INVITATION_CREATED',
        entityType: 'Invitation',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: {
          recipientEmail: email,
          roleCode: RoleCode.STUDENT,
          sectionId: input.sectionId,
          subjectIds: input.subjectIds,
        },
      });

      return created;
    });

    await this.messageSender.send({
      to: email,
      purpose: 'INVITE',
      token: rawToken,
      expiresAt,
    });

    return { invitation: sanitizeInvitation(invitation) };
  }

  async inviteParent(auth: AuthContext, input: InviteParentInput, meta: RequestMeta) {
    const schoolId = resolveSchoolScope(auth, input.schoolId);
    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, schoolId);
    const isTeacher = hasRole(auth, RoleCode.TEACHER);

    if (!isAdmin && !isTeacher) {
      throw new ForbiddenError(
        'Only authorized faculty or school administrators can invite parents/guardians',
      );
    }

    const student = await this.prisma.user.findFirst({
      where: {
        id: input.studentUserId,
        schoolId,
        status: { in: [UserStatus.ACTIVE, UserStatus.INVITED] },
      },
      select: { id: true, fullName: true, email: true },
    });
    if (!student) {
      throw new NotFoundError('Student not found in your school');
    }

    const activeEnrolment = await this.prisma.enrolment.findFirst({
      where: {
        schoolId,
        studentUserId: student.id,
        status: EnrolmentStatus.ACTIVE,
      },
      select: { id: true, sectionId: true, academicYearId: true, courseId: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!isAdmin) {
      if (!activeEnrolment) {
        throw new ForbiddenError('Student is not actively enrolled in your classes', {
          code: 'UNAUTHORIZED_STUDENT',
        });
      }
      const allocation = await this.prisma.teacherAllocation.findFirst({
        where: {
          schoolId,
          teacherUserId: auth.userId,
          sectionId: activeEnrolment.sectionId,
          academicYearId: activeEnrolment.academicYearId,
          status: AllocationStatus.ACTIVE,
        },
        select: { id: true },
      });
      if (!allocation) {
        throw new ForbiddenError(
          'You are not authorized to invite parents for a student outside your assigned classes',
          { code: 'UNAUTHORIZED_ALLOCATION' },
        );
      }
    }

    const email = input.email.trim().toLowerCase();
    const existingActive = await this.prisma.invitation.findFirst({
      where: {
        schoolId,
        recipientEmail: email,
        roleCode: RoleCode.PARENT,
        studentUserId: student.id,
        status: { in: [InvitationStatus.PENDING, InvitationStatus.SENT] },
      },
    });
    if (existingActive) {
      throw new ConflictError(
        'An active parent invitation already exists for this email and student',
        { code: 'DUPLICATE_INVITATION' },
      );
    }

    const ttlHours = input.expiresInHours ?? DEFAULT_INVITE_TTL_HOURS;
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * HOUR_MS);
    const relationship = input.relationship.trim();

    const invitation = await this.prisma.$transaction(async (tx) => {
      const created = await tx.invitation.create({
        data: {
          schoolId,
          inviterId: auth.userId,
          recipientEmail: email,
          recipientName: input.fullName.trim(),
          recipientPhone: input.phone?.trim() ?? null,
          roleCode: RoleCode.PARENT,
          tokenHash,
          status: InvitationStatus.SENT,
          academicYearId: activeEnrolment?.academicYearId ?? null,
          sectionId: activeEnrolment?.sectionId ?? null,
          courseId: activeEnrolment?.courseId ?? null,
          studentUserId: student.id,
          relationship,
          subjectIds: [],
          metadataJson: {
            studentName: student.fullName,
            relationship,
            invitedByFacultyId: auth.userId,
          },
          expiresAt,
          sentAt: now,
        },
      });

      await tx.invitationEvent.create({
        data: {
          schoolId,
          invitationId: created.id,
          actorId: auth.userId,
          eventType: 'INVITATION_SENT',
          fromStatus: null,
          toStatus: InvitationStatus.SENT,
          note: `Parent/guardian invitation created for student ${student.fullName}.`,
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'PARENT_INVITATION_CREATED',
        entityType: 'Invitation',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: {
          recipientEmail: email,
          roleCode: RoleCode.PARENT,
          studentUserId: student.id,
          relationship,
        },
      });

      return created;
    });

    await this.messageSender.send({
      to: email,
      purpose: 'INVITE',
      token: rawToken,
      expiresAt,
    });

    return { invitation: sanitizeInvitation(invitation) };
  }

  async listFacultyStudents(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveSchoolScope(auth, requestedSchoolId);
    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, schoolId);
    const isTeacher = hasRole(auth, RoleCode.TEACHER);
    if (!isAdmin && !isTeacher) {
      throw new ForbiddenError('Not authorized to list students');
    }

    let sectionIds: string[] | undefined;
    if (!isAdmin) {
      const allocations = await this.prisma.teacherAllocation.findMany({
        where: {
          schoolId,
          teacherUserId: auth.userId,
          status: AllocationStatus.ACTIVE,
        },
        select: { sectionId: true },
      });
      sectionIds = [...new Set(allocations.map((a) => a.sectionId))];
      if (sectionIds.length === 0) {
        return { items: [] };
      }
    }

    const enrolments = await this.prisma.enrolment.findMany({
      where: {
        schoolId,
        status: EnrolmentStatus.ACTIVE,
        ...(sectionIds ? { sectionId: { in: sectionIds } } : {}),
      },
      include: {
        student: { select: { id: true, fullName: true, email: true, status: true } },
        section: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, label: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const seen = new Set<string>();
    const items = [];
    for (const en of enrolments) {
      if (seen.has(en.student.id)) continue;
      seen.add(en.student.id);
      items.push({
        studentUserId: en.student.id,
        fullName: en.student.fullName,
        email: en.student.email,
        status: en.student.status,
        section: en.section,
        academicYear: en.academicYear,
      });
    }

    return { items };
  }

  async listParentLinks(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveSchoolScope(auth, requestedSchoolId);
    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, schoolId);
    const isTeacher = hasRole(auth, RoleCode.TEACHER);
    if (!isAdmin && !isTeacher) {
      throw new ForbiddenError('Not authorized to view parent-student links');
    }

    let allowedStudentIds: string[] | undefined;
    if (!isAdmin) {
      const students = await this.listFacultyStudents(auth, schoolId);
      allowedStudentIds = students.items.map((s) => s.studentUserId);
      if (allowedStudentIds.length === 0) {
        return { items: [] };
      }
    }

    const links = await this.prisma.guardianLink.findMany({
      where: {
        schoolId,
        ...(allowedStudentIds ? { studentUserId: { in: allowedStudentIds } } : {}),
      },
      include: {
        guardian: { select: { id: true, fullName: true, email: true, status: true } },
        student: { select: { id: true, fullName: true, email: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return { items: links };
  }

  async listFacultyOptions(auth: AuthContext) {
    if (!auth.schoolId) {
      throw new ForbiddenError('School scope is required');
    }
    const allocations = await this.prisma.teacherAllocation.findMany({
      where: {
        schoolId: auth.schoolId,
        teacherUserId: auth.userId,
        status: AllocationStatus.ACTIVE,
      },
      include: {
        academicYear: { select: { id: true, label: true } },
        section: {
          select: {
            id: true,
            code: true,
            name: true,
            boardId: true,
            classId: true,
            streamId: true,
            board: { select: { id: true, code: true, name: true } },
            class: { select: { id: true, level: true, name: true } },
            stream: { select: { id: true, name: true } },
          },
        },
        subject: { select: { id: true, code: true, name: true } },
        course: { select: { id: true, code: true, name: true } },
      },
    });
    return { items: allocations };
  }

  async listInvitations(
    auth: AuthContext,
    filters: {
      status?: InvitationStatus;
      roleCode?: RoleCode;
      sectionId?: string;
      subjectId?: string;
      search?: string;
      schoolId?: string;
    },
  ) {
    const schoolId = resolveSchoolScope(auth, filters.schoolId);
    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, schoolId);

    if (!isAdmin) {
      throw new ForbiddenError('Only school administrators can view and manage invitations');
    }

    const items = await this.prisma.invitation.findMany({
      where: {
        schoolId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.roleCode ? { roleCode: filters.roleCode } : {}),
        ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
        ...(filters.subjectId ? { subjectIds: { has: filters.subjectId } } : {}),
        ...(filters.search
          ? {
              OR: [
                { recipientEmail: { contains: filters.search, mode: 'insensitive' } },
                { recipientName: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        student: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return {
      items: items.map((inv) => ({
        ...sanitizeInvitation(inv),
        studentName: inv.student?.fullName ?? null,
      })),
    };
  }

  async resendInvitation(auth: AuthContext, invitationId: string, meta: RequestMeta) {
    const inv = await this.prisma.invitation.findUnique({ where: { id: invitationId } });
    if (!inv) throw new NotFoundError('Invitation not found');

    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, inv.schoolId);
    if (!isAdmin) {
      throw new ForbiddenError('Only school administrators can resend invitations');
    }

    if (
      inv.status === InvitationStatus.ACCEPTED ||
      inv.status === InvitationStatus.REVOKED ||
      inv.status === InvitationStatus.REJECTED
    ) {
      throw new BadRequestError(`Cannot resend an invitation in ${inv.status} state`);
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + DEFAULT_INVITE_TTL_HOURS * HOUR_MS);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.invitation.update({
        where: { id: inv.id },
        data: {
          tokenHash,
          status: InvitationStatus.SENT,
          expiresAt,
          sentAt: now,
          resendCount: { increment: 1 },
        },
      });

      await tx.invitationEvent.create({
        data: {
          schoolId: inv.schoolId,
          invitationId: inv.id,
          actorId: auth.userId,
          eventType: 'INVITATION_RESENT',
          fromStatus: inv.status,
          toStatus: InvitationStatus.SENT,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: inv.schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'INVITATION_RESENT',
        entityType: 'Invitation',
        entityId: inv.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });

      return saved;
    });

    await this.messageSender.send({
      to: inv.recipientEmail,
      purpose: 'INVITE',
      token: rawToken,
      expiresAt,
    });

    return { invitation: sanitizeInvitation(updated) };
  }

  async revokeInvitation(
    auth: AuthContext,
    invitationId: string,
    reason: string | undefined,
    meta: RequestMeta,
  ) {
    const inv = await this.prisma.invitation.findUnique({ where: { id: invitationId } });
    if (!inv) throw new NotFoundError('Invitation not found');

    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, inv.schoolId);
    const isOwningTeacher =
      inv.roleCode === RoleCode.STUDENT &&
      inv.inviterId === auth.userId &&
      auth.roles.some(
        (r) =>
          r.code === RoleCode.TEACHER &&
          r.schoolId === inv.schoolId &&
          (!r.expiresAt || r.expiresAt > new Date()),
      );
    if (!isAdmin && !isOwningTeacher) {
      throw new ForbiddenError('Only school administrators or the inviting teacher can revoke this invitation');
    }

    if (inv.status === InvitationStatus.ACCEPTED || inv.status === InvitationStatus.REVOKED) {
      throw new BadRequestError(`Invitation is already ${inv.status}`);
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.invitation.update({
        where: { id: inv.id },
        data: {
          status: InvitationStatus.REVOKED,
          revokedAt: now,
          revokeReason: reason ?? 'Revoked by authorized user',
        },
      });

      await tx.invitationEvent.create({
        data: {
          schoolId: inv.schoolId,
          invitationId: inv.id,
          actorId: auth.userId,
          eventType: 'INVITATION_REVOKED',
          fromStatus: inv.status,
          toStatus: InvitationStatus.REVOKED,
          note: reason ?? null,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: inv.schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'INVITATION_REVOKED',
        entityType: 'Invitation',
        entityId: inv.id,
        reason: reason ?? null,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });

      return saved;
    });

    return { invitation: sanitizeInvitation(updated) };
  }

  async cancelInvitation(
    auth: AuthContext,
    invitationId: string,
    reason: string | undefined,
    meta: RequestMeta,
  ) {
    const inv = await this.prisma.invitation.findUnique({ where: { id: invitationId } });
    if (!inv) throw new NotFoundError('Invitation not found');

    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, inv.schoolId);
    if (!isAdmin) {
      throw new ForbiddenError('Only school administrators can cancel invitations');
    }

    if (
      inv.status === InvitationStatus.ACCEPTED ||
      inv.status === InvitationStatus.REVOKED ||
      inv.status === InvitationStatus.CANCELLED
    ) {
      throw new BadRequestError(`Invitation is already ${inv.status}`);
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.invitation.update({
        where: { id: inv.id },
        data: {
          status: InvitationStatus.CANCELLED,
          revokedAt: now,
          revokeReason: reason ?? 'Cancelled by authorized user',
        },
      });

      await tx.invitationEvent.create({
        data: {
          schoolId: inv.schoolId,
          invitationId: inv.id,
          actorId: auth.userId,
          eventType: 'INVITATION_CANCELLED',
          fromStatus: inv.status,
          toStatus: InvitationStatus.CANCELLED,
          note: reason ?? null,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: inv.schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'INVITATION_CANCELLED',
        entityType: 'Invitation',
        entityId: inv.id,
        reason: reason ?? null,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });

      return saved;
    });

    return { invitation: sanitizeInvitation(updated) };
  }

  async verifyToken(rawToken: string) {
    const tokenHash = hashOpaqueToken(rawToken);
    const inv = await this.prisma.invitation.findUnique({
      where: { tokenHash },
      include: {
        school: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true } },
        department: { select: { id: true, name: true, code: true } },
        inviter: { select: { fullName: true } },
        student: { select: { id: true, fullName: true } },
      },
    });
    if (!inv) {
      throw new NotFoundError('Invalid invitation token');
    }
    if (inv.status !== InvitationStatus.SENT && inv.status !== InvitationStatus.PENDING) {
      throw new BadRequestError(`Invitation is ${inv.status.toLowerCase()} and cannot be used`, {
        code: `INVITATION_${inv.status}`,
      });
    }
    if (inv.expiresAt <= new Date()) {
      await this.prisma.invitation.update({
        where: { id: inv.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new BadRequestError('Invitation link has expired', { code: 'INVITATION_EXPIRED' });
    }

    const section = inv.sectionId
      ? await this.prisma.section.findUnique({
          where: { id: inv.sectionId },
          select: {
            id: true,
            code: true,
            name: true,
            board: { select: { id: true, code: true, name: true } },
            class: { select: { id: true, level: true, name: true } },
          },
        })
      : null;

    const subjects =
      inv.subjectIds.length > 0
        ? await this.prisma.subject.findMany({
            where: { id: { in: inv.subjectIds } },
            select: { id: true, code: true, name: true },
          })
        : [];

    return {
      invitation: {
        id: inv.id,
        recipientEmail: inv.recipientEmail,
        recipientName: inv.recipientName,
        roleCode: inv.roleCode,
        expiresAt: inv.expiresAt,
        school: inv.school,
        course: inv.course,
        department: inv.department,
        inviterName: inv.inviter.fullName,
        section,
        subjects,
        student: inv.student,
        relationship: inv.relationship,
        sectionId: inv.sectionId,
        subjectIds: inv.subjectIds,
      },
    };
  }

  async acceptInvitation(input: AcceptInvitationInput, meta: RequestMeta) {
    const tokenHash = hashOpaqueToken(input.token);
    const now = new Date();
    const passwordHash = await hashPassword(input.password);

    const result = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.invitation.findUnique({ where: { tokenHash } });
      if (!inv) {
        throw new NotFoundError('Invalid invitation token');
      }
      if (inv.status !== InvitationStatus.SENT && inv.status !== InvitationStatus.PENDING) {
        throw new BadRequestError(`Invitation is ${inv.status.toLowerCase()} and cannot be reused`, {
          code: `INVITATION_${inv.status}`,
        });
      }
      if (inv.expiresAt <= now) {
        await tx.invitation.update({
          where: { id: inv.id },
          data: { status: InvitationStatus.EXPIRED },
        });
        await tx.invitationEvent.create({
          data: {
            schoolId: inv.schoolId,
            invitationId: inv.id,
            eventType: 'INVITATION_EXPIRED',
            fromStatus: inv.status,
            toStatus: InvitationStatus.EXPIRED,
          },
        });
        throw new BadRequestError('Invitation link has expired', { code: 'INVITATION_EXPIRED' });
      }

      if (inv.roleCode === RoleCode.TEACHER && !input.acceptTerms) {
        throw new BadRequestError('Institutional terms must be accepted to activate a faculty account');
      }

      // Atomic single-use claim prevents race conditions where two concurrent requests accept the same token
      const claimed = await tx.invitation.updateMany({
        where: {
          id: inv.id,
          status: { in: [InvitationStatus.SENT, InvitationStatus.PENDING] },
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: now,
        },
      });
      if (claimed.count !== 1) {
        throw new BadRequestError('Invitation has already been used or is no longer active', {
          code: 'INVITATION_ALREADY_USED',
        });
      }

      const role = await tx.role.findUnique({ where: { code: inv.roleCode } });
      if (!role) throw new NotFoundError(`Role ${inv.roleCode} not found`);

      const existingUser = await tx.user.findUnique({ where: { email: inv.recipientEmail } });
      if (existingUser && existingUser.schoolId && existingUser.schoolId !== inv.schoolId) {
        throw new ForbiddenError('Email belongs to a different institution', {
          code: 'CROSS_TENANT_FORBIDDEN',
        });
      }

      const user = existingUser
        ? await tx.user.update({
            where: { id: existingUser.id },
            data: {
              fullName: input.fullName?.trim() || existingUser.fullName,
              phone: input.phone?.trim() ?? existingUser.phone,
              schoolId: existingUser.schoolId ?? inv.schoolId,
              campusId: existingUser.campusId ?? inv.campusId,
              passwordHash,
              status: UserStatus.ACTIVE,
              emailVerifiedAt: now,
            },
          })
        : await tx.user.create({
            data: {
              email: inv.recipientEmail,
              fullName: input.fullName?.trim() || inv.recipientName,
              phone: input.phone?.trim() ?? inv.recipientPhone,
              schoolId: inv.schoolId,
              campusId: inv.campusId,
              passwordHash,
              status: UserStatus.ACTIVE,
              emailVerifiedAt: now,
            },
          });

      const existingRole = await tx.userRole.findFirst({
        where: { userId: user.id, roleId: role.id, schoolId: inv.schoolId },
      });
      if (!existingRole) {
        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId: role.id,
            schoolId: inv.schoolId,
            campusId: inv.campusId,
            reason: `Activated via invitation ${inv.id}`,
          },
        });
      }

      const metaJson = (inv.metadataJson ?? {}) as Record<string, unknown>;

      if (inv.roleCode === RoleCode.TEACHER) {
        await tx.facultyProfile.upsert({
          where: { userId: user.id },
          update: {
            departmentId: inv.departmentId,
            campusId: inv.campusId,
            designation: input.designation ?? (metaJson['designation'] as string | null) ?? null,
            qualification: input.qualification ?? (metaJson['qualification'] as string | null) ?? null,
            specialization: input.specialization ?? (metaJson['specialization'] as string | null) ?? null,
            experienceYears: input.experienceYears ?? (metaJson['experienceYears'] as number | null) ?? null,
            termsAcceptedAt: now,
            profileCompletedAt: now,
          },
          create: {
            schoolId: inv.schoolId,
            userId: user.id,
            campusId: inv.campusId,
            departmentId: inv.departmentId,
            employeeId: (metaJson['employeeId'] as string | null) ?? null,
            designation: input.designation ?? (metaJson['designation'] as string | null) ?? null,
            qualification: input.qualification ?? (metaJson['qualification'] as string | null) ?? null,
            specialization: input.specialization ?? (metaJson['specialization'] as string | null) ?? null,
            experienceYears: input.experienceYears ?? (metaJson['experienceYears'] as number | null) ?? null,
            employmentStatus:
              (metaJson['employmentStatus'] as EmploymentStatus | undefined) ??
              EmploymentStatus.FULL_TIME,
            preferredCourseIds: (metaJson['preferredCourseIds'] as string[] | undefined) ?? [],
            termsAcceptedAt: now,
            profileCompletedAt: now,
          },
        });
      }

      if (inv.roleCode === RoleCode.STUDENT) {
        await tx.studentProfile.upsert({
          where: { userId: user.id },
          update: {
            registrationId:
              input.registrationId ?? (metaJson['registrationId'] as string | null) ?? null,
            invitedByFacultyId: inv.inviterId,
            profileCompletedAt: now,
          },
          create: {
            schoolId: inv.schoolId,
            userId: user.id,
            registrationId:
              input.registrationId ?? (metaJson['registrationId'] as string | null) ?? null,
            invitedByFacultyId: inv.inviterId,
            profileCompletedAt: now,
          },
        });

        if (inv.academicYearId && inv.sectionId) {
          const existingEnrolment = await tx.enrolment.findFirst({
            where: {
              schoolId: inv.schoolId,
              academicYearId: inv.academicYearId,
              studentUserId: user.id,
              status: EnrolmentStatus.ACTIVE,
            },
          });

          const enrolment =
            existingEnrolment ??
            (await tx.enrolment.create({
              data: {
                schoolId: inv.schoolId,
                academicYearId: inv.academicYearId,
                sectionId: inv.sectionId,
                studentUserId: user.id,
                courseId: inv.courseId,
                invitedByFacultyId: inv.inviterId,
                status: EnrolmentStatus.ACTIVE,
                approvalStatus: EnrolmentApprovalStatus.APPROVED,
              },
            }));

          for (const subjectId of inv.subjectIds) {
            await tx.studentSubjectSelection.upsert({
              where: {
                enrolmentId_subjectId: {
                  enrolmentId: enrolment.id,
                  subjectId,
                },
              },
              update: { status: SelectionStatus.ACTIVE },
              create: {
                schoolId: inv.schoolId,
                enrolmentId: enrolment.id,
                subjectId,
                status: SelectionStatus.ACTIVE,
              },
            });
          }
        }
      }

      if (inv.roleCode === RoleCode.PARENT && inv.studentUserId) {
        const relationship = input.relationship?.trim() || inv.relationship || 'Guardian';
        const link = await tx.guardianLink.upsert({
          where: {
            guardianUserId_studentUserId: {
              guardianUserId: user.id,
              studentUserId: inv.studentUserId,
            },
          },
          update: {
            schoolId: inv.schoolId,
            relationship,
            status: GuardianLinkStatus.APPROVED,
            approvedById: inv.inviterId,
            approvedAt: now,
            revokedAt: null,
          },
          create: {
            schoolId: inv.schoolId,
            guardianUserId: user.id,
            studentUserId: inv.studentUserId,
            relationship,
            status: GuardianLinkStatus.APPROVED,
            approvedById: inv.inviterId,
            approvedAt: now,
          },
        });

        const existingConsent = await tx.consentRecord.findFirst({
          where: {
            schoolId: inv.schoolId,
            guardianLinkId: link.id,
            purpose: 'GUARDIAN_ACADEMIC_ACCESS',
            granted: true,
            revokedAt: null,
          },
        });
        if (!existingConsent) {
          await tx.consentRecord.create({
            data: {
              schoolId: inv.schoolId,
              guardianLinkId: link.id,
              purpose: 'GUARDIAN_ACADEMIC_ACCESS',
              policyVersion: 'v1',
              granted: true,
              method: ConsentMethod.VERIFIED_EMAIL,
              evidenceRef: `invitation:${inv.id}`,
              grantedAt: now,
              capturedById: inv.inviterId,
            },
          });
        }

        await writeAuditEvent(tx, {
          schoolId: inv.schoolId,
          actorId: user.id,
          actorRole: RoleCode.PARENT,
          action: 'GUARDIAN_LINK_ESTABLISHED',
          entityType: 'GuardianLink',
          entityId: link.id,
          requestId: meta.requestId ?? null,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          metadata: {
            studentUserId: inv.studentUserId,
            relationship,
            invitationId: inv.id,
          },
        });
      }

      const acceptedInv = await tx.invitation.update({
        where: { id: inv.id },
        data: {
          acceptedByUserId: user.id,
        },
      });

      await tx.invitationEvent.create({
        data: {
          schoolId: inv.schoolId,
          invitationId: inv.id,
          actorId: user.id,
          eventType: 'INVITATION_ACCEPTED',
          fromStatus: inv.status,
          toStatus: InvitationStatus.ACCEPTED,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: inv.schoolId,
        actorId: user.id,
        actorRole: inv.roleCode,
        action: 'INVITATION_ACCEPTED',
        entityType: 'Invitation',
        entityId: inv.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });

      return { userId: user.id, email: user.email, roleCode: inv.roleCode, invitation: acceptedInv };
    });

    return {
      userId: result.userId,
      email: result.email,
      roleCode: result.roleCode,
      invitation: sanitizeInvitation(result.invitation),
    };
  }

  async rejectInvitation(rawToken: string, reason: string | undefined, meta: RequestMeta) {
    const tokenHash = hashOpaqueToken(rawToken);
    const inv = await this.prisma.invitation.findUnique({ where: { tokenHash } });
    if (!inv) throw new NotFoundError('Invalid invitation token');
    if (inv.status !== InvitationStatus.SENT && inv.status !== InvitationStatus.PENDING) {
      throw new BadRequestError(`Invitation is already ${inv.status.toLowerCase()}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.invitation.update({
        where: { id: inv.id },
        data: {
          status: InvitationStatus.REJECTED,
          rejectedAt: new Date(),
          rejectReason: reason ?? 'Rejected by recipient',
        },
      });

      await tx.invitationEvent.create({
        data: {
          schoolId: inv.schoolId,
          invitationId: inv.id,
          eventType: 'INVITATION_REJECTED',
          fromStatus: inv.status,
          toStatus: InvitationStatus.REJECTED,
          note: reason ?? null,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: inv.schoolId,
        actorId: null,
        actorRole: null,
        action: 'INVITATION_REJECTED',
        entityType: 'Invitation',
        entityId: inv.id,
        reason: reason ?? null,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });

      return saved;
    });

    return { invitation: sanitizeInvitation(updated) };
  }

  async bulkInviteStudents(
    auth: AuthContext,
    inputs: InviteStudentInput[],
    meta: RequestMeta,
  ) {
    const created: Array<{ email: string; id: string }> = [];
    const failed: Array<{ email: string; error: string }> = [];

    for (const row of inputs) {
      try {
        const res = await this.inviteStudent(auth, row, meta);
        created.push({ email: res.invitation.recipientEmail, id: res.invitation.id });
      } catch (err) {
        failed.push({
          email: row.email,
          error: err instanceof Error ? err.message : 'Invitation failed',
        });
      }
    }

    return { created, failed, total: inputs.length };
  }

  async expireStaleInvitations(schoolIdFilter?: string) {
    const now = new Date();
    const stale = await this.prisma.invitation.findMany({
      where: {
        ...(schoolIdFilter ? { schoolId: schoolIdFilter } : {}),
        status: { in: [InvitationStatus.PENDING, InvitationStatus.SENT] },
        expiresAt: { lte: now },
      },
      select: { id: true, schoolId: true, status: true },
      take: 500,
    });

    for (const inv of stale) {
      await this.prisma.$transaction(async (tx) => {
        await tx.invitation.update({
          where: { id: inv.id },
          data: { status: InvitationStatus.EXPIRED },
        });
        await tx.invitationEvent.create({
          data: {
            schoolId: inv.schoolId,
            invitationId: inv.id,
            eventType: 'INVITATION_EXPIRED',
            fromStatus: inv.status,
            toStatus: InvitationStatus.EXPIRED,
            note: 'Expired automatically by sweeper.',
          },
        });
        await writeAuditEvent(tx, {
          schoolId: inv.schoolId,
          actorId: null,
          actorRole: null,
          action: 'INVITATION_EXPIRED',
          entityType: 'Invitation',
          entityId: inv.id,
        });
      });
    }

    return { expiredCount: stale.length };
  }
}
