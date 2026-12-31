import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  EnrolmentStatus,
  GuardianLinkStatus,
  MeetingRequestStatus,
  MessageChannelType,
  ModeratedMessageStatus,
  ModerationActionType,
  ParentConcernStatus,
  RoleCode,
  SchoolStatus,
  SelectionStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { hasRole, isSuperAdmin } from '../../shared/rbac/policies.js';

export interface RequestMeta {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

function primaryRole(actor: AuthContext): string {
  return actor.roles[0]?.code ?? 'USER';
}

export class CommunicationService {
  constructor(private readonly prisma: PrismaClient) {}

  private async assertSchoolActive(schoolId: string): Promise<void> {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { status: true },
    });
    if (!school || school.status === SchoolStatus.SUSPENDED) {
      throw new ForbiddenError('School is suspended; messaging is unavailable', {
        code: 'SCHOOL_SUSPENDED',
      });
    }
  }

  private async isConsentedParentOf(schoolId: string, parentUserId: string, studentUserId: string): Promise<boolean> {
    const link = await this.prisma.guardianLink.findFirst({
      where: {
        schoolId,
        guardianUserId: parentUserId,
        studentUserId,
        status: GuardianLinkStatus.APPROVED,
        consents: { some: { granted: true, revokedAt: null } },
      },
      select: { id: true },
    });
    return link !== null;
  }

  /**
   * Computes current channel membership dynamically from active TeacherAllocation
   * and active Enrolment + StudentSubjectSelection. Losing allocation or withdrawing
   * immediately removes access.
   */
  private async resolveCurrentMembers(channel: {
    schoolId: string;
    sectionId: string | null;
    subjectId: string | null;
    channelType: MessageChannelType;
  }) {
    if (!channel.sectionId || !channel.subjectId) {
      return { teacherIds: new Set<string>(), studentIds: new Set<string>(), parentIds: new Set<string>() };
    }

    const [allocations, enrolments] = await Promise.all([
      this.prisma.teacherAllocation.findMany({
        where: {
          schoolId: channel.schoolId,
          sectionId: channel.sectionId,
          subjectId: channel.subjectId,
          status: AllocationStatus.ACTIVE,
          OR: [{ endedAt: null }, { endedAt: { gt: new Date() } }],
        },
        select: { teacherUserId: true },
      }),
      this.prisma.enrolment.findMany({
        where: {
          schoolId: channel.schoolId,
          sectionId: channel.sectionId,
          status: EnrolmentStatus.ACTIVE,
          subjectSelections: {
            some: { subjectId: channel.subjectId, status: SelectionStatus.ACTIVE },
          },
        },
        select: { studentUserId: true },
      }),
    ]);

    const teacherIds = new Set(allocations.map((a) => a.teacherUserId));
    const studentIds = new Set(enrolments.map((e) => e.studentUserId));

    const parentIds = new Set<string>();
    if (channel.channelType === MessageChannelType.TEACHER_PARENT && studentIds.size > 0) {
      const links = await this.prisma.guardianLink.findMany({
        where: {
          schoolId: channel.schoolId,
          studentUserId: { in: [...studentIds] },
          status: GuardianLinkStatus.APPROVED,
          consents: { some: { granted: true, revokedAt: null } },
        },
        select: { guardianUserId: true },
      });
      for (const l of links) parentIds.add(l.guardianUserId);
    }

    return { teacherIds, studentIds, parentIds };
  }

  private async assertChannelAccess(
    actor: AuthContext,
    channel: {
      id: string;
      schoolId: string;
      sectionId: string | null;
      subjectId: string | null;
      channelType: MessageChannelType;
    },
    options?: { allowUnsafeForRecovery?: boolean },
  ): Promise<{ isModerator: boolean }> {
    await this.assertSchoolActive(channel.schoolId);
    if (actor.schoolId !== channel.schoolId && !isSuperAdmin(actor)) {
      throw new ForbiddenError('Cannot access channels from another school');
    }

    // Rule: Students are NEVER allowed in TEACHER_PARENT channels
    if (
      channel.channelType === MessageChannelType.TEACHER_PARENT &&
      hasRole(actor, RoleCode.STUDENT) &&
      !hasRole(actor, RoleCode.PARENT) &&
      !hasRole(actor, RoleCode.SCHOOL_ADMIN) &&
      !hasRole(actor, RoleCode.COORDINATOR)
    ) {
      throw new ForbiddenError('Students are not permitted in TEACHER_PARENT channels');
    }

    const members = await this.resolveCurrentMembers(channel);
    const isStaffMod =
      isSuperAdmin(actor) ||
      hasRole(actor, RoleCode.SCHOOL_ADMIN) ||
      hasRole(actor, RoleCode.COORDINATOR);
    const isAllocTeacher = hasRole(actor, RoleCode.TEACHER) && members.teacherIds.has(actor.userId);
    const isEnrolledStudent =
      channel.channelType !== MessageChannelType.TEACHER_PARENT &&
      hasRole(actor, RoleCode.STUDENT) &&
      members.studentIds.has(actor.userId);
    const isConsentedParent =
      channel.channelType === MessageChannelType.TEACHER_PARENT &&
      hasRole(actor, RoleCode.PARENT) &&
      members.parentIds.has(actor.userId);

    if (!isStaffMod && !isAllocTeacher && !isEnrolledStudent && !isConsentedParent) {
      throw new ForbiddenError('Not an active member of this channel');
    }

    // Rule: No channel may leave one adult alone with one student (including after others leave, are muted, or are removed)
    if (
      !options?.allowUnsafeForRecovery &&
      channel.channelType !== MessageChannelType.TEACHER_PARENT &&
      members.teacherIds.size === 1
    ) {
      const mutes = await this.prisma.messageChannelMute.findMany({
        where: { channelId: channel.id },
        select: { userId: true },
      });
      const mutedIds = new Set(mutes.map((m) => m.userId));
      const activeUnmutedStudents = [...members.studentIds].filter((id) => !mutedIds.has(id));
      if (members.studentIds.size === 1 || activeUnmutedStudents.length === 1) {
        throw new ForbiddenError(
          'Channel is unavailable because it cannot leave one adult alone with one student',
          { code: 'UNSAFE_ONE_ON_ONE_CHANNEL' },
        );
      }
    }

    return { isModerator: isStaffMod || isAllocTeacher };
  }

  async createChannel(
    actor: AuthContext,
    input: {
      channelType: MessageChannelType;
      sectionId: string;
      subjectId: string;
      title: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = actor.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope required');
    await this.assertSchoolActive(schoolId);

    const isStaff = hasRole(actor, RoleCode.SCHOOL_ADMIN) || hasRole(actor, RoleCode.COORDINATOR);
    const alloc = await this.prisma.teacherAllocation.findFirst({
      where: {
        schoolId,
        teacherUserId: actor.userId,
        sectionId: input.sectionId,
        subjectId: input.subjectId,
        status: AllocationStatus.ACTIVE,
        OR: [{ endedAt: null }, { endedAt: { gt: new Date() } }],
      },
      select: { id: true },
    });
    if (!isStaff && (!hasRole(actor, RoleCode.TEACHER) || !alloc)) {
      throw new ForbiddenError('Only an allocated teacher, coordinator, or school admin may create channels');
    }

    return this.prisma.$transaction(async (tx) => {
      const channel = await tx.messageChannel.create({
        data: {
          schoolId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
          channelType: input.channelType,
          title: input.title.trim(),
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'MESSAGE_CHANNEL_CREATED',
        entityType: 'MessageChannel',
        entityId: channel.id,
        metadata: { channelType: input.channelType, sectionId: input.sectionId, subjectId: input.subjectId },
        ...meta,
      });
      return channel;
    });
  }

  async listChannels(actor: AuthContext) {
    if (!actor.schoolId) throw new ForbiddenError('School scope required');
    await this.assertSchoolActive(actor.schoolId);

    const channels = await this.prisma.messageChannel.findMany({
      where: { schoolId: actor.schoolId },
      orderBy: { createdAt: 'desc' },
    });

    const visible = [];
    for (const ch of channels) {
      try {
        await this.assertChannelAccess(actor, ch);
        visible.push(ch);
      } catch {
        // Skip channels the caller is not currently allowed to access
      }
    }
    return visible;
  }

  async postMessage(actor: AuthContext, channelId: string, body: string) {
    const channel = await this.prisma.messageChannel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundError('Channel not found');
    const { isModerator } = await this.assertChannelAccess(actor, channel);

    if (channel.isLocked && !isModerator) {
      throw new ForbiddenError('Channel is locked');
    }

    const mute = await this.prisma.messageChannelMute.findUnique({
      where: { channelId_userId: { channelId, userId: actor.userId } },
    });
    if (mute) {
      throw new ForbiddenError('You are muted in this channel');
    }

    // Pre-moderation: ALL messages start as PENDING_MODERATION before others see them
    return this.prisma.message.create({
      data: {
        channelId,
        senderUserId: actor.userId,
        body: body.trim(),
        status: ModeratedMessageStatus.PENDING_MODERATION,
      },
    });
  }

  async listMessages(actor: AuthContext, channelId: string) {
    const channel = await this.prisma.messageChannel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundError('Channel not found');
    const { isModerator } = await this.assertChannelAccess(actor, channel);

    if (isModerator) {
      return this.prisma.message.findMany({
        where: { channelId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      });
    }

    return this.prisma.message.findMany({
      where: {
        channelId,
        deletedAt: null,
        OR: [
          { status: ModeratedMessageStatus.VISIBLE },
          { senderUserId: actor.userId },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async moderateMessage(
    actor: AuthContext,
    messageId: string,
    action: 'APPROVE' | 'HIDE' | 'REMOVE',
    reason: string | undefined,
    meta: RequestMeta,
  ) {
    const msg = await this.prisma.message.findUnique({
      where: { id: messageId },
      include: { channel: true },
    });
    if (!msg) throw new NotFoundError('Message not found');
    const { isModerator } = await this.assertChannelAccess(actor, msg.channel);
    if (!isModerator) throw new ForbiddenError('Moderator permission required');

    const statusMap = {
      APPROVE: ModeratedMessageStatus.VISIBLE,
      HIDE: ModeratedMessageStatus.HIDDEN,
      REMOVE: ModeratedMessageStatus.REMOVED,
    } as const;
    const actionMap = {
      APPROVE: ModerationActionType.APPROVE,
      HIDE: ModerationActionType.HIDE,
      REMOVE: ModerationActionType.REMOVE,
    } as const;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.message.update({
        where: { id: messageId },
        data: { status: statusMap[action] },
      });
      await tx.moderationAction.create({
        data: {
          schoolId: msg.channel.schoolId,
          messageId,
          actorId: actor.userId,
          action: actionMap[action],
          reason: reason ?? null,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: msg.channel.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: `MESSAGE_${action}`,
        entityType: 'Message',
        entityId: messageId,
        reason,
        ...meta,
      });
      return updated;
    });
  }

  async reportMessage(actor: AuthContext, messageId: string, reason: string, meta: RequestMeta) {
    const msg = await this.prisma.message.findUnique({
      where: { id: messageId },
      include: { channel: true },
    });
    if (!msg) throw new NotFoundError('Message not found');
    await this.assertChannelAccess(actor, msg.channel);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.message.update({
        where: { id: messageId },
        data: { reportedCount: { increment: 1 } },
      });
      await tx.moderationAction.create({
        data: {
          schoolId: msg.channel.schoolId,
          messageId,
          actorId: actor.userId,
          action: ModerationActionType.REPORT,
          reason,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: msg.channel.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'MESSAGE_REPORTED',
        entityType: 'Message',
        entityId: messageId,
        reason,
        ...meta,
      });
      return updated;
    });
  }

  async setChannelMute(
    actor: AuthContext,
    channelId: string,
    targetUserId: string,
    muted: boolean,
    reason: string | undefined,
    meta: RequestMeta,
  ) {
    const channel = await this.prisma.messageChannel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundError('Channel not found');
    const { isModerator } = await this.assertChannelAccess(actor, channel, {
      allowUnsafeForRecovery: true,
    });
    if (!isModerator) throw new ForbiddenError('Moderator permission required');

    return this.prisma.$transaction(async (tx) => {
      if (muted) {
        await tx.messageChannelMute.upsert({
          where: { channelId_userId: { channelId, userId: targetUserId } },
          create: { channelId, userId: targetUserId, mutedById: actor.userId, reason: reason ?? null },
          update: { mutedById: actor.userId, reason: reason ?? null },
        });
      } else {
        await tx.messageChannelMute.deleteMany({
          where: { channelId, userId: targetUserId },
        });
      }
      await writeAuditEvent(tx, {
        schoolId: channel.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: muted ? 'CHANNEL_USER_MUTED' : 'CHANNEL_USER_UNMUTED',
        entityType: 'MessageChannel',
        entityId: channelId,
        metadata: { targetUserId },
        ...meta,
      });
      return { channelId, userId: targetUserId, muted };
    });
  }

  async setChannelLock(actor: AuthContext, channelId: string, locked: boolean, meta: RequestMeta) {
    const channel = await this.prisma.messageChannel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundError('Channel not found');
    const { isModerator } = await this.assertChannelAccess(actor, channel, {
      allowUnsafeForRecovery: true,
    });
    if (!isModerator) throw new ForbiddenError('Moderator permission required');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.messageChannel.update({
        where: { id: channelId },
        data: { isLocked: locked },
      });
      await writeAuditEvent(tx, {
        schoolId: channel.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: locked ? 'CHANNEL_LOCKED' : 'CHANNEL_UNLOCKED',
        entityType: 'MessageChannel',
        entityId: channelId,
        ...meta,
      });
      return updated;
    });
  }

  // ---------------------------------------------------------------------------
  // Parent contact: meeting requests, notices/acks, concerns
  // ---------------------------------------------------------------------------

  async createMeetingRequest(
    actor: AuthContext,
    input: {
      teacherUserId: string;
      studentUserId: string;
      proposedStartAt: string;
      topic: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = actor.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope required');
    await this.assertSchoolActive(schoolId);

    if (!hasRole(actor, RoleCode.PARENT)) {
      throw new ForbiddenError('Only parents may submit meeting requests');
    }
    const ok = await this.isConsentedParentOf(schoolId, actor.userId, input.studentUserId);
    if (!ok) {
      throw new ForbiddenError('Approved guardian link with active consent is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const req = await tx.meetingRequest.create({
        data: {
          schoolId,
          parentUserId: actor.userId,
          teacherUserId: input.teacherUserId,
          studentUserId: input.studentUserId,
          proposedStartAt: new Date(input.proposedStartAt),
          topic: input.topic.trim(),
          status: MeetingRequestStatus.PENDING,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: RoleCode.PARENT,
        action: 'MEETING_REQUEST_CREATED',
        entityType: 'MeetingRequest',
        entityId: req.id,
        metadata: { teacherUserId: input.teacherUserId, studentUserId: input.studentUserId },
        ...meta,
      });
      return req;
    });
  }

  async decideMeetingRequest(
    actor: AuthContext,
    meetingId: string,
    decision: 'CONFIRM' | 'DECLINE' | 'CANCEL',
    teacherNote: string | undefined,
    meta: RequestMeta,
  ) {
    const req = await this.prisma.meetingRequest.findUnique({ where: { id: meetingId } });
    if (!req) throw new NotFoundError('Meeting request not found');
    await this.assertSchoolActive(req.schoolId);

    const isStaff =
      (hasRole(actor, RoleCode.SCHOOL_ADMIN) || hasRole(actor, RoleCode.COORDINATOR)) &&
      actor.schoolId === req.schoolId;
    const isTargetTeacher = req.teacherUserId === actor.userId;
    const isOwnerParent = req.parentUserId === actor.userId && decision === 'CANCEL';

    if (!isStaff && !isTargetTeacher && !isOwnerParent) {
      throw new ForbiddenError('Not authorized to decide this meeting request');
    }
    if (req.status !== MeetingRequestStatus.PENDING) {
      throw new ConflictError('Meeting request is no longer pending');
    }

    const statusMap = {
      CONFIRM: MeetingRequestStatus.CONFIRMED,
      DECLINE: MeetingRequestStatus.DECLINED,
      CANCEL: MeetingRequestStatus.CANCELLED,
    } as const;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.meetingRequest.update({
        where: { id: meetingId },
        data: {
          status: statusMap[decision],
          teacherNote: teacherNote ?? null,
          decidedById: actor.userId,
          decidedAt: new Date(),
        },
      });
      await writeAuditEvent(tx, {
        schoolId: req.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: `MEETING_REQUEST_${decision}`,
        entityType: 'MeetingRequest',
        entityId: meetingId,
        ...meta,
      });
      return updated;
    });
  }

  async createNotice(
    actor: AuthContext,
    input: { title: string; body: string; targetSectionId?: string },
    meta: RequestMeta,
  ) {
    const schoolId = actor.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope required');
    await this.assertSchoolActive(schoolId);

    if (
      !hasRole(actor, RoleCode.SCHOOL_ADMIN) &&
      !hasRole(actor, RoleCode.COORDINATOR) &&
      !hasRole(actor, RoleCode.TEACHER)
    ) {
      throw new ForbiddenError('Only school staff may publish notices');
    }

    return this.prisma.$transaction(async (tx) => {
      const notice = await tx.schoolNotice.create({
        data: {
          schoolId,
          targetSectionId: input.targetSectionId ?? null,
          title: input.title.trim(),
          body: input.body.trim(),
          publishedById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'SCHOOL_NOTICE_PUBLISHED',
        entityType: 'SchoolNotice',
        entityId: notice.id,
        ...meta,
      });
      return notice;
    });
  }

  async acknowledgeNotice(actor: AuthContext, noticeId: string) {
    const notice = await this.prisma.schoolNotice.findUnique({ where: { id: noticeId } });
    if (!notice) throw new NotFoundError('Notice not found');
    await this.assertSchoolActive(notice.schoolId);
    if (actor.schoolId !== notice.schoolId) {
      throw new ForbiddenError('Cannot acknowledge notices from another school');
    }
    return this.prisma.noticeAcknowledgment.upsert({
      where: { noticeId_userId: { noticeId, userId: actor.userId } },
      create: { noticeId, userId: actor.userId },
      update: {},
    });
  }

  async createConcern(
    actor: AuthContext,
    input: { studentUserId: string; category: string; subject: string; description: string },
    meta: RequestMeta,
  ) {
    const schoolId = actor.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope required');
    await this.assertSchoolActive(schoolId);

    if (!hasRole(actor, RoleCode.PARENT)) {
      throw new ForbiddenError('Only parents may submit concerns');
    }
    const ok = await this.isConsentedParentOf(schoolId, actor.userId, input.studentUserId);
    if (!ok) {
      throw new ForbiddenError('Approved guardian link with active consent is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const concern = await tx.parentConcern.create({
        data: {
          schoolId,
          parentUserId: actor.userId,
          studentUserId: input.studentUserId,
          category: input.category.trim(),
          subject: input.subject.trim(),
          description: input.description.trim(),
          status: ParentConcernStatus.OPEN,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: RoleCode.PARENT,
        action: 'PARENT_CONCERN_SUBMITTED',
        entityType: 'ParentConcern',
        entityId: concern.id,
        metadata: { studentUserId: input.studentUserId, category: input.category },
        ...meta,
      });
      return concern;
    });
  }

  async listConcerns(actor: AuthContext) {
    if (!actor.schoolId && !isSuperAdmin(actor)) {
      throw new ForbiddenError('School scope required');
    }
    if (actor.schoolId) await this.assertSchoolActive(actor.schoolId);

    if (
      isSuperAdmin(actor) ||
      hasRole(actor, RoleCode.SCHOOL_ADMIN) ||
      hasRole(actor, RoleCode.COORDINATOR)
    ) {
      return this.prisma.parentConcern.findMany({
        where: actor.schoolId ? { schoolId: actor.schoolId } : undefined,
        orderBy: { createdAt: 'desc' },
      });
    }
    if (hasRole(actor, RoleCode.PARENT)) {
      return this.prisma.parentConcern.findMany({
        where: { schoolId: actor.schoolId ?? undefined, parentUserId: actor.userId },
        orderBy: { createdAt: 'desc' },
      });
    }
    throw new ForbiddenError('Not authorized to view parent concerns');
  }
}
