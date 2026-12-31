import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import {
  DeliveryStatus,
  NotificationChannel,
  NotificationStatus,
} from '../../generated/prisma/client.js';
import type { NotificationProvider } from './notification-provider.js';

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Generic non-sensitive notification templates.
 * SMS and email bodies NEVER contain marks, scores, grades, or sensitive details.
 */
export const NOTIFICATION_TEMPLATES = {
  ASSIGNMENT_PUBLISHED: {
    subject: 'New assignment published',
    body: 'A new assignment has been published in your LMS portal. Please sign in to view details.',
  },
  ASSIGNMENT_DUE_SOON: {
    subject: 'Assignment due soon',
    body: 'You have an assignment due soon. Please sign in to your LMS portal to submit on time.',
  },
  FEEDBACK_PUBLISHED: {
    subject: 'Assignment feedback available',
    body: 'Feedback for your assignment submission is now available. Please sign in to your LMS portal.',
  },
  STUDENT_ABSENT: {
    subject: 'Attendance alert',
    body: 'An attendance absence has been recorded for your linked learner. Please sign in to view details.',
  },
  RESULT_RELEASED: {
    subject: 'Assessment results released',
    body: 'Results for an assessment have been released. Please sign in to your LMS portal to view your report.',
  },
  CHAPTER_UNLOCKED: {
    subject: 'New chapter unlocked',
    body: 'A new chapter is now available in your LMS portal. Please sign in to continue learning.',
  },
  OVERRIDE_APPROVED: {
    subject: 'Progression review updated',
    body: 'A progression review request has been approved. Please sign in to your LMS portal for details.',
  },
  OVERRIDE_REJECTED: {
    subject: 'Progression review updated',
    body: 'A progression review request has been declined. Please sign in to your LMS portal for details.',
  },
} as const;

export type TemplateKey = keyof typeof NOTIFICATION_TEMPLATES;

/**
 * Computes whether `now` falls within a user's quiet hours (supporting overnight windows
 * such as 22:00 -> 07:00). If so, returns the UTC Date when quiet hours end.
 */
export function getQuietHoursDeferUntil(
  now: Date,
  startMinute: number | null | undefined,
  endMinute: number | null | undefined,
): Date | null {
  if (startMinute == null || endMinute == null || startMinute === endMinute) {
    return null;
  }

  const currentMinute = now.getUTCHours() * 60 + now.getUTCMinutes();
  const isOvernight = startMinute > endMinute;
  const inQuiet = isOvernight
    ? currentMinute >= startMinute || currentMinute < endMinute
    : currentMinute >= startMinute && currentMinute < endMinute;

  if (!inQuiet) return null;

  const endDate = new Date(now);
  endDate.setUTCHours(Math.floor(endMinute / 60), endMinute % 60, 0, 0);
  if (endDate <= now) {
    endDate.setUTCDate(endDate.getUTCDate() + 1);
  }
  return endDate;
}

/**
 * Queues a notification row INSIDE the caller's database transaction (transactional outbox).
 * Uses `idempotencyKey` so duplicate enqueues never create duplicate notifications.
 */
export async function queueNotificationTx(
  client: DbClient,
  input: {
    schoolId: string | null;
    recipientUserId: string;
    channel?: NotificationChannel;
    templateKey: TemplateKey;
    idempotencyKey: string;
    isCritical?: boolean;
    maxRetries?: number;
    scheduledFor?: Date;
  },
): Promise<void> {
  const tpl = NOTIFICATION_TEMPLATES[input.templateKey];
  await client.notification.upsert({
    where: { idempotencyKey: input.idempotencyKey },
    update: {},
    create: {
      schoolId: input.schoolId,
      recipientUserId: input.recipientUserId,
      channel: input.channel ?? NotificationChannel.EMAIL,
      templateKey: input.templateKey,
      subject: tpl.subject,
      body: tpl.body,
      isCritical: input.isCritical ?? false,
      status: NotificationStatus.QUEUED,
      scheduledFor: input.scheduledFor ?? new Date(),
      maxRetries: input.maxRetries ?? 3,
      idempotencyKey: input.idempotencyKey,
    },
  });
}

/**
 * Processes due notifications with quiet-hours deferral, critical bypass,
 * retry tracking, and delivery logging.
 */
export async function processDueNotifications(
  prisma: PrismaClient,
  provider: NotificationProvider,
  now = new Date(),
  options?: { recipientUserId?: string; idempotencyKey?: string },
): Promise<{ sent: number; deferred: number; failed: number }> {
  const due = await prisma.notification.findMany({
    where: {
      status: { in: [NotificationStatus.QUEUED, NotificationStatus.DEFERRED_QUIET_HOURS] },
      scheduledFor: { lte: now },
      ...(options?.recipientUserId ? { recipientUserId: options.recipientUserId } : {}),
      ...(options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
    },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });

  let sent = 0;
  let deferred = 0;
  let failed = 0;

  for (const notif of due) {
    if (notif.attemptCount >= notif.maxRetries) {
      await prisma.notification.update({
        where: { id: notif.id },
        data: { status: NotificationStatus.FAILED },
      });
      failed += 1;
      continue;
    }

    const pref = await prisma.notificationPreference.findUnique({
      where: {
        userId_channel: { userId: notif.recipientUserId, channel: notif.channel },
      },
    });

    if (pref && !pref.enabled && !notif.isCritical) {
      await prisma.notification.update({
        where: { id: notif.id },
        data: { status: NotificationStatus.FAILED },
      });
      failed += 1;
      continue;
    }

    // Critical alerts ignore quiet hours
    if (!notif.isCritical && pref) {
      const deferUntil = getQuietHoursDeferUntil(
        now,
        pref.quietHoursStartMinute,
        pref.quietHoursEndMinute,
      );
      if (deferUntil) {
        await prisma.notification.update({
          where: { id: notif.id },
          data: {
            status: NotificationStatus.DEFERRED_QUIET_HOURS,
            scheduledFor: deferUntil,
          },
        });
        deferred += 1;
        continue;
      }
    }

    const attemptNumber = notif.attemptCount + 1;
    try {
      await provider.send({
        notificationId: notif.id,
        recipientUserId: notif.recipientUserId,
        channel: notif.channel,
        subject: notif.subject,
        body: notif.body,
      });

      await prisma.$transaction(async (tx) => {
        await tx.notificationDelivery.create({
          data: {
            notificationId: notif.id,
            attemptNumber,
            provider: provider.name,
            status: DeliveryStatus.SENT,
          },
        });
        await tx.notification.update({
          where: { id: notif.id },
          data: {
            status: NotificationStatus.SENT,
            attemptCount: attemptNumber,
            sentAt: new Date(),
          },
        });
      });
      sent += 1;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const exhausted = attemptNumber >= notif.maxRetries;
      await prisma.$transaction(async (tx) => {
        await tx.notificationDelivery.create({
          data: {
            notificationId: notif.id,
            attemptNumber,
            provider: provider.name,
            status: DeliveryStatus.FAILED,
            errorMessage,
          },
        });
        await tx.notification.update({
          where: { id: notif.id },
          data: {
            status: exhausted ? NotificationStatus.FAILED : NotificationStatus.QUEUED,
            attemptCount: attemptNumber,
            scheduledFor: exhausted ? notif.scheduledFor : new Date(now.getTime() + 1000 * attemptNumber),
          },
        });
      });
      failed += 1;
    }
  }

  return { sent, deferred, failed };
}
