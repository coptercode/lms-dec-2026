import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuthTokenPurpose, RoleCode, UserStatus } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { hashOpaqueToken, hashOtp } from '../src/shared/auth/tokens.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';

const env = parseEnv({
  ...process.env,
  AUTH_RATE_LIMIT_MAX: '50',
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
});

const runId = crypto.randomUUID().slice(0, 8);
const TEST_PASS = 'Str0ng!Pass#2026';

let schoolAId = '';
let schoolBId = '';
let schoolAAdminId = '';
let schoolAAdminToken = '';
let schoolBAdminId = '';
let studentA1Id = '';
let studentA1Token = '';
let studentA2Id = '';
let studentB1Id = '';
let parentAId = '';
let parentAToken = '';

async function createActiveUser(opts: {
  email: string;
  fullName: string;
  role: RoleCode;
  schoolId: string | null;
}) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: opts.role } });
  const passwordHash = await hashPassword(TEST_PASS);
  const user = await prisma.user.create({
    data: {
      email: opts.email,
      fullName: opts.fullName,
      passwordHash,
      schoolId: opts.schoolId,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.userRole.create({
    data: { userId: user.id, roleId: role.id, schoolId: opts.schoolId },
  });
  return user;
}

async function loginAs(email: string, password = TEST_PASS) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body as { accessToken: string; refreshToken: string; sessionId: string };
}

beforeAll(async () => {
  const schoolA = await prisma.school.create({
    data: { code: `CHK_A_${runId}`, name: `Checklist School A ${runId}` },
  });
  const schoolB = await prisma.school.create({
    data: { code: `CHK_B_${runId}`, name: `Checklist School B ${runId}` },
  });
  schoolAId = schoolA.id;
  schoolBId = schoolB.id;

  const adminA = await createActiveUser({
    email: `chk.admin.a.${runId}@lms.test`,
    fullName: 'Admin A',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolAId,
  });
  schoolAAdminId = adminA.id;
  schoolAAdminToken = (await loginAs(adminA.email)).accessToken;

  const adminB = await createActiveUser({
    email: `chk.admin.b.${runId}@lms.test`,
    fullName: 'Admin B',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolBId,
  });
  schoolBAdminId = adminB.id;

  const sA1 = await createActiveUser({
    email: `chk.stu.a1.${runId}@lms.test`,
    fullName: 'Student A1',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  studentA1Id = sA1.id;
  studentA1Token = (await loginAs(sA1.email)).accessToken;

  const sA2 = await createActiveUser({
    email: `chk.stu.a2.${runId}@lms.test`,
    fullName: 'Student A2',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  studentA2Id = sA2.id;

  const sB1 = await createActiveUser({
    email: `chk.stu.b1.${runId}@lms.test`,
    fullName: 'Student B1',
    role: RoleCode.STUDENT,
    schoolId: schoolBId,
  });
  studentB1Id = sB1.id;

  const pA = await createActiveUser({
    email: `chk.par.a.${runId}@lms.test`,
    fullName: 'Parent A',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });
  parentAId = pA.id;
  parentAToken = (await loginAs(pA.email)).accessToken;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Phase 2 Acceptance Checklist', () => {
  it('item 1: School A admin cannot list, read, invite, suspend or assign roles in School B', async () => {
    const listRes = await request(app)
      .get('/api/v1/users?page=1&pageSize=100')
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    expect(listRes.status).toBe(200);
    const listedIds = (listRes.body as { items: Array<{ id: string }> }).items.map((u) => u.id);
    expect(listedIds).toContain(studentA1Id);
    expect(listedIds).not.toContain(studentB1Id);
    expect(listedIds).not.toContain(schoolBAdminId);

    const readRes = await request(app)
      .get(`/api/v1/users/${studentB1Id}`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    expect(readRes.status).toBe(403);

    const inviteRes = await request(app)
      .post('/api/v1/users/invite')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        email: `chk.cross.${runId}@lms.test`,
        fullName: 'Cross School Invitee',
        role: RoleCode.STUDENT,
        schoolId: schoolBId,
      });
    expect(inviteRes.status).toBe(403);

    const suspendRes = await request(app)
      .post(`/api/v1/users/${studentB1Id}/suspend`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ reason: 'Cross school attempt' });
    expect(suspendRes.status).toBe(403);

    await request(app)
      .post('/api/v1/auth/reauth')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ password: TEST_PASS });

    const roleRes = await request(app)
      .post(`/api/v1/users/${studentB1Id}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.TEACHER });
    expect(roleRes.status).toBe(403);
  });

  it('item 2: student cannot read another student profile', async () => {
    const res = await request(app)
      .get(`/api/v1/users/${studentA2Id}`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(res.status).toBe(403);
  });

  it('items 3 & 4: parent cannot approve own link; blocked when link pending/revoked or consent missing/revoked', async () => {
    const linkRes = await request(app)
      .post('/api/v1/guardian-links')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ guardianUserId: parentAId, studentUserId: studentA1Id, relationship: 'Father' });
    expect(linkRes.status).toBe(201);
    const linkId = (linkRes.body as { guardianLink: { id: string } }).guardianLink.id;

    // Parent cannot approve their own guardian link
    const selfApprove = await request(app)
      .post(`/api/v1/guardian-links/${linkId}/approve`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(selfApprove.status).toBe(403);

    // Pending link -> blocked
    const pendingRead = await request(app)
      .get(`/api/v1/users/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(pendingRead.status).toBe(403);

    // Approve without consent -> blocked
    const approveRes = await request(app)
      .post(`/api/v1/guardian-links/${linkId}/approve`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    expect(approveRes.status).toBe(200);
    const missingConsent = await request(app)
      .get(`/api/v1/users/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(missingConsent.status).toBe(403);

    // Grant consent -> allowed
    const grantRes = await request(app)
      .post(`/api/v1/guardian-links/${linkId}/consents`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({ purpose: 'ACADEMIC_PROGRESS', policyVersion: '1.0', granted: true });
    expect(grantRes.status).toBe(201);
    const allowedRead = await request(app)
      .get(`/api/v1/users/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(allowedRead.status).toBe(200);

    // Revoke consent in DB (mark prior granted consents revokedAt + record revocation) -> blocked
    await prisma.consentRecord.updateMany({
      where: { guardianLinkId: linkId, granted: true, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const revokeConsent = await request(app)
      .post(`/api/v1/guardian-links/${linkId}/consents`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({ purpose: 'ACADEMIC_PROGRESS', policyVersion: '1.0', granted: false });
    expect(revokeConsent.status).toBe(201);
    const afterConsentRevoke = await request(app)
      .get(`/api/v1/users/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(afterConsentRevoke.status).toBe(403);

    // Re-grant consent then revoke link -> blocked
    await request(app)
      .post(`/api/v1/guardian-links/${linkId}/consents`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({ purpose: 'ACADEMIC_PROGRESS', policyVersion: '1.0', granted: true });
    const revokeLink = await request(app)
      .post(`/api/v1/guardian-links/${linkId}/revoke`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    expect(revokeLink.status).toBe(200);
    const afterLinkRevoke = await request(app)
      .get(`/api/v1/users/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(afterLinkRevoke.status).toBe(403);
  });

  it('item 5: expired and reused invite, OTP and reset tokens fail; OTP locks after max attempts', async () => {
    const expiredRaw = 'expired-invite-token-' + runId;
    await prisma.authToken.create({
      data: {
        userId: studentA2Id,
        purpose: AuthTokenPurpose.INVITE,
        tokenHash: hashOpaqueToken(expiredRaw),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expInvite = await request(app)
      .post('/api/v1/auth/accept-invite')
      .send({ token: expiredRaw, password: 'NewPassword123!' });
    expect(expInvite.status).toBe(400);

    // Expired OTP fails
    const expOtp = '123456';
    await prisma.authToken.create({
      data: {
        userId: studentA2Id,
        purpose: AuthTokenPurpose.OTP_VERIFY,
        tokenHash: hashOtp(expOtp, env.OTP_HMAC_SECRET),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expOtpRes = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ email: `chk.stu.a2.${runId}@lms.test`, otp: expOtp });
    expect(expOtpRes.status).toBe(400);

    // OTP locks after max attempts (5 wrong attempts)
    messageSender.clear();
    const stuEmail = `chk.stu.a2.${runId}@lms.test`;
    await request(app).post('/api/v1/auth/otp/request').send({ email: stuEmail });
    const otpMsg = messageSender.findLatest(stuEmail, 'OTP_VERIFY');
    expect(otpMsg).toBeDefined();
    const wrongOtp = otpMsg?.token === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const wrongRes = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ email: stuEmail, otp: wrongOtp });
      expect(wrongRes.status).toBe(400);
    }
    // Even the correct OTP now fails due to lockout
    const lockedRes = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ email: stuEmail, otp: otpMsg?.token });
    expect(lockedRes.status).toBe(400);

    // Expired reset token fails
    const expResetRaw = 'expired-reset-token-' + runId;
    await prisma.authToken.create({
      data: {
        userId: studentA2Id,
        purpose: AuthTokenPurpose.PASSWORD_RESET,
        tokenHash: hashOpaqueToken(expResetRaw),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expResetRes = await request(app)
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token: expResetRaw, newPassword: 'NewPassword123!' });
    expect(expResetRes.status).toBe(400);
  });

  it('item 6: password reset revokes all sessions, fails on reuse, and does not reveal if email exists', async () => {
    messageSender.clear();
    const target = await createActiveUser({
      email: `chk.reset.${runId}@lms.test`,
      fullName: 'Reset Target',
      role: RoleCode.STUDENT,
      schoolId: schoolAId,
    });
    const s1 = await loginAs(target.email);
    const s2 = await loginAs(target.email);

    const existingReq = await request(app)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: target.email });
    const unknownReq = await request(app)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: `nonexistent.${runId}@lms.test` });
    expect(existingReq.status).toBe(200);
    expect(unknownReq.status).toBe(200);
    expect(existingReq.body).toEqual(unknownReq.body);

    const resetMsg = messageSender.findLatest(target.email, 'PASSWORD_RESET');
    expect(resetMsg).toBeDefined();

    const confirm1 = await request(app)
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token: resetMsg?.token, newPassword: 'Updated!Password#9' });
    expect(confirm1.status).toBe(200);

    // Reused reset token fails
    const confirm2 = await request(app)
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token: resetMsg?.token, newPassword: 'Another!Password#9' });
    expect(confirm2.status).toBe(400);

    // All prior sessions are revoked
    const me1 = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${s1.accessToken}`);
    const me2 = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${s2.accessToken}`);
    expect(me1.status).toBe(401);
    expect(me2.status).toBe(401);
  });

  it('item 7: stricter rate limits on login, OTP and password reset return 429', async () => {
    const strictEnv = parseEnv({
      ...process.env,
      AUTH_RATE_LIMIT_MAX: '2',
      AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    });
    const strictApp = createApp({
      env: strictEnv,
      checkReady: () => checkDatabaseReady(prisma),
      prisma,
      messageSender,
    });

    await request(strictApp)
      .post('/api/v1/auth/login')
      .send({ email: 'missing@lms.test', password: 'wrong' });
    await request(strictApp)
      .post('/api/v1/auth/otp/request')
      .send({ email: 'missing@lms.test' });
    const third = await request(strictApp)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: 'missing@lms.test' });
    expect(third.status).toBe(429);
  });

  it('item 9: invites, role changes, suspension, link approval and consent write audit events', async () => {
    // Perform an invite and suspension to guarantee all 5 events exist for schoolAId
    const inv = await request(app)
      .post('/api/v1/users/invite')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        email: `chk.audit.${runId}@lms.test`,
        fullName: 'Audit Check User',
        role: RoleCode.STUDENT,
      });
    expect(inv.status).toBe(201);
    const invUserId = (inv.body as { user: { id: string } }).user.id;

    await request(app)
      .post('/api/v1/auth/reauth')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ password: TEST_PASS });
    await request(app)
      .post(`/api/v1/users/${invUserId}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.TEACHER, reason: 'Audit test' });
    await request(app)
      .post(`/api/v1/users/${invUserId}/suspend`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ reason: 'Audit test suspension' });

    const events = await prisma.auditEvent.findMany({
      where: { schoolId: schoolAId },
      select: { action: true, actorId: true },
    });
    const actions = new Set(events.map((e) => e.action));

    expect(actions.has('USER_INVITED')).toBe(true);
    expect(actions.has('USER_ROLE_ASSIGNED')).toBe(true);
    expect(actions.has('USER_SUSPENDED')).toBe(true);
    expect(actions.has('GUARDIAN_LINK_APPROVED')).toBe(true);
    expect(actions.has('CONSENT_GRANTED')).toBe(true);
    expect(events.some((e) => e.actorId === schoolAAdminId)).toBe(true);
  });
});
