import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  EnrolmentStatus,
  GuardianLinkStatus,
  LiveClassStatus,
  LiveRecordingStatus,
  ModeratedMessageStatus,
  RoleCode,
  SchoolStatus,
  SelectionStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import type { LiveClassProvider } from '../../shared/live/live-provider.js';
import { hasRole, isSuperAdmin } from '../../shared/rbac/policies.js';

export interface RequestMeta {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

function primaryRole(actor: AuthContext): string {
  return actor.roles[0]?.code ?? 'USER';
}

export class LiveClassService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly provider: LiveClassProvider,
  ) {}

  private async assertSchoolActive(schoolId: string): Promise<void> {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { status: true },
    });
    if (!school || school.status === SchoolStatus.SUSPENDED) {
      throw new ForbiddenError('School is suspended; live classes are unavailable', {
        code: 'SCHOOL_SUSPENDED',
      });
    }
  }

  private async isTeacherAllocated(
    schoolId: string,
    teacherUserId: string,
    sectionId: string,
    subjectId: string,
  ): Promise<boolean> {
    const alloc = await this.prisma.teacherAllocation.findFirst({
      where: {
        schoolId,
        teacherUserId,
        sectionId,
        subjectId,
        status: AllocationStatus.ACTIVE,
        OR: [{ endedAt: null }, { endedAt: { gt: new Date() } }],
      },
      select: { id: true },
    });
    return alloc !== null;
  }

  private async isStudentEnrolledInSubject(
    schoolId: string,
    studentUserId: string,
    sectionId: string,
    subjectId: string,
  ): Promise<boolean> {
    const enrolment = await this.prisma.enrolment.findFirst({
      where: {
        schoolId,
        studentUserId,
        sectionId,
        status: EnrolmentStatus.ACTIVE,
        subjectSelections: {
          some: { subjectId, status: SelectionStatus.ACTIVE },
        },
      },
      select: { id: true },
    });
    return enrolment !== null;
  }

  /** Every student is treated as a minor: requires active LIVE_RECORDING consent. */
  async hasActiveRecordingConsent(schoolId: string, studentUserId: string): Promise<boolean> {
    const latest = await this.prisma.consentRecord.findFirst({
      where: {
        schoolId,
        purpose: 'LIVE_RECORDING',
        guardianLink: {
          studentUserId,
          status: GuardianLinkStatus.APPROVED,
        },
      },
      orderBy: { createdAt: 'desc' },
      select: { granted: true, revokedAt: true },
    });
    return latest !== null && latest.granted && latest.revokedAt === null;
  }

  private async assertModerator(actor: AuthContext, liveClass: { schoolId: string; sectionId: string; subjectId: string; teacherUserId: string }): Promise<void> {
    if (isSuperAdmin(actor)) return;
    if (actor.schoolId !== liveClass.schoolId) {
      throw new ForbiddenError('Cannot access live classes from another school');
    }
    if (hasRole(actor, RoleCode.SCHOOL_ADMIN) || hasRole(actor, RoleCode.COORDINATOR)) return;
    if (
      hasRole(actor, RoleCode.TEACHER) &&
      (liveClass.teacherUserId === actor.userId ||
        (await this.isTeacherAllocated(
          liveClass.schoolId,
          actor.userId,
          liveClass.sectionId,
          liveClass.subjectId,
        )))
    ) {
      return;
    }
    throw new ForbiddenError('Moderator permission required');
  }

  async createLiveClass(
    actor: AuthContext,
    input: {
      sectionId: string;
      subjectId: string;
      title: string;
      agenda?: string;
      scheduledStartAt: string;
      scheduledEndAt: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = actor.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope required');
    await this.assertSchoolActive(schoolId);

    const startAt = new Date(input.scheduledStartAt);
    const endAt = new Date(input.scheduledEndAt);
    if (endAt <= startAt) {
      throw new BadRequestError('scheduledEndAt must be after scheduledStartAt');
    }

    const isStaff = hasRole(actor, RoleCode.SCHOOL_ADMIN) || hasRole(actor, RoleCode.COORDINATOR);
    const isAllocTeacher =
      hasRole(actor, RoleCode.TEACHER) &&
      (await this.isTeacherAllocated(schoolId, actor.userId, input.sectionId, input.subjectId));
    if (!isStaff && !isAllocTeacher) {
      throw new ForbiddenError('Only an allocated teacher, coordinator, or school admin may schedule live classes');
    }

    const { roomId } = await this.provider.createRoom(input.title);

    return this.prisma.$transaction(async (tx) => {
      const liveClass = await tx.liveClass.create({
        data: {
          schoolId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
          teacherUserId: actor.userId,
          title: input.title.trim(),
          agenda: input.agenda ?? null,
          scheduledStartAt: startAt,
          scheduledEndAt: endAt,
          status: LiveClassStatus.SCHEDULED,
          providerRoomId: roomId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'LIVE_CLASS_CREATED',
        entityType: 'LiveClass',
        entityId: liveClass.id,
        metadata: { sectionId: input.sectionId, subjectId: input.subjectId },
        ...meta,
      });
      return liveClass;
    });
  }

  async joinLiveClass(actor: AuthContext, liveClassId: string, meta: RequestMeta) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);

    if (actor.schoolId !== liveClass.schoolId) {
      throw new ForbiddenError('Cannot join live classes from another school');
    }
    if (liveClass.status === LiveClassStatus.ENDED || liveClass.status === LiveClassStatus.CANCELLED) {
      throw new ConflictError('Live class is not joinable');
    }

    const existing = await this.prisma.liveClassParticipant.findUnique({
      where: { liveClassId_userId: { liveClassId, userId: actor.userId } },
    });
    if (existing?.removedAt !== null && existing?.removedAt !== undefined) {
      throw new ForbiddenError('You were removed from this live class');
    }
    if (liveClass.isLocked && !hasRole(actor, RoleCode.TEACHER) && !hasRole(actor, RoleCode.SCHOOL_ADMIN)) {
      throw new ForbiddenError('Live class is locked');
    }

    const isAllocTeacher =
      hasRole(actor, RoleCode.TEACHER) &&
      (liveClass.teacherUserId === actor.userId ||
        (await this.isTeacherAllocated(
          liveClass.schoolId,
          actor.userId,
          liveClass.sectionId,
          liveClass.subjectId,
        )));
    const isAdmin = hasRole(actor, RoleCode.SCHOOL_ADMIN) || hasRole(actor, RoleCode.COORDINATOR);
    const isEnrolledStudent =
      hasRole(actor, RoleCode.STUDENT) &&
      (await this.isStudentEnrolledInSubject(
        liveClass.schoolId,
        actor.userId,
        liveClass.sectionId,
        liveClass.subjectId,
      ));

    if (!isAllocTeacher && !isAdmin && !isEnrolledStudent) {
      throw new ForbiddenError('Only allocated teachers and enrolled students taking this subject may join');
    }

    // Every student is treated as a minor — check active LIVE_RECORDING consent
    const joinRole: RoleCode = isAllocTeacher
      ? RoleCode.TEACHER
      : isAdmin
        ? RoleCode.COORDINATOR
        : RoleCode.STUDENT;
    const hasConsent =
      joinRole === RoleCode.STUDENT
        ? await this.hasActiveRecordingConsent(liveClass.schoolId, actor.userId)
        : true;

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const participant = await tx.liveClassParticipant.upsert({
        where: { liveClassId_userId: { liveClassId, userId: actor.userId } },
        create: {
          liveClassId,
          userId: actor.userId,
          role: joinRole,
          recordingConsentSnapshot: hasConsent,
          joinedAt: now,
        },
        update: {
          role: joinRole,
          recordingConsentSnapshot: hasConsent,
          leftAt: null,
        },
      });

      let recordingStopped = false;
      if (liveClass.status === LiveClassStatus.SCHEDULED) {
        await tx.liveClass.update({
          where: { id: liveClassId },
          data: { status: LiveClassStatus.LIVE, startedAt: now },
        });
      }

      // Rule: a student without consent who joins STOPS the recording immediately
      if (joinRole === RoleCode.STUDENT && !hasConsent && liveClass.recordingEnabled) {
        await tx.liveClass.update({
          where: { id: liveClassId },
          data: { recordingEnabled: false },
        });
        await tx.liveClassRecording.updateMany({
          where: { liveClassId, status: LiveRecordingStatus.RECORDING },
          data: {
            status: LiveRecordingStatus.STOPPED_CONSENT_MISSING,
            stoppedReason: 'Student without guardian LIVE_RECORDING consent joined',
            stoppedAt: now,
          },
        });
        await writeAuditEvent(tx, {
          schoolId: liveClass.schoolId,
          actorId: actor.userId,
          actorRole: RoleCode.STUDENT,
          action: 'LIVE_RECORDING_AUTO_STOPPED',
          entityType: 'LiveClass',
          entityId: liveClassId,
          metadata: { reason: 'missing_consent_on_join' },
          ...meta,
        });
        recordingStopped = true;
      }

      return { participant, recordingStopped };
    });

    if (result.recordingStopped && liveClass.providerRoomId) {
      await this.provider.stopRecording(liveClass.providerRoomId);
    }

    return {
      liveClassId,
      roomId: liveClass.providerRoomId,
      participant: result.participant,
      recordingStopped: result.recordingStopped,
    };
  }

  async startRecording(actor: AuthContext, liveClassId: string, meta: RequestMeta) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);
    await this.assertModerator(actor, liveClass);

    const students = await this.prisma.liveClassParticipant.findMany({
      where: { liveClassId, role: RoleCode.STUDENT, leftAt: null, removedAt: null },
    });
    for (const s of students) {
      const ok = await this.hasActiveRecordingConsent(liveClass.schoolId, s.userId);
      if (!ok) {
        throw new ForbiddenError(
          'Cannot start recording: a participating student lacks active guardian LIVE_RECORDING consent',
        );
      }
    }

    const { recordingRef } = await this.provider.startRecording(liveClass.providerRoomId ?? liveClassId);
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.liveClass.update({
        where: { id: liveClassId },
        data: { recordingEnabled: true, recordingConsentCheckedAt: now },
      });
      const rec = await tx.liveClassRecording.create({
        data: {
          liveClassId,
          storageKey: recordingRef,
          status: LiveRecordingStatus.RECORDING,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: liveClass.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'LIVE_RECORDING_STARTED',
        entityType: 'LiveClassRecording',
        entityId: rec.id,
        metadata: { liveClassId, studentCount: students.length },
        ...meta,
      });
      return rec;
    });
  }

  async getRecordings(actor: AuthContext, liveClassId: string) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);
    if (actor.schoolId !== liveClass.schoolId && !isSuperAdmin(actor)) {
      throw new ForbiddenError('Cannot access recordings from another school');
    }

    const recordings = await this.prisma.liveClassRecording.findMany({
      where: { liveClassId },
      orderBy: { createdAt: 'desc' },
    });
    return recordings.map((r) => ({
      ...r,
      accessible:
        r.status === LiveRecordingStatus.AVAILABLE || r.status === LiveRecordingStatus.RECORDING,
    }));
  }

  async postChatMessage(actor: AuthContext, liveClassId: string, body: string) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);

    const participant = await this.prisma.liveClassParticipant.findUnique({
      where: { liveClassId_userId: { liveClassId, userId: actor.userId } },
    });
    if (!participant || participant.removedAt !== null) {
      throw new ForbiddenError('Must be an active participant to send live chat messages');
    }
    if (participant.isMuted) {
      throw new ForbiddenError('You are muted in this live class');
    }

    // Pre-moderation: ALL live chat messages start as PENDING_MODERATION before others see them
    return this.prisma.liveClassChatMessage.create({
      data: {
        liveClassId,
        senderUserId: actor.userId,
        body: body.trim(),
        status: ModeratedMessageStatus.PENDING_MODERATION,
      },
    });
  }

  async listChatMessages(actor: AuthContext, liveClassId: string) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);

    let isModerator: boolean;
    try {
      await this.assertModerator(actor, liveClass);
      isModerator = true;
    } catch {
      isModerator = false;
    }

    if (isModerator) {
      return this.prisma.liveClassChatMessage.findMany({
        where: { liveClassId },
        orderBy: { createdAt: 'asc' },
      });
    }

    // Non-moderators see only VISIBLE messages (or their own pending message)
    return this.prisma.liveClassChatMessage.findMany({
      where: {
        liveClassId,
        OR: [
          { status: ModeratedMessageStatus.VISIBLE },
          { senderUserId: actor.userId },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async moderateChatMessage(
    actor: AuthContext,
    liveClassId: string,
    messageId: string,
    action: 'APPROVE' | 'HIDE' | 'REMOVE',
    note: string | undefined,
    meta: RequestMeta,
  ) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);
    await this.assertModerator(actor, liveClass);

    const statusMap = {
      APPROVE: ModeratedMessageStatus.VISIBLE,
      HIDE: ModeratedMessageStatus.HIDDEN,
      REMOVE: ModeratedMessageStatus.REMOVED,
    } as const;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.liveClassChatMessage.update({
        where: { id: messageId },
        data: {
          status: statusMap[action],
          moderatedById: actor.userId,
          moderatedAt: new Date(),
          moderationNote: note ?? null,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: liveClass.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: `LIVE_CHAT_${action}`,
        entityType: 'LiveClassChatMessage',
        entityId: messageId,
        metadata: { liveClassId },
        ...meta,
      });
      return updated;
    });
  }

  async setParticipantMuted(
    actor: AuthContext,
    liveClassId: string,
    targetUserId: string,
    muted: boolean,
    meta: RequestMeta,
  ) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);
    await this.assertModerator(actor, liveClass);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.liveClassParticipant.update({
        where: { liveClassId_userId: { liveClassId, userId: targetUserId } },
        data: { isMuted: muted },
      });
      await writeAuditEvent(tx, {
        schoolId: liveClass.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: muted ? 'LIVE_PARTICIPANT_MUTED' : 'LIVE_PARTICIPANT_UNMUTED',
        entityType: 'LiveClass',
        entityId: liveClassId,
        metadata: { targetUserId },
        ...meta,
      });
      return updated;
    });
  }

  async removeParticipant(
    actor: AuthContext,
    liveClassId: string,
    targetUserId: string,
    meta: RequestMeta,
  ) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);
    await this.assertModerator(actor, liveClass);

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.liveClassParticipant.update({
        where: { liveClassId_userId: { liveClassId, userId: targetUserId } },
        data: { removedAt: now, leftAt: now },
      });
      await writeAuditEvent(tx, {
        schoolId: liveClass.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'LIVE_PARTICIPANT_REMOVED',
        entityType: 'LiveClass',
        entityId: liveClassId,
        metadata: { targetUserId },
        ...meta,
      });
      return updated;
    });
  }

  async setLocked(
    actor: AuthContext,
    liveClassId: string,
    locked: boolean,
    meta: RequestMeta,
  ) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);
    await this.assertModerator(actor, liveClass);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.liveClass.update({
        where: { id: liveClassId },
        data: { isLocked: locked },
      });
      await writeAuditEvent(tx, {
        schoolId: liveClass.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: locked ? 'LIVE_CLASS_LOCKED' : 'LIVE_CLASS_UNLOCKED',
        entityType: 'LiveClass',
        entityId: liveClassId,
        ...meta,
      });
      return updated;
    });
  }

  async endLiveClass(actor: AuthContext, liveClassId: string, meta: RequestMeta) {
    const liveClass = await this.prisma.liveClass.findUnique({ where: { id: liveClassId } });
    if (!liveClass) throw new NotFoundError('Live class not found');
    await this.assertSchoolActive(liveClass.schoolId);
    await this.assertModerator(actor, liveClass);

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.liveClass.update({
        where: { id: liveClassId },
        data: { status: LiveClassStatus.ENDED, recordingEnabled: false, endedAt: now },
      });
      await tx.liveClassRecording.updateMany({
        where: { liveClassId, status: LiveRecordingStatus.RECORDING },
        data: { status: LiveRecordingStatus.AVAILABLE, stoppedAt: now },
      });
      await writeAuditEvent(tx, {
        schoolId: liveClass.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'LIVE_CLASS_ENDED',
        entityType: 'LiveClass',
        entityId: liveClassId,
        ...meta,
      });
      return updated;
    });
  }
}
