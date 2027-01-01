import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { BoardCode, Medium, RoleCode, UserStatus } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const env = parseEnv({
  ...process.env,
  RATE_LIMIT_MAX: '1000',
  AUTH_RATE_LIMIT_MAX: '500',
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
const scanner = new MockMalwareScanner(env.NODE_ENV);

const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
  storage,
  scanner,
});

const runId = crypto.randomUUID().slice(0, 8);
const PASS = 'Str0ng!Inv#2026';

let schoolAId = '';
let schoolBId = '';
let academicYearAId = '';
let sectionAId = '';
let sectionBId = '';
let subjectAllowedId = '';
let subjectOtherId = '';
let adminAToken = '';
let facultyToken = '';
let facultyUserId = '';
let facultyEmail = '';
let studentEmail = '';
let facultyInviteId = '';
let facultyInviteToken = '';
let studentInviteToken = '';

async function createAndLoginAdmin(email: string, schoolId: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.SCHOOL_ADMIN } });
  const user = await prisma.user.create({
    data: {
      email,
      fullName: `Admin ${runId}`,
      schoolId,
      passwordHash: await hashPassword(PASS),
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.userRole.create({
    data: { userId: user.id, roleId: role.id, schoolId },
  });
  const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password: PASS });
  expect(loginRes.status).toBe(200);
  const loginBody = loginRes.body as { accessToken: string };
  return { token: loginBody.accessToken, userId: user.id };
}

beforeAll(async () => {
  const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
  const cls = await prisma.class.findUniqueOrThrow({ where: { level: 11 } });

  const schoolA = await prisma.school.create({
    data: { code: `INVA-${runId}`, name: `Invite School A ${runId}` },
  });
  const schoolB = await prisma.school.create({
    data: { code: `INVB-${runId}`, name: `Invite School B ${runId}` },
  });
  schoolAId = schoolA.id;
  schoolBId = schoolB.id;

  const yearA = await prisma.academicYear.create({
    data: {
      schoolId: schoolAId,
      label: `2026-27-${runId}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });
  academicYearAId = yearA.id;

  const yearB = await prisma.academicYear.create({
    data: {
      schoolId: schoolBId,
      label: `2026-27-${runId}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });

  const secA = await prisma.section.create({
    data: {
      schoolId: schoolAId,
      academicYearId: academicYearAId,
      boardId: board.id,
      classId: cls.id,
      medium: Medium.ENGLISH,
      code: `SEC-A-${runId}`,
      name: `Section A ${runId}`,
    },
  });
  sectionAId = secA.id;

  const secB = await prisma.section.create({
    data: {
      schoolId: schoolBId,
      academicYearId: yearB.id,
      boardId: board.id,
      classId: cls.id,
      medium: Medium.ENGLISH,
      code: `SEC-B-${runId}`,
      name: `Section B ${runId}`,
    },
  });
  sectionBId = secB.id;

  const subAllowed = await prisma.subject.create({
    data: {
      boardId: board.id,
      code: `PY-${runId}`,
      name: `Python ${runId}`,
      subjectType: 'COMPULSORY',
    },
  });
  subjectAllowedId = subAllowed.id;

  const subOther = await prisma.subject.create({
    data: {
      boardId: board.id,
      code: `CHEM-${runId}`,
      name: `Chemistry ${runId}`,
      subjectType: 'COMPULSORY',
    },
  });
  subjectOtherId = subOther.id;

  const adminA = await createAndLoginAdmin(`admin-a-${runId}@test.local`, schoolAId);
  adminAToken = adminA.token;

  facultyEmail = `faculty-${runId}@test.local`;
  studentEmail = `student-${runId}@test.local`;
});

afterAll(async () => {
  await prisma.invitationEvent.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.invitation.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.studentSubjectSelection.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.enrolment.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.teacherAllocation.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.studentProfile.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.facultyProfile.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.section.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.academicYear.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.userRole.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.user.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.subject.deleteMany({ where: { id: { in: [subjectAllowedId, subjectOtherId] } } });
  await prisma.school.deleteMany({ where: { id: { in: [schoolAId, schoolBId] } } }).catch(() => undefined);
  await prisma.$disconnect();
});

describe('Hierarchical Faculty -> Student Invitation System (Phase 2)', () => {
  it('1. school admin invites faculty and duplicate active invite is blocked', async () => {
    const res = await request(app)
      .post('/api/v1/invitations/faculty')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        email: facultyEmail,
        fullName: 'Ada Faculty',
        employeeId: `EMP-${runId}`,
        designation: 'Senior Lecturer',
      });
    if (res.status !== 201) {
      console.error('inviteFaculty failed:', res.status, JSON.stringify(res.body));
    }
    expect(res.status).toBe(201);
    const invBody = res.body as { invitation: { id: string; status: string; roleCode: string } };
    expect(invBody.invitation.status).toBe('SENT');
    expect(invBody.invitation.roleCode).toBe('TEACHER');
    expect(invBody.invitation).not.toHaveProperty('tokenHash');
    facultyInviteId = invBody.invitation.id;

    const msg = messageSender.findLatest(facultyEmail, 'INVITE');
    expect(msg).toBeDefined();
    if (!msg) throw new Error('Expected faculty invite message');
    facultyInviteToken = msg.token;

    const dup = await request(app)
      .post('/api/v1/invitations/faculty')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ email: facultyEmail, fullName: 'Ada Faculty' });
    expect(dup.status).toBe(409);
  });

  it('2. faculty cannot log in before acceptance and cannot skip institutional terms', async () => {
    const preLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: facultyEmail, password: PASS });
    expect(preLogin.status).toBe(401);

    const noTerms = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: facultyInviteToken, password: PASS, acceptTerms: false });
    expect(noTerms.status).toBe(400);
  });

  it('3. faculty accepts invitation, token cannot be reused, and account becomes active', async () => {
    const verify = await request(app).get(`/api/v1/invitations/verify?token=${facultyInviteToken}`);
    expect(verify.status).toBe(200);
    expect((verify.body as { invitation: { recipientEmail: string } }).invitation.recipientEmail).toBe(facultyEmail);

    const accept = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: facultyInviteToken, password: PASS, acceptTerms: true });
    expect(accept.status).toBe(200);
    const acceptBody = accept.body as { roleCode: string; userId: string };
    expect(acceptBody.roleCode).toBe('TEACHER');
    facultyUserId = acceptBody.userId;

    const reuse = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: facultyInviteToken, password: PASS, acceptTerms: true });
    expect(reuse.status).toBe(400);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: facultyEmail, password: PASS });
    expect(login.status).toBe(200);
    facultyToken = (login.body as { accessToken: string }).accessToken;
  });

  it('4. faculty cannot invite another faculty member', async () => {
    const res = await request(app)
      .post('/api/v1/invitations/faculty')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ email: `other-fac-${runId}@test.local`, fullName: 'Unauthorized Faculty' });
    expect(res.status).toBe(403);
  });

  it('5. faculty can only invite students into actively allocated subjects and same school', async () => {
    // Before allocation: blocked
    const before = await request(app)
      .post('/api/v1/invitations/student')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        email: studentEmail,
        fullName: 'Sam Student',
        academicYearId: academicYearAId,
        sectionId: sectionAId,
        subjectIds: [subjectAllowedId],
      });
    expect(before.status).toBe(403);

    // Allocate faculty to Python in Section A only
    await prisma.teacherAllocation.create({
      data: {
        schoolId: schoolAId,
        academicYearId: academicYearAId,
        sectionId: sectionAId,
        subjectId: subjectAllowedId,
        teacherUserId: facultyUserId,
      },
    });

    const opts = await request(app)
      .get('/api/v1/invitations/faculty/options')
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(opts.status).toBe(200);
    const optsBody = opts.body as { items: Array<{ subjectId: string }> };
    expect(optsBody.items).toHaveLength(1);
    expect(optsBody.items[0]?.subjectId).toBe(subjectAllowedId);

    // Unauthorized subject blocked
    const unauthSub = await request(app)
      .post('/api/v1/invitations/student')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        email: studentEmail,
        fullName: 'Sam Student',
        academicYearId: academicYearAId,
        sectionId: sectionAId,
        subjectIds: [subjectOtherId],
      });
    expect(unauthSub.status).toBe(403);

    // Cross-college section blocked
    const crossSchool = await request(app)
      .post('/api/v1/invitations/student')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        email: studentEmail,
        fullName: 'Sam Student',
        academicYearId: academicYearAId,
        sectionId: sectionBId,
        subjectIds: [subjectAllowedId],
      });
    expect(crossSchool.status).toBe(403);

    // Authorized student invitation succeeds
    const ok = await request(app)
      .post('/api/v1/invitations/student')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        email: studentEmail,
        fullName: 'Sam Student',
        registrationId: `STU-${runId}`,
        academicYearId: academicYearAId,
        sectionId: sectionAId,
        subjectIds: [subjectAllowedId],
      });
    expect(ok.status).toBe(201);
    const msg = messageSender.findLatest(studentEmail, 'INVITE');
    expect(msg).toBeDefined();
    if (!msg) throw new Error('Expected student invite message');
    studentInviteToken = msg.token;
  });

  it('6. student accepts invitation and is auto-enrolled in exact section & subject', async () => {
    const accept = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: studentInviteToken, password: PASS });
    expect(accept.status).toBe(200);
    const acceptBody = accept.body as { roleCode: string; userId: string };
    expect(acceptBody.roleCode).toBe('STUDENT');

    const studentUserId = acceptBody.userId;
    const enrolment = await prisma.enrolment.findFirst({
      where: { schoolId: schoolAId, studentUserId, sectionId: sectionAId, status: 'ACTIVE' },
      include: { subjectSelections: true },
    });
    expect(enrolment).not.toBeNull();
    expect(enrolment?.invitedByFacultyId).toBe(facultyUserId);
    expect(enrolment?.subjectSelections.map((s) => s.subjectId)).toEqual([subjectAllowedId]);
  });

  it('7. revoked invitations cannot be accepted and audit/event logs are recorded', async () => {
    const revokeEmail = `revoked-${runId}@test.local`;
    const created = await request(app)
      .post('/api/v1/invitations/student')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        email: revokeEmail,
        fullName: 'Revoke Student',
        academicYearId: academicYearAId,
        sectionId: sectionAId,
        subjectIds: [subjectAllowedId],
      });
    expect(created.status).toBe(201);
    const invId = (created.body as { invitation: { id: string } }).invitation.id;
    const revokeMsg = messageSender.findLatest(revokeEmail, 'INVITE');
    if (!revokeMsg) throw new Error('Expected revoke invite message');
    const rawToken = revokeMsg.token;

    const rev = await request(app)
      .post(`/api/v1/invitations/${invId}/revoke`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ reason: 'Invited in error' });
    expect(rev.status).toBe(200);
    expect((rev.body as { invitation: { status: string } }).invitation.status).toBe('REVOKED');

    const attempt = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: rawToken, password: PASS });
    expect(attempt.status).toBe(400);

    const events = await prisma.invitationEvent.findMany({ where: { invitationId: facultyInviteId } });
    expect(events.map((e) => e.eventType)).toEqual(
      expect.arrayContaining(['INVITATION_SENT', 'INVITATION_ACCEPTED']),
    );
    const audits = await prisma.auditEvent.findMany({
      where: { schoolId: schoolAId, entityType: 'Invitation' },
    });
    expect(audits.length).toBeGreaterThanOrEqual(4);
  });
});
