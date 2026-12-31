require('./helpers/envSetup');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const request = require('supertest');

const { assertTestDatabase } = require('./helpers/envSetup');
const {
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
} = require('./helpers/dbFixture');

const env = require('../src/config/env');
const prisma = require('../src/config/prisma');
const app = require('../src/app');
const { dispatchNotification } = require('../src/modules/notifications/notifications.service');

describe('Phase 5C Integration: Billing Ledger, Quiet Hours, File Quarantine & Live-Class Recordings', () => {
  const tracker = createTracker();
  const createdCouponCodes = [];
  const createdWebhookEvents = [];
  let ctxA;
  let tokensA;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'ph5ca');
    tokensA = {
      admin: await loginAs(app, ctxA.users.superAdmin.email, ctxA.password),
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
  });

  after(async () => {
    try {
      if (createdCouponCodes.length > 0) {
        await prisma.coupon.deleteMany({ where: { code: { in: createdCouponCodes } } });
      }
      if (createdWebhookEvents.length > 0) {
        await prisma.webhookEvent.deleteMany({ where: { eventId: { in: createdWebhookEvents } } });
      }
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. handles Plan -> Subscription -> Coupon -> Invoice -> Void/Release -> Payment Idempotency -> Duplicate Flag -> Refund -> Webhook', async () => {
    const planRes = await request(app)
      .post('/api/v1/billing/plans')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        name: `Plan5C_${Date.now()}`,
        maxStudents: 500,
        maxTeachers: 50,
        storageLimitMb: 2048,
        aiTokenLimit: 100000,
        priceMonthly: 1000,
        billingCycle: 'monthly',
        taxRateBps: 1800,
      });
    assert.equal(planRes.status, 201);
    tracker.planIds.add(planRes.body.data.id);

    const subRes = await request(app)
      .post('/api/v1/billing/subscriptions')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        planId: planRes.body.data.id,
        status: 'trial',
        startDate: '2027-01-01',
        endDate: '2027-12-31',
      });
    assert.equal(subRes.status, 201);
    const subId = subRes.body.data.id;

    // Coupon with maxRedemptions = 1
    const couponCode = `C5C${Date.now().toString().slice(-6)}`;
    createdCouponCodes.push(couponCode);
    const cRes = await request(app)
      .post('/api/v1/billing/coupons')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        code: couponCode,
        discountType: 'percent',
        value: 20,
        maxRedemptions: 1,
      });
    assert.equal(cRes.status, 201);

    // Invoice 1 consumes coupon (1000 - 200 = 800 + 18% GST 144 = 944)
    const inv1 = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        subscriptionId: subId,
        couponCode,
      });
    assert.equal(inv1.status, 201);
    assert.equal(inv1.body.data.totalAmount, 944);

    // Invoice 2 blocked because coupon maxRedemptions reached
    const inv2Blocked = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, subscriptionId: subId, couponCode });
    assert.equal(inv2Blocked.status, 409);

    // Voiding Invoice 1 releases the coupon
    const voidRes = await request(app)
      .post(`/api/v1/billing/invoices/${inv1.body.data.id}/void`)
      .set('Authorization', `Bearer ${tokensA.admin}`);
    assert.equal(voidRes.status, 200);

    // Now Invoice 3 can reuse the released coupon
    const inv3 = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, subscriptionId: subId, couponCode });
    assert.equal(inv3.status, 201);
    const invId = inv3.body.data.id;

    // Payment with idempotencyKey marks invoice paid
    const idemKey = `pay-5c-${Date.now()}`;
    const pay1 = await request(app)
      .post('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        invoiceId: invId,
        amount: 944,
        referenceNo: `REF-1-${Date.now()}`,
        idempotencyKey: idemKey,
      });
    assert.equal(pay1.status, 201);
    const payId = pay1.body.data.id;

    // Idempotent replay returns exact same payment record
    const payReplay = await request(app)
      .post('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        invoiceId: invId,
        amount: 944,
        referenceNo: `REF-REPLAY-${Date.now()}`,
        idempotencyKey: idemKey,
      });
    assert.equal(payReplay.status, 201);
    assert.equal(payReplay.body.data.id, payId);

    // Separate duplicate payment against paid invoice is flagged for refund
    const dupPay = await request(app)
      .post('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        invoiceId: invId,
        amount: 944,
        referenceNo: `REF-DUP-${Date.now()}`,
      });
    assert.equal(dupPay.status, 201);
    assert.equal(dupPay.body.data.flaggedDuplicateForRefund, true);

    // Full refund workflow marks payment & invoice refunded
    const overRef = await request(app)
      .post('/api/v1/billing/refunds')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, paymentId: payId, amount: 1000, reason: 'Too large' });
    assert.equal(overRef.status, 400);

    const refReq = await request(app)
      .post('/api/v1/billing/refunds')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, paymentId: payId, amount: 944, reason: 'Duplicate charge' });
    assert.equal(refReq.status, 201);

    const refApp = await request(app)
      .patch(`/api/v1/billing/refunds/${refReq.body.data.id}/review`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ status: 'approved', reviewNote: 'Verified' });
    assert.equal(refApp.status, 200);

    const refProc = await request(app)
      .post(`/api/v1/billing/refunds/${refReq.body.data.id}/process`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ providerRefundId: 'rfnd_test_001' });
    assert.equal(refProc.status, 200);
    assert.equal(refProc.body.data.status, 'processed');

    const paidCheck = await prisma.paymentRecord.findUnique({ where: { id: payId } });
    const invCheck = await prisma.invoice.findUnique({ where: { id: invId } });
    assert.equal(paidCheck.status, 'refunded');
    assert.equal(invCheck.status, 'refunded');

    // Subscription status lifecycle
    const subUpd = await request(app)
      .patch(`/api/v1/billing/subscriptions/${subId}/status`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ status: 'past_due', cancelAtPeriodEnd: true });
    assert.equal(subUpd.status, 200);
    assert.equal(subUpd.body.data.status, 'past_due');
    assert.ok(subUpd.body.data.pastDueAt);

    // Webhook returns honest 503 when unconfigured, verifies HMAC & deduplicates when configured
    const unconfRes = await request(app)
      .post('/api/v1/billing/webhooks/razorpay')
      .send({ eventId: 'evt_0', eventType: 'payment.captured' });
    assert.equal(unconfRes.status, 503);

    const origSecret = env.paymentWebhookSecret;
    env.paymentWebhookSecret = 'test_webhook_secret_5c';
    try {
      const evtId = `evt_5c_${Date.now()}`;
      createdWebhookEvents.push(evtId);
      const bodyObj = { eventId: evtId, eventType: 'payment.captured' };
      const sig = crypto.createHmac('sha256', env.paymentWebhookSecret).update(JSON.stringify(bodyObj)).digest('hex');

      const badSig = await request(app)
        .post('/api/v1/billing/webhooks/razorpay')
        .set('x-webhook-signature', 'deadbeef')
        .send(bodyObj);
      assert.equal(badSig.status, 401);

      const wh1 = await request(app)
        .post('/api/v1/billing/webhooks/razorpay')
        .set('x-webhook-signature', sig)
        .send(bodyObj);
      assert.equal(wh1.status, 200);
      assert.equal(wh1.body.data.status, 'processed');

      const whDup = await request(app)
        .post('/api/v1/billing/webhooks/razorpay')
        .set('x-webhook-signature', sig)
        .send(bodyObj);
      assert.equal(whDup.status, 200);
      assert.equal(whDup.body.data.status, 'ignored_duplicate');
    } finally {
      env.paymentWebhookSecret = origSecret;
    }
  });

  it('2. respects notification quiet hours for non-critical messages and bypasses for critical', async () => {
    const prefRes = await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        inAppEnabled: true,
        quietHoursStartMinute: 22 * 60,
        quietHoursEndMinute: 7 * 60,
        timezone: 'Asia/Kolkata',
      });
    assert.equal(prefRes.status, 200);
    assert.equal(prefRes.body.data.quietHoursStartMinute, 1320);

    const quietInstant = new Date('2026-12-31T23:00:00Z'); // 04:30 IST
    const nonCrit = await prisma.notification.create({
      data: {
        userId: ctxA.users.student.id,
        schoolId: ctxA.school.id,
        title: 'Quiet Hours Test',
        body: 'Should defer',
        type: 'general',
        isCritical: false,
      },
    });
    const d1 = await dispatchNotification(nonCrit, { now: quietInstant });
    assert.equal(d1[0].status, 'skipped');
    assert.equal(d1[0].errorMessage, 'Deferred due to quiet hours');

    const crit = await prisma.notification.create({
      data: {
        userId: ctxA.users.student.id,
        schoolId: ctxA.school.id,
        title: 'Critical Alert',
        body: 'Must deliver immediately',
        type: 'security',
        isCritical: true,
      },
    });
    const d2 = await dispatchNotification(crit, { now: quietInstant });
    assert.equal(d2[0].status, 'sent');
  });

  it('3. enforces StoredFile scanStatus quarantine gate on downloads', async () => {
    const pdfBuf = Buffer.from('%PDF-1.4\nTest Phase 5C file\n');
    const upRes = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        filename: 'phase5c-scan.pdf',
        mimeType: 'application/pdf',
        purpose: 'study_material',
        contentBase64: pdfBuf.toString('base64'),
      });
    assert.equal(upRes.status, 201);
    const fileId = upRes.body.data.id;
    assert.equal(upRes.body.data.scanStatus, 'pending_scan');

    // Non-admin cannot change scan status
    const teacherScan = await request(app)
      .patch(`/api/v1/files/${fileId}/scan-result`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ scanStatus: 'clean' });
    assert.equal(teacherScan.status, 403);

    // Admin flags infected -> download quarantined (403)
    const infRes = await request(app)
      .patch(`/api/v1/files/${fileId}/scan-result`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, scanStatus: 'infected', scanReport: 'Mock signature flagged' });
    assert.equal(infRes.status, 200);

    const blockedDl = await request(app)
      .get(`/api/v1/files/${fileId}/download`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(blockedDl.status, 403);

    // Admin marks clean -> download succeeds
    await request(app)
      .patch(`/api/v1/files/${fileId}/scan-result`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, scanStatus: 'clean' });
    const okDl = await request(app)
      .get(`/api/v1/files/${fileId}/download`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(okDl.status, 200);
  });

  it('4. manages live-class start/lock/participants and blocks/withdraws recordings based on parental consent', async () => {
    const start = new Date(Date.now() + 3_600_000);
    const end = new Date(start.getTime() + 3_600_000);
    const lcRes = await request(app)
      .post('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        title: 'Consent-Gated Live Class 5C',
        meetingUrl: 'https://example.com/live-5c',
        scheduledStart: start.toISOString(),
        scheduledEnd: end.toISOString(),
      });
    assert.equal(lcRes.status, 201);
    const lcId = lcRes.body.data.id;

    // Start & lock -> student blocked from joining
    const startLc = await request(app)
      .post(`/api/v1/communication/live-classes/${lcId}/start`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(startLc.status, 200);
    assert.equal(startLc.body.data.status, 'live');

    await request(app)
      .patch(`/api/v1/communication/live-classes/${lcId}/lock`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ isLocked: true });

    const lockedJoin = await request(app)
      .post(`/api/v1/communication/live-classes/${lcId}/participants/join`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(lockedJoin.status, 403);

    // Unlock -> student joins
    await request(app)
      .patch(`/api/v1/communication/live-classes/${lcId}/lock`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ isLocked: false });

    const joinRes = await request(app)
      .post(`/api/v1/communication/live-classes/${lcId}/participants/join`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(joinRes.status, 200);
    assert.equal(joinRes.body.data.recordingConsentSnapshot, false);

    // Recording blocked when consent is missing
    const blockedRec = await request(app)
      .post(`/api/v1/communication/live-classes/${lcId}/recordings/start`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({});
    assert.equal(blockedRec.status, 403);

    // Grant parental consent for every student in sectionA
    const link = await prisma.parentStudent.findUnique({
      where: {
        parentId_studentId: {
          parentId: ctxA.users.parent.id,
          studentId: ctxA.profiles.student.id,
        },
      },
    });
    const consentRes = await request(app)
      .post('/api/v1/privacy/consents')
      .set('Authorization', `Bearer ${tokensA.parent}`)
      .send({
        guardianLinkId: link.id,
        purpose: 'live_class_recording',
        policyVersion: 'v1.0',
        granted: true,
        method: 'verified_email',
      });
    assert.equal(consentRes.status, 201);

    // Recording now starts cleanly
    const recRes = await request(app)
      .post(`/api/v1/communication/live-classes/${lcId}/recordings/start`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({});
    assert.equal(recRes.status, 201);
    const recId = recRes.body.data.id;
    assert.equal(recRes.body.data.status, 'recording');

    // Revoking parental consent automatically blocks the active recording!
    const revokeRes = await request(app)
      .post(`/api/v1/privacy/consents/${consentRes.body.data.id}/revoke`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(revokeRes.status, 200);

    const recAfterRevoke = await prisma.liveClassRecording.findUnique({ where: { id: recId } });
    assert.equal(recAfterRevoke.status, 'blocked_consent_withdrawn');

    // End class transitions cleanly to completed
    const endRes = await request(app)
      .post(`/api/v1/communication/live-classes/${lcId}/end`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(endRes.status, 200);
    assert.equal(endRes.body.data.status, 'completed');
  });
});
