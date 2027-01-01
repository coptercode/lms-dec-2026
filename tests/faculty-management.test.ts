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
const PASS = 'Str0ng!Fac#2026';

let schoolAId = '';
let schoolBId = '';
let yearAId = '';
let sectionAId = '';
let subjectId = '';
let adminAToken = '';
let adminBToken = '';
let teacherAId = '';
let teacherAToken = '';
let departmentId = '';
let courseId = '';
let expertiseId = '';

async function createAndLogin(email: string, roleCode: RoleCode, schoolId: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
  const user = await prisma.user.create({
    data: {
      email,
      fullName: `User ${roleCode} ${runId}`,
      schoolId,
      passwordHash: await hashPassword(PASS),
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.userRole.create({ data: { userId: user.id, roleId: role.id, schoolId } });
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASS });
  expect(res.status).toBe(200);
  const body = res.body as { accessToken: string };
  return { token: body.accessToken, userId: user.id };
}

beforeAll(async () => {
  const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
  const cls = await prisma.class.findUniqueOrThrow({ where: { level: 11 } });

  const schoolA = await prisma.school.create({
    data: { code: `FACA-${runId}`, name: `Faculty School A ${runId}` },
  });
  const schoolB = await prisma.school.create({
    data: { code: `FACB-${runId}`, name: `Faculty School B ${runId}` },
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
  yearAId = yearA.id;

  const secA = await prisma.section.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearAId,
      boardId: board.id,
      classId: cls.id,
      medium: Medium.ENGLISH,
      code: `FA-SEC-${runId}`,
      name: `CS Section ${runId}`,
    },
  });
  sectionAId = secA.id;

  const subj = await prisma.subject.create({
    data: {
      boardId: board.id,
      code: `DBMS-${runId}`,
      name: `DBMS ${runId}`,
      subjectType: 'COMPULSORY',
    },
  });
  subjectId = subj.id;

  adminAToken = (await createAndLogin(`admin-fa-${runId}@test.local`, RoleCode.SCHOOL_ADMIN, schoolAId)).token;
  adminBToken = (await createAndLogin(`admin-fb-${runId}@test.local`, RoleCode.SCHOOL_ADMIN, schoolBId)).token;
  const tA = await createAndLogin(`teacher-fa-${runId}@test.local`, RoleCode.TEACHER, schoolAId);
  teacherAId = tA.userId;
  teacherAToken = tA.token;
});

afterAll(async () => {
  await prisma.invitationEvent.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.invitation.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.facultyExpertise.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.facultyProfile.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.teacherAllocation.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.course.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.department.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.section.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.academicYear.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.userRole.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.user.deleteMany({ where: { schoolId: { in: [schoolAId, schoolBId] } } });
  await prisma.subject.deleteMany({ where: { id: subjectId } });
  await prisma.school.deleteMany({ where: { id: { in: [schoolAId, schoolBId] } } }).catch(() => undefined);
  await prisma.$disconnect();
});

describe('School Admin Faculty Management & Academic Allocations (Phase 3)', () => {
  it('creates department and course, blocks duplicates, enforces admin RBAC', async () => {
    const teacherAttempt = await request(app)
      .post('/api/v1/faculty/departments')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ code: `CS-${runId}`, name: 'Computer Science' });
    expect(teacherAttempt.status).toBe(403);

    const deptRes = await request(app)
      .post('/api/v1/faculty/departments')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ code: `CS-${runId}`, name: 'Computer Science' });
    expect(deptRes.status).toBe(201);
    departmentId = (deptRes.body as { department: { id: string } }).department.id;

    const dupDept = await request(app)
      .post('/api/v1/faculty/departments')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ code: `CS-${runId}`, name: 'Duplicate CS' });
    expect(dupDept.status).toBe(409);

    const courseRes = await request(app)
      .post('/api/v1/faculty/courses')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ code: `CS11-${runId}`, name: 'Computer Science Class 11', departmentId });
    expect(courseRes.status).toBe(201);
    courseId = (courseRes.body as { course: { id: string } }).course.id;
  });

  it('manages faculty profile and separate expertise records', async () => {
    const upd = await request(app)
      .patch(`/api/v1/faculty/${teacherAId}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        departmentId,
        employeeId: `E-${runId}`,
        designation: 'Assistant Professor',
        qualification: 'M.Tech',
        experienceYears: 6,
      });
    expect(upd.status).toBe(200);
    expect((upd.body as { profile: { designation: string } }).profile.designation).toBe('Assistant Professor');

    const expRes = await request(app)
      .post(`/api/v1/faculty/${teacherAId}/expertise`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ subjectId, courseId, proficiencyLevel: 'EXPERT', notes: 'Taught SQL & normalization' });
    expect(expRes.status).toBe(201);
    expertiseId = (expRes.body as { expertise: { id: string } }).expertise.id;

    // Cross-tenant admin cannot modify School A faculty
    const cross = await request(app)
      .patch(`/api/v1/faculty/${teacherAId}`)
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({ designation: 'Hacked' });
    expect(cross.status).toBe(404);

    const list = await request(app)
      .get('/api/v1/faculty')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(list.status).toBe(200);
    const listBody = list.body as {
      items: Array<{
        id: string;
        facultyProfile: { expertise: unknown[] };
        teacherAllocations: unknown[];
      }>;
    };
    const found = listBody.items.find((u) => u.id === teacherAId);
    expect(found).toBeDefined();
    expect(found?.facultyProfile.expertise).toHaveLength(1);
    expect(found?.teacherAllocations).toHaveLength(0); // Expertise is strictly separate from allocations

    const del = await request(app)
      .delete(`/api/v1/faculty/${teacherAId}/expertise/${expertiseId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(del.status).toBe(200);
  });

  it('bulk invites faculty with per-row error reporting', async () => {
    const email1 = `bulk1-${runId}@test.local`;
    const email2 = `bulk2-${runId}@test.local`;
    const res = await request(app)
      .post('/api/v1/faculty/invitations/bulk')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        invitations: [
          { email: email1, fullName: 'Faculty One', departmentId },
          { email: email2, fullName: 'Faculty Two', departmentId },
          { email: email1, fullName: 'Duplicate Faculty One', departmentId },
        ],
      });
    expect(res.status).toBe(200);
    const bulkBody = res.body as { created: unknown[]; failed: unknown[] };
    expect(bulkBody.created).toHaveLength(2);
    expect(bulkBody.failed).toHaveLength(1);
  });

  it('assigns faculty allocation, prevents duplicates, and reports workload + history', async () => {
    const alloc = await request(app)
      .post('/api/v1/faculty/allocations')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        academicYearId: yearAId,
        sectionId: sectionAId,
        subjectId,
        teacherUserId: teacherAId,
        departmentId,
        courseId,
        responsibility: 'Lead Faculty',
      });
    expect(alloc.status).toBe(201);

    const dup = await request(app)
      .post('/api/v1/faculty/allocations')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        academicYearId: yearAId,
        sectionId: sectionAId,
        subjectId,
        teacherUserId: teacherAId,
      });
    expect(dup.status).toBe(409);

    const workload = await request(app)
      .get('/api/v1/faculty/workload')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(workload.status).toBe(200);
    const workloadBody = workload.body as {
      items: Array<{
        teacherUserId: string;
        activeAllocations: number;
        sectionCount: number;
        subjectCount: number;
      }>;
    };
    const row = workloadBody.items.find((w) => w.teacherUserId === teacherAId);
    expect(row).toBeDefined();
    expect(row?.activeAllocations).toBe(1);
    expect(row?.sectionCount).toBe(1);
    expect(row?.subjectCount).toBe(1);

    const history = await request(app)
      .get('/api/v1/faculty/allocations/history')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(history.status).toBe(200);
    expect((history.body as { items: unknown[] }).items.length).toBeGreaterThanOrEqual(1);
  });
});
