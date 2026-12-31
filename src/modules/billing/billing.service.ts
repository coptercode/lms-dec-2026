import crypto from 'node:crypto';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import {
  BillingCycle,
  CouponDiscountType,
  InvoiceKind,
  InvoiceStatus,
  PaymentStatus,
  RefundStatus,
  RoleCode,
  SubscriptionStatus,
  UserStatus,
  WebhookEventStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import {
  type PaymentProvider,
  verifyWebhookSignature,
} from '../../shared/billing/payment-provider.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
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

/**
 * Subscription access policy by status.
 * Academic history (grades, progression, attendance, practicals, portfolios, exports, DSR)
 * is NEVER blocked by any subscription status.
 */
export const SUBSCRIPTION_ACCESS_POLICY = {
  TRIAL: { allowNewUsers: true, allowNewContent: true, allowHistoryRead: true },
  ACTIVE: { allowNewUsers: true, allowNewContent: true, allowHistoryRead: true },
  PAST_DUE: { allowNewUsers: false, allowNewContent: true, allowHistoryRead: true },
  GRACE: { allowNewUsers: false, allowNewContent: false, allowHistoryRead: true },
  SUSPENDED: { allowNewUsers: false, allowNewContent: false, allowHistoryRead: true },
  CANCELLED: { allowNewUsers: false, allowNewContent: false, allowHistoryRead: true },
  EXPIRED: { allowNewUsers: false, allowNewContent: false, allowHistoryRead: true },
  REFUNDED: { allowNewUsers: false, allowNewContent: false, allowHistoryRead: true },
} as const;

/**
 * Server-side integer-paise tax & rounding calculation.
 * Rounding rule: half-up (`Math.round`) to nearest paisa — needs accountant approval.
 * Upgrade charging rule: full new-plan period charge on upgrade; plan switches only
 * after verified webhook confirms CAPTURED (proration — needs accountant approval).
 */
export function calculateInvoiceAmountsPaise(params: {
  subtotalPaise: number;
  taxRateBps: number;
  coupon?: { discountType: CouponDiscountType; value: number } | null;
}): { subtotalPaise: number; discountPaise: number; taxPaise: number; totalPaise: number } {
  const subtotalPaise = Math.max(0, Math.trunc(params.subtotalPaise));
  let discountPaise = 0;

  if (params.coupon) {
    if (params.coupon.discountType === CouponDiscountType.PERCENT) {
      discountPaise = Math.round((subtotalPaise * params.coupon.value) / 100);
    } else {
      discountPaise = params.coupon.value;
    }
    discountPaise = Math.min(subtotalPaise, Math.max(0, discountPaise));
  }

  const taxablePaise = subtotalPaise - discountPaise;
  const taxPaise = Math.round((taxablePaise * params.taxRateBps) / 10_000);
  const totalPaise = taxablePaise + taxPaise;

  return { subtotalPaise, discountPaise, taxPaise, totalPaise };
}

/**
 * Billable seat definition: users with status ACTIVE or INVITED and isAnonymized = false.
 * Excludes SUSPENDED and anonymized/deleted users.
 */
export async function countBillableSeats(
  tx: Prisma.TransactionClient,
  schoolId: string,
): Promise<number> {
  return tx.user.count({
    where: {
      schoolId,
      isAnonymized: false,
      status: { in: [UserStatus.ACTIVE, UserStatus.INVITED] },
    },
  });
}

/**
 * Atomically checks that adding `additionalSeats` stays within the school's subscription
 * seatLimit (if the school has a subscription record). Serialized with pg_advisory_xact_lock.
 */
export async function assertSeatsAvailable(
  tx: Prisma.TransactionClient,
  schoolId: string,
  additionalSeats: number,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`seat:${schoolId}`}))`;
  const sub = await tx.subscription.findUnique({ where: { schoolId } });
  if (!sub) return; // Schools without a subscription (legacy/demo) are not blocked

  if (!SUBSCRIPTION_ACCESS_POLICY[sub.status].allowNewUsers) {
    throw new ForbiddenError(`Cannot add users while subscription status is ${sub.status}`, {
      code: 'SUBSCRIPTION_BLOCKS_SEATS',
    });
  }

  const used = await countBillableSeats(tx, schoolId);
  if (used + additionalSeats > sub.seatLimit) {
    throw new ConflictError(
      `Seat limit exceeded: ${String(used)} used + ${String(additionalSeats)} requested > ${String(sub.seatLimit)} limit`,
      { code: 'SEAT_LIMIT_EXCEEDED', used, requested: additionalSeats, seatLimit: sub.seatLimit },
    );
  }
}

const PAYMENT_STATUS_RANK: Record<PaymentStatus, number> = {
  CREATED: 1,
  AUTHORIZED: 2,
  FAILED: 2,
  CAPTURED: 3,
  REFUNDED: 4,
};

function primaryRole(actor: AuthContext): string {
  return actor.roles[0]?.code ?? 'USER';
}

function addBillingPeriod(from: Date, cycle: BillingCycle): Date {
  const next = new Date(from.getTime());
  if (cycle === BillingCycle.YEARLY) {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next;
}

const CHECKOUT_TTL_MS = 30 * 60 * 1000;
const PAST_DUE_DAYS = 7;
const GRACE_DAYS = 7;

export class BillingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
    private readonly provider: PaymentProvider,
  ) {}

  async listPlans() {
    return this.prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { pricePaise: 'asc' },
    });
  }

  async createPlan(
    actor: AuthContext,
    input: {
      code: string;
      name: string;
      pricePaise: number;
      currency: string;
      billingCycle: BillingCycle;
      maxSeats: number;
      taxRateBps: number;
      trialDays: number;
    },
    meta: RequestMeta,
  ) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may create billing plans');
    }
    return this.prisma.$transaction(async (tx) => {
      const plan = await tx.plan.create({
        data: {
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
          pricePaise: input.pricePaise,
          currency: input.currency.toUpperCase(),
          billingCycle: input.billingCycle,
          maxSeats: input.maxSeats,
          taxRateBps: input.taxRateBps,
          trialDays: input.trialDays,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'BILLING_PLAN_CREATED',
        entityType: 'Plan',
        entityId: plan.id,
        metadata: { code: plan.code, pricePaise: plan.pricePaise, maxSeats: plan.maxSeats },
        ...meta,
      });
      return plan;
    });
  }

  async createCoupon(
    actor: AuthContext,
    input: {
      code: string;
      discountType: CouponDiscountType;
      value: number;
      maxRedemptions: number;
      expiresAt?: string;
    },
    meta: RequestMeta,
  ) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may create coupons');
    }
    if (input.discountType === CouponDiscountType.PERCENT && input.value > 100) {
      throw new BadRequestError('Percentage coupon value cannot exceed 100');
    }
    return this.prisma.$transaction(async (tx) => {
      const coupon = await tx.coupon.create({
        data: {
          code: input.code.trim().toUpperCase(),
          discountType: input.discountType,
          value: input.value,
          maxRedemptions: input.maxRedemptions,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'BILLING_COUPON_CREATED',
        entityType: 'Coupon',
        entityId: coupon.id,
        metadata: { code: coupon.code, maxRedemptions: coupon.maxRedemptions },
        ...meta,
      });
      return coupon;
    });
  }

  async startTrial(
    actor: AuthContext,
    planId: string,
    requestedSchoolId: string | undefined,
    meta: RequestMeta,
  ) {
    const schoolId = isSuperAdmin(actor) ? (requestedSchoolId ?? actor.schoolId) : actor.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope required');
    if (!isSuperAdmin(actor) && !hasRole(actor, RoleCode.SCHOOL_ADMIN)) {
      throw new ForbiddenError('Only SCHOOL_ADMIN or SUPER_ADMIN may start a trial');
    }

    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) throw new NotFoundError('Plan not found');

    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + plan.trialDays * 24 * 60 * 60 * 1000);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.subscription.findUnique({ where: { schoolId } });
      if (existing?.trialUsed) {
        throw new ConflictError('Trial has already been used for this school');
      }
      const sub = existing
        ? await tx.subscription.update({
            where: { id: existing.id },
            data: {
              planId: plan.id,
              status: SubscriptionStatus.TRIAL,
              seatLimit: plan.maxSeats,
              trialUsed: true,
              currentPeriodStart: now,
              currentPeriodEnd: trialEndsAt,
              trialEndsAt,
            },
          })
        : await tx.subscription.create({
            data: {
              schoolId,
              planId: plan.id,
              status: SubscriptionStatus.TRIAL,
              seatLimit: plan.maxSeats,
              trialUsed: true,
              currentPeriodStart: now,
              currentPeriodEnd: trialEndsAt,
              trialEndsAt,
            },
          });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'SUBSCRIPTION_TRIAL_STARTED',
        entityType: 'Subscription',
        entityId: sub.id,
        metadata: { planId: plan.id, trialEndsAt: trialEndsAt.toISOString() },
        ...meta,
      });
      return sub;
    });
  }

  /**
   * Server-calculated checkout (integer paise). NEVER trusts client amounts.
   * NEVER activates the subscription — only a verified webhook activates it.
   */
  async checkout(
    actor: AuthContext,
    input: {
      planId: string;
      kind: InvoiceKind;
      couponCode?: string;
      invoiceId?: string;
      idempotencyKey: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = actor.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope required');
    if (!hasRole(actor, RoleCode.SCHOOL_ADMIN) && !isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SCHOOL_ADMIN or SUPER_ADMIN may initiate checkout');
    }

    const existingPayment = await this.prisma.payment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { invoice: true },
    });
    if (existingPayment) {
      return { invoice: existingPayment.invoice, payment: existingPayment, idempotent: true };
    }

    const plan = await this.prisma.plan.findUnique({ where: { id: input.planId } });
    if (!plan || !plan.isActive) throw new NotFoundError('Plan not found');

    const now = new Date();

    // Downgrade applies at period end and is rejected if current seat usage exceeds new plan maxSeats
    if (input.kind === InvoiceKind.DOWNGRADE) {
      return this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`seat:${schoolId}`}))`;
        const sub = await tx.subscription.findUnique({ where: { schoolId } });
        if (!sub) throw new NotFoundError('Active subscription not found');
        const used = await countBillableSeats(tx, schoolId);
        if (used > plan.maxSeats) {
          throw new ConflictError(
            `Cannot downgrade: ${String(used)} billable users exceed new plan limit of ${String(plan.maxSeats)}`,
            { code: 'DOWNGRADE_SEAT_LIMIT_EXCEEDED' },
          );
        }
        const updated = await tx.subscription.update({
          where: { id: sub.id },
          data: { pendingPlanId: plan.id },
        });
        await writeAuditEvent(tx, {
          schoolId,
          actorId: actor.userId,
          actorRole: primaryRole(actor),
          action: 'SUBSCRIPTION_DOWNGRADE_SCHEDULED',
          entityType: 'Subscription',
          entityId: sub.id,
          metadata: { pendingPlanId: plan.id, appliesAt: sub.currentPeriodEnd.toISOString() },
          ...meta,
        });
        return { subscription: updated, appliesAt: sub.currentPeriodEnd, scheduled: true };
      });
    }

    // Retry reuses existing unpaid invoice and creates a new Payment attempt
    if (input.kind === InvoiceKind.RETRY) {
      if (!input.invoiceId) {
        throw new BadRequestError('invoiceId is required for RETRY checkout');
      }
      const invoice = await this.prisma.invoice.findUnique({ where: { id: input.invoiceId } });
      if (!invoice || invoice.schoolId !== schoolId) {
        throw new NotFoundError('Invoice not found');
      }
      if (invoice.status === InvoiceStatus.PAID || invoice.status === InvoiceStatus.REFUNDED) {
        throw new ConflictError('Invoice is already paid');
      }
      const priorCount = await this.prisma.payment.count({ where: { invoiceId: invoice.id } });
      const order = await this.provider.createOrder({
        amountPaise: invoice.totalPaise,
        currency: invoice.currency,
        invoiceNumber: invoice.invoiceNumber,
        idempotencyKey: input.idempotencyKey,
      });
      const payment = await this.prisma.payment.create({
        data: {
          schoolId,
          invoiceId: invoice.id,
          provider: order.provider,
          providerOrderId: order.providerOrderId,
          amountPaise: invoice.totalPaise,
          currency: invoice.currency,
          status: PaymentStatus.CREATED,
          idempotencyKey: input.idempotencyKey,
          attemptNumber: priorCount + 1,
          expiresAt: new Date(now.getTime() + CHECKOUT_TTL_MS),
        },
      });
      return { invoice, payment, idempotent: false };
    }

    // NEW, UPGRADE, or RENEWAL: calculate amounts strictly on server with atomic coupon redemption
    return this.prisma.$transaction(async (tx) => {
      let appliedCoupon: { code: string; discountType: CouponDiscountType; value: number } | null = null;
      if (input.couponCode) {
        const code = input.couponCode.trim().toUpperCase();
        const coupon = await tx.coupon.findUnique({ where: { code } });
        if (!coupon || !coupon.isActive || (coupon.expiresAt && coupon.expiresAt <= now)) {
          throw new BadRequestError('Invalid or expired coupon');
        }
        // Atomic increment only if redemptionCount < maxRedemptions
        const updatedCount = await tx.$executeRaw`
          UPDATE "Coupon"
          SET "redemptionCount" = "redemptionCount" + 1, "updatedAt" = NOW()
          WHERE "id" = ${coupon.id}::uuid
            AND "isActive" = true
            AND "redemptionCount" < "maxRedemptions"
            AND ("expiresAt" IS NULL OR "expiresAt" > ${now})
        `;
        if (updatedCount !== 1) {
          throw new ConflictError('Coupon redemption limit reached', {
            code: 'COUPON_LIMIT_REACHED',
          });
        }
        appliedCoupon = {
          code: coupon.code,
          discountType: coupon.discountType,
          value: coupon.value,
        };
      }

      const amounts = calculateInvoiceAmountsPaise({
        subtotalPaise: plan.pricePaise,
        taxRateBps: plan.taxRateBps,
        coupon: appliedCoupon,
      });

      let sub = await tx.subscription.findUnique({ where: { schoolId } });
      if (!sub) {
        // Subscription starts as PAST_DUE/PENDING until verified webhook activates it
        sub = await tx.subscription.create({
          data: {
            schoolId,
            planId: plan.id,
            status: SubscriptionStatus.PAST_DUE,
            seatLimit: plan.maxSeats,
            currentPeriodStart: now,
            currentPeriodEnd: now,
          },
        });
      }

      const invoiceNumber = `INV-${String(now.getUTCFullYear())}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const invoice = await tx.invoice.create({
        data: {
          schoolId,
          subscriptionId: sub.id,
          planId: plan.id,
          invoiceNumber,
          kind: input.kind,
          subtotalPaise: amounts.subtotalPaise,
          couponCode: appliedCoupon?.code ?? null,
          discountPaise: amounts.discountPaise,
          taxRateBps: plan.taxRateBps,
          taxPaise: amounts.taxPaise,
          totalPaise: amounts.totalPaise,
          currency: plan.currency,
          status: InvoiceStatus.ISSUED,
        },
      });

      const order = await this.provider.createOrder({
        amountPaise: amounts.totalPaise,
        currency: plan.currency,
        invoiceNumber,
        idempotencyKey: input.idempotencyKey,
      });

      const payment = await tx.payment.create({
        data: {
          schoolId,
          invoiceId: invoice.id,
          provider: order.provider,
          providerOrderId: order.providerOrderId,
          amountPaise: amounts.totalPaise,
          currency: plan.currency,
          status: PaymentStatus.CREATED,
          idempotencyKey: input.idempotencyKey,
          attemptNumber: 1,
          couponCode: appliedCoupon?.code ?? null,
          expiresAt: new Date(now.getTime() + CHECKOUT_TTL_MS),
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'BILLING_CHECKOUT_CREATED',
        entityType: 'Invoice',
        entityId: invoice.id,
        metadata: {
          kind: input.kind,
          totalPaise: amounts.totalPaise,
          discountPaise: amounts.discountPaise,
          taxPaise: amounts.taxPaise,
          taxRoundingNote: 'needs accountant approval',
        },
        ...meta,
      });

      return { invoice, payment, idempotent: false };
    });
  }

  /**
   * Verified HMAC-SHA256 webhook handler.
   * - Idempotent on unique WebhookEvent.eventId
   * - Late / out-of-order judged by EACH payment's own status (never subscription timestamp)
   * - Verifies exact amountPaise AND currency match
   * - Still records payments for suspended schools
   * - If two payment attempts for one invoice both capture, records both and flags second for refund
   * - Late capture after abandoned checkout is still recorded and flagged
   */
  async handleWebhook(
    provider: string,
    rawBody: string,
    signature: string | undefined,
    payload: {
      eventId: string;
      eventType: 'payment.authorized' | 'payment.captured' | 'payment.failed';
      eventTimestamp: string;
      providerOrderId: string;
      providerPaymentId?: string;
      amountPaise: number;
      currency: string;
    },
  ) {
    if (!verifyWebhookSignature(rawBody, signature, this.env.PAYMENT_WEBHOOK_SECRET)) {
      throw new ForbiddenError('Invalid webhook signature', { code: 'INVALID_WEBHOOK_SIGNATURE' });
    }

    const payloadHash = crypto.createHash('sha256').update(rawBody, 'utf8').digest('hex');
    const eventTime = new Date(payload.eventTimestamp);

    return this.prisma.$transaction(async (tx) => {
      // Idempotency check on unique eventId
      const existingEvent = await tx.webhookEvent.findUnique({
        where: { eventId: payload.eventId },
      });
      if (existingEvent) {
        return { status: WebhookEventStatus.IGNORED_DUPLICATE, eventId: payload.eventId };
      }

      const payment = await tx.payment.findUnique({
        where: { providerOrderId: payload.providerOrderId },
        include: { invoice: { include: { plan: true } } },
      });
      if (!payment) {
        throw new NotFoundError('Payment order not found');
      }

      // Serialize webhook mutations per invoice
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`inv:${payment.invoiceId}`}))`;

      // Strict amount & currency verification
      if (
        payload.amountPaise !== payment.amountPaise ||
        payload.currency.toUpperCase() !== payment.currency.toUpperCase()
      ) {
        await tx.webhookEvent.create({
          data: {
            provider,
            eventId: payload.eventId,
            eventType: payload.eventType,
            payloadHash,
            eventTimestamp: eventTime,
            status: WebhookEventStatus.REJECTED_MISMATCH,
          },
        });
        await writeAuditEvent(tx, {
          schoolId: payment.schoolId,
          actorId: null,
          actorRole: 'WEBHOOK',
          action: 'WEBHOOK_AMOUNT_MISMATCH',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: {
            expectedPaise: payment.amountPaise,
            gotPaise: payload.amountPaise,
            expectedCurrency: payment.currency,
            gotCurrency: payload.currency,
          },
        });
        return { status: WebhookEventStatus.REJECTED_MISMATCH, eventId: payload.eventId };
      }

      const targetStatus: PaymentStatus =
        payload.eventType === 'payment.captured'
          ? PaymentStatus.CAPTURED
          : payload.eventType === 'payment.authorized'
            ? PaymentStatus.AUTHORIZED
            : PaymentStatus.FAILED;

      // Judge late/out-of-order by THIS payment's own status (NOT subscription last timestamp)
      const currentRank = PAYMENT_STATUS_RANK[payment.status];
      const targetRank = PAYMENT_STATUS_RANK[targetStatus];
      const isLateCaptureAfterAbandon =
        payment.status === PaymentStatus.FAILED && targetStatus === PaymentStatus.CAPTURED;

      if (!isLateCaptureAfterAbandon && (targetRank <= currentRank || payment.status === PaymentStatus.CAPTURED || payment.status === PaymentStatus.REFUNDED)) {
        await tx.webhookEvent.create({
          data: {
            provider,
            eventId: payload.eventId,
            eventType: payload.eventType,
            payloadHash,
            eventTimestamp: eventTime,
            status: WebhookEventStatus.IGNORED_STALE,
          },
        });
        return { status: WebhookEventStatus.IGNORED_STALE, eventId: payload.eventId };
      }

      const now = new Date();
      let flaggedDuplicateForRefund = false;

      if (targetStatus === PaymentStatus.CAPTURED) {
        // Check if another payment attempt for the SAME invoice is already CAPTURED
        const priorCaptured = await tx.payment.findFirst({
          where: {
            invoiceId: payment.invoiceId,
            id: { not: payment.id },
            status: PaymentStatus.CAPTURED,
          },
          select: { id: true },
        });
        if (priorCaptured) {
          flaggedDuplicateForRefund = true;
        }
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: targetStatus,
          providerPaymentId: payload.providerPaymentId ?? payment.providerPaymentId,
          capturedAt: targetStatus === PaymentStatus.CAPTURED ? now : payment.capturedAt,
          flaggedDuplicateForRefund,
          flaggedLateCapture: isLateCaptureAfterAbandon,
        },
      });

      if (targetStatus === PaymentStatus.CAPTURED) {
        if (flaggedDuplicateForRefund) {
          await writeAuditEvent(tx, {
            schoolId: payment.schoolId,
            actorId: null,
            actorRole: 'WEBHOOK',
            action: 'DUPLICATE_PAYMENT_FLAGGED_FOR_REFUND',
            entityType: 'Payment',
            entityId: payment.id,
            metadata: { invoiceId: payment.invoiceId },
          });
        } else {
          if (isLateCaptureAfterAbandon) {
            await writeAuditEvent(tx, {
              schoolId: payment.schoolId,
              actorId: null,
              actorRole: 'WEBHOOK',
              action: 'LATE_PAYMENT_CAPTURED_AFTER_ABANDON',
              entityType: 'Payment',
              entityId: payment.id,
              metadata: { invoiceId: payment.invoiceId },
            });
          }

          await tx.invoice.update({
            where: { id: payment.invoiceId },
            data: { status: InvoiceStatus.PAID, paidAt: now },
          });

          const plan = payment.invoice.plan;
          const periodEnd = addBillingPeriod(now, plan.billingCycle);
          await tx.subscription.update({
            where: { id: payment.invoice.subscriptionId },
            data: {
              planId: plan.id,
              pendingPlanId: null,
              status: SubscriptionStatus.ACTIVE,
              seatLimit: plan.maxSeats,
              cancelAtPeriodEnd: false,
              currentPeriodStart: now,
              currentPeriodEnd: periodEnd,
              pastDueAt: null,
              graceEndsAt: null,
            },
          });

          await writeAuditEvent(tx, {
            schoolId: payment.schoolId,
            actorId: null,
            actorRole: 'WEBHOOK',
            action: 'SUBSCRIPTION_ACTIVATED_BY_WEBHOOK',
            entityType: 'Subscription',
            entityId: payment.invoice.subscriptionId,
            metadata: { invoiceId: payment.invoiceId, paymentId: payment.id },
          });
        }
      }

      await tx.webhookEvent.create({
        data: {
          provider,
          eventId: payload.eventId,
          eventType: payload.eventType,
          payloadHash,
          eventTimestamp: eventTime,
          status: WebhookEventStatus.PROCESSED,
        },
      });

      return {
        status: WebhookEventStatus.PROCESSED,
        eventId: payload.eventId,
        paymentStatus: targetStatus,
        flaggedDuplicateForRefund,
        flaggedLateCapture: isLateCaptureAfterAbandon,
      };
    });
  }

  async cancelSubscription(actor: AuthContext, immediate: boolean, meta: RequestMeta) {
    const schoolId = actor.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope required');
    if (!hasRole(actor, RoleCode.SCHOOL_ADMIN) && !isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SCHOOL_ADMIN or SUPER_ADMIN may cancel subscription');
    }
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { schoolId } });
      if (!sub) throw new NotFoundError('Subscription not found');
      const updated = await tx.subscription.update({
        where: { id: sub.id },
        data: immediate
          ? { status: SubscriptionStatus.CANCELLED, cancelledAt: now, cancelAtPeriodEnd: false }
          : { cancelAtPeriodEnd: true },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: immediate ? 'SUBSCRIPTION_CANCELLED_IMMEDIATELY' : 'SUBSCRIPTION_CANCEL_SCHEDULED',
        entityType: 'Subscription',
        entityId: sub.id,
        ...meta,
      });
      return updated;
    });
  }

  async listInvoices(actor: AuthContext) {
    if (isSuperAdmin(actor)) {
      return this.prisma.invoice.findMany({ orderBy: { createdAt: 'desc' } });
    }
    if (!hasRole(actor, RoleCode.SCHOOL_ADMIN) || !actor.schoolId) {
      throw new ForbiddenError('Only SCHOOL_ADMIN or SUPER_ADMIN may view invoices');
    }
    return this.prisma.invoice.findMany({
      where: { schoolId: actor.schoolId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getReceipt(actor: AuthContext, invoiceId: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { plan: { select: { code: true, name: true, billingCycle: true } }, payments: true, refunds: true },
    });
    if (!invoice) throw new NotFoundError('Invoice not found');
    if (!isSuperAdmin(actor) && (!hasRole(actor, RoleCode.SCHOOL_ADMIN) || actor.schoolId !== invoice.schoolId)) {
      throw new ForbiddenError('Cannot access receipts from another school');
    }
    return {
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      plan: invoice.plan,
      subtotalPaise: invoice.subtotalPaise,
      couponCode: invoice.couponCode,
      discountPaise: invoice.discountPaise,
      taxRateBps: invoice.taxRateBps,
      taxPaise: invoice.taxPaise,
      totalPaise: invoice.totalPaise,
      currency: invoice.currency,
      issuedAt: invoice.issuedAt,
      paidAt: invoice.paidAt,
      taxRoundingNote: 'needs accountant approval',
      payments: invoice.payments.map((p) => ({
        id: p.id,
        provider: p.provider,
        providerOrderId: p.providerOrderId,
        providerPaymentId: p.providerPaymentId,
        amountPaise: p.amountPaise,
        currency: p.currency,
        status: p.status,
        flaggedDuplicateForRefund: p.flaggedDuplicateForRefund,
        flaggedLateCapture: p.flaggedLateCapture,
      })),
      refunds: invoice.refunds,
    };
  }

  /**
   * Pending refunds reserve their amount atomically under pg_advisory_xact_lock.
   */
  async requestRefund(
    actor: AuthContext,
    input: { paymentId: string; amountPaise: number; reason: string },
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: input.paymentId } });
      if (!payment) throw new NotFoundError('Payment not found');
      if (!isSuperAdmin(actor) && (!hasRole(actor, RoleCode.SCHOOL_ADMIN) || actor.schoolId !== payment.schoolId)) {
        throw new ForbiddenError('Not authorized to request refund for this payment');
      }
      if (payment.status !== PaymentStatus.CAPTURED && payment.status !== PaymentStatus.REFUNDED) {
        throw new ConflictError('Only captured payments can be refunded');
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`refund:${payment.id}`}))`;

      const reserved = await tx.refund.aggregate({
        where: {
          paymentId: payment.id,
          status: { in: [RefundStatus.REQUESTED, RefundStatus.APPROVED, RefundStatus.PROCESSED] },
        },
        _sum: { amountPaise: true },
      });
      const alreadyReserved = reserved._sum.amountPaise ?? 0;
      const available = payment.amountPaise - alreadyReserved;
      if (input.amountPaise > available) {
        throw new ConflictError(
          `Refund exceeds available captured amount (${String(available)} paise remaining)`,
          { code: 'REFUND_AMOUNT_EXCEEDED', availablePaise: available },
        );
      }

      const refund = await tx.refund.create({
        data: {
          schoolId: payment.schoolId,
          paymentId: payment.id,
          invoiceId: payment.invoiceId,
          amountPaise: input.amountPaise,
          reason: input.reason.trim(),
          status: RefundStatus.REQUESTED,
          requestedById: actor.userId,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: payment.schoolId,
        actorId: actor.userId,
        actorRole: primaryRole(actor),
        action: 'REFUND_REQUESTED',
        entityType: 'Refund',
        entityId: refund.id,
        metadata: { paymentId: payment.id, amountPaise: input.amountPaise },
        ...meta,
      });

      return refund;
    });
  }

  /**
   * Second-person SUPER_ADMIN approval. Nobody can approve their own refund.
   * Rejected/failed refunds release reserved amount. Partial refund keeps invoice PAID.
   */
  async decideRefund(
    actor: AuthContext,
    refundId: string,
    decision: 'APPROVE' | 'REJECT',
    reviewNote: string | undefined,
    meta: RequestMeta,
  ) {
    if (!isSuperAdmin(actor)) {
      throw new ForbiddenError('Only SUPER_ADMIN may approve or reject refunds');
    }

    const existing = await this.prisma.refund.findUnique({
      where: { id: refundId },
      include: { payment: true, invoice: true },
    });
    if (!existing) throw new NotFoundError('Refund not found');
    if (existing.status !== RefundStatus.REQUESTED) {
      throw new ConflictError('Refund has already been decided');
    }
    if (existing.requestedById === actor.userId) {
      throw new ForbiddenError('Nobody may approve or reject their own refund request');
    }

    const now = new Date();
    if (decision === 'REJECT') {
      return this.prisma.$transaction(async (tx) => {
        const updated = await tx.refund.update({
          where: { id: refundId },
          data: {
            status: RefundStatus.REJECTED,
            approvedById: actor.userId,
            reviewNote: reviewNote ?? null,
            reviewedAt: now,
          },
        });
        await writeAuditEvent(tx, {
          schoolId: existing.schoolId,
          actorId: actor.userId,
          actorRole: RoleCode.SUPER_ADMIN,
          action: 'REFUND_REJECTED',
          entityType: 'Refund',
          entityId: refundId,
          ...meta,
        });
        return updated;
      });
    }

    const providerResult = await this.provider.processRefund({
      providerPaymentId: existing.payment.providerPaymentId ?? existing.payment.providerOrderId,
      amountPaise: existing.amountPaise,
      currency: existing.payment.currency,
      reason: existing.reason,
    });

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`refund:${existing.paymentId}`}))`;

      if (providerResult.status === 'FAILED') {
        const failed = await tx.refund.update({
          where: { id: refundId },
          data: {
            status: RefundStatus.FAILED,
            approvedById: actor.userId,
            reviewNote: reviewNote ?? null,
            reviewedAt: now,
          },
        });
        return failed;
      }

      const processed = await tx.refund.update({
        where: { id: refundId },
        data: {
          status: RefundStatus.PROCESSED,
          approvedById: actor.userId,
          providerRefundId: providerResult.providerRefundId,
          reviewNote: reviewNote ?? null,
          reviewedAt: now,
          processedAt: now,
        },
      });

      const totalRefunded = await tx.refund.aggregate({
        where: { invoiceId: existing.invoiceId, status: RefundStatus.PROCESSED },
        _sum: { amountPaise: true },
      });
      const refundedSum = totalRefunded._sum.amountPaise ?? 0;

      // Partial refund MUST NOT mark the invoice fully REFUNDED
      if (refundedSum >= existing.invoice.totalPaise) {
        await tx.invoice.update({
          where: { id: existing.invoiceId },
          data: { status: InvoiceStatus.REFUNDED },
        });
        await tx.payment.update({
          where: { id: existing.paymentId },
          data: { status: PaymentStatus.REFUNDED },
        });
      }

      await writeAuditEvent(tx, {
        schoolId: existing.schoolId,
        actorId: actor.userId,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'REFUND_PROCESSED',
        entityType: 'Refund',
        entityId: refundId,
        metadata: {
          amountPaise: existing.amountPaise,
          totalRefundedPaise: refundedSum,
          invoiceTotalPaise: existing.invoice.totalPaise,
          partial: refundedSum < existing.invoice.totalPaise,
        },
        ...meta,
      });

      return processed;
    });
  }

  /**
   * Scheduled job: releases coupon reservations from abandoned CREATED checkouts.
   */
  async releaseAbandonedCheckouts(now = new Date()): Promise<number> {
    const abandoned = await this.prisma.payment.findMany({
      where: {
        status: PaymentStatus.CREATED,
        expiresAt: { lte: now },
      },
    });
    let released = 0;

    for (const p of abandoned) {
      await this.prisma.$transaction(async (tx) => {
        const updated = await tx.payment.updateMany({
          where: { id: p.id, status: PaymentStatus.CREATED },
          data: { status: PaymentStatus.FAILED, couponReleased: true },
        });
        if (updated.count !== 1) return;
        released += 1;

        if (p.couponCode && !p.couponReleased) {
          await tx.$executeRaw`
            UPDATE "Coupon"
            SET "redemptionCount" = GREATEST("redemptionCount" - 1, 0), "updatedAt" = NOW()
            WHERE "code" = ${p.couponCode}
          `;
        }
      });
    }
    return released;
  }

  /**
   * Scheduled job: moves subscriptions through TRIAL -> EXPIRED, ACTIVE -> PAST_DUE -> GRACE -> EXPIRED
   * (applying scheduled downgrades or cancellations at period end).
   */
  async advanceSubscriptionLifecycles(now = new Date()): Promise<{
    expiredTrials: number;
    movedToPastDue: number;
    movedToGrace: number;
    expired: number;
    cancelled: number;
  }> {
    let movedToPastDue = 0;
    let cancelled = 0;

    // 1. Expired trials
    const trials = await this.prisma.subscription.updateMany({
      where: { status: SubscriptionStatus.TRIAL, trialEndsAt: { lte: now } },
      data: { status: SubscriptionStatus.EXPIRED },
    });
    const expiredTrials = trials.count;

    // 2. Active subscriptions past period end
    const activeEnded = await this.prisma.subscription.findMany({
      where: { status: SubscriptionStatus.ACTIVE, currentPeriodEnd: { lte: now } },
    });
    for (const sub of activeEnded) {
      await this.prisma.$transaction(async (tx) => {
        if (sub.cancelAtPeriodEnd) {
          await tx.subscription.update({
            where: { id: sub.id },
            data: { status: SubscriptionStatus.CANCELLED, cancelledAt: now },
          });
          cancelled += 1;
          return;
        }
        let nextPlanId = sub.planId;
        let nextSeatLimit = sub.seatLimit;
        if (sub.pendingPlanId) {
          const pending = await tx.plan.findUnique({ where: { id: sub.pendingPlanId } });
          if (pending) {
            nextPlanId = pending.id;
            nextSeatLimit = pending.maxSeats;
          }
        }
        await tx.subscription.update({
          where: { id: sub.id },
          data: {
            planId: nextPlanId,
            pendingPlanId: null,
            seatLimit: nextSeatLimit,
            status: SubscriptionStatus.PAST_DUE,
            pastDueAt: now,
            graceEndsAt: new Date(now.getTime() + (PAST_DUE_DAYS + GRACE_DAYS) * 24 * 60 * 60 * 1000),
          },
        });
        movedToPastDue += 1;
      });
    }

    // 3. PAST_DUE -> GRACE after PAST_DUE_DAYS
    const pastDueCutoff = new Date(now.getTime() - PAST_DUE_DAYS * 24 * 60 * 60 * 1000);
    const toGrace = await this.prisma.subscription.updateMany({
      where: { status: SubscriptionStatus.PAST_DUE, pastDueAt: { lte: pastDueCutoff } },
      data: { status: SubscriptionStatus.GRACE },
    });
    const movedToGrace = toGrace.count;

    // 4. GRACE -> EXPIRED after graceEndsAt
    const toExpired = await this.prisma.subscription.updateMany({
      where: { status: SubscriptionStatus.GRACE, graceEndsAt: { lte: now } },
      data: { status: SubscriptionStatus.EXPIRED },
    });
    const expired = toExpired.count;

    return { expiredTrials, movedToPastDue, movedToGrace, expired, cancelled };
  }
}
