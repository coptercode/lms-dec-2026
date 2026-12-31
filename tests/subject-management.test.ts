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
const PASS = 'Str0ng!Subj#2026';

let teacherAToken = '';
let teacherBToken = '';
let studentAToken = '';
let sectionAId = '';
let subjectId = '';
let chapterId = '';

async function createAndLogin(email: string, roleCode: RoleCode, schoolId: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
  const user = await prisma.user.create({
    data: {
      email,
      fullName: `Subj ${roleCode} ${runId}`,
      passwordHash: await hashPassword(PASS),
      schoolId,
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({ data: { userId: user.id, roleId: role.id, schoolId } });
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASS });
  expect(res.status).toBe(200);
  return { user, token: (res.body as { accessToken: string }).accessToken };
}

describe('Teacher-Created Tenant-Isolated Subject Management', () => {
  beforeAll(async () => {
    const collegeA = await prisma.school.create({ data: { code: `COL-A-${runId}`, name: `College A ${runId}` } });
    const collegeB = await prisma.school.create({ data: { code: `COL-B-${runId}`, name: `College B ${runId}` } });

    const tA = await createAndLogin(`subj-ta-${runId}@test.local`, RoleCode.TEACHER, collegeA.id);
    const tB = await createAndLogin(`subj-tb-${runId}@test.local`, RoleCode.TEACHER, collegeB.id);
    const sA = await createAndLogin(`subj-sa-${runId}@test.local`, RoleCode.STUDENT, collegeA.id);
    teacherAToken = tA.token;
    teacherBToken = tB.token;
    studentAToken = sA.token;

    const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
    const cls = await prisma.class.findFirstOrThrow({ where: { level: 10 } });
    const year = await prisma.academicYear.create({
      data: {
        schoolId: collegeA.id,
        label: `2026-27-${runId}`,
        startDate: new Date('2026-06-01'),
        endDate: new Date('2027-04-30'),
      },
    });
    const section = await prisma.section.create({
      data: {
        schoolId: collegeA.id,
        academicYearId: year.id,
        boardId: board.id,
        classId: cls.id,
        medium: Medium.ENGLISH,
        code: `SEC-${runId}`,
        name: `CS Semester 1`,
      },
    });
    sectionAId = section.id;

    await prisma.enrolment.create({
      data: {
        schoolId: collegeA.id,
        academicYearId: year.id,
        sectionId: section.id,
        studentUserId: sA.user.id,
        status: 'ACTIVE',
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('teacher creates a subject, edits it, adds a chapter and items, and hides drafts/unassigned from students', async () => {
    // Initially student has zero assigned subjects
    const emptyRes = await request(app)
      .get('/api/v1/subjects/student/assigned')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(emptyRes.status).toBe(200);
    expect((emptyRes.body as { items: unknown[] }).items).toHaveLength(0);

    // Teacher creates subject in DRAFT (not visible)
    const createRes = await request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        name: 'Data Structures',
        code: `CS201-${runId}`,
        description: 'Core algorithms and structures',
        department: 'Computer Science',
        course: 'B.Sc Computer Science',
        semester: 'Semester 2',
        academicYearLabel: '2026-27',
        isVisible: false,
        status: 'DRAFT',
      });
    expect(createRes.status).toBe(201);
    subjectId = (createRes.body as { subject: { id: string } }).subject.id;

    // Add published chapter + published LESSON, QUIZ, ASSIGNMENT, EXAMINATION + 1 DRAFT lesson
    const chRes = await request(app)
      .post(`/api/v1/subjects/${subjectId}/chapters`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ title: 'Arrays & Linked Lists', description: 'Foundations', isPublished: true });
    expect(chRes.status).toBe(201);
    chapterId = (chRes.body as { chapter: { id: string } }).chapter.id;

    for (const itemType of ['LESSON', 'QUIZ', 'ASSIGNMENT', 'EXAMINATION'] as const) {
      const r = await request(app)
        .post(`/api/v1/subjects/${subjectId}/chapters/${chapterId}/items`)
        .set('Authorization', `Bearer ${teacherAToken}`)
        .send({ itemType, title: `${itemType} 1`, content: `Body for ${itemType}`, status: 'PUBLISHED' });
      expect(r.status).toBe(201);
    }
    const draftItem = await request(app)
      .post(`/api/v1/subjects/${subjectId}/chapters/${chapterId}/items`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ itemType: 'LESSON', title: 'Hidden Draft Lesson', content: 'WIP', status: 'DRAFT' });
    expect(draftItem.status).toBe(201);

    // Still hidden from student (draft & unassigned)
    const stillEmpty = await request(app)
      .get('/api/v1/subjects/student/assigned')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect((stillEmpty.body as { items: unknown[] }).items).toHaveLength(0);

    // Assign to student's section, publish and make visible
    const assignRes = await request(app)
      .post(`/api/v1/subjects/${subjectId}/assignments`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ targetType: 'SECTION', sectionId: sectionAId });
    expect(assignRes.status).toBe(201);

    const pubRes = await request(app)
      .patch(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ status: 'PUBLISHED', isVisible: true, description: 'Updated description' });
    expect(pubRes.status).toBe(200);

    // Now student sees ONLY this subject and ONLY the 4 published items (draft lesson hidden)
    const assignedRes = await request(app)
      .get('/api/v1/subjects/student/assigned')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(assignedRes.status).toBe(200);
    const items = (assignedRes.body as {
      items: Array<{ id: string; description: string; chapters: Array<{ items: Array<{ title: string }> }> }>;
    }).items;
    expect(items).toHaveLength(1);
    expect(items[0]?.description).toBe('Updated description');
    expect(items[0]?.chapters[0]?.items).toHaveLength(4);
    expect(items[0]?.chapters[0]?.items.some((i) => i.title === 'Hidden Draft Lesson')).toBe(false);
  });

  it('enforces strict tenant isolation so College B cannot access, edit, or delete College A subjects', async () => {
    const listB = await request(app)
      .get('/api/v1/subjects')
      .set('Authorization', `Bearer ${teacherBToken}`);
    expect(listB.status).toBe(200);
    expect((listB.body as { items: Array<{ id: string }> }).items.some((s) => s.id === subjectId)).toBe(false);

    const getB = await request(app)
      .get(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${teacherBToken}`);
    expect(getB.status).toBe(404);

    const patchB = await request(app)
      .patch(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${teacherBToken}`)
      .send({ name: 'Hacked' });
    expect(patchB.status).toBe(404);

    const delB = await request(app)
      .delete(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${teacherBToken}`);
    expect(delB.status).toBe(404);
  });

  it('teacher deletes the subject cleanly', async () => {
    const delRes = await request(app)
      .delete(`/api/v1/subjects/${subjectId}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(delRes.status).toBe(200);

    const after = await request(app)
      .get('/api/v1/subjects/student/assigned')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect((after.body as { items: unknown[] }).items).toHaveLength(0);
  });
});
