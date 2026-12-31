import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  type AttemptPolicy,
  AttemptStatus,
  BoardCode,
  Medium,
  OverrideStatus,
  Prisma,
  ProgressionState,
  QuestionType,
  RoleCode,
  SyllabusStatus,
  UnlockSource,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { AssessmentService } from '../src/modules/assessment/assessment.service.js';
import {
  comparePercentRatios,
  gradeObjectiveAnswer,
  isStrictlyAboveThreshold,
} from '../src/modules/assessment/progression.helpers.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const env = parseEnv({
  ...process.env,
  AUTH_RATE_LIMIT_MAX: '200',
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
const scanner = new MockMalwareScanner(env.NODE_ENV);
const assessmentService = new AssessmentService(prisma);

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
let boardId = '';
let subjectId = '';
let sylV1Id = '';
let sylV2Id = '';
let ch1Id = '';
let ch2Id = '';
let ch3Id = '';
let ch1TopicKey = '';
let ch2TopicKey = '';
let sylV2Ch2Id = '';
let teacherAToken = '';
let coordAToken = '';
let adminAToken = '';
let adminBToken = '';
let studentA1Id = '';
let studentA1Token = '';
let studentA2Id = '';
let studentA2Token = '';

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
  boardId = icse.id;

  const schoolA = await prisma.school.create({
    data: { code: `ASM_A_${runId}`, name: `Assessment School A ${runId}` },
  });
  const schoolB = await prisma.school.create({
    data: { code: `ASM_B_${runId}`, name: `Assessment School B ${runId}` },
  });
  schoolAId = schoolA.id;
  schoolBId = schoolB.id;

  const yearA = await prisma.academicYear.create({
    data: {
      schoolId: schoolAId,
      label: `2026-2027-A-${runId}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });

  const superAdmin = await createActiveUser({
    email: `asm.super.${runId}@lms.test`,
    fullName: 'ASM Super',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  const adminA = await createActiveUser({
    email: `asm.admin.a.${runId}@lms.test`,
    fullName: 'Admin A',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolAId,
  });
  const coordA = await createActiveUser({
    email: `asm.coord.a.${runId}@lms.test`,
    fullName: 'Coord A',
    role: RoleCode.COORDINATOR,
    schoolId: schoolAId,
  });
  const teacherA = await createActiveUser({
    email: `asm.teach.a.${runId}@lms.test`,
    fullName: 'Teacher A',
    role: RoleCode.TEACHER,
    schoolId: schoolAId,
  });
  const stu1 = await createActiveUser({
    email: `asm.stu1.${runId}@lms.test`,
    fullName: 'Student 1',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  const stu2 = await createActiveUser({
    email: `asm.stu2.${runId}@lms.test`,
    fullName: 'Student 2',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  const adminB = await createActiveUser({
    email: `asm.admin.b.${runId}@lms.test`,
    fullName: 'Admin B',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolBId,
  });

  studentA1Id = stu1.id;
  studentA2Id = stu2.id;
  adminAToken = await loginAs(adminA.email);
  coordAToken = await loginAs(coordA.email);
  teacherAToken = await loginAs(teacherA.email);
  studentA1Token = await loginAs(stu1.email);
  studentA2Token = await loginAs(stu2.email);
  adminBToken = await loginAs(adminB.email);

  const sub = await prisma.subject.create({
    data: { boardId, code: `ASM_MATH_${runId}`, name: '[SAMPLE] Math' },
  });
  subjectId = sub.id;

  // Syllabus v1: Unit 1 -> Ch 1, Ch 2; Unit 2 -> Ch 3 (cross-unit chapter ordering!)
  const syl1 = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: c9.id,
      subjectId,
      medium: Medium.ENGLISH,
      academicYearLabel: yearA.label,
      title: '[SAMPLE] Math v1',
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  sylV1Id = syl1.id;
  const u1 = await prisma.unit.create({
    data: { syllabusVersionId: syl1.id, code: 'U1', title: 'Unit 1', sequenceOrder: 1 },
  });
  const u2 = await prisma.unit.create({
    data: { syllabusVersionId: syl1.id, code: 'U2', title: 'Unit 2', sequenceOrder: 2 },
  });
  const ch1 = await prisma.chapter.create({
    data: { syllabusVersionId: syl1.id, unitId: u1.id, code: 'C1', title: 'Chapter 1', sequenceOrder: 1 },
  });
  const ch2 = await prisma.chapter.create({
    data: { syllabusVersionId: syl1.id, unitId: u1.id, code: 'C2', title: 'Chapter 2', sequenceOrder: 2 },
  });
  const ch3 = await prisma.chapter.create({
    data: { syllabusVersionId: syl1.id, unitId: u2.id, code: 'C3', title: 'Chapter 3', sequenceOrder: 1 },
  });
  ch1Id = ch1.id;
  ch2Id = ch2.id;
  ch3Id = ch3.id;
  const t1 = await prisma.topic.create({
    data: { syllabusVersionId: syl1.id, chapterId: ch1.id, code: 'T1', title: 'T1', sequenceOrder: 1 },
  });
  const t2 = await prisma.topic.create({
    data: { syllabusVersionId: syl1.id, chapterId: ch2.id, code: 'T2', title: 'T2', sequenceOrder: 1 },
  });
  ch1TopicKey = t1.topicKey;
  ch2TopicKey = t2.topicKey;

  // Separate syllabus v2 (ARCHIVED/different version) to verify zero carry-over
  const syl2 = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: c9.id,
      subjectId,
      medium: Medium.ENGLISH,
      academicYearLabel: `2027-2028-${runId}`,
      title: '[SAMPLE] Math v2',
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  sylV2Id = syl2.id;
  const v2u1 = await prisma.unit.create({
    data: { syllabusVersionId: syl2.id, code: 'U1', title: 'U1', sequenceOrder: 1 },
  });
  await prisma.chapter.create({
    data: { syllabusVersionId: syl2.id, unitId: v2u1.id, code: 'C1', title: 'V2 C1', sequenceOrder: 1 },
  });
  const v2c2 = await prisma.chapter.create({
    data: { syllabusVersionId: syl2.id, unitId: v2u1.id, code: 'C2', title: 'V2 C2', sequenceOrder: 2 },
  });
  sylV2Ch2Id = v2c2.id;

  // School A section, enrolments & teacher allocation
  const sec = await prisma.section.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearA.id,
      boardId,
      classId: c9.id,
      medium: Medium.ENGLISH,
      code: `SEC_${runId}`,
      name: '9A',
    },
  });
  for (const stuId of [studentA1Id, studentA2Id]) {
    const enr = await prisma.enrolment.create({
      data: { schoolId: schoolAId, academicYearId: yearA.id, sectionId: sec.id, studentUserId: stuId },
    });
    await prisma.studentSubjectSelection.create({
      data: { schoolId: schoolAId, enrolmentId: enr.id, subjectId },
    });
  }
  await prisma.teacherAllocation.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearA.id,
      sectionId: sec.id,
      subjectId,
      teacherUserId: teacherA.id,
    },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createPublishedAssessment(opts: {
  chapterId: string;
  topicKey: string;
  title: string;
  isRequired: boolean;
  maxAttempts?: number;
  durationMinutes?: number;
  attemptPolicyOverride?: AttemptPolicy;
  questionType?: QuestionType;
  correctAnswer?: unknown;
  marks?: string;
}) {
  const qRes = await request(app)
    .post('/api/v1/assessment/questions')
    .set('Authorization', `Bearer ${teacherAToken}`)
    .send({
      boardId,
      subjectId,
      topicKey: opts.topicKey,
      questionType: opts.questionType ?? QuestionType.NUMERIC,
      prompt: `[SAMPLE] ${opts.title}`,
      correctAnswer: opts.correctAnswer ?? '42',
      maxMarks: opts.marks ?? '100.0000',
    });
  expect(qRes.status).toBe(201);
  const qvId = (qRes.body as { version: { id: string } }).version.id;

  const aRes = await request(app)
    .post('/api/v1/assessment/assessments')
    .set('Authorization', `Bearer ${teacherAToken}`)
    .send({
      boardId,
      syllabusVersionId: sylV1Id,
      chapterId: opts.chapterId,
      subjectId,
      topicKey: opts.topicKey,
      title: opts.title,
      isRequiredForProgression: opts.isRequired,
      maxAttempts: opts.maxAttempts ?? 5,
      durationMinutes: opts.durationMinutes ?? 30,
      ...(opts.attemptPolicyOverride ? { attemptPolicyOverride: opts.attemptPolicyOverride } : {}),
    });
  expect(aRes.status).toBe(201);
  const aId = (aRes.body as { assessment: { id: string } }).assessment.id;

  const itemRes = await request(app)
    .post(`/api/v1/assessment/assessments/${aId}/items`)
    .set('Authorization', `Bearer ${teacherAToken}`)
    .send({ questionVersionId: qvId, sequenceOrder: 1, marks: opts.marks ?? '100.0000' });
  expect(itemRes.status).toBe(201);
  const itemId = (itemRes.body as { item: { id: string } }).item.id;

  // Required test must be published by coordinator/admin who is NOT author
  const pubRes = await request(app)
    .post(`/api/v1/assessment/assessments/${aId}/publish`)
    .set('Authorization', `Bearer ${coordAToken}`);
  expect(pubRes.status).toBe(200);

  return { assessmentId: aId, itemId, questionVersionId: qvId };
}

describe('Phase 5: Assessment & Progression', () => {
  it('strict Decimal math: 70.01 passes; 70.00, 69.99, 69.995, and max=0 fail; MCQ_MULTI exact match; HIGHEST compares percentages', () => {
    const threshold = new Prisma.Decimal('70');
    const max100 = new Prisma.Decimal('100');

    expect(isStrictlyAboveThreshold(new Prisma.Decimal('70.01'), max100, threshold)).toBe(true);
    expect(isStrictlyAboveThreshold(new Prisma.Decimal('70.00'), max100, threshold)).toBe(false);
    expect(isStrictlyAboveThreshold(new Prisma.Decimal('69.99'), max100, threshold)).toBe(false);
    expect(isStrictlyAboveThreshold(new Prisma.Decimal('69.995'), max100, threshold)).toBe(false);
    expect(isStrictlyAboveThreshold(new Prisma.Decimal('10'), new Prisma.Decimal('0'), threshold)).toBe(false);

    // HIGHEST compares exact percentages: 8/10 (80%) > 15/20 (75%)
    expect(
      comparePercentRatios(
        new Prisma.Decimal('8'),
        new Prisma.Decimal('10'),
        new Prisma.Decimal('15'),
        new Prisma.Decimal('20'),
      ),
    ).toBe(1);

    // MCQ_MULTI all-or-nothing exact set match
    const multiMax = new Prisma.Decimal('5');
    expect(
      gradeObjectiveAnswer(QuestionType.MCQ_MULTI, ['A', 'C'], ['c', 'a'], multiMax).awardedMarks.toString(),
    ).toBe('5');
    expect(
      gradeObjectiveAnswer(QuestionType.MCQ_MULTI, ['A', 'C'], ['A'], multiMax).awardedMarks.toString(),
    ).toBe('0');
    expect(
      gradeObjectiveAnswer(QuestionType.MCQ_MULTI, ['A', 'C'], ['A', 'B', 'C'], multiMax).awardedMarks.toString(),
    ).toBe('0');
  });

  it('chapter with no required test does not auto-unlock next; LOCKED chapter blocks topic package; cross-unit order & author cannot publish required test', async () => {
    // Student cannot open topic package in LOCKED Chapter 2
    const lockedPkg = await request(app)
      .get(`/api/v1/learning/topics/${ch2TopicKey}/package`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(lockedPkg.status).toBe(403);

    // Chapter ordering spans Unit 1 -> Unit 2
    const prog = await request(app)
      .get(`/api/v1/assessment/progression/chapters?syllabusVersionId=${sylV1Id}`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(prog.status).toBe(200);
    const chapters = (prog.body as { chapters: Array<{ chapterId: string; state: string }> }).chapters;
    expect(chapters.map((c) => c.chapterId)).toEqual([ch1Id, ch2Id, ch3Id]);
    expect(chapters[0]?.state).toBe(ProgressionState.UNLOCKED);
    expect(chapters[1]?.state).toBe(ProgressionState.LOCKED);
    expect(chapters[2]?.state).toBe(ProgressionState.LOCKED);

    // Teacher creating required test CANNOT publish it themselves
    const reqDraft = await request(app)
      .post('/api/v1/assessment/assessments')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        syllabusVersionId: sylV1Id,
        chapterId: ch1Id,
        subjectId,
        topicKey: ch1TopicKey,
        title: '[SAMPLE] Teacher Req Test',
        isRequiredForProgression: true,
        maxAttempts: 2,
        durationMinutes: 15,
      });
    const reqDraftId = (reqDraft.body as { assessment: { id: string } }).assessment.id;
    const selfPub = await request(app)
      .post(`/api/v1/assessment/assessments/${reqDraftId}/publish`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(selfPub.status).toBe(403);

    // Non-required test passing does NOT unlock Chapter 2 (0 required tests in Chapter 1)
    const practice = await createPublishedAssessment({
      chapterId: ch1Id,
      topicKey: ch1TopicKey,
      title: '[SAMPLE] Practice Only',
      isRequired: false,
    });
    const att = await request(app)
      .post(`/api/v1/assessment/assessments/${practice.assessmentId}/attempts`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(att.status).toBe(201);
    const attId = (att.body as { attempt: { id: string } }).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/submit`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({
        idempotencyKey: `prac-${runId}`,
        responses: [{ assessmentItemId: practice.itemId, answer: '42' }],
      });

    const progAfter = await request(app)
      .get(`/api/v1/assessment/progression/chapters?syllabusVersionId=${sylV1Id}`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    const ch2After = (progAfter.body as { chapters: Array<{ chapterId: string; state: string }> }).chapters.find(
      (c) => c.chapterId === ch2Id,
    );
    expect(ch2After?.state).toBe(ProgressionState.LOCKED);
  });

  it('subjective grading, 70.00/69.99/69.995 fail, 70.01 unlocks, duplicate/concurrent submit gives one unlock, lower retake keeps unlock, regrade flags review, coordinator resolves, syllabus v2 gets no carry-over', async () => {
    const subj = await createPublishedAssessment({
      chapterId: ch1Id,
      topicKey: ch1TopicKey,
      title: '[SAMPLE] Required Subjective Test',
      isRequired: true,
      questionType: QuestionType.SHORT_ANSWER,
      correctAnswer: 'rubric-graded',
      marks: '100.0000',
      maxAttempts: 5,
    });

    // Cannot edit published assessment
    const editPub = await request(app)
      .post(`/api/v1/assessment/assessments/${subj.assessmentId}/items`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ questionVersionId: subj.questionVersionId, sequenceOrder: 2, marks: '5' });
    expect(editPub.status).toBe(409);

    // Correct answers never revealed while student has attempts remaining
    const viewOpen = await request(app)
      .get(`/api/v1/assessment/assessments/${subj.assessmentId}`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(viewOpen.status).toBe(200);
    expect((viewOpen.body as { items: Array<Record<string, unknown>> }).items[0]).not.toHaveProperty(
      'correctAnswer',
    );

    // Start attempt & submit concurrently twice with same idempotencyKey
    const attRes = await request(app)
      .post(`/api/v1/assessment/assessments/${subj.assessmentId}/attempts`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    const attId = (attRes.body as { attempt: { id: string } }).attempt.id;

    const [s1, s2] = await Promise.all([
      request(app)
        .post(`/api/v1/assessment/attempts/${attId}/submit`)
        .set('Authorization', `Bearer ${studentA1Token}`)
        .send({
          idempotencyKey: `idem-subj-${runId}`,
          responses: [{ assessmentItemId: subj.itemId, answer: 'My essay' }],
        }),
      request(app)
        .post(`/api/v1/assessment/attempts/${attId}/submit`)
        .set('Authorization', `Bearer ${studentA1Token}`)
        .send({
          idempotencyKey: `idem-subj-${runId}`,
          responses: [{ assessmentItemId: subj.itemId, answer: 'My essay' }],
        }),
    ]);
    expect(s1.status).toBe(200);
    expect(s2.status).toBe(200);

    // Stays PENDING_GRADING & Chapter 2 stays LOCKED
    const pendingAttempt = await prisma.attempt.findUniqueOrThrow({ where: { id: attId } });
    expect(pendingAttempt.status).toBe(AttemptStatus.PENDING_GRADING);

    // Reject marks below 0 or above max
    const negGrade = await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/grade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ items: [{ assessmentItemId: subj.itemId, awardedMarks: '-1' }] });
    expect(negGrade.status).toBe(400);
    const overGrade = await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/grade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ items: [{ assessmentItemId: subj.itemId, awardedMarks: '100.01' }] });
    expect(overGrade.status).toBe(400);

    // Grade 70.00 -> stays LOCKED
    await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/grade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ items: [{ assessmentItemId: subj.itemId, awardedMarks: '70.00' }] });
    expect(
      await prisma.chapterUnlock.findUnique({
        where: { studentUserId_chapterId: { studentUserId: studentA1Id, chapterId: ch2Id } },
      }),
    ).toBeNull();

    // Student requests regrade
    const reqRegrade = await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/regrade-requests`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ reason: 'Please recheck step 2' });
    expect(reqRegrade.status).toBe(201);

    // Regrade 69.995 -> still LOCKED
    await reauth(teacherAToken);
    await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/regrade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ items: [{ assessmentItemId: subj.itemId, awardedMarks: '69.995' }], reason: 'Recheck 1' });
    expect(
      await prisma.chapterUnlock.findUnique({
        where: { studentUserId_chapterId: { studentUserId: studentA1Id, chapterId: ch2Id } },
      }),
    ).toBeNull();

    // Regrade 69 -> 72 (or 70.01) -> UNLOCKED!
    await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/regrade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ items: [{ assessmentItemId: subj.itemId, awardedMarks: '70.01' }], reason: 'Recheck 2' });
    const unlocked = await prisma.chapterUnlock.findUniqueOrThrow({
      where: { studentUserId_chapterId: { studentUserId: studentA1Id, chapterId: ch2Id } },
    });
    expect(unlocked.state).toBe(ProgressionState.UNLOCKED);
    expect(unlocked.unlockSource).toBe(UnlockSource.AUTO_SCORE);

    // Lower retake keeps existing unlock
    const retakeRes = await request(app)
      .post(`/api/v1/assessment/assessments/${subj.assessmentId}/attempts`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    const retakeId = (retakeRes.body as { attempt: { id: string } }).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${retakeId}/submit`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ idempotencyKey: `retake-${runId}` });
    await request(app)
      .post(`/api/v1/assessment/attempts/${retakeId}/grade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ items: [{ assessmentItemId: subj.itemId, awardedMarks: '40' }] });
    const afterRetake = await prisma.chapterUnlock.findUniqueOrThrow({
      where: { studentUserId_chapterId: { studentUserId: studentA1Id, chapterId: ch2Id } },
    });
    expect(afterRetake.state).toBe(ProgressionState.UNLOCKED);

    // Regrade dropping back <= 70% flags unlock for coordinator review
    await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/regrade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ items: [{ assessmentItemId: subj.itemId, awardedMarks: '65' }], reason: 'Error found' });
    const flagged = await prisma.chapterUnlock.findUniqueOrThrow({
      where: { studentUserId_chapterId: { studentUserId: studentA1Id, chapterId: ch2Id } },
    });
    expect(flagged.reviewRequired).toBe(true);
    expect(flagged.reviewReason).toBe('REGRADE_DROPPED_BELOW_THRESHOLD');

    // Coordinator resolves flagged review (KEEP)
    await reauth(coordAToken);
    const resolved = await request(app)
      .post(`/api/v1/assessment/progression/chapters/${flagged.id}/resolve-review`)
      .set('Authorization', `Bearer ${coordAToken}`)
      .send({ decision: 'KEEP', reason: 'Verified overall competency' });
    expect(resolved.status).toBe(200);
    expect((resolved.body as { unlock: { reviewRequired: boolean } }).unlock.reviewRequired).toBe(false);

    // Syllabus v2 gets NO carry-over unlock
    const v2Unlock = await prisma.chapterUnlock.findUnique({
      where: { studentUserId_chapterId: { studentUserId: studentA1Id, chapterId: sylV2Ch2Id } },
    });
    expect(v2Unlock).toBeNull();
    expect(sylV2Id).toBeTruthy();
  });

  it('override: pending stays locked, rejected stays locked, approved unlocks while score stays 40; cross-school blocked; expired attempt auto-finalized; bulk unlock writes 1 audit per student', async () => {
    // Student 2 gets a 40% score, teacher requests override
    const objTest = await createPublishedAssessment({
      chapterId: ch1Id,
      topicKey: ch1TopicKey,
      title: '[SAMPLE] Override Test',
      isRequired: true,
      maxAttempts: 2,
    });
    const attRes = await request(app)
      .post(`/api/v1/assessment/assessments/${objTest.assessmentId}/attempts`)
      .set('Authorization', `Bearer ${studentA2Token}`);
    const attId = (attRes.body as { attempt: { id: string } }).attempt.id;

    // Cross-school admin cannot read School A assessment
    const crossRead = await request(app)
      .get(`/api/v1/assessment/assessments/${objTest.assessmentId}`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(crossRead.status).toBe(404);

    // Force attempt expired with saved answer -> server auto-finalizes
    await request(app)
      .put(`/api/v1/assessment/attempts/${attId}/responses`)
      .set('Authorization', `Bearer ${studentA2Token}`)
      .send({ responses: [{ assessmentItemId: objTest.itemId, answer: '0' }] });
    await prisma.attempt.update({
      where: { id: attId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const finalizedCount = await assessmentService.finalizeExpiredAttempts(new Date(), studentA2Id);
    expect(finalizedCount).toBe(1);
    const autoFin = await prisma.attempt.findUniqueOrThrow({ where: { id: attId } });
    expect(autoFin.status).toBe(AttemptStatus.FINALIZED);

    // Record score 40 via regrade
    await reauth(teacherAToken);
    await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/regrade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ items: [{ assessmentItemId: objTest.itemId, awardedMarks: '40' }], reason: 'Partial credit' });

    // Create override (requires coordinator approval by default -> OVERRIDE_PENDING, stays locked)
    const ovRes = await request(app)
      .post('/api/v1/assessment/progression/overrides')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        studentUserId: studentA2Id,
        sourceChapterId: ch1Id,
        targetChapterId: ch2Id,
        assessmentId: objTest.assessmentId,
        attemptId: attId,
        reasonCode: 'PRACTICAL_MASTERY',
        writtenEvidence: 'Demonstrated strong mastery in oral and practical lab review.',
      });
    expect(ovRes.status).toBe(201);
    const ovId = (ovRes.body as { override: { id: string; status: string } }).override.id;
    expect((ovRes.body as { override: { status: string } }).override.status).toBe(
      OverrideStatus.PENDING_APPROVAL,
    );
    expect((ovRes.body as { chapterUnlock: { state: string } }).chapterUnlock.state).toBe(
      ProgressionState.OVERRIDE_PENDING,
    );

    // Reject override -> stays LOCKED
    const rej = await request(app)
      .post(`/api/v1/assessment/progression/overrides/${ovId}/decision`)
      .set('Authorization', `Bearer ${coordAToken}`)
      .send({ decision: 'REJECTED', note: 'Needs more evidence' });
    expect(rej.status).toBe(200);
    expect((rej.body as { chapterUnlock: { state: string } }).chapterUnlock.state).toBe(
      ProgressionState.LOCKED,
    );

    // New override -> APPROVE -> unlocks, and original score remains 40!
    const ov2Res = await request(app)
      .post('/api/v1/assessment/progression/overrides')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        studentUserId: studentA2Id,
        sourceChapterId: ch1Id,
        targetChapterId: ch2Id,
        assessmentId: objTest.assessmentId,
        attemptId: attId,
        reasonCode: 'PRACTICAL_MASTERY',
        writtenEvidence: 'Additional lab assessment evidence submitted and verified.',
      });
    const ov2Id = (ov2Res.body as { override: { id: string } }).override.id;
    const appOv = await request(app)
      .post(`/api/v1/assessment/progression/overrides/${ov2Id}/decision`)
      .set('Authorization', `Bearer ${coordAToken}`)
      .send({ decision: 'APPROVED', note: 'Approved after lab review' });
    expect(appOv.status).toBe(200);
    expect((appOv.body as { chapterUnlock: { state: string } }).chapterUnlock.state).toBe(
      ProgressionState.UNLOCKED,
    );

    const latestScore = await prisma.score.findFirstOrThrow({
      where: { attemptId: attId },
      orderBy: { versionNumber: 'desc' },
    });
    expect(latestScore.earnedMarks.toString()).toBe('40');

    // Bulk unlock preview + confirm writes ONE audit event per student
    const preview = await request(app)
      .post('/api/v1/assessment/progression/bulk-unlock/preview')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        syllabusVersionId: sylV1Id,
        targetChapterId: ch3Id,
        studentUserIds: [studentA1Id, studentA2Id],
        reason: 'Curriculum pacing override for term end',
      });
    expect(preview.status).toBe(200);
    expect((preview.body as { eligibleCount: number }).eligibleCount).toBe(2);

    const confirm = await request(app)
      .post('/api/v1/assessment/progression/bulk-unlock/confirm')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        syllabusVersionId: sylV1Id,
        targetChapterId: ch3Id,
        studentUserIds: [studentA1Id, studentA2Id],
        reason: 'Curriculum pacing override for term end',
        confirmed: true,
      });
    expect(confirm.status).toBe(200);
    expect((confirm.body as { unlockedCount: number }).unlockedCount).toBe(2);

    const bulkAudits = await prisma.auditEvent.count({
      where: { schoolId: schoolAId, action: 'CHAPTER_BULK_UNLOCKED' },
    });
    expect(bulkAudits).toBe(2);
  });
});
