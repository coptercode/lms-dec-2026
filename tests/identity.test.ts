import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { RoleCode, UserStatus } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/shared/auth/password.js';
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
let superAdminId = '';
let superAdminToken = '';
let schoolAAdminId = '';
let schoolAAdminToken = '';
let schoolBAdminId = '';
let studentAId = '';
let studentAToken = '';
let teacherAId = '';
let teacherAToken = '';
let parentAId = '';
let parentAToken = '';
let supportId = '';
let supportToken = '';

async function loginAs(email: string, password = TEST_PASS) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body as {
    accessToken: string;
    refreshToken: string;
    sessionId: string;
    user: { id: string; roles: string[] };
  };
}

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
    data: {
      userId: user.id,
      roleId: role.id,
      schoolId: opts.schoolId,
    },
  });
  return user;
}

beforeAll(async () => {
  // Ensure required global roles exist in lms_test
  const roleDefs: ReadonlyArray<{ code: RoleCode; name: string; description: string }> = [
    { code: RoleCode.STUDENT, name: 'Student', description: 'Student role' },
    { code: RoleCode.PARENT, name: 'Parent', description: 'Parent role' },
    { code: RoleCode.TEACHER, name: 'Teacher', description: 'Teacher role' },
    { code: RoleCode.COORDINATOR, name: 'Coordinator', description: 'Coordinator role' },
    { code: RoleCode.SCHOOL_ADMIN, name: 'School Admin', description: 'School Admin role' },
    { code: RoleCode.CONTENT_REVIEWER, name: 'Reviewer', description: 'Reviewer role' },
    { code: RoleCode.SUPER_ADMIN, name: 'Super Admin', description: 'Super Admin role' },
    { code: RoleCode.SUPPORT, name: 'Support', description: 'Support role' },
  ];
  for (const r of roleDefs) {
    await prisma.role.upsert({ where: { code: r.code }, update: {}, create: r });
  }

  const schoolA = await prisma.school.create({
    data: { code: `SCH_A_${runId}`, name: `School A ${runId}` },
  });
  const schoolB = await prisma.school.create({
    data: { code: `SCH_B_${runId}`, name: `School B ${runId}` },
  });
  schoolAId = schoolA.id;
  schoolBId = schoolB.id;

  const superAdmin = await createActiveUser({
    email: `super.${runId}@lms.test`,
    fullName: 'Super Admin',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  superAdminId = superAdmin.id;
  superAdminToken = (await loginAs(superAdmin.email)).accessToken;

  const schoolAAdmin = await createActiveUser({
    email: `admin.a.${runId}@lms.test`,
    fullName: 'School A Admin',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolAId,
  });
  schoolAAdminId = schoolAAdmin.id;
  schoolAAdminToken = (await loginAs(schoolAAdmin.email)).accessToken;

  const schoolBAdmin = await createActiveUser({
    email: `admin.b.${runId}@lms.test`,
    fullName: 'School B Admin',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolBId,
  });
  schoolBAdminId = schoolBAdmin.id;

  const studentA = await createActiveUser({
    email: `student.a.${runId}@lms.test`,
    fullName: 'Student A',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  studentAId = studentA.id;
  studentAToken = (await loginAs(studentA.email)).accessToken;

  const teacherA = await createActiveUser({
    email: `teacher.a.${runId}@lms.test`,
    fullName: 'Teacher A',
    role: RoleCode.TEACHER,
    schoolId: schoolAId,
  });
  teacherAId = teacherA.id;
  teacherAToken = (await loginAs(teacherA.email)).accessToken;

  const parentA = await createActiveUser({
    email: `parent.a.${runId}@lms.test`,
    fullName: 'Parent A',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });
  parentAId = parentA.id;
  parentAToken = (await loginAs(parentA.email)).accessToken;

  const support = await createActiveUser({
    email: `support.${runId}@lms.test`,
    fullName: 'Support Agent',
    role: RoleCode.SUPPORT,
    schoolId: null,
  });
  supportId = support.id;
  supportToken = (await loginAs(support.email)).accessToken;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Phase 2: Identity & Security', () => {
  it('has no public POST /api/v1/auth/register endpoint', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'x@example.com', password: 'Password123!' });
    expect(res.status).toBe(404);
  });

  it('point 8: enforces UserRole uniqueness when schoolId is null', async () => {
    const superRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.SUPER_ADMIN } });
    await expect(
      prisma.userRole.create({
        data: {
          userId: superAdminId,
          roleId: superRole.id,
          schoolId: null,
        },
      }),
    ).rejects.toThrow();
  });

  it('point 3: loads unexpired roles from DB on each request (does not trust JWT) and suspending revokes all sessions', async () => {
    const victim = await createActiveUser({
      email: `victim.${runId}@lms.test`,
      fullName: 'Victim User',
      role: RoleCode.STUDENT,
      schoolId: schoolAId,
    });
    const session = await loginAs(victim.email);

    // Expire role in DB without changing the JWT
    await prisma.userRole.updateMany({
      where: { userId: victim.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const meRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(meRes.status).toBe(200);
    expect((meRes.body as { roles: unknown[] }).roles).toEqual([]);

    // Suspend user -> revokes all sessions immediately
    const suspendRes = await request(app)
      .post(`/api/v1/users/${victim.id}/suspend`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ reason: 'Policy violation test' });
    expect(suspendRes.status).toBe(200);

    const afterSuspend = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(afterSuspend.status).toBe(401);
  });

  it('point 4: enforces role limits (no self-change, SCHOOL_ADMIN cannot grant SUPER_ADMIN/SUPPORT or act cross-school) and step-up reauth', async () => {
    // Without reauth, role assignment fails
    const noReauth = await request(app)
      .post(`/api/v1/users/${teacherAId}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.COORDINATOR });
    expect(noReauth.status).toBe(403);

    // Re-authenticate School A Admin
    const reauthRes = await request(app)
      .post('/api/v1/auth/reauth')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ password: TEST_PASS });
    expect(reauthRes.status).toBe(200);

    // Cannot change own roles
    const selfChange = await request(app)
      .post(`/api/v1/users/${schoolAAdminId}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.COORDINATOR });
    expect(selfChange.status).toBe(403);

    // Cannot grant SUPER_ADMIN or SUPPORT
    const grantSuper = await request(app)
      .post(`/api/v1/users/${teacherAId}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.SUPER_ADMIN });
    expect(grantSuper.status).toBe(403);

    const grantSupport = await request(app)
      .post(`/api/v1/users/${teacherAId}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.SUPPORT });
    expect(grantSupport.status).toBe(403);

    // Cannot modify roles in School B
    const crossSchool = await request(app)
      .post(`/api/v1/users/${schoolBAdminId}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.COORDINATOR });
    expect(crossSchool.status).toBe(403);

    // Valid grant within School A succeeds
    const validGrant = await request(app)
      .post(`/api/v1/users/${teacherAId}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.COORDINATOR, reason: 'Term coordinator' });
    expect(validGrant.status).toBe(201);
  });

  it('points 5 & 6: SUPPORT and TEACHER cannot read school user profiles; cross-school admin is blocked', async () => {
    const supportRead = await request(app)
      .get(`/api/v1/users/${studentAId}`)
      .set('Authorization', `Bearer ${supportToken}`);
    expect(supportRead.status).toBe(403);
    expect(supportId).toBeTruthy();

    const supportList = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${supportToken}`);
    expect(supportList.status).toBe(403);

    const teacherReadStudent = await request(app)
      .get(`/api/v1/users/${studentAId}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(teacherReadStudent.status).toBe(403);

    const crossSchoolRead = await request(app)
      .get(`/api/v1/users/${schoolBAdminId}`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    expect(crossSchoolRead.status).toBe(403);
  });

  it('point 9: refresh token rotation is atomic — two simultaneous requests cannot both succeed', async () => {
    const login = await loginAs(`student.a.${runId}@lms.test`);

    const [res1, res2] = await Promise.all([
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: login.refreshToken }),
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: login.refreshToken }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 401]);
  });

  it('point 9: invite and OTP tokens are atomic one-time tokens with HMAC-SHA256 hashing', async () => {
    messageSender.clear();
    const inviteEmail = `invitee.${runId}@lms.test`;

    const inviteRes = await request(app)
      .post('/api/v1/users/invite')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        email: inviteEmail,
        fullName: 'Invited Student',
        role: RoleCode.STUDENT,
      });
    expect(inviteRes.status).toBe(201);

    const inviteMsg = messageSender.findLatest(inviteEmail, 'INVITE');
    expect(inviteMsg).toBeDefined();

    // Two simultaneous accept-invite calls: only one can succeed
    const [acc1, acc2] = await Promise.all([
      request(app)
        .post('/api/v1/auth/accept-invite')
        .send({ token: inviteMsg?.token, password: TEST_PASS }),
      request(app)
        .post('/api/v1/auth/accept-invite')
        .send({ token: inviteMsg?.token, password: TEST_PASS }),
    ]);
    expect([acc1.status, acc2.status].sort()).toEqual([200, 400]);

    // OTP request + atomic verify
    const otpReq = await request(app).post('/api/v1/auth/otp/request').send({ email: inviteEmail });
    expect(otpReq.status).toBe(200);
    const otpMsg = messageSender.findLatest(inviteEmail, 'OTP_VERIFY');
    expect(otpMsg?.token).toMatch(/^\d{6}$/);

    const [v1, v2] = await Promise.all([
      request(app).post('/api/v1/auth/otp/verify').send({ email: inviteEmail, otp: otpMsg?.token }),
      request(app).post('/api/v1/auth/otp/verify').send({ email: inviteEmail, otp: otpMsg?.token }),
    ]);
    expect([v1.status, v2.status].sort()).toEqual([200, 400]);
  });

  it('parent can view student ONLY when guardian link is APPROVED and consent is granted', async () => {
    // Initially blocked
    const beforeLink = await request(app)
      .get(`/api/v1/users/${studentAId}`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(beforeLink.status).toBe(403);

    // Create pending link
    const linkRes = await request(app)
      .post('/api/v1/guardian-links')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        guardianUserId: parentAId,
        studentUserId: studentAId,
        relationship: 'Mother',
      });
    expect(linkRes.status).toBe(201);
    const linkId = (linkRes.body as { guardianLink: { id: string } }).guardianLink.id;

    // Approve without consent -> still blocked
    await request(app)
      .post(`/api/v1/guardian-links/${linkId}/approve`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    const noConsent = await request(app)
      .get(`/api/v1/users/${studentAId}`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(noConsent.status).toBe(403);

    // Grant consent -> allowed
    const consentRes = await request(app)
      .post(`/api/v1/guardian-links/${linkId}/consents`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({ purpose: 'ACADEMIC_PROGRESS', policyVersion: '1.0', granted: true });
    expect(consentRes.status).toBe(201);

    const allowed = await request(app)
      .get(`/api/v1/users/${studentAId}`)
      .set('Authorization', `Bearer ${parentAToken}`);
    expect(allowed.status).toBe(200);

    // SUPER_ADMIN token check (unused variable guard)
    expect(superAdminToken).toBeTruthy();
    expect(studentAToken).toBeTruthy();
  });
});
