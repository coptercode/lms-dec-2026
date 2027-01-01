require('./helpers/envSetup');

const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { assertTestDatabase } = require('./helpers/envSetup');
const {
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
  generateTestPassword,
} = require('./helpers/dbFixture');

const prisma = require('../src/config/prisma');
const app = require('../src/app');
const {
  setEmailProviderOverride,
  resetEmailProviderOverride,
} = require('../src/modules/notifications/providers');
const { dispatchNotification } = require('../src/modules/notifications/notifications.service');

function extractTokenFromBody(text, param = 'token') {
  const m = String(text || '').match(new RegExp(`[?&]${param}=([a-fA-F0-9]+)`));
  return m ? m[1] : null;
}

describe('Phase 3 Integration: Email Links, Resend Flow, Session Revocation & Filters', () => {
  const tracker = createTracker();
  let ctxA;
  let superAdminToken;
  let teacherToken;
  let studentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'ph3e');
    superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    teacherToken = await loginAs(app, ctxA.users.teacher.email, ctxA.password);
    studentToken = await loginAs(app, ctxA.users.student.email, ctxA.password);
  });

  afterEach(() => {
    resetEmailProviderOverride();
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('reports email-status honestly to Admin and blocks non-Admin roles', async () => {
    assert.equal(
      (await request(app).get('/api/v1/invitations/email-status').set('Authorization', `Bearer ${teacherToken}`)).status,
      403
    );
    assert.equal(
      (await request(app).get('/api/v1/invitations/email-status').set('Authorization', `Bearer ${studentToken}`)).status,
      403
    );

    const res = await request(app)
      .get('/api/v1/invitations/email-status')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.configured, false);
    assert.equal(res.body.data.resendApiKey, undefined);
  });

  it('sends real activation link in invitation email, rotates on resend, activates user, and never leaks token', async () => {
    const sentEmails = [];
    setEmailProviderOverride({
      name: 'mock_resend',
      async send(msg) {
        sentEmails.push(msg);
        return { status: 'sent', provider: 'mock_resend', externalId: `msg_${sentEmails.length}`, errorMessage: null };
      },
    });

    const email = `ph3_inv_${ctxA.runId}@lms-test.local`;
    const created = await request(app)
      .post('/api/v1/invitations')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        fullName: 'Phase3 Faculty',
        email,
        role: 'teacher',
        employeeCode: `P3T_${ctxA.runId.slice(-6)}`,
      });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.deliveryStatus, 'sent');
    assert.equal(created.body.data.deliveryMessage, null);
    assert.equal(created.body.data.token, undefined);
    assert.equal(created.body.data.rawToken, undefined);
    assert.equal(created.body.data.tokenHash, undefined);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, email);

    const firstToken = extractTokenFromBody(sentEmails[0].body);
    assert.ok(firstToken && firstToken.length >= 32, 'Invitation email must contain activation token URL');
    assert.match(sentEmails[0].body, /\/activate\?token=/);

    const invId = created.body.data.id;
    const resent = await request(app)
      .post(`/api/v1/invitations/${invId}/resend`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ ttlHours: 48 });
    assert.equal(resent.status, 200);
    assert.equal(resent.body.data.deliveryStatus, 'sent');
    assert.equal(sentEmails.length, 2);

    const secondToken = extractTokenFromBody(sentEmails[1].body);
    assert.ok(secondToken && secondToken !== firstToken, 'Resend must rotate token');

    // Old token must fail verify
    const oldVerify = await request(app).get(`/api/v1/invitations/verify?token=${firstToken}`);
    assert.equal(oldVerify.status, 400);

    // New token activates account cleanly
    const password = generateTestPassword();
    const accepted = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: secondToken, password });
    assert.equal(accepted.status, 201);
    assert.equal(accepted.body.data.role, 'teacher');
    tracker.userIds.add(accepted.body.data.id);

    const newTeacherToken = await loginAs(app, email, password);
    assert.ok(newTeacherToken);
  });

  it('Admin issue-password-reset sends real reset link, resets password, and revokes sessions', async () => {
    const sentEmails = [];
    setEmailProviderOverride({
      name: 'mock_resend',
      async send(msg) {
        sentEmails.push(msg);
        return { status: 'sent', provider: 'mock_resend', externalId: `rst_${sentEmails.length}`, errorMessage: null };
      },
    });

    const resetRes = await request(app)
      .post(`/api/v1/users/${ctxA.users.student.id}/issue-password-reset`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.body.data.purpose, 'password_reset');
    assert.equal(resetRes.body.data.deliveryStatus, 'sent');
    assert.equal(resetRes.body.data.token, undefined);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, ctxA.users.student.email);

    const resetToken = extractTokenFromBody(sentEmails[0].body);
    assert.ok(resetToken && resetToken.length >= 32, 'Reset email must include reset link token');
    assert.match(sentEmails[0].body, /\/reset-password\?token=/);

    const newPassword = generateTestPassword();
    const confirm = await request(app)
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token: resetToken, newPassword });
    assert.equal(confirm.status, 200);

    // Old JWT must now be rejected
    const oldMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(oldMe.status, 401);

    // Login with new password works
    studentToken = await loginAs(app, ctxA.users.student.email, newPassword);
    assert.ok(studentToken);
  });

  it('deactivating a user immediately revokes all open sessions', async () => {
    const openBefore = await prisma.session.count({
      where: { userId: ctxA.users.student.id, revokedAt: null },
    });
    assert.ok(openBefore >= 1);

    const deact = await request(app)
      .patch(`/api/v1/users/${ctxA.users.student.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ isActive: false });
    assert.equal(deact.status, 200);

    const openAfter = await prisma.session.count({
      where: { userId: ctxA.users.student.id, revokedAt: null },
    });
    assert.equal(openAfter, 0);

    // Reactivate for fixture cleanliness
    await request(app)
      .patch(`/api/v1/users/${ctxA.users.student.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ isActive: true });
  });

  it('supports user filters (sectionId, gradeLevelId, boardId) and audit log date/search filters', async () => {
    const filteredUsers = await request(app)
      .get(`/api/v1/users?schoolId=${ctxA.school.id}&sectionId=${ctxA.sectionA.id}&gradeLevelId=${ctxA.grade10.id}&boardId=${ctxA.board.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(filteredUsers.status, 200);
    assert.ok(filteredUsers.body.data.items.some((u) => u.id === ctxA.users.student.id));
    assert.equal(filteredUsers.body.data.items.some((u) => u.id === ctxA.users.teacher.id), false);

    const from = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const to = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const logsRes = await request(app)
      .get(`/api/v1/audit-logs?schoolId=${ctxA.school.id}&actorRole=super_admin&search=PASSWORD_RESET&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.body.data.items.some((l) => l.action === 'USER_PASSWORD_RESET_ISSUED'));
  });

  it('dispatchNotification sends real email address instead of userId UUID', async () => {
    const captured = [];
    await prisma.notificationPreference.upsert({
      where: { userId: ctxA.users.student.id },
      update: { inAppEnabled: true, emailEnabled: true, smsEnabled: false },
      create: { userId: ctxA.users.student.id, inAppEnabled: true, emailEnabled: true, smsEnabled: false },
    });

    const notif = await prisma.notification.create({
      data: {
        userId: ctxA.users.student.id,
        schoolId: ctxA.school.id,
        title: 'Email Recipient Test',
        body: 'Verifying recipient lookup',
        type: 'system',
      },
    });

    const deliveries = await dispatchNotification(notif, {
      emailProvider: {
        name: 'mock_resend',
        async send(msg) {
          captured.push(msg);
          return { status: 'sent', provider: 'mock_resend', externalId: 'notif_1', errorMessage: null };
        },
      },
    });

    assert.equal(captured.length, 1);
    assert.equal(captured[0].to, ctxA.users.student.email);
    assert.notEqual(captured[0].to, ctxA.users.student.id);
    assert.ok(deliveries.some((d) => d.channel === 'email' && d.status === 'sent'));
  });
});
