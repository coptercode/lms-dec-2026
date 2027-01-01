const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { decryptField } = require('../../utils/crypto');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { getEmailProvider, defaultSmsProvider } = require('./providers');

async function getPreferences(userId) {
  const pref = await prisma.notificationPreference.findUnique({ where: { userId } });
  if (pref) return pref;
  return {
    userId,
    inAppEnabled: true,
    emailEnabled: false,
    smsEnabled: false,
    quietHoursStartMinute: null,
    quietHoursEndMinute: null,
    timezone: 'Asia/Kolkata',
    isDefault: true,
  };
}

function getLocalMinuteOfDay(date, timeZone = 'Asia/Kolkata') {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    return hour * 60 + minute;
  } catch {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }
}

function isWithinQuietHours(date, prefs) {
  if (
    !prefs ||
    prefs.quietHoursStartMinute === null ||
    prefs.quietHoursStartMinute === undefined ||
    prefs.quietHoursEndMinute === null ||
    prefs.quietHoursEndMinute === undefined
  ) {
    return false;
  }
  const start = prefs.quietHoursStartMinute;
  const end = prefs.quietHoursEndMinute;
  if (start === end) return false;
  const current = getLocalMinuteOfDay(date, prefs.timezone || 'Asia/Kolkata');
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight quiet window (e.g. 22:00 -> 07:00)
  return current >= start || current < end;
}

async function updatePreferences(userId, data) {
  return prisma.notificationPreference.upsert({
    where: { userId },
    update: data,
    create: {
      userId,
      inAppEnabled: data.inAppEnabled ?? true,
      emailEnabled: data.emailEnabled ?? false,
      smsEnabled: data.smsEnabled ?? false,
      quietHoursStartMinute: data.quietHoursStartMinute ?? null,
      quietHoursEndMinute: data.quietHoursEndMinute ?? null,
      timezone: data.timezone ?? 'Asia/Kolkata',
    },
  });
}

/**
 * Dispatches notification delivery records respecting the user's preferences and quiet hours.
 * Resolves real email/phone recipients from the database (never passes userId UUID as recipient).
 * Uses the configured email provider (Resend when configured, honest skipped Noop otherwise).
 */
async function dispatchNotification(notification, { emailProvider = null, smsProvider = defaultSmsProvider, now = new Date() } = {}) {
  const resolvedEmailProvider = emailProvider || getEmailProvider();
  const prefs = await getPreferences(notification.userId);
  const deliveries = [];
  const deferForQuietHours = !notification.isCritical && isWithinQuietHours(now, prefs);

  if (deferForQuietHours) {
    await prisma.notification.update({
      where: { id: notification.id },
      data: { deferredUntil: new Date(now.getTime() + 60 * 60 * 1000) },
    });
    await prisma.notificationDelivery.create({
      data: {
        notificationId: notification.id,
        channel: 'in_app',
        provider: 'in_app',
        status: 'skipped',
        errorMessage: 'Deferred due to quiet hours',
        attemptedAt: now,
      },
    });
    return prisma.notificationDelivery.findMany({
      where: { notificationId: notification.id },
      orderBy: { createdAt: 'asc' },
    });
  }

  if (prefs.inAppEnabled) {
    deliveries.push({
      notificationId: notification.id,
      channel: 'in_app',
      provider: 'in_app',
      status: 'sent',
      attemptedAt: now,
      deliveredAt: now,
    });
  } else {
    deliveries.push({
      notificationId: notification.id,
      channel: 'in_app',
      provider: 'in_app',
      status: 'skipped',
      errorMessage: 'Disabled by user preference',
      attemptedAt: now,
    });
  }

  let contact = { email: null, phone: null };
  if (prefs.emailEnabled || prefs.smsEnabled) {
    const userRow = await prisma.user.findUnique({
      where: { id: notification.userId },
      select: { email: true, phone: true },
    });
    contact.email = userRow?.email || null;
    if (prefs.smsEnabled && userRow?.phone) {
      try {
        contact.phone = decryptField(userRow.phone);
      } catch {
        contact.phone = null;
      }
    }
  }

  if (prefs.emailEnabled) {
    if (!contact?.email) {
      deliveries.push({
        notificationId: notification.id,
        channel: 'email',
        provider: resolvedEmailProvider.name,
        status: 'skipped',
        externalId: null,
        errorMessage: 'User has no email address on file',
        attemptedAt: now,
        deliveredAt: null,
      });
    } else {
      const result = await resolvedEmailProvider.send({
        to: contact.email,
        subject: notification.title,
        body: notification.body,
        metadata: notification.metadata,
      });
      deliveries.push({
        notificationId: notification.id,
        channel: 'email',
        provider: result.provider,
        status: result.status,
        externalId: result.externalId ?? null,
        errorMessage: result.errorMessage ?? null,
        attemptedAt: now,
        deliveredAt: result.status === 'sent' ? now : null,
      });
    }
  }

  if (prefs.smsEnabled) {
    if (!contact?.phone) {
      deliveries.push({
        notificationId: notification.id,
        channel: 'sms',
        provider: smsProvider.name,
        status: 'skipped',
        externalId: null,
        errorMessage: 'User has no phone number on file',
        attemptedAt: now,
        deliveredAt: null,
      });
    } else {
      const result = await smsProvider.send({
        to: contact.phone,
        body: notification.title,
        metadata: notification.metadata,
      });
      deliveries.push({
        notificationId: notification.id,
        channel: 'sms',
        provider: result.provider,
        status: result.status,
        externalId: result.externalId ?? null,
        errorMessage: result.errorMessage ?? null,
        attemptedAt: now,
        deliveredAt: result.status === 'sent' ? now : null,
      });
    }
  }

  if (deliveries.length > 0) {
    await prisma.notificationDelivery.createMany({ data: deliveries });
  }

  return prisma.notificationDelivery.findMany({
    where: { notificationId: notification.id },
    orderBy: { createdAt: 'asc' },
  });
}

async function listNotificationDeliveries(notificationId, userId) {
  const notif = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    select: { id: true },
  });
  if (!notif) throw new AppError(404, 'Notification not found');

  return prisma.notificationDelivery.findMany({
    where: { notificationId },
    orderBy: { createdAt: 'asc' },
  });
}

async function listNotifications(userId, query) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    userId,
    ...(query.isRead !== undefined ? { isRead: query.isRead === 'true' } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: { deliveries: true },
    }),
    prisma.notification.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function markNotificationRead(id, userId) {
  const existing = await prisma.notification.findFirst({ where: { id, userId } });
  if (!existing) throw new AppError(404, 'Notification not found');
  return prisma.notification.update({ where: { id }, data: { isRead: true } });
}

async function markAllNotificationsRead(userId) {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
  return { updatedCount: result.count };
}

async function listAuditLogs(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const fromDate = query.from ? new Date(query.from) : null;
  const toDate = query.to ? new Date(query.to) : null;
  if (fromDate && Number.isNaN(fromDate.getTime())) {
    throw new AppError(400, 'Invalid "from" date filter');
  }
  if (toDate && Number.isNaN(toDate.getTime())) {
    throw new AppError(400, 'Invalid "to" date filter');
  }
  const search = typeof query.search === 'string' ? query.search.trim() : '';

  const where = {
    ...(actor.role === 'super_admin' ? (schoolId ? { schoolId } : {}) : { schoolId }),
    ...(query.userId ? { userId: query.userId } : {}),
    ...(query.actorRole ? { actorRole: query.actorRole } : {}),
    ...(query.action ? { action: query.action } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(fromDate || toDate
      ? {
          createdAt: {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { action: { contains: search, mode: 'insensitive' } },
            { entityType: { contains: search, mode: 'insensitive' } },
            { reason: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true, email: true, role: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

/**
 * Creates and dispatches internal notifications for a scoped list of users in a school.
 * - Filters strictly to active users belonging to schoolId.
 * - Deduplicates repeated events using metadata.dedupeKey.
 * - Honors each user's notification preferences via dispatchNotification().
 * - Isolates failures so notification errors never corrupt primary business operations.
 */
async function createAndDispatchNotifications({
  schoolId,
  userIds,
  excludeUserId = null,
  title,
  body,
  type,
  metadata = {},
  dedupeKey = null,
  emailProvider = null,
  smsProvider = defaultSmsProvider,
}) {
  try {
    if (!schoolId || !Array.isArray(userIds) || userIds.length === 0) {
      return [];
    }

    const candidateIds = [...new Set(userIds.filter((id) => Boolean(id) && id !== excludeUserId))];
    if (candidateIds.length === 0) {
      return [];
    }

    const validUsers = await prisma.user.findMany({
      where: {
        id: { in: candidateIds },
        schoolId,
        isActive: true,
      },
      select: { id: true },
    });

    if (validUsers.length === 0) {
      return [];
    }

    let targetIds = validUsers.map((u) => u.id);

    if (dedupeKey) {
      const existing = await prisma.notification.findMany({
        where: {
          schoolId,
          type,
          userId: { in: targetIds },
          metadata: { path: ['dedupeKey'], equals: dedupeKey },
        },
        select: { userId: true },
      });
      const alreadyNotified = new Set(existing.map((e) => e.userId));
      targetIds = targetIds.filter((id) => !alreadyNotified.has(id));
    }

    if (targetIds.length === 0) {
      return [];
    }

    const payloadMetadata = dedupeKey ? { ...metadata, dedupeKey } : metadata;
    const created = [];

    for (const userId of targetIds) {
      try {
        const notif = await prisma.notification.create({
          data: {
            userId,
            schoolId,
            title,
            body,
            type,
            metadata: payloadMetadata,
          },
        });
        await dispatchNotification(notif, { emailProvider, smsProvider });
        created.push(notif);
      } catch (err) {
        console.error('Notification dispatch error:', err.message);
      }
    }

    return created;
  } catch (err) {
    console.error('Notification batch error:', err.message);
    return [];
  }
}

module.exports = {
  isWithinQuietHours,
  getPreferences,
  updatePreferences,
  dispatchNotification,
  createAndDispatchNotifications,
  listNotificationDeliveries,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  listAuditLogs,
};
