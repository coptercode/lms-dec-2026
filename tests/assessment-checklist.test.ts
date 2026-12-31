import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  AttemptPolicy,
  AttemptStatus,
  BoardCode,
  ContentStatus,
  Medium,
  Prisma,
  ProgressionState,
  QuestionType,
  ResourceType,
  RoleCode,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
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
const TEST_PASS = 'Str0ng!Pass#2026';

let boardId = '';
let class9Id = '';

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

async function loginAs(email: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: TEST_PASS });
  expect(res.status).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

async function reauth(token: string) {
  const res = await request(app)
    .post('/api/v1/auth/reauth')
    .set('Authorization', `Bearer ${token}`)
    .send({ password: TEST_PASS });
  expect(res.status).toBe(200);
}

/** Creates a completely isolated school/syllabus/section/teacher/student fixture per test. */
async function createIsolatedFixture(tag: string) {
  const suffix = `${tag}-${runId}-${crypto.randomUUID().slice(0, 4)}`;
  const school = await prisma.school.create({
    data: { code: `CHK_${suffix}`, name: `Checklist ${suffix}` },
  });
  const year = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      label: `2026-2027-${suffix}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });
  const superAdmin = await createActiveUser({
    email: `s.${suffix}@lms.test`,
    fullName: 'Super',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  const coord = await createActiveUser({
    email: `c.${suffix}@lms.test`,
    fullName: 'Coord',
    role: RoleCode.COORDINATOR,
    schoolId: school.id,
  });
  const teacher = await createActiveUser({
    email: `t.${suffix}@lms.test`,
    fullName: 'Teacher',
    role: RoleCode.TEACHER,
    schoolId: school.id,
  });
  const unallocTeacher = await createActiveUser({
    email: `tu.${suffix}@lms.test`,
    fullName: 'Unalloc Teacher',
    role: RoleCode.TEACHER,
    schoolId: school.id,
  });
  const student = await createActiveUser({
    email: `st.${suffix}@lms.test`,
    fullName: 'Student',
    role: RoleCode.STUDENT,
    schoolId: school.id,
  });
  const subject = await prisma.subject.create({
    data: { boardId, code: `SUB_${suffix}`, name: '[SAMPLE] Subject' },
  });
  const syl = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: class9Id,
      subjectId: subject.id,
      medium: Medium.ENGLISH,
      academicYearLabel: year.label,
      title: `[SAMPLE] Syl ${suffix}`,
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  const unit = await prisma.unit.create({
    data: { syllabusVersionId: syl.id, code: 'U1', title: 'Unit 1', sequenceOrder: 1 },
  });
  const ch1 = await prisma.chapter.create({
    data: { syllabusVersionId: syl.id, unitId: unit.id, code: 'C1', title: 'Ch 1', sequenceOrder: 1 },
  });
  const ch2 = await prisma.chapter.create({
    data: { syllabusVersionId: syl.id, unitId: unit.id, code: 'C2', title: 'Ch 2', sequenceOrder: 2 },
  });
  const t1 = await prisma.topic.create({
    data: { syllabusVersionId: syl.id, chapterId: ch1.id, code: 'T1', title: 'T1', sequenceOrder: 1 },
  });
  const t2 = await prisma.topic.create({
    data: { syllabusVersionId: syl.id, chapterId: ch2.id, code: 'T2', title: 'T2', sequenceOrder: 1 },
  });
  const sec = await prisma.section.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      boardId,
      classId: class9Id,
      medium: Medium.ENGLISH,
      code: `SEC_${suffix}`,
      name: '9A',
    },
  });
  const enr = await prisma.enrolment.create({
    data: { schoolId: school.id, academicYearId: year.id, sectionId: sec.id, studentUserId: student.id },
  });
  await prisma.studentSubjectSelection.create({
    data: { schoolId: school.id, enrolmentId: enr.id, subjectId: subject.id },
  });
  await prisma.teacherAllocation.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      sectionId: sec.id,
      subjectId: subject.id,
      teacherUserId: teacher.id,
    },
  });

  return {
    schoolId: school.id,
    subjectId: subject.id,
    sylId: syl.id,
    ch1Id: ch1.id,
    ch2Id: ch2.id,
    t1Key: t1.topicKey,
    t2Key: t2.topicKey,
    studentId: student.id,
    coordId: coord.id,
    teacherId: teacher.id,
    coordToken: await loginAs(coord.email),
    teacherToken: await loginAs(teacher.email),
    unallocTeacherToken: await loginAs(unallocTeacher.email),
    studentToken: await loginAs(student.email),
  };
}

async function publishNumericTest(
  fx: Awaited<ReturnType<typeof createIsolatedFixture>>,
  opts: {
    chapterId: string;
    topicKey: string;
    title: string;
    isRequired: boolean;
    items: Array<{ marks: string; correctAnswer: string }>;
    maxAttempts?: number;
    attemptPolicyOverride?: AttemptPolicy;
    durationMinutes?: number;
  },
) {
  const aRes = await request(app)
    .post('/api/v1/assessment/assessments')
    .set('Authorization', `Bearer ${fx.teacherToken}`)
    .send({
      boardId,
      syllabusVersionId: fx.sylId,
      chapterId: opts.chapterId,
      subjectId: fx.subjectId,
      topicKey: opts.topicKey,
      title: opts.title,
      isRequiredForProgression: opts.isRequired,
      maxAttempts: opts.maxAttempts ?? 5,
      durationMinutes: opts.durationMinutes ?? 30,
      ...(opts.attemptPolicyOverride ? { attemptPolicyOverride: opts.attemptPolicyOverride } : {}),
    });
  expect(aRes.status).toBe(201);
  const assessmentId = (aRes.body as { assessment: { id: string } }).assessment.id;

  const itemIds: string[] = [];
  for (let i = 0; i < opts.items.length; i += 1) {
    const spec = opts.items[i];
    if (!spec) continue;
    const qRes = await request(app)
      .post('/api/v1/assessment/questions')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        boardId,
        subjectId: fx.subjectId,
        topicKey: opts.topicKey,
        questionType: QuestionType.NUMERIC,
        prompt: `${opts.title} Q${String(i + 1)}`,
        correctAnswer: spec.correctAnswer,
        maxMarks: spec.marks,
      });
    expect(qRes.status).toBe(201);
    const qvId = (qRes.body as { version: { id: string } }).version.id;
    const itemRes = await request(app)
      .post(`/api/v1/assessment/assessments/${assessmentId}/items`)
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({ questionVersionId: qvId, sequenceOrder: i + 1, marks: spec.marks });
    expect(itemRes.status).toBe(201);
    itemIds.push((itemRes.body as { item: { id: string } }).item.id);
  }

  const pub = await request(app)
    .post(`/api/v1/assessment/assessments/${assessmentId}/publish`)
    .set('Authorization', `Bearer ${fx.coordToken}`);
  expect(pub.status).toBe(200);

  return { assessmentId, itemIds };
}

beforeAll(async () => {
  const c9 = await prisma.class.upsert({
    where: { level: 9 },
    update: {},
    create: { level: 9, code: 'CLASS_9', name: 'Class 9', displayOrder: 9 },
  });
  const icse = await prisma.board.upsert({
    where: { code: BoardCode.ICSE },
    update: {},
    create: { code: BoardCode.ICSE, name: 'ICSE', jurisdiction: 'CISCE' },
  });
  class9Id = c9.id;
  boardId = icse.id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Phase 5 Final Acceptance Checklist', () => {
  it('item 1: two required tests — one pass stays locked, both passing unlocks', async () => {
    const fx = await createIsolatedFixture('i1');
    const tA = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Req A',
      isRequired: true,
      items: [{ marks: '100', correctAnswer: '10' }],
    });
    const tB = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Req B',
      isRequired: true,
      items: [{ marks: '100', correctAnswer: '20' }],
    });

    const a1 = await request(app)
      .post(`/api/v1/assessment/assessments/${tA.assessmentId}/attempts`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    await request(app)
      .post(`/api/v1/assessment/attempts/${(a1.body as { attempt: { id: string } }).attempt.id}/submit`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ idempotencyKey: `i1-a-${runId}`, responses: [{ assessmentItemId: tA.itemIds[0], answer: '10' }] });

    expect(
      await prisma.chapterUnlock.findUnique({
        where: { studentUserId_chapterId: { studentUserId: fx.studentId, chapterId: fx.ch2Id } },
      }),
    ).toBeNull();

    const a2 = await request(app)
      .post(`/api/v1/assessment/assessments/${tB.assessmentId}/attempts`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    await request(app)
      .post(`/api/v1/assessment/attempts/${(a2.body as { attempt: { id: string } }).attempt.id}/submit`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ idempotencyKey: `i1-b-${runId}`, responses: [{ assessmentItemId: tB.itemIds[0], answer: '20' }] });

    const unlock = await prisma.chapterUnlock.findUniqueOrThrow({
      where: { studentUserId_chapterId: { studentUserId: fx.studentId, chapterId: fx.ch2Id } },
    });
    expect(unlock.state).toBe(ProgressionState.UNLOCKED);
  });

  it('item 2: both required tests submitted at the same moment still unlock the chapter', async () => {
    const fx = await createIsolatedFixture('i2');
    const tA = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Conc A',
      isRequired: true,
      items: [{ marks: '100', correctAnswer: '10' }],
    });
    const tB = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Conc B',
      isRequired: true,
      items: [{ marks: '100', correctAnswer: '20' }],
    });

    const a1 = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${tA.assessmentId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    const a2 = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${tB.assessmentId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/v1/assessment/attempts/${a1}/submit`)
        .set('Authorization', `Bearer ${fx.studentToken}`)
        .send({ idempotencyKey: `i2-a-${runId}`, responses: [{ assessmentItemId: tA.itemIds[0], answer: '10' }] }),
      request(app)
        .post(`/api/v1/assessment/attempts/${a2}/submit`)
        .set('Authorization', `Bearer ${fx.studentToken}`)
        .send({ idempotencyKey: `i2-b-${runId}`, responses: [{ assessmentItemId: tB.itemIds[0], answer: '20' }] }),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    const unlock = await prisma.chapterUnlock.findUniqueOrThrow({
      where: { studentUserId_chapterId: { studentUserId: fx.studentId, chapterId: fx.ch2Id } },
    });
    expect(unlock.state).toBe(ProgressionState.UNLOCKED);
  });

  it('item 3: TEACHER_SELECTED with nothing selected stays locked', async () => {
    const fx = await createIsolatedFixture('i3');
    const t = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Teacher Selected',
      isRequired: true,
      attemptPolicyOverride: AttemptPolicy.TEACHER_SELECTED,
      items: [{ marks: '100', correctAnswer: '55' }],
    });

    const attId = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/submit`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ idempotencyKey: `i3-${runId}`, responses: [{ assessmentItemId: t.itemIds[0], answer: '55' }] });

    expect(
      await prisma.chapterUnlock.findUnique({
        where: { studentUserId_chapterId: { studentUserId: fx.studentId, chapterId: fx.ch2Id } },
      }),
    ).toBeNull();
  });

  it('item 4: no correct answers while attempts remain, even after results are released', async () => {
    const fx = await createIsolatedFixture('i4');
    const t = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'No Leak Test',
      isRequired: false,
      maxAttempts: 2,
      items: [{ marks: '100', correctAnswer: '77' }],
    });

    const rel = await request(app)
      .post(`/api/v1/assessment/assessments/${t.assessmentId}/release-results`)
      .set('Authorization', `Bearer ${fx.coordToken}`);
    expect(rel.status).toBe(200);

    // 0 of 2 attempts used -> still hidden
    const view0 = await request(app)
      .get(`/api/v1/assessment/assessments/${t.assessmentId}`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    expect((view0.body as { items: Array<Record<string, unknown>> }).items[0]).not.toHaveProperty('correctAnswer');

    // Use 1st attempt -> 1 remaining -> still hidden
    const a1 = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${a1}/submit`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ idempotencyKey: `i4-1-${runId}`, responses: [{ assessmentItemId: t.itemIds[0], answer: '0' }] });

    const view1 = await request(app)
      .get(`/api/v1/assessment/assessments/${t.assessmentId}`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    expect((view1.body as { items: Array<Record<string, unknown>> }).items[0]).not.toHaveProperty('correctAnswer');

    // Use 2nd attempt -> 0 remaining & released -> answers now visible
    const a2 = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${a2}/submit`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ idempotencyKey: `i4-2-${runId}`, responses: [{ assessmentItemId: t.itemIds[0], answer: '0' }] });

    const view2 = await request(app)
      .get(`/api/v1/assessment/assessments/${t.assessmentId}`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    expect((view2.body as { items: Array<Record<string, unknown>> }).items[0]).toHaveProperty('correctAnswer');
  });

  it('item 5: simultaneous attempt starts cannot exceed the attempt limit', async () => {
    const fx = await createIsolatedFixture('i5');
    const t = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Limit 1 Test',
      isRequired: false,
      maxAttempts: 1,
      items: [{ marks: '100', correctAnswer: '1' }],
    });

    const [r1, r2, r3] = await Promise.all([
      request(app)
        .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
        .set('Authorization', `Bearer ${fx.studentToken}`),
      request(app)
        .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
        .set('Authorization', `Bearer ${fx.studentToken}`),
      request(app)
        .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
        .set('Authorization', `Bearer ${fx.studentToken}`),
    ]);
    const successes = [r1.status, r2.status, r3.status].filter((s) => s === 201);
    expect(successes).toHaveLength(1);

    const dbCount = await prisma.attempt.count({
      where: { assessmentId: t.assessmentId, studentUserId: fx.studentId },
    });
    expect(dbCount).toBe(1);
  });

  it('item 6: new test versions and newly added required tests keep existing unlocks and old passes', async () => {
    const fx = await createIsolatedFixture('i6');
    const v1 = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Versioned Req v1',
      isRequired: true,
      items: [{ marks: '100', correctAnswer: '99' }],
    });

    // Student passes v1 -> Ch 2 UNLOCKED
    const a1 = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${v1.assessmentId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${a1}/submit`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ idempotencyKey: `i6-${runId}`, responses: [{ assessmentItemId: v1.itemIds[0], answer: '99' }] });

    // Clone v1 -> v2 and publish v2
    const clone = await request(app)
      .post(`/api/v1/assessment/assessments/${v1.assessmentId}/clone`)
      .set('Authorization', `Bearer ${fx.teacherToken}`);
    const v2Id = (clone.body as { assessment: { id: string } }).assessment.id;
    await request(app)
      .post(`/api/v1/assessment/assessments/${v2Id}/publish`)
      .set('Authorization', `Bearer ${fx.coordToken}`);

    // Add a brand-new required test in Ch 1 later
    await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Newly Added Req Test',
      isRequired: true,
      items: [{ marks: '100', correctAnswer: '1' }],
    });

    // Existing unlock MUST remain UNLOCKED
    const after = await prisma.chapterUnlock.findUniqueOrThrow({
      where: { studentUserId_chapterId: { studentUserId: fx.studentId, chapterId: fx.ch2Id } },
    });
    expect(after.state).toBe(ProgressionState.UNLOCKED);
  });

  it('item 7: a policy change during an attempt does not change that attempt rules', async () => {
    const fx = await createIsolatedFixture('i7');
    const t = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Policy Snapshot Test',
      isRequired: true,
      items: [
        { marks: '75', correctAnswer: '1' },
        { marks: '25', correctAnswer: '2' },
      ],
    });

    // Start attempt under default policy (v1, threshold 70, LATEST)
    const startRes = await request(app)
      .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    const attempt = (startRes.body as { attempt: { id: string; policyVersionNumber: number; thresholdPercent: string } }).attempt;
    expect(attempt.policyVersionNumber).toBe(1);
    expect(new Prisma.Decimal(attempt.thresholdPercent).equals(new Prisma.Decimal('70'))).toBe(true);

    // Change school policy to v2 with threshold 90% and HIGHEST
    const p2 = await request(app)
      .post('/api/v1/assessment/policies')
      .set('Authorization', `Bearer ${fx.coordToken}`)
      .send({ thresholdPercent: '90.0000', attemptPolicy: AttemptPolicy.HIGHEST });
    expect(p2.status).toBe(201);

    // Submit with 75/100 -> PASSES under captured policy v1 (70%), NOT v2 (90%)
    const sub = await request(app)
      .post(`/api/v1/assessment/attempts/${attempt.id}/submit`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({
        idempotencyKey: `i7-${runId}`,
        responses: [
          { assessmentItemId: t.itemIds[0], answer: '1' },
          { assessmentItemId: t.itemIds[1], answer: 'wrong' },
        ],
      });
    expect(sub.status).toBe(200);
    const unlock = await prisma.chapterUnlock.findUniqueOrThrow({
      where: { studentUserId_chapterId: { studentUserId: fx.studentId, chapterId: fx.ch2Id } },
    });
    expect(unlock.state).toBe(ProgressionState.UNLOCKED);
  });

  it('item 8: a LOCKED chapter blocks test start, topic content, resource download and progress saving', async () => {
    const fx = await createIsolatedFixture('i8');
    const ch2Test = await publishNumericTest(fx, {
      chapterId: fx.ch2Id,
      topicKey: fx.t2Key,
      title: 'Ch2 Locked Test',
      isRequired: false,
      items: [{ marks: '100', correctAnswer: '1' }],
    });

    const ch2Resource = await prisma.resource.create({
      data: {
        schoolId: fx.schoolId,
        boardId,
        topicKey: fx.t2Key,
        title: '[SAMPLE] Ch2 Link',
        resourceType: ResourceType.LINK,
        externalUrl: 'https://example.com/ch2',
        copyrightOwner: 'Sample',
        license: 'CC_BY_4_0',
        status: ContentStatus.PUBLISHED,
        createdById: fx.teacherId,
      },
    });

    const startBlocked = await request(app)
      .post(`/api/v1/assessment/assessments/${ch2Test.assessmentId}/attempts`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    expect(startBlocked.status).toBe(403);

    const pkgBlocked = await request(app)
      .get(`/api/v1/learning/topics/${fx.t2Key}/package`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    expect(pkgBlocked.status).toBe(403);

    const dlBlocked = await request(app)
      .get(`/api/v1/learning/resources/${ch2Resource.id}/download-url`)
      .set('Authorization', `Bearer ${fx.studentToken}`);
    expect(dlBlocked.status).toBe(403);

    const progBlocked = await request(app)
      .put(`/api/v1/learning/progress/${fx.t2Key}`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ videoPositionSeconds: 10, videoCompleted: false });
    expect(progBlocked.status).toBe(403);
  });

  it('item 9: a teacher cannot grade or override students or subjects not allocated to them', async () => {
    const fx = await createIsolatedFixture('i9');
    const t = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Alloc Guard Test',
      isRequired: true,
      items: [{ marks: '100', correctAnswer: '1' }],
    });
    const attId = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;

    await reauth(fx.unallocTeacherToken);

    const gradeBlocked = await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/grade`)
      .set('Authorization', `Bearer ${fx.unallocTeacherToken}`)
      .send({ items: [{ assessmentItemId: t.itemIds[0], awardedMarks: '100' }] });
    expect(gradeBlocked.status).toBe(403);

    const overrideBlocked = await request(app)
      .post('/api/v1/assessment/progression/overrides')
      .set('Authorization', `Bearer ${fx.unallocTeacherToken}`)
      .send({
        studentUserId: fx.studentId,
        sourceChapterId: fx.ch1Id,
        targetChapterId: fx.ch2Id,
        assessmentId: t.assessmentId,
        attemptId: attId,
        reasonCode: 'UNAUTHORIZED',
        writtenEvidence: 'Should be rejected because teacher is not allocated.',
      });
    expect(overrideBlocked.status).toBe(403);
  });

  it('item 10: 70.01, 70.00, 69.99 and 69.995 are each tested through the real submit endpoint', async () => {
    const cases: Array<{ score: string; remainder: string; shouldUnlock: boolean }> = [
      { score: '70.00', remainder: '30.00', shouldUnlock: false },
      { score: '69.99', remainder: '30.01', shouldUnlock: false },
      { score: '69.995', remainder: '30.005', shouldUnlock: false },
      { score: '70.01', remainder: '29.99', shouldUnlock: true },
    ];

    for (const c of cases) {
      const fx = await createIsolatedFixture(`b-${c.score.replace('.', '')}`);
      const t = await publishNumericTest(fx, {
        chapterId: fx.ch1Id,
        topicKey: fx.t1Key,
        title: `Boundary ${c.score}`,
        isRequired: true,
        items: [
          { marks: c.score, correctAnswer: '100' },
          { marks: c.remainder, correctAnswer: '200' },
        ],
      });
      const attId = (
        (
          await request(app)
            .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
            .set('Authorization', `Bearer ${fx.studentToken}`)
        ).body as { attempt: { id: string } }
      ).attempt.id;

      const sub = await request(app)
        .post(`/api/v1/assessment/attempts/${attId}/submit`)
        .set('Authorization', `Bearer ${fx.studentToken}`)
        .send({
          idempotencyKey: `b-${c.score}-${runId}`,
          responses: [
            { assessmentItemId: t.itemIds[0], answer: '100' },
            { assessmentItemId: t.itemIds[1], answer: 'WRONG' },
          ],
        });
      expect(sub.status).toBe(200);

      const unlock = await prisma.chapterUnlock.findUnique({
        where: { studentUserId_chapterId: { studentUserId: fx.studentId, chapterId: fx.ch2Id } },
      });
      if (c.shouldUnlock) {
        expect(unlock?.state).toBe(ProgressionState.UNLOCKED);
      } else {
        expect(unlock).toBeNull();
      }
    }
  }, 30000);

  it('auto-finalize on read: expired attempt is finalized automatically on progression read without another student action', async () => {
    const fx = await createIsolatedFixture('autofin');
    const t = await publishNumericTest(fx, {
      chapterId: fx.ch1Id,
      topicKey: fx.t1Key,
      title: 'Auto Finalize On Read',
      isRequired: true,
      items: [{ marks: '100', correctAnswer: '88' }],
    });
    const attId = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${t.assessmentId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;

    // Autosave passing answer, then expire attempt
    await request(app)
      .put(`/api/v1/assessment/attempts/${attId}/responses`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ responses: [{ assessmentItemId: t.itemIds[0], answer: '88' }] });
    await prisma.attempt.update({
      where: { id: attId },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });

    // Coordinator reads progression (NO student action) -> expired attempt is finalized & Ch 2 unlocked!
    const progRes = await request(app)
      .get(`/api/v1/assessment/progression/chapters?syllabusVersionId=${fx.sylId}&studentUserId=${fx.studentId}`)
      .set('Authorization', `Bearer ${fx.coordToken}`);
    expect(progRes.status).toBe(200);
    const ch2 = (progRes.body as { chapters: Array<{ chapterId: string; state: string }> }).chapters.find(
      (c) => c.chapterId === fx.ch2Id,
    );
    expect(ch2?.state).toBe(ProgressionState.UNLOCKED);

    const finalized = await prisma.attempt.findUniqueOrThrow({ where: { id: attId } });
    expect(finalized.status).toBe(AttemptStatus.FINALIZED);
  });
});
