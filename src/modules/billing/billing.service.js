const crypto = require('crypto');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');

function roundMoney(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function calculateInvoiceTotals({ subtotalAmount, coupon = null, taxRateBps = 0 }) {
  const subtotal = roundMoney(Math.max(0, subtotalAmount));
  let discount = 0;
  if (coupon) {
    if (coupon.discountType === 'percent') {
      discount = roundMoney(subtotal * (Math.min(100, coupon.value) / 100));
    } else {
      discount = roundMoney(Math.min(subtotal, coupon.value));
    }
  }
  const taxable = roundMoney(Math.max(0, subtotal - discount));
  const tax = roundMoney(taxable * (Math.max(0, taxRateBps) / 10000));
  const total = roundMoney(taxable + tax);
  return { subtotal, discount, tax, total };
}

function generateInvoiceNumber() {
  const d = new Date();
  const ym = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `INV-${ym}-${rand}`;
}

async function listPlans() {
  return prisma.subscriptionPlan.findMany({ orderBy: { priceMonthly: 'asc' } });
}

async function createPlan(data, actor, ipAddress) {
  const plan = await prisma.subscriptionPlan.create({ data });
  await logAudit({
    userId: actor.id,
    actorRole: actor.role,
    action: 'SUBSCRIPTION_PLAN_CREATED',
    entityType: 'SubscriptionPlan',
    entityId: plan.id,
    ipAddress,
  });
  return plan;
}

async function updatePlan(id, data, actor, ipAddress) {
  const plan = await prisma.subscriptionPlan.update({ where: { id }, data });
  await logAudit({
    userId: actor.id,
    actorRole: actor.role,
    action: 'SUBSCRIPTION_PLAN_UPDATED',
    entityType: 'SubscriptionPlan',
    entityId: id,
    ipAddress,
  });
  return plan;
}

async function listSubscriptions(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    ...(actor.role === 'super_admin' ? (schoolId ? { schoolId } : {}) : { schoolId }),
    ...(query.status ? { status: query.status } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.schoolSubscription.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        school: { select: { id: true, name: true, code: true } },
        plan: true,
        pendingPlan: { select: { id: true, name: true } },
      },
    }),
    prisma.schoolSubscription.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createSubscription(data, actor, ipAddress) {
  if (data.endDate <= data.startDate) {
    throw new AppError(400, 'endDate must be after startDate');
  }

  const [school, plan] = await Promise.all([
    prisma.school.findUnique({ where: { id: data.schoolId }, select: { id: true } }),
    prisma.subscriptionPlan.findUnique({ where: { id: data.planId } }),
  ]);
  if (!school) throw new AppError(404, 'School not found');
  if (!plan) throw new AppError(404, 'SubscriptionPlan not found');

  const subscription = await prisma.$transaction(async (tx) => {
    const sub = await tx.schoolSubscription.create({
      data: {
        schoolId: data.schoolId,
        planId: data.planId,
        status: data.status,
        startDate: data.startDate,
        endDate: data.endDate,
        trialEndsAt: data.trialEndsAt ?? null,
        trialUsed: data.status === 'trial',
      },
    });

    if (data.syncSchoolLimits) {
      await tx.school.update({
        where: { id: data.schoolId },
        data: {
          storageLimitMb: plan.storageLimitMb,
          aiTokenLimit: plan.aiTokenLimit,
        },
      });
    }

    return sub;
  });

  await logAudit({
    schoolId: data.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'SCHOOL_SUBSCRIPTION_CREATED',
    entityType: 'SchoolSubscription',
    entityId: subscription.id,
    ipAddress,
  });

  return subscription;
}

async function updateSubscriptionStatus(id, data, actor, ipAddress) {
  const existing = await prisma.schoolSubscription.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Subscription not found');
  if (data.pendingPlanId) {
    const p = await prisma.subscriptionPlan.findUnique({ where: { id: data.pendingPlanId }, select: { id: true } });
    if (!p) throw new AppError(404, 'pendingPlanId not found');
  }
  const now = new Date();
  const updated = await prisma.schoolSubscription.update({
    where: { id },
    data: {
      status: data.status,
      ...(data.cancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: data.cancelAtPeriodEnd } : {}),
      ...(data.pendingPlanId !== undefined ? { pendingPlanId: data.pendingPlanId } : {}),
      ...(data.graceEndsAt !== undefined ? { graceEndsAt: data.graceEndsAt } : {}),
      ...(data.status === 'past_due' && !existing.pastDueAt ? { pastDueAt: now } : {}),
      ...(data.status === 'cancelled' && !existing.cancelledAt ? { cancelledAt: now } : {}),
    },
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'SCHOOL_SUBSCRIPTION_STATUS_UPDATED',
    entityType: 'SchoolSubscription',
    entityId: id,
    metadata: { previousStatus: existing.status, newStatus: data.status },
    ipAddress,
  });

  return updated;
}

// Coupons
async function listCoupons(query) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    ...(query.isActive !== undefined ? { isActive: query.isActive === 'true' } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.coupon.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
    prisma.coupon.count({ where }),
  ]);
  return paginatedResponse(items, total, { page, limit });
}

async function createCoupon(data, actor, ipAddress) {
  const created = await prisma.coupon.create({ data });
  await logAudit({
    userId: actor.id,
    actorRole: actor.role,
    action: 'COUPON_CREATED',
    entityType: 'Coupon',
    entityId: created.id,
    metadata: { code: created.code, discountType: created.discountType, value: created.value },
    ipAddress,
  });
  return created;
}

async function updateCoupon(id, data, actor, ipAddress) {
  const existing = await prisma.coupon.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Coupon not found');
  if (data.maxRedemptions !== undefined && data.maxRedemptions < existing.redemptionCount) {
    throw new AppError(400, `maxRedemptions cannot be less than current redemptionCount (${existing.redemptionCount})`);
  }
  const updated = await prisma.coupon.update({ where: { id }, data });
  await logAudit({
    userId: actor.id,
    actorRole: actor.role,
    action: 'COUPON_UPDATED',
    entityType: 'Coupon',
    entityId: id,
    ipAddress,
  });
  return updated;
}

// Invoices
async function listInvoices(schoolId, query) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    ...(schoolId ? { schoolId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.subscriptionId ? { subscriptionId: query.subscriptionId } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      skip,
      take: limit,
      orderBy: { issuedAt: 'desc' },
      include: {
        school: { select: { id: true, name: true, code: true } },
        plan: { select: { id: true, name: true } },
      },
    }),
    prisma.invoice.count({ where }),
  ]);
  return paginatedResponse(items, total, { page, limit });
}

async function createInvoice(data, actor, ipAddress) {
  const sub = await prisma.schoolSubscription.findFirst({
    where: { id: data.subscriptionId, schoolId: data.schoolId },
    include: { plan: true },
  });
  if (!sub) throw new AppError(404, 'Subscription not found for this school');

  const subtotalAmount =
    data.subtotalAmount !== undefined
      ? data.subtotalAmount
      : sub.plan.billingCycle === 'yearly'
        ? sub.plan.priceMonthly * 12
        : sub.plan.priceMonthly;
  const taxRateBps = data.taxRateBps !== undefined ? data.taxRateBps : sub.plan.taxRateBps;
  const normalizedCoupon = data.couponCode ? data.couponCode.toUpperCase() : null;

  const invoice = await prisma.$transaction(async (tx) => {
    let coupon = null;
    if (normalizedCoupon) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`coupon:${normalizedCoupon}`}, 0))`;
      coupon = await tx.coupon.findUnique({ where: { code: normalizedCoupon } });
      if (!coupon || !coupon.isActive) {
        throw new AppError(400, 'Coupon is invalid or inactive');
      }
      if (coupon.expiresAt && coupon.expiresAt <= new Date()) {
        throw new AppError(400, 'Coupon has expired');
      }
      if (coupon.redemptionCount >= coupon.maxRedemptions) {
        throw new AppError(409, 'Coupon redemption limit reached');
      }
      await tx.coupon.update({
        where: { id: coupon.id },
        data: { redemptionCount: { increment: 1 } },
      });
    }

    const totals = calculateInvoiceTotals({ subtotalAmount, coupon, taxRateBps });
    return tx.invoice.create({
      data: {
        schoolId: data.schoolId,
        subscriptionId: sub.id,
        planId: sub.planId,
        invoiceNumber: generateInvoiceNumber(),
        kind: data.kind,
        subtotalAmount: totals.subtotal,
        couponCode: coupon ? coupon.code : null,
        discountAmount: totals.discount,
        taxRateBps,
        taxAmount: totals.tax,
        totalAmount: totals.total,
        currency: data.currency,
        status: 'issued',
      },
    });
  });

  await logAudit({
    schoolId: data.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'INVOICE_CREATED',
    entityType: 'Invoice',
    entityId: invoice.id,
    metadata: { invoiceNumber: invoice.invoiceNumber, totalAmount: invoice.totalAmount, couponCode: invoice.couponCode },
    ipAddress,
  });

  return invoice;
}

async function voidInvoice(id, actor, ipAddress) {
  const existing = await prisma.invoice.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Invoice not found');
  if (existing.status === 'paid' || existing.status === 'refunded') {
    throw new AppError(400, `Cannot void an invoice with status "${existing.status}"`);
  }
  if (existing.status === 'void') {
    throw new AppError(409, 'Invoice is already void');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.invoice.update({ where: { id }, data: { status: 'void' } });
    if (existing.couponCode) {
      const coupon = await tx.coupon.findUnique({ where: { code: existing.couponCode } });
      if (coupon && coupon.redemptionCount > 0) {
        await tx.coupon.update({
          where: { id: coupon.id },
          data: { redemptionCount: { decrement: 1 } },
        });
      }
    }
    return saved;
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'INVOICE_VOIDED',
    entityType: 'Invoice',
    entityId: id,
    ipAddress,
  });

  return updated;
}

// Payments
async function listPayments(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    ...(actor.role === 'super_admin' ? (schoolId ? { schoolId } : {}) : { schoolId }),
    ...(query.status ? { status: query.status } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.paymentRecord.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        school: { select: { id: true, name: true, code: true } },
        invoice: { select: { id: true, invoiceNumber: true, status: true, totalAmount: true } },
      },
    }),
    prisma.paymentRecord.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createPayment(data, actor, ipAddress) {
  if (data.idempotencyKey) {
    const existing = await prisma.paymentRecord.findUnique({ where: { idempotencyKey: data.idempotencyKey } });
    if (existing) return existing;
  }

  const school = await prisma.school.findUnique({ where: { id: data.schoolId }, select: { id: true } });
  if (!school) throw new AppError(404, 'School not found');

  if (data.subscriptionId) {
    const sub = await prisma.schoolSubscription.findFirst({
      where: { id: data.subscriptionId, schoolId: data.schoolId },
      select: { id: true },
    });
    if (!sub) throw new AppError(400, 'subscriptionId does not belong to schoolId');
  }

  const payment = await prisma.$transaction(async (tx) => {
    let flaggedDuplicateForRefund = false;
    let flaggedLateCapture = false;
    let linkedInvoice = null;
    if (data.invoiceId) {
      linkedInvoice = await tx.invoice.findFirst({
        where: { id: data.invoiceId, schoolId: data.schoolId },
      });
      if (!linkedInvoice) throw new AppError(400, 'invoiceId does not belong to schoolId');
      if (data.status === 'paid' && linkedInvoice.status === 'paid') {
        flaggedDuplicateForRefund = true;
      } else if (data.status === 'paid' && linkedInvoice.status === 'void') {
        flaggedLateCapture = true;
      }
    }

    const paidAt = data.paidAt ?? (data.status === 'paid' ? new Date() : null);
    const created = await tx.paymentRecord.create({
      data: {
        schoolId: data.schoolId,
        subscriptionId: data.subscriptionId ?? linkedInvoice?.subscriptionId ?? null,
        invoiceId: data.invoiceId ?? null,
        amount: data.amount,
        currency: data.currency,
        status: data.status,
        provider: data.provider || 'manual',
        providerOrderId: data.providerOrderId ?? null,
        providerPaymentId: data.providerPaymentId ?? null,
        idempotencyKey: data.idempotencyKey ?? null,
        flaggedDuplicateForRefund,
        flaggedLateCapture,
        referenceNo: data.referenceNo,
        paidAt,
      },
    });

    if (linkedInvoice && data.status === 'paid' && linkedInvoice.status === 'issued') {
      await tx.invoice.update({
        where: { id: linkedInvoice.id },
        data: { status: 'paid', paidAt },
      });
    }

    return created;
  });

  await logAudit({
    schoolId: data.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'PAYMENT_RECORDED',
    entityType: 'PaymentRecord',
    entityId: payment.id,
    metadata: {
      amount: payment.amount,
      status: payment.status,
      flaggedDuplicateForRefund: payment.flaggedDuplicateForRefund,
      flaggedLateCapture: payment.flaggedLateCapture,
    },
    ipAddress,
  });

  return payment;
}

// Refunds
async function listRefunds(schoolId, query) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    ...(schoolId ? { schoolId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.paymentId ? { paymentId: query.paymentId } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.refund.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        payment: { select: { id: true, referenceNo: true, amount: true, status: true } },
        requestedBy: { select: { id: true, fullName: true } },
        approvedBy: { select: { id: true, fullName: true } },
      },
    }),
    prisma.refund.count({ where }),
  ]);
  return paginatedResponse(items, total, { page, limit });
}

async function createRefund(data, actor, ipAddress) {
  const payment = await prisma.paymentRecord.findFirst({
    where: { id: data.paymentId, schoolId: data.schoolId },
  });
  if (!payment) throw new AppError(404, 'Payment record not found in this school');
  if (payment.status !== 'paid' && payment.status !== 'refunded') {
    throw new AppError(400, `Cannot refund a payment with status "${payment.status}"`);
  }

  const agg = await prisma.refund.aggregate({
    where: { paymentId: payment.id, status: { in: ['requested', 'approved', 'processed'] } },
    _sum: { amount: true },
  });
  const alreadyRefunded = agg._sum.amount || 0;
  if (alreadyRefunded + data.amount > payment.amount + 0.001) {
    throw new AppError(400, `Total refund amount (${roundMoney(alreadyRefunded + data.amount)}) exceeds payment amount (${payment.amount})`);
  }

  const refund = await prisma.refund.create({
    data: {
      schoolId: data.schoolId,
      paymentId: payment.id,
      invoiceId: payment.invoiceId,
      amount: data.amount,
      reason: data.reason,
      status: 'requested',
      requestedById: actor.id,
    },
  });

  await logAudit({
    schoolId: data.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'REFUND_REQUESTED',
    entityType: 'Refund',
    entityId: refund.id,
    metadata: { paymentId: payment.id, amount: refund.amount },
    ipAddress,
  });

  return refund;
}

async function reviewRefund(id, data, actor, ipAddress) {
  const existing = await prisma.refund.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Refund not found');
  if (existing.status !== 'requested') {
    throw new AppError(400, `Cannot review refund with status "${existing.status}"`);
  }
  const updated = await prisma.refund.update({
    where: { id },
    data: {
      status: data.status,
      approvedById: actor.id,
      reviewNote: data.reviewNote ?? null,
      reviewedAt: new Date(),
    },
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'REFUND_REVIEWED',
    entityType: 'Refund',
    entityId: id,
    metadata: { status: data.status },
    ipAddress,
  });

  return updated;
}

async function processRefund(id, data, actor, ipAddress) {
  const existing = await prisma.refund.findUnique({
    where: { id },
    include: { payment: true },
  });
  if (!existing) throw new AppError(404, 'Refund not found');
  if (existing.status !== 'approved') {
    throw new AppError(400, 'Only approved refunds can be processed');
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.refund.update({
      where: { id },
      data: {
        status: 'processed',
        providerRefundId: data.providerRefundId ?? null,
        processedAt: now,
      },
    });
    const agg = await tx.refund.aggregate({
      where: { paymentId: existing.paymentId, status: 'processed' },
      _sum: { amount: true },
    });
    if ((agg._sum.amount || 0) >= existing.payment.amount - 0.001) {
      await tx.paymentRecord.update({
        where: { id: existing.paymentId },
        data: { status: 'refunded' },
      });
      if (existing.invoiceId) {
        await tx.invoice.update({
          where: { id: existing.invoiceId },
          data: { status: 'refunded' },
        });
      }
    }
    return saved;
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'REFUND_PROCESSED',
    entityType: 'Refund',
    entityId: id,
    metadata: { paymentId: existing.paymentId, amount: existing.amount },
    ipAddress,
  });

  return updated;
}

// Payment Webhooks (honest 503 when gateway secret is unconfigured)
async function handlePaymentWebhook(provider, rawBody, signature, headers = {}) {
  if (!env.paymentWebhookSecret) {
    throw new AppError(503, 'Payment webhook gateway is not configured on this server');
  }
  if (!signature) {
    throw new AppError(401, 'Missing webhook signature');
  }

  const bodyStr = typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {});
  const expectedSig = crypto
    .createHmac('sha256', env.paymentWebhookSecret)
    .update(bodyStr)
    .digest('hex');
  const providedBuf = Buffer.from(String(signature), 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    throw new AppError(401, 'Invalid webhook signature');
  }

  const payload = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody || {};
  const eventId = String(payload.eventId || headers['x-webhook-event-id'] || '');
  const eventType = String(payload.eventType || 'unknown');
  const eventTimestamp = payload.timestamp ? new Date(payload.timestamp) : new Date();
  if (!eventId) throw new AppError(400, 'Missing webhook eventId');

  const payloadHash = crypto.createHash('sha256').update(bodyStr).digest('hex');
  const existing = await prisma.webhookEvent.findUnique({
    where: { provider_eventId: { provider, eventId } },
  });
  if (existing) {
    if (existing.payloadHash !== payloadHash) {
      return { status: 'rejected_mismatch', duplicate: true, eventId };
    }
    return { status: 'ignored_duplicate', duplicate: true, eventId };
  }

  const recorded = await prisma.webhookEvent.create({
    data: {
      provider,
      eventId,
      eventType,
      payloadHash,
      eventTimestamp: Number.isNaN(eventTimestamp.getTime()) ? new Date() : eventTimestamp,
      status: 'processed',
    },
  });
  return { status: recorded.status, duplicate: false, eventId: recorded.eventId };
}

module.exports = {
  calculateInvoiceTotals,
  listPlans,
  createPlan,
  updatePlan,
  listSubscriptions,
  createSubscription,
  updateSubscriptionStatus,
  listCoupons,
  createCoupon,
  updateCoupon,
  listInvoices,
  createInvoice,
  voidInvoice,
  listPayments,
  createPayment,
  listRefunds,
  createRefund,
  reviewRefund,
  processRefund,
  handlePaymentWebhook,
};
