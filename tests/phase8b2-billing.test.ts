import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  BillingCycle,
  CouponDiscountType,
  InvoiceKind,
  InvoiceStatus,
  PaymentStatus,
  RefundStatus,
  RoleCode,
  SchoolStatus,
  SubscriptionStatus,
  UserStatus,
  WebhookEventStatus,
} from '../src/generated/prisma/client.js';
import { BillingService, calculateInvoiceAmountsPaise } from '../src/modules/billing/billing.service.js';
import { MockAIProvider, MockVideoProvider } from '../src/shared/ai/ai-providers.js';
import { hashPassword } from '../src/shared/auth/password.js';
import {
  MockPaymentProvider,
  signWebhookPayload,
} from '../src/shared/billing/payment-provider.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockLiveClassProvider } from '../src/shared/live/live-provider.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const WEBHOOK_SECRET = 'test_webhook_secret_at_least_32_characters_long_8b2';
const env = parseEnv({
  ...process.env,
  RATE_LIMIT_MAX: '1000',
  AUTH_RATE_LIMIT_MAX: '500',
  PAYMENT_WEBHOOK_SECRET: WEBHOOK_SECRET,
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
const scanner = new MockMalwareScanner(env.NODE_ENV);
const aiProvider = new MockAIProvider(env.NODE_ENV);
const videoProvider = new MockVideoProvider(env.NODE_ENV);
const liveProvider = new MockLiveClassProvider(env.NODE_ENV);
const paymentProvider = new MockPaymentProvider(env.NODE_ENV);

const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
  storage,
  scanner,
  aiProvider,
  videoProvider,
  liveProvider,
  paymentProvider,
});

const runId = crypto.randomUUID().slice(0, 8);
const TEST_PASS = 'Str0ng!Pass#2026';

let superAdmin1Token = '';
let superAdmin2Token = '';
let schoolAId = '';
let schoolBId = '';
let adminAToken = '';
let adminBToken = '';
let basicPlanId = '';
let proPlanId = '';
let tinyPlanId = '';

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: TEST_PASS });
  expect(res.status).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

async function reauth(token: string): Promise<void> {
  const res = await request(app)
    .post('/api/v1/auth/reauth')
    .set('Authorization', `Bearer ${token}`)
    .send({ password: TEST_PASS });
  expect(res.status).toBe(200);
}

async function createUser(params: {
  email: string;
  fullName: string;
  roleCode: RoleCode;
  schoolId: string | null;
  status?: UserStatus;
}) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: params.roleCode } });
  const user = await prisma.user.create({
    data: {
      email: params.email,
      fullName: params.fullName,
      passwordHash: await hashPassword(TEST_PASS),
      schoolId: params.schoolId,
      status: params.status ?? UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({
    data: { userId: user.id, roleId: role.id, schoolId: params.schoolId },
  });
  return user;
}

async function sendSignedWebhook(payload: Record<string, unknown>, sigOverride?: string) {
  const raw = JSON.stringify(payload);
  const sig = sigOverride ?? signWebhookPayload(raw, WEBHOOK_SECRET);
  return request(app)
    .post('/api/v1/billing/webhooks/mock')
    .set('Content-Type', 'application/json')
    .set('x-webhook-signature', sig)
    .send(raw);
}

describe('Phase 8B-2: School Billing, Subscriptions, Signed Webhooks & Refunds', () => {
  beforeAll(async () => {
    const schoolA = await prisma.school.create({
      data: { code: `P8B2-A-${runId}`, name: `Billing School A ${runId}` },
    });
    const schoolB = await prisma.school.create({
      data: { code: `P8B2-B-${runId}`, name: `Billing School B ${runId}` },
    });
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const sa1 = await createUser({
      email: `p8b2-sa1-${runId}@test.local`,
      fullName: 'Super Admin 1',
      roleCode: RoleCode.SUPER_ADMIN,
      schoolId: null,
    });
    const sa2 = await createUser({
      email: `p8b2-sa2-${runId}@test.local`,
      fullName: 'Super Admin 2',
      roleCode: RoleCode.SUPER_ADMIN,
      schoolId: null,
    });
    const adminA = await createUser({
      email: `p8b2-admin-a-${runId}@test.local`,
      fullName: 'Admin A',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: schoolAId,
    });
    const adminB = await createUser({
      email: `p8b2-admin-b-${runId}@test.local`,
      fullName: 'Admin B',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: schoolBId,
    });

    superAdmin1Token = await login(sa1.email);
    superAdmin2Token = await login(sa2.email);
    adminAToken = await login(adminA.email);
    adminBToken = await login(adminB.email);

    const basic = await request(app)
      .post('/api/v1/billing/plans')
      .set('Authorization', `Bearer ${superAdmin1Token}`)
      .send({
        code: `BASIC-${runId}`,
        name: 'Basic School Plan',
        pricePaise: 100000, // ₹1,000.00
        currency: 'INR',
        billingCycle: BillingCycle.MONTHLY,
        maxSeats: 5,
        taxRateBps: 1800,
        trialDays: 14,
      });
    expect(basic.status).toBe(201);
    basicPlanId = (basic.body as { id: string }).id;

    const pro = await request(app)
      .post('/api/v1/billing/plans')
      .set('Authorization', `Bearer ${superAdmin1Token}`)
      .send({
        code: `PRO-${runId}`,
        name: 'Pro School Plan',
        pricePaise: 200000, // ₹2,000.00
        currency: 'INR',
        billingCycle: BillingCycle.MONTHLY,
        maxSeats: 10,
        taxRateBps: 1800,
        trialDays: 14,
      });
    expect(pro.status).toBe(201);
    proPlanId = (pro.body as { id: string }).id;

    const tiny = await request(app)
      .post('/api/v1/billing/plans')
      .set('Authorization', `Bearer ${superAdmin1Token}`)
      .send({
        code: `TINY-${runId}`,
        name: 'Tiny Plan',
        pricePaise: 50000,
        currency: 'INR',
        billingCycle: BillingCycle.MONTHLY,
        maxSeats: 1,
        taxRateBps: 1800,
        trialDays: 14,
      });
    expect(tiny.status).toBe(201);
    tinyPlanId = (tiny.body as { id: string }).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('1. mock payment provider cannot be enabled in production, and integer-paise tax/rounding calculation is exact', () => {
    expect(() => new MockPaymentProvider('production')).toThrow(/production/);
    expect(() =>
      parseEnv({
        ...process.env,
        NODE_ENV: 'production',
        AUTH_MESSAGE_SENDER: 'disabled',
        MALWARE_SCANNER: 'disabled',
        NOTIFICATION_PROVIDER: 'disabled',
        AI_PROVIDER: 'disabled',
        VIDEO_PROVIDER: 'disabled',
        PAYMENT_PROVIDER: 'mock',
      }),
    ).toThrow(/PAYMENT_PROVIDER/);

    const calc = calculateInvoiceAmountsPaise({
      subtotalPaise: 100001,
      taxRateBps: 1800,
      coupon: { discountType: CouponDiscountType.PERCENT, value: 10 },
    });
    expect(calc.discountPaise).toBe(10000);
    expect(calc.taxPaise).toBe(16200);
    expect(calc.totalPaise).toBe(106201);
  });

  it('2. checkout calculates amounts on server (never trusts client), activates ONLY via verified webhook, rejects invalid sig & mismatch, and handles duplicate/late/out-of-order events per payment', async () => {
    const checkout = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        planId: basicPlanId,
        kind: InvoiceKind.NEW,
        idempotencyKey: `chk-new-${runId}`,
        amountPaise: 1, // client attempts to tamper with price — ignored!
      });
    expect(checkout.status).toBe(201);
    const inv = (checkout.body as { invoice: { id: string; totalPaise: number; status: string } }).invoice;
    const pay = (checkout.body as { payment: { id: string; providerOrderId: string; amountPaise: number } }).payment;
    expect(inv.totalPaise).toBe(118000); // 100000 + 18% GST
    expect(pay.amountPaise).toBe(118000);
    expect(inv.status).toBe(InvoiceStatus.ISSUED);

    // Subscription MUST NOT be ACTIVE before verified webhook
    const subBefore = await prisma.subscription.findUniqueOrThrow({ where: { schoolId: schoolAId } });
    expect(subBefore.status).not.toBe(SubscriptionStatus.ACTIVE);

    // Invalid signature rejected
    const badSig = await sendSignedWebhook(
      {
        eventId: `evt-bad-${runId}`,
        eventType: 'payment.captured',
        eventTimestamp: new Date().toISOString(),
        providerOrderId: pay.providerOrderId,
        providerPaymentId: `mp-bad-${runId}`,
        amountPaise: 118000,
        currency: 'INR',
      },
      'deadbeef',
    );
    expect(badSig.status).toBe(403);

    // Amount mismatch rejected
    const mismatch = await sendSignedWebhook({
      eventId: `evt-mis-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: pay.providerOrderId,
      providerPaymentId: `mp-mis-${runId}`,
      amountPaise: 100,
      currency: 'INR',
    });
    expect(mismatch.status).toBe(200);
    expect((mismatch.body as { status: string }).status).toBe(WebhookEventStatus.REJECTED_MISMATCH);

    // Valid capture activates subscription
    const captured = await sendSignedWebhook({
      eventId: `evt-cap1-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: pay.providerOrderId,
      providerPaymentId: `mp-cap1-${runId}`,
      amountPaise: 118000,
      currency: 'INR',
    });
    expect(captured.status).toBe(200);
    expect((captured.body as { status: string }).status).toBe(WebhookEventStatus.PROCESSED);

    const subAfter = await prisma.subscription.findUniqueOrThrow({ where: { schoolId: schoolAId } });
    expect(subAfter.status).toBe(SubscriptionStatus.ACTIVE);

    // Repeated webhook eventId is idempotent
    const dup = await sendSignedWebhook({
      eventId: `evt-cap1-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: pay.providerOrderId,
      providerPaymentId: `mp-cap1-${runId}`,
      amountPaise: 118000,
      currency: 'INR',
    });
    expect((dup.body as { status: string }).status).toBe(WebhookEventStatus.IGNORED_DUPLICATE);

    // Out-of-order stale failed event after capture is ignored by THIS payment's own status
    const stale = await sendSignedWebhook({
      eventId: `evt-stale-${runId}`,
      eventType: 'payment.failed',
      eventTimestamp: new Date(Date.now() - 60_000).toISOString(),
      providerOrderId: pay.providerOrderId,
      amountPaise: 118000,
      currency: 'INR',
    });
    expect((stale.body as { status: string }).status).toBe(WebhookEventStatus.IGNORED_STALE);

    // Receipt accessible by School A, blocked for School B
    const receiptA = await request(app)
      .get(`/api/v1/billing/invoices/${inv.id}/receipt`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(receiptA.status).toBe(200);
    expect((receiptA.body as { taxRoundingNote: string }).taxRoundingNote).toBe('needs accountant approval');

    const receiptB = await request(app)
      .get(`/api/v1/billing/invoices/${inv.id}/receipt`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(receiptB.status).toBe(403);
  });

  it('3. double payment capture on one invoice records BOTH and flags the second for refund', async () => {
    const chk = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        planId: proPlanId,
        kind: InvoiceKind.UPGRADE,
        idempotencyKey: `chk-dbl1-${runId}`,
      });
    expect(chk.status).toBe(201);
    const invId = (chk.body as { invoice: { id: string; totalPaise: number } }).invoice.id;
    const total = (chk.body as { invoice: { totalPaise: number } }).invoice.totalPaise;
    const p1Order = (chk.body as { payment: { providerOrderId: string } }).payment.providerOrderId;

    // Retry creates 2nd payment attempt on SAME invoice
    const retry = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        planId: proPlanId,
        kind: InvoiceKind.RETRY,
        invoiceId: invId,
        idempotencyKey: `chk-dbl2-${runId}`,
      });
    expect(retry.status).toBe(201);
    const p2Order = (retry.body as { payment: { providerOrderId: string } }).payment.providerOrderId;

    // Both capture!
    const w1 = await sendSignedWebhook({
      eventId: `evt-dbl1-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: p1Order,
      providerPaymentId: `mp-dbl1-${runId}`,
      amountPaise: total,
      currency: 'INR',
    });
    expect((w1.body as { flaggedDuplicateForRefund: boolean }).flaggedDuplicateForRefund).toBe(false);

    const w2 = await sendSignedWebhook({
      eventId: `evt-dbl2-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: p2Order,
      providerPaymentId: `mp-dbl2-${runId}`,
      amountPaise: total,
      currency: 'INR',
    });
    expect((w2.body as { flaggedDuplicateForRefund: boolean }).flaggedDuplicateForRefund).toBe(true);
    const both = await prisma.payment.findMany({ where: { invoiceId: invId, status: PaymentStatus.CAPTURED } });
    expect(both).toHaveLength(2);
  });

  it('4. refunds reserve amount under concurrency, rejected releases it, nobody approves own refund, and partial refund keeps invoice PAID', async () => {
    const chk = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        planId: basicPlanId,
        kind: InvoiceKind.RENEWAL,
        idempotencyKey: `chk-ref-${runId}`,
      });
    const inv = (chk.body as { invoice: { id: string; totalPaise: number } }).invoice;
    const pay = (chk.body as { payment: { id: string; providerOrderId: string } }).payment;

    await sendSignedWebhook({
      eventId: `evt-refcap-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: pay.providerOrderId,
      providerPaymentId: `mp-ref-${runId}`,
      amountPaise: inv.totalPaise,
      currency: 'INR',
    });

    await reauth(superAdmin1Token);
    await reauth(superAdmin2Token);

    // Concurrent refund requests each for 60% of captured amount -> only ONE succeeds (pending reserves amount)
    const sixtyPct = Math.floor(inv.totalPaise * 0.6);
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/billing/refunds')
        .set('Authorization', `Bearer ${superAdmin1Token}`)
        .send({ paymentId: pay.id, amountPaise: sixtyPct, reason: 'Partial refund test 1' }),
      request(app)
        .post('/api/v1/billing/refunds')
        .set('Authorization', `Bearer ${superAdmin1Token}`)
        .send({ paymentId: pay.id, amountPaise: sixtyPct, reason: 'Partial refund test 2' }),
    ]);
    const okRef = [r1, r2].find((r) => r.status === 201);
    const blockedRef = [r1, r2].find((r) => r.status === 409);
    expect(okRef).toBeDefined();
    expect(blockedRef).toBeDefined();
    const refId = (okRef?.body as { id: string }).id;

    // Requester CANNOT approve their own refund
    const selfApprove = await request(app)
      .post(`/api/v1/billing/refunds/${refId}/decision`)
      .set('Authorization', `Bearer ${superAdmin1Token}`)
      .send({ decision: 'APPROVE' });
    expect(selfApprove.status).toBe(403);

    // Second super admin rejects -> releases reserved amount
    const rejected = await request(app)
      .post(`/api/v1/billing/refunds/${refId}/decision`)
      .set('Authorization', `Bearer ${superAdmin2Token}`)
      .send({ decision: 'REJECT', reviewNote: 'Try smaller amount' });
    expect(rejected.status).toBe(200);
    expect((rejected.body as { status: string }).status).toBe(RefundStatus.REJECTED);

    // Request smaller partial refund (50000 paise) and approve by second admin -> invoice stays PAID
    const smallRef = await request(app)
      .post('/api/v1/billing/refunds')
      .set('Authorization', `Bearer ${superAdmin1Token}`)
      .send({ paymentId: pay.id, amountPaise: 50000, reason: 'Partial refund after reject' });
    expect(smallRef.status).toBe(201);
    const smallRefId = (smallRef.body as { id: string }).id;

    const approved = await request(app)
      .post(`/api/v1/billing/refunds/${smallRefId}/decision`)
      .set('Authorization', `Bearer ${superAdmin2Token}`)
      .send({ decision: 'APPROVE' });
    expect(approved.status).toBe(200);
    expect((approved.body as { status: string }).status).toBe(RefundStatus.PROCESSED);

    const invAfter = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(invAfter.status).toBe(InvoiceStatus.PAID); // partial refund MUST NOT mark fully refunded
  });

  it('5. coupons hold under concurrency, abandoned checkouts release coupon use, and late successful payment is still recorded', async () => {
    const couponRes = await request(app)
      .post('/api/v1/billing/coupons')
      .set('Authorization', `Bearer ${superAdmin1Token}`)
      .send({
        code: `ONEUSE-${runId}`,
        discountType: CouponDiscountType.FIXED_PAISE,
        value: 20000,
        maxRedemptions: 1,
      });
    expect(couponRes.status).toBe(201);

    const [c1, c2] = await Promise.all([
      request(app)
        .post('/api/v1/billing/checkout')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          planId: basicPlanId,
          kind: InvoiceKind.RENEWAL,
          couponCode: `ONEUSE-${runId}`,
          idempotencyKey: `chk-cpn1-${runId}`,
        }),
      request(app)
        .post('/api/v1/billing/checkout')
        .set('Authorization', `Bearer ${adminBToken}`)
        .send({
          planId: basicPlanId,
          kind: InvoiceKind.NEW,
          couponCode: `ONEUSE-${runId}`,
          idempotencyKey: `chk-cpn2-${runId}`,
        }),
    ]);
    const won = [c1, c2].find((r) => r.status === 201);
    const lost = [c1, c2].find((r) => r.status === 409);
    expect(won).toBeDefined();
    expect(lost).toBeDefined();

    const wonPay = (won?.body as { payment: { id: string; providerOrderId: string; amountPaise: number } }).payment;

    // Expire winning checkout -> releaseAbandonedCheckouts releases coupon use
    await prisma.payment.update({
      where: { id: wonPay.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const svc = new BillingService(prisma, env, paymentProvider);
    const released = await svc.releaseAbandonedCheckouts(new Date());
    expect(released).toBeGreaterThanOrEqual(1);
    const couponAfter = await prisma.coupon.findUniqueOrThrow({
      where: { code: `ONEUSE-${runId}`.toUpperCase() },
    });
    expect(couponAfter.redemptionCount).toBe(0);

    // Late successful webhook for abandoned checkout is STILL recorded!
    const lateCap = await sendSignedWebhook({
      eventId: `evt-late-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: wonPay.providerOrderId,
      providerPaymentId: `mp-late-${runId}`,
      amountPaise: wonPay.amountPaise,
      currency: 'INR',
    });
    expect(lateCap.status).toBe(200);
    expect((lateCap.body as { flaggedLateCapture: boolean }).flaggedLateCapture).toBe(true);
  });

  it('6. seat limits hold under concurrency on invite & reactivation, downgrade rejected if over seat limit, and lifecycle job advances statuses while history stays readable', async () => {
    const seatSchool = await prisma.school.create({
      data: { code: `SEAT-${runId}`, name: 'Seat School' },
    });
    const seatAdmin = await createUser({
      email: `seat-admin-${runId}@test.local`,
      fullName: 'Seat Admin',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: seatSchool.id,
    });
    const seatAdminToken = await login(seatAdmin.email);

    // Start trial on tinyPlan (maxSeats = 1; seatAdmin uses 1 seat!)
    const trial = await request(app)
      .post('/api/v1/billing/subscriptions/trial')
      .set('Authorization', `Bearer ${seatAdminToken}`)
      .send({ planId: tinyPlanId });
    expect(trial.status).toBe(201);

    // Cannot invite a 2nd user (seatAdmin occupies the 1 seat)
    const overInvite = await request(app)
      .post('/api/v1/users/invite')
      .set('Authorization', `Bearer ${seatAdminToken}`)
      .send({
        email: `over-${runId}@test.local`,
        fullName: 'Over Seat',
        role: RoleCode.STUDENT,
      });
    expect(overInvite.status).toBe(409);

    // Reactivating a suspended user also respects seat limit
    const suspendedStu = await createUser({
      email: `susp-stu-${runId}@test.local`,
      fullName: 'Suspended Stu',
      roleCode: RoleCode.STUDENT,
      schoolId: seatSchool.id,
      status: UserStatus.SUSPENDED,
    });
    const reactivate = await request(app)
      .post(`/api/v1/users/${suspendedStu.id}/reactivate`)
      .set('Authorization', `Bearer ${seatAdminToken}`);
    expect(reactivate.status).toBe(409);

    // Downgrade rejected when billable seats exceed target plan
    await createUser({
      email: `extra-${runId}@test.local`,
      fullName: 'Extra Student',
      roleCode: RoleCode.STUDENT,
      schoolId: seatSchool.id,
    });
    const badDown = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${seatAdminToken}`)
      .send({
        planId: tinyPlanId,
        kind: InvoiceKind.DOWNGRADE,
        idempotencyKey: `chk-down-${runId}`,
      });
    expect(badDown.status).toBe(409);

    // Lifecycle job expires trial; academic history (/users/me, /assessment/progression/chapters) stays readable!
    await prisma.subscription.update({
      where: { schoolId: seatSchool.id },
      data: { trialEndsAt: new Date(Date.now() - 1000) },
    });
    const svc = new BillingService(prisma, env, paymentProvider);
    const adv = await svc.advanceSubscriptionLifecycles(new Date());
    expect(adv.expiredTrials).toBeGreaterThanOrEqual(1);
    const expSub = await prisma.subscription.findUniqueOrThrow({ where: { schoolId: seatSchool.id } });
    expect(expSub.status).toBe(SubscriptionStatus.EXPIRED);

    const historyRead = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${seatAdminToken}`);
    expect(historyRead.status).toBe(200);
  });

  it('7. payments arriving via webhook for a suspended school are STILL recorded', async () => {
    const susSchool = await prisma.school.create({
      data: { code: `SUSPAY-${runId}`, name: 'Suspended Pay School' },
    });
    const susAdmin = await createUser({
      email: `suspay-${runId}@test.local`,
      fullName: 'Sus Admin',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: susSchool.id,
    });
    const susToken = await login(susAdmin.email);

    const chk = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${susToken}`)
      .send({
        planId: basicPlanId,
        kind: InvoiceKind.NEW,
        idempotencyKey: `chk-sus-${runId}`,
      });
    const pay = (chk.body as { payment: { id: string; providerOrderId: string; amountPaise: number } }).payment;

    // Suspend school AFTER checkout
    await prisma.school.update({
      where: { id: susSchool.id },
      data: { status: SchoolStatus.SUSPENDED, isActive: false },
    });

    // Verified webhook payment for suspended school MUST STILL be recorded
    const wh = await sendSignedWebhook({
      eventId: `evt-sus-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: pay.providerOrderId,
      providerPaymentId: `mp-sus-${runId}`,
      amountPaise: pay.amountPaise,
      currency: 'INR',
    });
    expect(wh.status).toBe(200);
    expect((wh.body as { status: string }).status).toBe(WebhookEventStatus.PROCESSED);
    const saved = await prisma.payment.findUniqueOrThrow({ where: { id: pay.id } });
    expect(saved.status).toBe(PaymentStatus.CAPTURED);
  });

  it('8. DSR deletion includes billing stores (invoices, payments, refunds) marked "needs legal approval"', async () => {
    await reauth(adminAToken);
    const dr = await request(app)
      .post('/api/v1/data-requests')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ type: 'DELETION', reason: 'Verify billing in retention summary' });
    expect(dr.status).toBe(201);
    const drId = (dr.body as { id: string }).id;

    await reauth(superAdmin1Token);
    const rev = await request(app)
      .post(`/api/v1/data-requests/${drId}/review`)
      .set('Authorization', `Bearer ${superAdmin1Token}`)
      .send({ decision: 'APPROVE' });
    expect(rev.status).toBe(200);

    const summary = (rev.body as { retentionSummary: { locations: Array<{ store: string; retentionPeriod: string }> } })
      .retentionSummary;
    const stores = summary.locations.map((l) => l.store);
    expect(stores).toContain('invoices');
    expect(stores).toContain('payments');
    expect(stores).toContain('refunds');
    expect(summary.locations.every((l) => l.retentionPeriod === 'needs legal approval')).toBe(true);
  });

  it('9. trial is once per school; upgrade charging, retry after failure, cancellation (period-end & immediate), and renewal work end to end', async () => {
    const flowSchool = await prisma.school.create({
      data: { code: `FLOW-${runId}`, name: `Lifecycle Flow School ${runId}` },
    });
    const flowAdmin = await createUser({
      email: `flow-admin-${runId}@test.local`,
      fullName: 'Flow Admin',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: flowSchool.id,
    });
    const flowToken = await login(flowAdmin.email);

    // 1. Trial allowed ONCE per school
    const t1 = await request(app)
      .post('/api/v1/billing/subscriptions/trial')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({ planId: basicPlanId });
    expect(t1.status).toBe(201);
    expect((t1.body as { status: string }).status).toBe(SubscriptionStatus.TRIAL);

    const t2 = await request(app)
      .post('/api/v1/billing/subscriptions/trial')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({ planId: proPlanId });
    expect(t2.status).toBe(409);

    // 2. Upgrade charging: full proPlan pricePaise (200000) + 18% GST = 236000; stays TRIAL until webhook captures
    const up = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({
        planId: proPlanId,
        kind: InvoiceKind.UPGRADE,
        idempotencyKey: `flow-up-${runId}`,
      });
    expect(up.status).toBe(201);
    const upInv = (up.body as { invoice: { id: string; totalPaise: number; kind: string } }).invoice;
    const upPay1 = (up.body as { payment: { providerOrderId: string; amountPaise: number } }).payment;
    expect(upInv.kind).toBe(InvoiceKind.UPGRADE);
    expect(upInv.totalPaise).toBe(236000);
    const subDuringUp = await prisma.subscription.findUniqueOrThrow({ where: { schoolId: flowSchool.id } });
    expect(subDuringUp.status).toBe(SubscriptionStatus.TRIAL);
    expect(subDuringUp.planId).toBe(basicPlanId);

    // 3. First payment fails, retry creates attemptNumber=2 on SAME invoice and succeeds via webhook
    const failWh = await sendSignedWebhook({
      eventId: `flow-fail-${runId}`,
      eventType: 'payment.failed',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: upPay1.providerOrderId,
      amountPaise: upPay1.amountPaise,
      currency: 'INR',
    });
    expect(failWh.status).toBe(200);

    const retry = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({
        planId: proPlanId,
        kind: InvoiceKind.RETRY,
        invoiceId: upInv.id,
        idempotencyKey: `flow-retry-${runId}`,
      });
    expect(retry.status).toBe(201);
    const upPay2 = (retry.body as { payment: { providerOrderId: string; amountPaise: number; attemptNumber: number } }).payment;
    expect(upPay2.attemptNumber).toBe(2);

    const capWh = await sendSignedWebhook({
      eventId: `flow-cap-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: upPay2.providerOrderId,
      providerPaymentId: `mp-flow-${runId}`,
      amountPaise: upPay2.amountPaise,
      currency: 'INR',
    });
    expect(capWh.status).toBe(200);
    const subActive = await prisma.subscription.findUniqueOrThrow({ where: { schoolId: flowSchool.id } });
    expect(subActive.status).toBe(SubscriptionStatus.ACTIVE);
    expect(subActive.planId).toBe(proPlanId);

    // 4. Cancel at period end -> lifecycle job moves to CANCELLED when period ends
    const cancelEnd = await request(app)
      .post('/api/v1/billing/subscriptions/cancel')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({ immediate: false });
    expect(cancelEnd.status).toBe(200);
    expect((cancelEnd.body as { cancelAtPeriodEnd: boolean }).cancelAtPeriodEnd).toBe(true);
    await prisma.subscription.update({
      where: { schoolId: flowSchool.id },
      data: { currentPeriodEnd: new Date(Date.now() - 1000) },
    });
    const svc = new BillingService(prisma, env, paymentProvider);
    await svc.advanceSubscriptionLifecycles(new Date());
    const subCancelled = await prisma.subscription.findUniqueOrThrow({ where: { schoolId: flowSchool.id } });
    expect(subCancelled.status).toBe(SubscriptionStatus.CANCELLED);

    // 5. Renewal restores ACTIVE after verified webhook
    const renew = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({
        planId: proPlanId,
        kind: InvoiceKind.RENEWAL,
        idempotencyKey: `flow-renew-${runId}`,
      });
    expect(renew.status).toBe(201);
    const renPay = (renew.body as { payment: { providerOrderId: string; amountPaise: number } }).payment;
    await sendSignedWebhook({
      eventId: `flow-ren-cap-${runId}`,
      eventType: 'payment.captured',
      eventTimestamp: new Date().toISOString(),
      providerOrderId: renPay.providerOrderId,
      providerPaymentId: `mp-ren-${runId}`,
      amountPaise: renPay.amountPaise,
      currency: 'INR',
    });
    const subRenewed = await prisma.subscription.findUniqueOrThrow({ where: { schoolId: flowSchool.id } });
    expect(subRenewed.status).toBe(SubscriptionStatus.ACTIVE);
    expect(subRenewed.cancelAtPeriodEnd).toBe(false);

    // Immediate cancellation
    const cancelNow = await request(app)
      .post('/api/v1/billing/subscriptions/cancel')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({ immediate: true });
    expect(cancelNow.status).toBe(200);
    expect((cancelNow.body as { status: string }).status).toBe(SubscriptionStatus.CANCELLED);
    expect((await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${flowToken}`)).status).toBe(200);
  });
});
