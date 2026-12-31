const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const {
  assertSchoolRecord,
  getTeacherAttendanceSectionIds,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');

const REMINDER_INCLUDE = {
  user: { select: { id: true, fullName: true, role: true } },
  createdBy: { select: { id: true, fullName: true, role: true } },
};

async function assertEntityInSchool(entityType, entityId, schoolId) {
  if (entityType === 'custom') return;
  const modelMap = {
    live_class: { model: 'liveClass', label: 'LiveClass' },
    assignment: { model: 'assignment', label: 'Assignment' },
    assessment: { model: 'assessment', label: 'Assessment' },
    calendar_event: { model: 'calendarEvent', label: 'CalendarEvent' },
  };
  const target = modelMap[entityType];
  if (!target) throw new AppError(400, 'Unsupported reminder entityType');
  await assertSchoolRecord(target.model, entityId, schoolId, target.label);
}

function buildStatusFilter(status) {
  if (status === 'dismissed') return { isDismissed: true };
  if (status === 'sent') return { isSent: true, isDismissed: false };
  if (status === 'pending') return { isSent: false, isDismissed: false };
  return {};
}

function deriveReminderStatus(r) {
  if (r.isDismissed) return 'dismissed';
  if (r.isSent) return 'sent';
  return 'pending';
}

function decorateReminder(r) {
  return {
    ...r,
    status: deriveReminderStatus(r),
  };
}

async function listReminders(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);

  let userIdFilter = actor.id;
  if (actor.role === 'super_admin') {
    if (query.userId) {
      userIdFilter = query.userId;
    } else if (query.scope === 'school') {
      userIdFilter = undefined;
    }
  } else if (query.userId && query.userId !== actor.id) {
    throw new AppError(403, 'You can only view your own reminders');
  }

  const where = {
    ...(schoolId ? { schoolId } : {}),
    ...(userIdFilter ? { userId: userIdFilter } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.entityId ? { entityId: query.entityId } : {}),
    ...(query.status ? buildStatusFilter(query.status) : {}),
    ...(query.from || query.to
      ? {
          remindAt: {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(query.to) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.reminder.findMany({
      where,
      skip,
      take: limit,
      orderBy: { remindAt: 'asc' },
      include: REMINDER_INCLUDE,
    }),
    prisma.reminder.count({ where }),
  ]);

  return paginatedResponse(items.map(decorateReminder), total, { page, limit });
}

async function getReminder(id, schoolId, actor) {
  const reminder = await prisma.reminder.findFirst({
    where: {
      id,
      ...(schoolId ? { schoolId } : {}),
    },
    include: REMINDER_INCLUDE,
  });
  if (!reminder) throw new AppError(404, 'Reminder not found');
  if (actor.role !== 'super_admin' && reminder.userId !== actor.id) {
    throw new AppError(403, 'You can only view your own reminders');
  }
  return decorateReminder(reminder);
}

async function createReminder(schoolId, data, actor, ipAddress) {
  const targetUserId = data.userId || actor.id;

  if (targetUserId !== actor.id) {
    if (actor.role === 'student' || actor.role === 'parent') {
      throw new AppError(403, 'You can only create reminders for yourself');
    }
    const recipient = await prisma.user.findFirst({
      where: { id: targetUserId, schoolId, isActive: true },
      include: { studentProfile: { select: { id: true, sectionId: true } } },
    });
    if (!recipient) {
      throw new AppError(404, 'Recipient user not found in this school');
    }
    if (actor.role === 'teacher') {
      const allowedSections = await getTeacherAttendanceSectionIds(actor, schoolId);
      if (
        recipient.role !== 'student' ||
        !recipient.studentProfile?.sectionId ||
        !allowedSections.includes(recipient.studentProfile.sectionId)
      ) {
        throw new AppError(403, 'Teachers can only create reminders for themselves or students in their assigned sections');
      }
    }
  }

  const remindAt = new Date(data.remindAt);
  if (Number.isNaN(remindAt.getTime())) {
    throw new AppError(400, 'Invalid remindAt value');
  }
  if (remindAt.getTime() < Date.now() - 60_000) {
    throw new AppError(400, 'remindAt must be in the future');
  }

  if (data.entityType !== 'custom') {
    await assertEntityInSchool(data.entityType, data.entityId, schoolId);
  }

  // Prevent duplicate active reminders for the same user & entity (or identical custom reminder)
  const duplicateWhere =
    data.entityType === 'custom'
      ? {
          userId: targetUserId,
          entityType: 'custom',
          title: data.title,
          remindAt,
          isDismissed: false,
        }
      : {
          userId: targetUserId,
          entityType: data.entityType,
          entityId: data.entityId,
          isSent: false,
          isDismissed: false,
        };

  const existing = await prisma.reminder.findFirst({ where: duplicateWhere, select: { id: true } });
  if (existing) {
    throw new AppError(409, 'An active reminder already exists for this user and target');
  }

  const created = await prisma.reminder.create({
    data: {
      schoolId: schoolId || null,
      userId: targetUserId,
      createdById: actor.id,
      title: data.title,
      message: data.message ?? null,
      remindAt,
      entityType: data.entityType,
      entityId: data.entityType === 'custom' ? null : data.entityId,
    },
    include: REMINDER_INCLUDE,
  });

  if (schoolId) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'REMINDER_CREATED',
      entityType: 'Reminder',
      entityId: created.id,
      metadata: {
        entityType: created.entityType,
        entityId: created.entityId,
        targetUserId,
      },
      ipAddress,
    });
  }

  return decorateReminder(created);
}

async function updateReminder(id, schoolId, data, actor) {
  const existing = await prisma.reminder.findFirst({
    where: { id, ...(schoolId ? { schoolId } : {}) },
  });
  if (!existing) throw new AppError(404, 'Reminder not found');
  if (actor.role !== 'super_admin' && existing.userId !== actor.id) {
    throw new AppError(403, 'You can only update your own reminders');
  }

  const editingScheduleOrContent =
    data.title !== undefined || data.message !== undefined || data.remindAt !== undefined;
  if (editingScheduleOrContent && (existing.isSent || existing.isDismissed)) {
    throw new AppError(400, 'Cannot modify a reminder that has already been sent or dismissed');
  }
  if (data.remindAt !== undefined && new Date(data.remindAt).getTime() < Date.now() - 60_000) {
    throw new AppError(400, 'remindAt must be in the future');
  }

  const updated = await prisma.reminder.update({
    where: { id },
    data: {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.message !== undefined ? { message: data.message } : {}),
      ...(data.remindAt !== undefined ? { remindAt: data.remindAt } : {}),
      ...(data.isDismissed !== undefined ? { isDismissed: data.isDismissed } : {}),
    },
    include: REMINDER_INCLUDE,
  });

  return decorateReminder(updated);
}

async function dismissReminder(id, schoolId, actor) {
  const existing = await prisma.reminder.findFirst({
    where: { id, ...(schoolId ? { schoolId } : {}) },
  });
  if (!existing) throw new AppError(404, 'Reminder not found');
  if (actor.role !== 'super_admin' && existing.userId !== actor.id) {
    throw new AppError(403, 'You can only dismiss your own reminders');
  }
  if (existing.isDismissed) {
    return decorateReminder(
      await prisma.reminder.findUnique({ where: { id }, include: REMINDER_INCLUDE })
    );
  }
  const updated = await prisma.reminder.update({
    where: { id },
    data: { isDismissed: true },
    include: REMINDER_INCLUDE,
  });
  return decorateReminder(updated);
}

async function markReminderSent(id, schoolId, actor, ipAddress) {
  const existing = await prisma.reminder.findFirst({
    where: { id, ...(schoolId ? { schoolId } : {}) },
  });
  if (!existing) throw new AppError(404, 'Reminder not found');
  if (existing.isDismissed) {
    throw new AppError(400, 'Cannot mark a dismissed reminder as sent');
  }
  if (existing.isSent) {
    throw new AppError(409, 'Reminder is already marked as sent');
  }

  const updated = await prisma.reminder.update({
    where: { id },
    data: { isSent: true, sentAt: new Date() },
    include: REMINDER_INCLUDE,
  });

  if (schoolId) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'REMINDER_MARKED_SENT',
      entityType: 'Reminder',
      entityId: id,
      metadata: { deliveryChannel: 'in_app_state_only', externalProviderConfigured: false },
      ipAddress,
    });
  }

  return decorateReminder(updated);
}

async function listDueReminders(schoolId) {
  const now = new Date();
  const items = await prisma.reminder.findMany({
    where: {
      ...(schoolId ? { schoolId } : {}),
      isSent: false,
      isDismissed: false,
      remindAt: { lte: now },
    },
    orderBy: { remindAt: 'asc' },
    include: REMINDER_INCLUDE,
  });
  return items.map(decorateReminder);
}

async function deleteReminder(id, schoolId, actor) {
  const existing = await prisma.reminder.findFirst({
    where: { id, ...(schoolId ? { schoolId } : {}) },
  });
  if (!existing) throw new AppError(404, 'Reminder not found');
  if (actor.role !== 'super_admin' && existing.userId !== actor.id) {
    throw new AppError(403, 'You can only delete your own reminders');
  }
  await prisma.reminder.delete({ where: { id } });
}

module.exports = {
  listReminders,
  getReminder,
  createReminder,
  updateReminder,
  dismissReminder,
  markReminderSent,
  listDueReminders,
  deleteReminder,
};
