import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  EmploymentStatus,
  EnrolmentApprovalStatus,
  EnrolmentStatus,
  InvitationStatus,
  RoleCode,
  type UserStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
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
import {
  InvitationsService,
  type InviteFacultyInput,
  type RequestMeta,
} from '../invitations/invitations.service.js';

function resolveAdminSchool(auth: AuthContext, requestedSchoolId?: string): string {
  if (isSuperAdmin(auth)) {
    const sid = requestedSchoolId ?? auth.schoolId;
    if (!sid) {
      throw new BadRequestError('schoolId is required for platform super admin');
    }
    return sid;
  }
  if (!auth.schoolId || !isSchoolAdminFor(auth, auth.schoolId)) {
    throw new ForbiddenError('Only school administrators can manage faculty and allocations');
  }
  if (requestedSchoolId && requestedSchoolId !== auth.schoolId) {
    throw new ForbiddenError('Cross-school access is forbidden', {
      code: 'CROSS_TENANT_FORBIDDEN',
    });
  }
  return auth.schoolId;
}

export class FacultyService {
  private readonly invitations: InvitationsService;

  constructor(
    private readonly prisma: PrismaClient,
    env: Env,
    messageSender: AuthMessageSender,
  ) {
    this.invitations = new InvitationsService(prisma, env, messageSender);
  }

  async listDepartments(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveAdminSchool(auth, requestedSchoolId);
    const items = await this.prisma.department.findMany({
      where: { schoolId },
      orderBy: { name: 'asc' },
    });
    return { items };
  }

  async createDepartment(
    auth: AuthContext,
    input: { schoolId?: string; code: string; name: string; description?: string },
    meta: RequestMeta,
  ) {
    const schoolId = resolveAdminSchool(auth, input.schoolId);
    const code = input.code.trim().toUpperCase();
    const existing = await this.prisma.department.findUnique({
      where: { schoolId_code: { schoolId, code } },
    });
    if (existing) {
      throw new ConflictError(`Department code ${code} already exists in this school`);
    }

    const department = await this.prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: {
          schoolId,
          code,
          name: input.name.trim(),
          description: input.description?.trim() ?? '',
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'DEPARTMENT_CREATED',
        entityType: 'Department',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { code, name: created.name },
      });
      return created;
    });
    return { department };
  }

  async listCourses(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveAdminSchool(auth, requestedSchoolId);
    const items = await this.prisma.course.findMany({
      where: { schoolId },
      include: { department: { select: { id: true, code: true, name: true } } },
      orderBy: { name: 'asc' },
    });
    return { items };
  }

  async createCourse(
    auth: AuthContext,
    input: {
      schoolId?: string;
      code: string;
      name: string;
      departmentId?: string;
      boardId?: string;
      description?: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = resolveAdminSchool(auth, input.schoolId);
    const code = input.code.trim().toUpperCase();
    const existing = await this.prisma.course.findUnique({
      where: { schoolId_code: { schoolId, code } },
    });
    if (existing) {
      throw new ConflictError(`Course code ${code} already exists in this school`);
    }

    if (input.departmentId) {
      const dept = await this.prisma.department.findFirst({
        where: { id: input.departmentId, schoolId },
      });
      if (!dept) throw new NotFoundError('Department not found in this school');
    }

    const course = await this.prisma.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          schoolId,
          code,
          name: input.name.trim(),
          departmentId: input.departmentId ?? null,
          boardId: input.boardId ?? null,
          description: input.description?.trim() ?? '',
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'COURSE_CREATED',
        entityType: 'Course',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { code, name: created.name },
      });
      return created;
    });
    return { course };
  }

  async listFaculty(
    auth: AuthContext,
    filters: { schoolId?: string; status?: UserStatus; search?: string },
  ) {
    const schoolId = resolveAdminSchool(auth, filters.schoolId);
    const items = await this.prisma.user.findMany({
      where: {
        schoolId,
        userRoles: { some: { role: { code: RoleCode.TEACHER }, schoolId } },
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.search
          ? {
              OR: [
                { fullName: { contains: filters.search, mode: 'insensitive' } },
                { email: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        status: true,
        emailVerifiedAt: true,
        createdAt: true,
        facultyProfile: {
          include: {
            department: { select: { id: true, code: true, name: true } },
            expertise: true,
          },
        },
        teacherAllocations: {
          where: { status: AllocationStatus.ACTIVE },
          select: { id: true, sectionId: true, subjectId: true, courseId: true },
        },
      },
      orderBy: { fullName: 'asc' },
    });
    return { items };
  }

  async updateFacultyProfile(
    auth: AuthContext,
    userId: string,
    input: {
      schoolId?: string;
      campusId?: string | null;
      departmentId?: string | null;
      employeeId?: string | null;
      designation?: string | null;
      qualification?: string | null;
      specialization?: string | null;
      experienceYears?: number | null;
      employmentStatus?: EmploymentStatus;
      preferredCourseIds?: string[];
    },
    meta: RequestMeta,
  ) {
    const schoolId = resolveAdminSchool(auth, input.schoolId);
    const target = await this.prisma.user.findFirst({
      where: { id: userId, schoolId },
    });
    if (!target) throw new NotFoundError('Faculty user not found in this school');

    if (input.departmentId) {
      const dept = await this.prisma.department.findFirst({
        where: { id: input.departmentId, schoolId },
      });
      if (!dept) throw new NotFoundError('Department not found in this school');
    }

    const profile = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.facultyProfile.upsert({
        where: { userId },
        update: {
          ...(input.campusId !== undefined ? { campusId: input.campusId } : {}),
          ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
          ...(input.employeeId !== undefined ? { employeeId: input.employeeId } : {}),
          ...(input.designation !== undefined ? { designation: input.designation } : {}),
          ...(input.qualification !== undefined ? { qualification: input.qualification } : {}),
          ...(input.specialization !== undefined ? { specialization: input.specialization } : {}),
          ...(input.experienceYears !== undefined ? { experienceYears: input.experienceYears } : {}),
          ...(input.employmentStatus !== undefined ? { employmentStatus: input.employmentStatus } : {}),
          ...(input.preferredCourseIds !== undefined ? { preferredCourseIds: input.preferredCourseIds } : {}),
        },
        create: {
          schoolId,
          userId,
          campusId: input.campusId ?? null,
          departmentId: input.departmentId ?? null,
          employeeId: input.employeeId ?? null,
          designation: input.designation ?? null,
          qualification: input.qualification ?? null,
          specialization: input.specialization ?? null,
          experienceYears: input.experienceYears ?? null,
          employmentStatus: input.employmentStatus ?? EmploymentStatus.FULL_TIME,
          preferredCourseIds: input.preferredCourseIds ?? [],
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'FACULTY_PROFILE_UPDATED',
        entityType: 'FacultyProfile',
        entityId: saved.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });
      return saved;
    });
    return { profile };
  }

  async addExpertise(
    auth: AuthContext,
    userId: string,
    input: {
      schoolId?: string;
      subjectId?: string;
      courseId?: string;
      proficiencyLevel?: string;
      notes?: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = resolveAdminSchool(auth, input.schoolId);
    const target = await this.prisma.user.findFirst({ where: { id: userId, schoolId } });
    if (!target) throw new NotFoundError('Faculty user not found in this school');

    if (input.courseId) {
      const course = await this.prisma.course.findFirst({ where: { id: input.courseId, schoolId } });
      if (!course) throw new NotFoundError('Course not found in this school');
    }

    const expertise = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.facultyProfile.upsert({
        where: { userId },
        update: {},
        create: { schoolId, userId },
      });

      const created = await tx.facultyExpertise.create({
        data: {
          schoolId,
          facultyProfileId: profile.id,
          subjectId: input.subjectId ?? null,
          courseId: input.courseId ?? null,
          proficiencyLevel: input.proficiencyLevel ?? null,
          notes: input.notes ?? '',
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'FACULTY_EXPERTISE_ADDED',
        entityType: 'FacultyExpertise',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });
      return created;
    });
    return { expertise };
  }

  async removeExpertise(auth: AuthContext, userId: string, expertiseId: string, meta: RequestMeta) {
    const record = await this.prisma.facultyExpertise.findUnique({
      where: { id: expertiseId },
      include: { facultyProfile: { select: { userId: true, schoolId: true } } },
    });
    if (!record || record.facultyProfile.userId !== userId) {
      throw new NotFoundError('Faculty expertise record not found');
    }
    const schoolId = resolveAdminSchool(auth, record.schoolId);

    await this.prisma.$transaction(async (tx) => {
      await tx.facultyExpertise.delete({ where: { id: expertiseId } });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'FACULTY_EXPERTISE_REMOVED',
        entityType: 'FacultyExpertise',
        entityId: expertiseId,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });
    });
    return { deleted: true };
  }

  async bulkInviteFaculty(
    auth: AuthContext,
    schoolIdInput: string | undefined,
    invitations: InviteFacultyInput[],
    meta: RequestMeta,
  ) {
    const schoolId = resolveAdminSchool(auth, schoolIdInput);
    const created: Array<{ email: string; id: string }> = [];
    const failed: Array<{ email: string; error: string }> = [];

    for (const row of invitations) {
      try {
        const res = await this.invitations.inviteFaculty(auth, { ...row, schoolId }, meta);
        created.push({ email: res.invitation.recipientEmail, id: res.invitation.id });
      } catch (err) {
        failed.push({
          email: row.email,
          error: err instanceof Error ? err.message : 'Invitation failed',
        });
      }
    }
    return { created, failed, total: invitations.length };
  }

  async createAllocation(
    auth: AuthContext,
    input: {
      schoolId?: string;
      academicYearId: string;
      sectionId: string;
      subjectId: string;
      teacherUserId: string;
      departmentId?: string;
      courseId?: string;
      campusId?: string;
      responsibility?: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = resolveAdminSchool(auth, input.schoolId);

    const [section, teacher] = await Promise.all([
      this.prisma.section.findFirst({ where: { id: input.sectionId, schoolId } }),
      this.prisma.user.findFirst({ where: { id: input.teacherUserId, schoolId } }),
    ]);
    if (!section) throw new NotFoundError('Section not found in this school');
    if (!teacher) throw new NotFoundError('Faculty user not found in this school');

    const existing = await this.prisma.teacherAllocation.findUnique({
      where: {
        schoolId_academicYearId_sectionId_subjectId_teacherUserId: {
          schoolId,
          academicYearId: input.academicYearId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
          teacherUserId: input.teacherUserId,
        },
      },
    });
    if (existing && existing.status === AllocationStatus.ACTIVE) {
      throw new ConflictError('Faculty is already actively allocated to this section and subject');
    }

    const allocation = await this.prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.teacherAllocation.update({
            where: { id: existing.id },
            data: {
              status: AllocationStatus.ACTIVE,
              endedAt: null,
              endedReason: null,
              departmentId: input.departmentId ?? existing.departmentId,
              courseId: input.courseId ?? existing.courseId,
              campusId: input.campusId ?? existing.campusId,
              responsibility: input.responsibility ?? existing.responsibility,
              assignedById: auth.userId,
            },
          })
        : await tx.teacherAllocation.create({
            data: {
              schoolId,
              academicYearId: input.academicYearId,
              sectionId: input.sectionId,
              subjectId: input.subjectId,
              teacherUserId: input.teacherUserId,
              departmentId: input.departmentId ?? null,
              courseId: input.courseId ?? null,
              campusId: input.campusId ?? null,
              responsibility: input.responsibility ?? null,
              assignedById: auth.userId,
              status: AllocationStatus.ACTIVE,
            },
          });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'FACULTY_ALLOCATION_ASSIGNED',
        entityType: 'TeacherAllocation',
        entityId: saved.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: {
          teacherUserId: input.teacherUserId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
          courseId: input.courseId ?? null,
        },
      });
      return saved;
    });

    return { allocation };
  }

  async getWorkload(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveAdminSchool(auth, requestedSchoolId);
    const [allocations, enrolments] = await Promise.all([
      this.prisma.teacherAllocation.findMany({
        where: { schoolId, status: AllocationStatus.ACTIVE },
        include: {
          teacher: { select: { id: true, fullName: true, email: true } },
        },
      }),
      this.prisma.enrolment.findMany({
        where: { schoolId, status: EnrolmentStatus.ACTIVE },
        select: { sectionId: true, studentUserId: true },
      }),
    ]);

    const studentsBySection = new Map<string, Set<string>>();
    for (const e of enrolments) {
      let set = studentsBySection.get(e.sectionId);
      if (!set) {
        set = new Set();
        studentsBySection.set(e.sectionId, set);
      }
      set.add(e.studentUserId);
    }

    const byTeacher = new Map<
      string,
      {
        teacherUserId: string;
        fullName: string;
        email: string;
        activeAllocations: number;
        sectionIds: Set<string>;
        subjectIds: Set<string>;
        studentIds: Set<string>;
      }
    >();

    for (const a of allocations) {
      let entry = byTeacher.get(a.teacherUserId);
      if (!entry) {
        entry = {
          teacherUserId: a.teacherUserId,
          fullName: a.teacher.fullName,
          email: a.teacher.email,
          activeAllocations: 0,
          sectionIds: new Set(),
          subjectIds: new Set(),
          studentIds: new Set(),
        };
        byTeacher.set(a.teacherUserId, entry);
      }
      entry.activeAllocations += 1;
      entry.sectionIds.add(a.sectionId);
      entry.subjectIds.add(a.subjectId);
      for (const sid of studentsBySection.get(a.sectionId) ?? []) {
        entry.studentIds.add(sid);
      }
    }

    return {
      items: Array.from(byTeacher.values()).map((entry) => ({
        teacherUserId: entry.teacherUserId,
        fullName: entry.fullName,
        email: entry.email,
        activeAllocations: entry.activeAllocations,
        sectionCount: entry.sectionIds.size,
        subjectCount: entry.subjectIds.size,
        enrolledStudentCount: entry.studentIds.size,
      })),
    };
  }

  async getAllocationHistory(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveAdminSchool(auth, requestedSchoolId);
    const items = await this.prisma.teacherAllocation.findMany({
      where: { schoolId },
      include: {
        teacher: { select: { id: true, fullName: true, email: true } },
        section: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
        course: { select: { id: true, code: true, name: true } },
        department: { select: { id: true, code: true, name: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    return { items };
  }

  async getMyStudents(auth: AuthContext) {
    if (!auth.schoolId) {
      throw new ForbiddenError('School scope is required');
    }
    if (!hasRole(auth, RoleCode.TEACHER) && !isSchoolAdminFor(auth, auth.schoolId) && !isSuperAdmin(auth)) {
      throw new ForbiddenError('Only faculty or administrators can access My Students');
    }

    const allocations = await this.prisma.teacherAllocation.findMany({
      where: {
        schoolId: auth.schoolId,
        teacherUserId: auth.userId,
        status: AllocationStatus.ACTIVE,
      },
      select: { sectionId: true, subjectId: true, academicYearId: true },
    });

    const sectionIds = Array.from(new Set(allocations.map((a) => a.sectionId)));
    const subjectIds = Array.from(new Set(allocations.map((a) => a.subjectId)));

    const [enrolled, invitations] = await Promise.all([
      sectionIds.length === 0
        ? Promise.resolve([])
        : this.prisma.enrolment.findMany({
            where: {
              schoolId: auth.schoolId,
              sectionId: { in: sectionIds },
              status: EnrolmentStatus.ACTIVE,
              subjectSelections: {
                some: { subjectId: { in: subjectIds }, status: 'ACTIVE' },
              },
            },
            include: {
              student: {
                select: {
                  id: true,
                  email: true,
                  fullName: true,
                  status: true,
                  studentProfile: { select: { registrationId: true, invitedByFacultyId: true } },
                },
              },
              section: { select: { id: true, code: true, name: true } },
              subjectSelections: {
                where: { status: 'ACTIVE' },
                include: { subject: { select: { id: true, code: true, name: true } } },
              },
            },
            orderBy: { enrolledAt: 'desc' },
          }),
      this.prisma.invitation.findMany({
        where: {
          schoolId: auth.schoolId,
          inviterId: auth.userId,
          roleCode: RoleCode.STUDENT,
          status: { in: [InvitationStatus.PENDING, InvitationStatus.SENT, InvitationStatus.REJECTED, InvitationStatus.EXPIRED] },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    return {
      students: enrolled,
      invitations: invitations.map((i) => ({
        id: i.id,
        recipientEmail: i.recipientEmail,
        recipientName: i.recipientName,
        status: i.status,
        sectionId: i.sectionId,
        subjectIds: i.subjectIds,
        expiresAt: i.expiresAt,
        createdAt: i.createdAt,
      })),
    };
  }

  async decideEnrolmentApproval(
    auth: AuthContext,
    enrolmentId: string,
    decision: 'APPROVE' | 'REJECT',
    reason: string | undefined,
    meta: RequestMeta,
  ) {
    const enrolment = await this.prisma.enrolment.findUnique({ where: { id: enrolmentId } });
    if (!enrolment) throw new NotFoundError('Enrolment not found');
    const schoolId = resolveAdminSchool(auth, enrolment.schoolId);

    const approvalStatus =
      decision === 'APPROVE' ? EnrolmentApprovalStatus.APPROVED : EnrolmentApprovalStatus.REJECTED;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.enrolment.update({
        where: { id: enrolmentId },
        data: {
          approvalStatus,
          approvedById: auth.userId,
          approvedAt: new Date(),
          ...(decision === 'REJECT' ? { status: EnrolmentStatus.WITHDRAWN, endedAt: new Date() } : {}),
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: decision === 'APPROVE' ? 'ENROLMENT_APPROVED' : 'ENROLMENT_REJECTED',
        entityType: 'Enrolment',
        entityId: enrolmentId,
        reason: reason ?? null,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      });
      return saved;
    });
    return { enrolment: updated };
  }

  async transferEnrolment(
    auth: AuthContext,
    enrolmentId: string,
    targetSectionId: string,
    reason: string | undefined,
    meta: RequestMeta,
  ) {
    const enrolment = await this.prisma.enrolment.findUnique({ where: { id: enrolmentId } });
    if (!enrolment) throw new NotFoundError('Enrolment not found');
    const schoolId = resolveAdminSchool(auth, enrolment.schoolId);

    const targetSection = await this.prisma.section.findFirst({
      where: { id: targetSectionId, schoolId },
    });
    if (!targetSection) {
      throw new NotFoundError('Target section does not belong to this school');
    }

    const transferred = await this.prisma.$transaction(async (tx) => {
      await tx.enrolment.update({
        where: { id: enrolmentId },
        data: { status: EnrolmentStatus.TRANSFERRED, endedAt: new Date() },
      });

      const next = await tx.enrolment.create({
        data: {
          schoolId,
          academicYearId: targetSection.academicYearId,
          sectionId: targetSection.id,
          studentUserId: enrolment.studentUserId,
          courseId: enrolment.courseId,
          invitedByFacultyId: enrolment.invitedByFacultyId,
          status: EnrolmentStatus.ACTIVE,
          approvalStatus: EnrolmentApprovalStatus.APPROVED,
          approvedById: auth.userId,
          approvedAt: new Date(),
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'ENROLMENT_TRANSFERRED',
        entityType: 'Enrolment',
        entityId: next.id,
        reason: reason ?? null,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { previousEnrolmentId: enrolmentId, fromSectionId: enrolment.sectionId, toSectionId: targetSection.id },
      });
      return next;
    });

    return { enrolment: transferred };
  }
}
