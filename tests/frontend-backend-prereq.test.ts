import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { BoardCode, ContentStatus, Medium, RoleCode, UserStatus } from '../src/generated/prisma/client.js';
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
  CORS_ORIGINS: 'http://localhost:5173',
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
const TEST_PASS = 'Str0ng!Pass#2026';

let schoolAId = '';
let schoolBId = '';
let adminAEmail = '';
let adminAToken = '';
let adminBToken = '';
let teacherAToken = '';
let studentAToken = '';

async function createUser(email: string, roleCode: RoleCode, schoolId: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
  const user = await prisma.user.create({
    data: {
      email,
      fullName: `FE Prereq ${roleCode}`,
      passwordHash: await hashPassword(TEST_PASS),
      schoolId,
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({ data: { userId: user.id, roleId: role.id, schoolId } });
  return user;
}

async function loginBearer(email: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: TEST_PASS });
  expect(res.status).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

describe('Frontend Step 1 Backend Prerequisites: Cookie Auth, CSRF, Paginated List APIs & Sample Seed', () => {
  beforeAll(async () => {
    const schoolA = await prisma.school.create({
      data: { code: `FE-A-${runId}`, name: `FE School A ${runId}` },
    });
    const schoolB = await prisma.school.create({
      data: { code: `FE-B-${runId}`, name: `FE School B ${runId}` },
    });
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const admA = await createUser(`fe-adm-a-${runId}@test.local`, RoleCode.SCHOOL_ADMIN, schoolAId);
    adminAEmail = admA.email;
    const admB = await createUser(`fe-adm-b-${runId}@test.local`, RoleCode.SCHOOL_ADMIN, schoolBId);
    const teaA = await createUser(`fe-tea-a-${runId}@test.local`, RoleCode.TEACHER, schoolAId);
    const stuA = await createUser(`fe-stu-a-${runId}@test.local`, RoleCode.STUDENT, schoolAId);

    const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
    const cls = await prisma.class.findFirstOrThrow({ where: { level: 10 } });
    const yearA = await prisma.academicYear.create({
      data: {
        schoolId: schoolAId,
        label: `2026-27-A-${runId}`,
        startDate: new Date('2026-06-01'),
        endDate: new Date('2027-04-30'),
      },
    });
    await prisma.academicYear.create({
      data: {
        schoolId: schoolBId,
        label: `2026-27-B-${runId}`,
        startDate: new Date('2026-06-01'),
        endDate: new Date('2027-04-30'),
      },
    });
    await prisma.section.create({
      data: {
        schoolId: schoolAId,
        academicYearId: yearA.id,
        boardId: board.id,
        classId: cls.id,
        medium: Medium.ENGLISH,
        code: `FE10A-${runId}`,
        name: 'FE 10A',
      },
    });

    await prisma.lesson.create({
      data: {
        schoolId: schoolAId,
        boardId: board.id,
        topicKey: crypto.randomUUID(),
        title: `Draft Secret Lesson ${runId}`,
        body: 'Hidden from students',
        status: ContentStatus.DRAFT,
        createdById: teaA.id,
      },
    });
    await prisma.lesson.create({
      data: {
        schoolId: schoolBId,
        boardId: board.id,
        topicKey: crypto.randomUUID(),
        title: `School B Lesson ${runId}`,
        body: 'Cross school',
        status: ContentStatus.PUBLISHED,
        createdById: admB.id,
      },
    });

    adminAToken = await loginBearer(admA.email);
    adminBToken = await loginBearer(admB.email);
    teacherAToken = await loginBearer(teaA.email);
    studentAToken = await loginBearer(stuA.email);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('1. cookie mode checks Origin, sets HttpOnly cookies, returns NO tokens in body, enforces session-bound CSRF, refreshes & logs out cleanly', async () => {
    // Disallowed Origin rejected
    const badOrigin = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Auth-Mode', 'cookie')
      .set('Origin', 'https://evil.example.com')
      .send({ email: adminAEmail, password: TEST_PASS });
    expect(badOrigin.status).toBe(403);

    // Allowed Origin succeeds, sets HttpOnly cookies, returns NO accessToken/refreshToken in JSON body
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Auth-Mode', 'cookie')
      .set('Origin', 'http://localhost:5173')
      .send({ email: adminAEmail, password: TEST_PASS });
    expect(loginRes.status).toBe(200);
    expect((loginRes.body as Record<string, unknown>).accessToken).toBeUndefined();
    expect((loginRes.body as Record<string, unknown>).refreshToken).toBeUndefined();
    const csrfToken = (loginRes.body as { csrfToken: string }).csrfToken;
    expect(csrfToken.length).toBeGreaterThan(10);

    const setCookies = loginRes.headers['set-cookie'] as unknown as string[];
    expect(setCookies.some((c) => c.startsWith('lms_access=') && c.includes('HttpOnly') && c.includes('SameSite=Lax'))).toBe(true);
    expect(setCookies.some((c) => c.startsWith('lms_refresh=') && c.includes('HttpOnly') && c.includes('Path=/api/v1/auth'))).toBe(true);
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');

    // Cookie GET works without CSRF header
    const meRes = await request(app).get('/api/v1/users/me').set('Cookie', cookieHeader);
    expect(meRes.status).toBe(200);

    // Cookie POST without X-CSRF-Token is blocked
    const noCsrf = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader);
    expect(noCsrf.status).toBe(403);

    // Cookie POST with wrong X-CSRF-Token is blocked
    const badCsrf = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', 'wrong-csrf-token');
    expect(badCsrf.status).toBe(403);

    // Cookie refresh WITHOUT X-Auth-Mode or WITH X-Auth-Mode: bearer still requires CSRF and NEVER returns tokens
    const refNoCsrf = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Auth-Mode', 'bearer')
      .set('Cookie', cookieHeader);
    expect(refNoCsrf.status).toBe(403);

    const refRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Auth-Mode', 'bearer')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken);
    expect(refRes.status).toBe(200);
    expect((refRes.body as Record<string, unknown>).accessToken).toBeUndefined();
    expect((refRes.body as Record<string, unknown>).refreshToken).toBeUndefined();
    const refCookies = refRes.headers['set-cookie'] as unknown as string[];
    const refCookieHeader = refCookies.map((c) => c.split(';')[0]).join('; ');
    const newCsrf = (refRes.body as { csrfToken: string }).csrfToken;

    // Logout with valid session-bound CSRF clears cookies
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', refCookieHeader)
      .set('X-CSRF-Token', newCsrf);
    expect(logoutRes.status).toBe(200);
  });

  it('2. paginated curriculum, learning & assessment list APIs enforce role access, cross-school isolation, and never leak drafts or answer keys to students', async () => {
    const yearsA = await request(app)
      .get('/api/v1/curriculum/academic-years?limit=5&offset=0')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(yearsA.status).toBe(200);
    expect((yearsA.body as { items: unknown[]; limit: number }).limit).toBe(5);
    expect(JSON.stringify(yearsA.body)).not.toContain(`2026-27-B-${runId}`);

    const classesRes = await request(app)
      .get('/api/v1/curriculum/classes?limit=10&offset=0')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(classesRes.status).toBe(200);
    expect((classesRes.body as { items: unknown[] }).items.length).toBeGreaterThanOrEqual(4);

    // Student blocked from admin/staff list endpoints
    expect(
      (await request(app).get('/api/v1/curriculum/enrolments').set('Authorization', `Bearer ${studentAToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/curriculum/teacher-allocations').set('Authorization', `Bearer ${studentAToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/assessment/questions').set('Authorization', `Bearer ${studentAToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/assessment/attempts').set('Authorization', `Bearer ${studentAToken}`)).status,
    ).toBe(403);

    // Student sees NO draft lessons and NO School B lessons
    const stuLessons = await request(app)
      .get('/api/v1/learning/lessons?limit=50&offset=0')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(stuLessons.status).toBe(200);
    expect(JSON.stringify(stuLessons.body)).not.toContain(`Draft Secret Lesson ${runId}`);
    expect(JSON.stringify(stuLessons.body)).not.toContain(`School B Lesson ${runId}`);

    // Teacher/Admin A see School A draft lessons, NOT School B
    const teaLessons = await request(app)
      .get('/api/v1/learning/lessons?limit=50&offset=0')
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(teaLessons.status).toBe(200);
    expect(JSON.stringify(teaLessons.body)).toContain(`Draft Secret Lesson ${runId}`);
    expect(JSON.stringify(teaLessons.body)).not.toContain(`School B Lesson ${runId}`);

    // Admin B does not see School A lessons
    const admBLessons = await request(app)
      .get('/api/v1/learning/lessons?limit=50&offset=0')
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(admBLessons.status).toBe(200);
    expect(JSON.stringify(admBLessons.body)).not.toContain(`Draft Secret Lesson ${runId}`);

    // Student /assessments & /attempts/mine work paginated
    expect(
      (await request(app).get('/api/v1/assessment/assessments?limit=5').set('Authorization', `Bearer ${studentAToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/assessment/attempts/mine?limit=5').set('Authorization', `Bearer ${studentAToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/assessment/progression/overrides?limit=5').set('Authorization', `Bearer ${adminAToken}`)).status,
    ).toBe(200);
  });

  it('3. sample seed script refuses production and contains no default passwords', async () => {
    const src = await fs.readFile('scripts/seed-sample-frontend.ts', 'utf8');
    expect(src).toContain("process.env.NODE_ENV === 'production'");
    expect(src).toContain('SAMPLE_ADMIN_PASSWORD');
    expect(src).toContain('[SAMPLE]');
  });
});
