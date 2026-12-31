import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  AssignmentStatus,
  AttendanceStatus,
  EnrolmentStatus,
  GuardianLinkStatus,
  type NotificationChannel,
  RoleCode,
  ScanStatus,
  SelectionStatus,
  SubmissionStatus,
  SyllabusStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../shared/auth/tokens.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { queueNotificationTx } from '../../shared/notifications/notification.service.js';
import {
  hasRole,
  isCoordinatorFor,
  isSchoolAdminFor,
  isSuperAdmin,
  primaryRoleCode,
} from '../../shared/rbac/policies.js';
import type { MalwareScanner } from '../../shared/scanning/malware-scanner.js';
import {
  ALLOWED_UPLOAD_TYPES,
  type StorageAdapter,
  validateUploadContent,
} from '../../shared/storage/storage.js';
import { isChapterUnlockedForStudent } from '../assessment/assessment.service.js';
import type { RequestMeta } from '../identity/identity.service.js';

type Tx = Prisma.TransactionClient;

function dayOfWeekFromIsoDate(dateStr: string): number {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  return day === 0 ? 7 : day; // 1=Mon..7=Sun
}

export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
    private readonly storage: StorageAdapter,
    private readonly scanner: MalwareScanner,
  ) {}

  private requireSchool(actor: AuthContext): string {
    if (!actor.schoolId) throw new ForbiddenError('School scope required');
    return actor.schoolId;
  }

  private assertAdminOrCoordinator(actor: AuthContext, schoolId: string): void {
    if (isSuperAdmin(actor)) return;
    if (isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) return;
    throw new ForbiddenError('Only SCHOOL_ADMIN or COORDINATOR may perform this action');
  }

  private async assertTeacherAllocated(
    actor: AuthContext,
    schoolId: string,
    sectionId: string,
    subjectId: string,
  ): Promise<void> {
    if (isSuperAdmin(actor) || isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) {
      return;
    }
    if (!hasRole(actor, RoleCode.TEACHER)) {
      throw new ForbiddenError('Insufficient permissions');
    }
    const alloc = await this.prisma.teacherAllocation.findFirst({
      where: {
        schoolId,
        sectionId,
        subjectId,
        teacherUserId: actor.userId,
        status: AllocationStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (!alloc) {
      throw new ForbiddenError('Teacher is not allocated to this section and subject');
    }
  }

  private async assertStudentTopicUnlocked(
    studentUserId: string,
    schoolId: string,
    topicKey: string,
  ): Promise<void> {
    const topic = await this.prisma.topic.findFirst({
      where: { topicKey, syllabusVersion: { status: SyllabusStatus.PUBLISHED } },
      select: { chapterId: true, syllabusVersionId: true },
    });
    if (!topic) return;
    const unlocked = await isChapterUnlockedForStudent(
      this.prisma,
      schoolId,
      studentUserId,
      topic.syllabusVersionId,
      topic.chapterId,
    );
    if (!unlocked) {
      throw new ForbiddenError('This chapter is LOCKED');
    }
  }

  // ---- Assignments & Submissions ----

  async createAssignment(
    actor: AuthContext,
    input: {
      sectionId: string;
      subjectId: string;
      topicKey?: string | null;
      rubricId?: string | null;
      title: string;
      instructions: string;
      maxMarks: string;
      dueAt: string;
      allowLateSubmission: boolean;
      allowResubmission: boolean;
      maxSubmissions: number;
      isGroupProject: boolean;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    const section = await this.prisma.section.findUnique({ where: { id: input.sectionId } });
    if (!section || section.schoolId !== schoolId) {
      throw new NotFoundError('Section not found');
    }
    await this.assertTeacherAllocated(actor, schoolId, input.sectionId, input.subjectId);

    return this.prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.create({
        data: {
          schoolId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
          topicKey: input.topicKey ?? null,
          rubricId: input.rubricId ?? null,
          title: input.title,
          instructions: input.instructions,
          maxMarks: new Prisma.Decimal(input.maxMarks),
          dueAt: new Date(input.dueAt),
          allowLateSubmission: input.allowLateSubmission,
          allowResubmission: input.allowResubmission,
          maxSubmissions: input.maxSubmissions,
          isGroupProject: input.isGroupProject,
          status: AssignmentStatus.DRAFT,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ASSIGNMENT_CREATED',
        entityType: 'Assignment',
        entityId: assignment.id,
        requestId: meta.requestId,
      });
      return assignment;
    });
  }

  async publishAssignment(actor: AuthContext, assignmentId: string, meta: RequestMeta) {
    const schoolId = this.requireSchool(actor);
    const assignment = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!assignment || assignment.schoolId !== schoolId) {
      throw new NotFoundError('Assignment not found');
    }
    await this.assertTeacherAllocated(actor, schoolId, assignment.sectionId, assignment.subjectId);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.assignment.update({
        where: { id: assignmentId },
        data: { status: AssignmentStatus.PUBLISHED, publishedAt: new Date() },
      });

      // Notify enrolled students in same transaction
      const enrolments = await tx.enrolment.findMany({
        where: {
          schoolId,
          sectionId: assignment.sectionId,
          status: EnrolmentStatus.ACTIVE,
          subjectSelections: {
            some: { subjectId: assignment.subjectId, status: SelectionStatus.ACTIVE },
          },
        },
        select: { studentUserId: true },
      });

      for (const enr of enrolments) {
        await queueNotificationTx(tx, {
          schoolId,
          recipientUserId: enr.studentUserId,
          templateKey: 'ASSIGNMENT_PUBLISHED',
          idempotencyKey: `assign-pub:${assignmentId}:${enr.studentUserId}`,
          maxRetries: this.env.NOTIFICATION_MAX_RETRIES,
        });

        // Also queue due-soon notification scheduled 24h before due date
        const dueSoonAt = new Date(assignment.dueAt.getTime() - 24 * 60 * 60 * 1000);
        if (dueSoonAt > new Date()) {
          await queueNotificationTx(tx, {
            schoolId,
            recipientUserId: enr.studentUserId,
            templateKey: 'ASSIGNMENT_DUE_SOON',
            idempotencyKey: `assign-due:${assignmentId}:${enr.studentUserId}`,
            scheduledFor: dueSoonAt,
            maxRetries: this.env.NOTIFICATION_MAX_RETRIES,
          });
        }
      }

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ASSIGNMENT_PUBLISHED',
        entityType: 'Assignment',
        entityId: assignmentId,
        requestId: meta.requestId,
      });

      return updated;
    });
  }

  async createAssignmentGroup(
    actor: AuthContext,
    assignmentId: string,
    input: { name: string; memberStudentIds: string[] },
  ) {
    const schoolId = this.requireSchool(actor);
    const assignment = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!assignment || assignment.schoolId !== schoolId) {
      throw new NotFoundError('Assignment not found');
    }
    if (!assignment.isGroupProject) {
      throw new BadRequestError('Assignment is not a group project');
    }
    await this.assertTeacherAllocated(actor, schoolId, assignment.sectionId, assignment.subjectId);

    return this.prisma.$transaction(async (tx) => {
      const group = await tx.assignmentGroup.create({
        data: { schoolId, assignmentId, name: input.name },
      });
      for (const stuId of Array.from(new Set(input.memberStudentIds))) {
        await tx.assignmentGroupMember.create({
          data: { assignmentId, groupId: group.id, studentUserId: stuId },
        });
      }
      return group;
    });
  }

  async listStudentAssignments(actor: AuthContext) {
    const schoolId = this.requireSchool(actor);
    if (!hasRole(actor, RoleCode.STUDENT)) {
      if (isSuperAdmin(actor) || isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) {
        const items = await this.prisma.assignment.findMany({
          where: { schoolId },
          orderBy: { dueAt: 'asc' },
        });
        return { items };
      }
      if (hasRole(actor, RoleCode.TEACHER)) {
        const allocs = await this.prisma.teacherAllocation.findMany({
          where: { schoolId, teacherUserId: actor.userId, status: AllocationStatus.ACTIVE },
          select: { sectionId: true, subjectId: true },
        });
        if (allocs.length === 0) return { items: [] };
        const items = await this.prisma.assignment.findMany({
          where: {
            schoolId,
            OR: allocs.map((a) => ({ sectionId: a.sectionId, subjectId: a.subjectId })),
          },
          orderBy: { dueAt: 'asc' },
        });
        return { items };
      }
      throw new ForbiddenError('Insufficient permissions to list assignments');
    }

    const enrolments = await this.prisma.enrolment.findMany({
      where: { schoolId, studentUserId: actor.userId, status: EnrolmentStatus.ACTIVE },
      include: {
        subjectSelections: {
          where: { status: SelectionStatus.ACTIVE },
          select: { subjectId: true },
        },
      },
    });
    if (enrolments.length === 0) return { items: [] };

    const filters = enrolments.flatMap((e) =>
      e.subjectSelections.map((s) => ({
        schoolId,
        sectionId: e.sectionId,
        subjectId: s.subjectId,
        status: AssignmentStatus.PUBLISHED,
      })),
    );
    if (filters.length === 0) return { items: [] };

    const candidates = await this.prisma.assignment.findMany({
      where: { OR: filters },
      orderBy: { dueAt: 'asc' },
    });

    // Exclude assignments whose topic belongs to a LOCKED chapter
    const visible = [];
    for (const a of candidates) {
      if (!a.topicKey) {
        visible.push(a);
        continue;
      }
      try {
        await this.assertStudentTopicUnlocked(actor.userId, schoolId, a.topicKey);
        visible.push(a);
      } catch {
        // Hidden while chapter is locked
      }
    }

    return { items: visible };
  }

  async submitAssignment(
    actor: AuthContext,
    assignmentId: string,
    input: { textContent?: string; groupId?: string | null },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    if (!hasRole(actor, RoleCode.STUDENT)) {
      throw new ForbiddenError('Only students can submit assignments');
    }

    const assignment = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!assignment || assignment.schoolId !== schoolId) {
      throw new NotFoundError('Assignment not found');
    }
    if (assignment.status !== AssignmentStatus.PUBLISHED) {
      throw new ForbiddenError('Assignment is not published');
    }

    const enrolment = await this.prisma.enrolment.findFirst({
      where: {
        schoolId,
        studentUserId: actor.userId,
        sectionId: assignment.sectionId,
        status: EnrolmentStatus.ACTIVE,
        subjectSelections: {
          some: { subjectId: assignment.subjectId, status: SelectionStatus.ACTIVE },
        },
      },
      select: { id: true },
    });
    if (!enrolment) {
      throw new ForbiddenError('Assignment is not for your section and selected subjects');
    }

    if (assignment.topicKey) {
      await this.assertStudentTopicUnlocked(actor.userId, schoolId, assignment.topicKey);
    }

    if (assignment.isGroupProject) {
      if (!input.groupId) throw new BadRequestError('groupId is required for group projects');
      const member = await this.prisma.assignmentGroupMember.findUnique({
        where: { assignmentId_studentUserId: { assignmentId, studentUserId: actor.userId } },
      });
      if (!member || member.groupId !== input.groupId) {
        throw new ForbiddenError('You are not a member of this assignment group');
      }
    }

    const now = new Date();
    const isLate = now > assignment.dueAt;
    if (isLate && !assignment.allowLateSubmission) {
      throw new ConflictError('Late submissions are not allowed for this assignment');
    }

    const ownerKey = assignment.isGroupProject ? `grp:${input.groupId ?? ''}` : `stu:${actor.userId}`;
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sub:${assignmentId}:${ownerKey}`}))`;

      const used = await tx.submission.count({
        where: assignment.isGroupProject
          ? { assignmentId, groupId: input.groupId ?? '' }
          : { assignmentId, studentUserId: actor.userId },
      });

      if (used > 0 && !assignment.allowResubmission) {
        throw new ConflictError('Resubmissions are not allowed for this assignment');
      }
      if (used >= assignment.maxSubmissions) {
        throw new ConflictError('Maximum submission limit reached');
      }

      const submission = await tx.submission.create({
        data: {
          schoolId,
          assignmentId,
          studentUserId: assignment.isGroupProject ? null : actor.userId,
          groupId: assignment.isGroupProject ? (input.groupId ?? null) : null,
          attemptNumber: used + 1,
          textContent: input.textContent ?? null,
          status: SubmissionStatus.SUBMITTED,
          isLate,
          submittedAt: now,
          scanStatus: ScanStatus.NOT_APPLICABLE,
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ASSIGNMENT_SUBMITTED',
        entityType: 'Submission',
        entityId: submission.id,
        metadata: { attemptNumber: submission.attemptNumber, isLate },
        requestId: meta.requestId,
      });

      return submission;
    });
  }

  async requestSubmissionUploadUrl(
    actor: AuthContext,
    subId: string,
    input: { mimeType: string; sizeBytes: number },
  ) {
    const schoolId = this.requireSchool(actor);
    const sub = await this.prisma.submission.findUnique({ where: { id: subId } });
    if (!sub || sub.schoolId !== schoolId) throw new NotFoundError('Submission not found');
    if (sub.studentUserId !== actor.userId) {
      const isMember = sub.groupId
        ? await this.prisma.assignmentGroupMember.findUnique({
            where: {
              assignmentId_studentUserId: {
                assignmentId: sub.assignmentId,
                studentUserId: actor.userId,
              },
            },
          })
        : null;
      if (!isMember || isMember.groupId !== sub.groupId) {
        throw new ForbiddenError('Not authorized to upload to this submission');
      }
    }
    if (sub.scanStatus === ScanStatus.CLEAN) {
      throw new ConflictError('A CLEAN submission file cannot be overwritten');
    }
    if (!ALLOWED_UPLOAD_TYPES[input.mimeType]) {
      throw new BadRequestError(`Unsupported MIME type: ${input.mimeType}`);
    }
    if (input.sizeBytes > this.env.MAX_UPLOAD_BYTES) {
      throw new BadRequestError('File exceeds maximum allowed size');
    }

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + this.env.SIGNED_URL_TTL_SECONDS * 1000);
    const storageKey = this.storage.generateStorageKey(`sub_${schoolId}`, sub.id, input.mimeType);

    await this.prisma.submission.update({
      where: { id: sub.id },
      data: {
        storageKey,
        declaredMimeType: input.mimeType,
        expectedSizeBytes: input.sizeBytes,
        uploadTokenHash: hashOpaqueToken(rawToken),
        uploadTokenExpiresAt: expiresAt,
        uploadTokenConsumedAt: null,
        scanStatus: ScanStatus.PENDING_UPLOAD,
      },
    });

    return { uploadUrl: `/api/v1/assignments/submissions/uploads/${rawToken}`, expiresAt: expiresAt.toISOString() };
  }

  async handleSubmissionUpload(rawToken: string, data: Buffer) {
    const tokenHash = hashOpaqueToken(rawToken);
    const now = new Date();
    const sub = await this.prisma.submission.findUnique({
      where: { uploadTokenHash: tokenHash },
      include: { school: { select: { status: true } } },
    });
    if (!sub || !sub.storageKey || !sub.declaredMimeType) {
      throw new BadRequestError('Invalid upload URL');
    }
    if (sub.school.status === 'SUSPENDED') {
      throw new ForbiddenError('School is suspended; upload URL is blocked');
    }

    const consumed = await this.prisma.submission.updateMany({
      where: {
        id: sub.id,
        uploadTokenHash: tokenHash,
        uploadTokenConsumedAt: null,
        uploadTokenExpiresAt: { gt: now },
        scanStatus: { not: ScanStatus.CLEAN },
      },
      data: { uploadTokenConsumedAt: now, scanStatus: ScanStatus.PENDING_SCAN },
    });
    if (consumed.count !== 1) throw new ConflictError('Upload URL already used or expired');

    try {
      await validateUploadContent(data, sub.declaredMimeType);
    } catch (err) {
      await this.prisma.submission.update({
        where: { id: sub.id },
        data: {
          scanStatus: ScanStatus.SCAN_FAILED,
          scanReport: err instanceof Error ? err.message : 'Invalid file signature',
        },
      });
      throw err;
    }

    await this.storage.writeObject(sub.storageKey, data);
    const scan = await this.scanner.scan(data, sub.declaredMimeType);
    const updated = await this.prisma.submission.update({
      where: { id: sub.id },
      data: {
        mimeType: sub.declaredMimeType,
        sizeBytes: data.length,
        scanStatus: scan.status === 'CLEAN' ? ScanStatus.CLEAN : ScanStatus.INFECTED,
        scannedAt: new Date(),
        scanReport: scan.report,
      },
    });
    return { submissionId: updated.id, scanStatus: updated.scanStatus };
  }

  async gradeSubmission(
    actor: AuthContext,
    subId: string,
    input: {
      earnedMarks: string;
      rubricScores?: Record<string, unknown>;
      feedback?: string;
      reason?: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    const sub = await this.prisma.submission.findUnique({
      where: { id: subId },
      include: { assignment: true },
    });
    if (!sub || sub.schoolId !== schoolId) throw new NotFoundError('Submission not found');
    await this.assertTeacherAllocated(actor, schoolId, sub.assignment.sectionId, sub.assignment.subjectId);

    const earned = new Prisma.Decimal(input.earnedMarks);
    if (earned.lt(0) || earned.gt(sub.assignment.maxMarks)) {
      throw new BadRequestError(`Marks must be between 0 and ${sub.assignment.maxMarks.toString()}`);
    }

    if (sub.feedbackPublished && !input.reason?.trim()) {
      throw new BadRequestError('A reason is required when changing an already-published grade');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.submission.update({
        where: { id: subId },
        data: {
          earnedMarks: earned,
          rubricScoresJson: input.rubricScores
            ? (input.rubricScores as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          feedback: input.feedback ?? sub.feedback,
          status: SubmissionStatus.GRADED,
          gradedById: actor.userId,
          gradedAt: new Date(),
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: sub.feedbackPublished ? 'SUBMISSION_GRADE_CHANGED' : 'SUBMISSION_GRADED',
        entityType: 'Submission',
        entityId: subId,
        reason: input.reason ?? null,
        metadata: { earnedMarks: earned.toString() },
        requestId: meta.requestId,
      });

      return updated;
    });
  }

  async publishSubmissionFeedback(actor: AuthContext, subId: string, meta: RequestMeta) {
    const schoolId = this.requireSchool(actor);
    const sub = await this.prisma.submission.findUnique({
      where: { id: subId },
      include: { assignment: true, group: { include: { members: true } } },
    });
    if (!sub || sub.schoolId !== schoolId) throw new NotFoundError('Submission not found');
    await this.assertTeacherAllocated(actor, schoolId, sub.assignment.sectionId, sub.assignment.subjectId);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.submission.update({
        where: { id: subId },
        data: { feedbackPublished: true, feedbackPublishedAt: new Date() },
      });

      const recipientIds = sub.studentUserId
        ? [sub.studentUserId]
        : (sub.group?.members.map((m) => m.studentUserId) ?? []);
      for (const recipientUserId of recipientIds) {
        await queueNotificationTx(tx, {
          schoolId,
          recipientUserId,
          templateKey: 'FEEDBACK_PUBLISHED',
          idempotencyKey: `feedback-pub:${subId}:${recipientUserId}`,
          maxRetries: this.env.NOTIFICATION_MAX_RETRIES,
        });
      }

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'SUBMISSION_FEEDBACK_PUBLISHED',
        entityType: 'Submission',
        entityId: subId,
        requestId: meta.requestId,
      });

      return updated;
    });
  }

  async getSubmission(actor: AuthContext, subId: string) {
    const schoolId = this.requireSchool(actor);
    const sub = await this.prisma.submission.findUnique({
      where: { id: subId },
      include: { assignment: true, group: { include: { members: true } } },
    });
    if (!sub || sub.schoolId !== schoolId) throw new NotFoundError('Submission not found');

    const hideUnpublished = (row: typeof sub) => ({
      ...row,
      earnedMarks: null,
      rubricScoresJson: null,
      feedback: null,
    });

    if (isSuperAdmin(actor) || isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) {
      return sub;
    }

    if (hasRole(actor, RoleCode.TEACHER)) {
      await this.assertTeacherAllocated(actor, schoolId, sub.assignment.sectionId, sub.assignment.subjectId);
      return sub;
    }

    if (hasRole(actor, RoleCode.STUDENT)) {
      if (sub.studentUserId !== actor.userId) {
        const isMember = sub.group?.members.some((m) => m.studentUserId === actor.userId) ?? false;
        if (!isMember) {
          throw new ForbiddenError('Not authorized to view this submission');
        }
      }
      return sub.feedbackPublished ? sub : hideUnpublished(sub);
    }

    if (hasRole(actor, RoleCode.PARENT)) {
      const targetStudentIds = sub.studentUserId
        ? [sub.studentUserId]
        : (sub.group?.members.map((m) => m.studentUserId) ?? []);
      const link = await this.prisma.guardianLink.findFirst({
        where: {
          schoolId,
          guardianUserId: actor.userId,
          studentUserId: { in: targetStudentIds },
          status: GuardianLinkStatus.APPROVED,
          consents: { some: { granted: true, revokedAt: null } },
        },
        select: { id: true },
      });
      if (!link) {
        throw new ForbiddenError('No approved consented guardian link for this submission');
      }
      return sub.feedbackPublished ? sub : hideUnpublished(sub);
    }

    throw new ForbiddenError('Not authorized to view this submission');
  }

  // ---- Timetable & Substitutions ----

  async createRoom(
    actor: AuthContext,
    input: { campusId?: string | null; code: string; name: string; capacity?: number },
  ) {
    const schoolId = this.requireSchool(actor);
    this.assertAdminOrCoordinator(actor, schoolId);
    return this.prisma.room.create({
      data: {
        schoolId,
        campusId: input.campusId ?? null,
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        capacity: input.capacity ?? null,
      },
    });
  }

  private async assertNoSlotClashTx(
    tx: Tx,
    schoolId: string,
    input: {
      academicYearId: string;
      dayOfWeek: number;
      startMinute: number;
      endMinute: number;
      teacherUserId: string;
      roomId: string;
      sectionId: string;
    },
  ): Promise<void> {
    const clash = await tx.timetableSlot.findFirst({
      where: {
        schoolId,
        academicYearId: input.academicYearId,
        dayOfWeek: input.dayOfWeek,
        isActive: true,
        startMinute: { lt: input.endMinute },
        endMinute: { gt: input.startMinute },
        OR: [
          { teacherUserId: input.teacherUserId },
          { roomId: input.roomId },
          { sectionId: input.sectionId },
        ],
      },
      select: { id: true, teacherUserId: true, roomId: true, sectionId: true },
    });

    if (clash) {
      if (clash.teacherUserId === input.teacherUserId) {
        throw new ConflictError('Teacher timetable clash detected');
      }
      if (clash.roomId === input.roomId) {
        throw new ConflictError('Room timetable clash detected');
      }
      throw new ConflictError('Section timetable clash detected');
    }
  }

  async createTimetableSlot(
    actor: AuthContext,
    input: {
      academicYearId: string;
      sectionId: string;
      subjectId: string;
      teacherUserId: string;
      roomId: string;
      dayOfWeek: number;
      startMinute: number;
      endMinute: number;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    this.assertAdminOrCoordinator(actor, schoolId);

    return this.prisma.$transaction(async (tx) => {
      // Serialize concurrent slot creation for the same school & day
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tt:${schoolId}:${String(input.dayOfWeek)}`}))`;

      await this.assertNoSlotClashTx(tx, schoolId, input);

      const slot = await tx.timetableSlot.create({
        data: {
          schoolId,
          academicYearId: input.academicYearId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
          teacherUserId: input.teacherUserId,
          roomId: input.roomId,
          dayOfWeek: input.dayOfWeek,
          startMinute: input.startMinute,
          endMinute: input.endMinute,
          isActive: true,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'TIMETABLE_SLOT_CREATED',
        entityType: 'TimetableSlot',
        entityId: slot.id,
        requestId: meta.requestId,
      });
      return slot;
    });
  }

  async createSubstitution(
    actor: AuthContext,
    input: {
      timetableSlotId: string;
      substitutionDate: string;
      substituteTeacherUserId: string;
      reason: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    this.assertAdminOrCoordinator(actor, schoolId);

    const slot = await this.prisma.timetableSlot.findUnique({
      where: { id: input.timetableSlotId },
    });
    if (!slot || slot.schoolId !== schoolId) throw new NotFoundError('Timetable slot not found');

    const dayOfWeek = dayOfWeekFromIsoDate(input.substitutionDate);
    const subDate = new Date(`${input.substitutionDate}T00:00:00.000Z`);

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tt:${schoolId}:${String(dayOfWeek)}`}))`;

      // Check substitute teacher against regular timetable slots
      const teacherClash = await tx.timetableSlot.findFirst({
        where: {
          schoolId,
          academicYearId: slot.academicYearId,
          dayOfWeek,
          isActive: true,
          teacherUserId: input.substituteTeacherUserId,
          startMinute: { lt: slot.endMinute },
          endMinute: { gt: slot.startMinute },
        },
        select: { id: true },
      });
      if (teacherClash) {
        throw new ConflictError('Substitute teacher has a timetable clash');
      }

      // Check substitute teacher against other substitutions on the same date
      const subClash = await tx.timetableSubstitution.findFirst({
        where: {
          schoolId,
          substitutionDate: subDate,
          substituteTeacherUserId: input.substituteTeacherUserId,
          timetableSlot: {
            startMinute: { lt: slot.endMinute },
            endMinute: { gt: slot.startMinute },
          },
        },
        select: { id: true },
      });
      if (subClash) {
        throw new ConflictError('Substitute teacher is already covering another slot at this time');
      }

      const sub = await tx.timetableSubstitution.create({
        data: {
          schoolId,
          timetableSlotId: slot.id,
          substitutionDate: subDate,
          substituteTeacherUserId: input.substituteTeacherUserId,
          assignedById: actor.userId,
          reason: input.reason,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'TIMETABLE_SUBSTITUTION_CREATED',
        entityType: 'TimetableSubstitution',
        entityId: sub.id,
        reason: input.reason,
        requestId: meta.requestId,
      });
      return sub;
    });
  }

  // ---- Attendance ----

  private async assertCanTakeAttendance(
    actor: AuthContext,
    schoolId: string,
    sectionId: string,
    timetableSlotId: string | null,
    sessionDate: Date,
  ): Promise<void> {
    if (isSuperAdmin(actor) || isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) {
      return;
    }
    if (!hasRole(actor, RoleCode.TEACHER)) {
      throw new ForbiddenError('Insufficient permissions to take attendance');
    }

    // Substitute teacher gets temporary access to take attendance ONLY for that slot & date
    if (timetableSlotId) {
      const sub = await this.prisma.timetableSubstitution.findFirst({
        where: {
          schoolId,
          timetableSlotId,
          substitutionDate: sessionDate,
          substituteTeacherUserId: actor.userId,
        },
        select: { id: true },
      });
      if (sub) return;
    }

    const alloc = await this.prisma.teacherAllocation.findFirst({
      where: {
        schoolId,
        sectionId,
        teacherUserId: actor.userId,
        status: AllocationStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (!alloc) {
      throw new ForbiddenError('Teacher is not allocated or substituting for this attendance session');
    }
  }

  async createAttendanceSession(
    actor: AuthContext,
    input: { sectionId: string; timetableSlotId?: string | null; sessionDate: string },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    const sessionDate = new Date(`${input.sessionDate}T00:00:00.000Z`);
    await this.assertCanTakeAttendance(
      actor,
      schoolId,
      input.sectionId,
      input.timetableSlotId ?? null,
      sessionDate,
    );

    return this.prisma.$transaction(async (tx) => {
      const session = await tx.attendanceSession.create({
        data: {
          schoolId,
          sectionId: input.sectionId,
          timetableSlotId: input.timetableSlotId ?? null,
          sessionDate,
          takenById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ATTENDANCE_SESSION_CREATED',
        entityType: 'AttendanceSession',
        entityId: session.id,
        requestId: meta.requestId,
      });
      return session;
    });
  }

  async lockAttendanceSession(actor: AuthContext, sessionId: string, meta: RequestMeta) {
    const schoolId = this.requireSchool(actor);
    const session = await this.prisma.attendanceSession.findUnique({ where: { id: sessionId } });
    if (!session || session.schoolId !== schoolId) throw new NotFoundError('Attendance session not found');
    await this.assertCanTakeAttendance(
      actor,
      schoolId,
      session.sectionId,
      session.timetableSlotId,
      session.sessionDate,
    );

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.attendanceSession.update({
        where: { id: sessionId },
        data: { lockedAt: new Date() },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ATTENDANCE_SESSION_LOCKED',
        entityType: 'AttendanceSession',
        entityId: sessionId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async upsertAttendanceRecords(
    actor: AuthContext,
    sessionId: string,
    input: {
      records: Array<{ studentUserId: string; status: AttendanceStatus; note?: string }>;
      reason?: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    const session = await this.prisma.attendanceSession.findUnique({ where: { id: sessionId } });
    if (!session || session.schoolId !== schoolId) throw new NotFoundError('Attendance session not found');

    await this.assertCanTakeAttendance(
      actor,
      schoolId,
      session.sectionId,
      session.timetableSlotId,
      session.sessionDate,
    );

    if (session.lockedAt && !input.reason?.trim()) {
      throw new BadRequestError('A reason is required to correct attendance after session is locked');
    }

    // Only students actively enrolled in this section may be recorded
    const requestedStudentIds = input.records.map((r) => r.studentUserId);
    const enrolled = await this.prisma.enrolment.findMany({
      where: {
        schoolId,
        sectionId: session.sectionId,
        studentUserId: { in: requestedStudentIds },
        status: EnrolmentStatus.ACTIVE,
      },
      select: { studentUserId: true },
    });
    const enrolledSet = new Set(enrolled.map((e) => e.studentUserId));
    for (const sid of requestedStudentIds) {
      if (!enrolledSet.has(sid)) {
        throw new BadRequestError(`Student ${sid} is not actively enrolled in this section`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const saved = [];
      for (const rec of input.records) {
        const row = await tx.attendanceRecord.upsert({
          where: {
            attendanceSessionId_studentUserId: {
              attendanceSessionId: sessionId,
              studentUserId: rec.studentUserId,
            },
          },
          update: { status: rec.status, note: rec.note ?? null },
          create: {
            schoolId,
            attendanceSessionId: sessionId,
            studentUserId: rec.studentUserId,
            status: rec.status,
            note: rec.note ?? null,
          },
        });
        saved.push(row);

        // Critical absence alert queued ONLY to approved, consented parents in same transaction
        if (rec.status === AttendanceStatus.ABSENT) {
          const links = await tx.guardianLink.findMany({
            where: {
              schoolId,
              studentUserId: rec.studentUserId,
              status: GuardianLinkStatus.APPROVED,
              consents: { some: { granted: true, revokedAt: null } },
            },
            select: { guardianUserId: true },
          });
          for (const link of links) {
            await queueNotificationTx(tx, {
              schoolId,
              recipientUserId: link.guardianUserId,
              templateKey: 'STUDENT_ABSENT',
              idempotencyKey: `absent:${sessionId}:${rec.studentUserId}:${link.guardianUserId}`,
              isCritical: true,
              maxRetries: this.env.NOTIFICATION_MAX_RETRIES,
            });
          }
        }
      }

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: session.lockedAt ? 'ATTENDANCE_CORRECTED_AFTER_LOCK' : 'ATTENDANCE_RECORDED',
        entityType: 'AttendanceSession',
        entityId: sessionId,
        reason: input.reason ?? null,
        metadata: { recordCount: saved.length },
        requestId: meta.requestId,
      });

      return { items: saved };
    });
  }

  async getStudentAttendance(actor: AuthContext, studentUserId: string) {
    const schoolId = this.requireSchool(actor);
    if (actor.userId === studentUserId) {
      // own record ok
    } else if (isSuperAdmin(actor) || isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) {
      // ok
    } else if (hasRole(actor, RoleCode.PARENT)) {
      const link = await this.prisma.guardianLink.findFirst({
        where: {
          schoolId,
          guardianUserId: actor.userId,
          studentUserId,
          status: GuardianLinkStatus.APPROVED,
          consents: { some: { granted: true, revokedAt: null } },
        },
        select: { id: true },
      });
      if (!link) throw new ForbiddenError('No approved consented guardian link for this learner');
    } else {
      throw new ForbiddenError('Insufficient permissions to view attendance');
    }

    const items = await this.prisma.attendanceRecord.findMany({
      where: { schoolId, studentUserId },
      include: { session: true },
      orderBy: { session: { sessionDate: 'desc' } },
    });
    return { items };
  }

  // ---- Notifications ----

  async listOwnNotifications(actor: AuthContext) {
    const items = await this.prisma.notification.findMany({
      where: { recipientUserId: actor.userId },
      include: { deliveries: true },
      orderBy: { createdAt: 'desc' },
    });
    return { items };
  }

  async upsertPreference(
    actor: AuthContext,
    input: {
      channel: NotificationChannel;
      enabled: boolean;
      quietHoursStartMinute?: number | null;
      quietHoursEndMinute?: number | null;
      timezone: string;
    },
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { userId_channel: { userId: actor.userId, channel: input.channel } },
      update: {
        enabled: input.enabled,
        quietHoursStartMinute: input.quietHoursStartMinute ?? null,
        quietHoursEndMinute: input.quietHoursEndMinute ?? null,
        timezone: input.timezone,
      },
      create: {
        userId: actor.userId,
        channel: input.channel,
        enabled: input.enabled,
        quietHoursStartMinute: input.quietHoursStartMinute ?? null,
        quietHoursEndMinute: input.quietHoursEndMinute ?? null,
        timezone: input.timezone,
      },
    });
  }
}
