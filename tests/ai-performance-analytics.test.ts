import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  AttemptPolicy,
  AttendanceStatus,
  BoardCode,
  ContentStatus,
  ExamSessionStatus,
  Medium,
  Prisma,
  QuestionType,
  RoleCode,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import {
  ATTENDANCE_RISK_THRESHOLD_PERCENT,
  averageNumbersAsDecimalDown,
  buildCohortPredictionUnavailable,
  buildRevisionSuggestions,
  classifyScoreBucketIndex,
  computeLinearTrendPrediction,
  formatPercentRatioDown,
  type RevisionResourceRef,
} from '../src/modules/analytics/performance-analytics.helpers.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

describe('AI Performance Analytics helpers (pure unit tests)', () => {
  it('formats exact decimal percentages with ROUND_DOWN and never rounds up across 70%', () => {
    expect(formatPercentRatioDown(new Prisma.Decimal('70'), new Prisma.Decimal('100'))).toBe('70.00');
    expect(formatPercentRatioDown(new Prisma.Decimal('69.995'), new Prisma.Decimal('100'))).toBe('69.995');
    expect(formatPercentRatioDown(new Prisma.Decimal('70.01'), new Prisma.Decimal('100'))).toBe('70.01');
    expect(formatPercentRatioDown(new Prisma.Decimal('10'), new Prisma.Decimal('0'))).toBeNull();
  });

  it('classifies score buckets strictly respecting > threshold', () => {
    const threshold = new Prisma.Decimal('70.0000');
    expect(classifyScoreBucketIndex(new Prisma.Decimal('40'), new Prisma.Decimal('100'), threshold)).toBe(0);
    expect(classifyScoreBucketIndex(new Prisma.Decimal('69.995'), new Prisma.Decimal('100'), threshold)).toBe(1);
    expect(classifyScoreBucketIndex(new Prisma.Decimal('70'), new Prisma.Decimal('100'), threshold)).toBe(2);
    expect(classifyScoreBucketIndex(new Prisma.Decimal('70.01'), new Prisma.Decimal('100'), threshold)).toBe(3);
    expect(classifyScoreBucketIndex(new Prisma.Decimal('85'), new Prisma.Decimal('100'), threshold)).toBe(4);
  });

  it('gates performance prediction on >= 3 evaluations across >= 2 distinct dates', () => {
    const twoPts = computeLinearTrendPrediction(
      [
        { timestampMs: Date.parse('2026-06-01T10:00:00Z'), dateIso: '2026-06-01T10:00:00Z', label: 'T1', percent: 60 },
        { timestampMs: Date.parse('2026-06-08T10:00:00Z'), dateIso: '2026-06-08T10:00:00Z', label: 'T2', percent: 70 },
      ],
      70,
    );
    expect(twoPts.available).toBe(false);
    expect(twoPts.projectedNextScorePercent).toBeNull();
    expect(twoPts.requiresTeacherReview).toBe(true);

    const sameDayThreePts = computeLinearTrendPrediction(
      [
        { timestampMs: Date.parse('2026-06-01T09:00:00Z'), dateIso: '2026-06-01T09:00:00Z', label: 'T1', percent: 50 },
        { timestampMs: Date.parse('2026-06-01T12:00:00Z'), dateIso: '2026-06-01T12:00:00Z', label: 'T2', percent: 60 },
        { timestampMs: Date.parse('2026-06-01T15:00:00Z'), dateIso: '2026-06-01T15:00:00Z', label: 'T3', percent: 70 },
      ],
      70,
    );
    expect(sameDayThreePts.available).toBe(false);
    expect(sameDayThreePts.distinctDatesCount).toBe(1);

    const validPts = computeLinearTrendPrediction(
      [
        { timestampMs: Date.parse('2026-06-01T10:00:00Z'), dateIso: '2026-06-01T10:00:00Z', label: 'T1', percent: 50 },
        { timestampMs: Date.parse('2026-06-08T10:00:00Z'), dateIso: '2026-06-08T10:00:00Z', label: 'T2', percent: 60 },
        { timestampMs: Date.parse('2026-06-15T10:00:00Z'), dateIso: '2026-06-15T10:00:00Z', label: 'T3', percent: 70 },
      ],
      70,
    );
    expect(validPts.available).toBe(true);
    expect(validPts.method).toBe('LINEAR_TREND_OLS');
    expect(validPts.trendDirection).toBe('IMPROVING');
    expect(validPts.projectedNextScorePercent).toBe(80);
    expect(validPts.projectedAboveThreshold).toBe(true);
    expect(validPts.requiresTeacherReview).toBe(true);
  });

  it('builds draft-advisory revision suggestions grounded in real resources and flags gaps', () => {
    const byTopic = new Map<string, RevisionResourceRef[]>([
      [
        'topic-1',
        [{ sourceType: 'LESSON', id: 'l-1', title: 'Linear Equations Notes', url: null }],
      ],
    ]);
    const suggestions = buildRevisionSuggestions(
      [
        {
          topicKey: 'topic-2',
          topicTitle: 'Quadratic Formula',
          chapterTitle: 'Quadratics',
          subjectId: 'sub-1',
          subjectName: 'Math',
          assessedCount: 2,
          passedCount: 0,
          belowThresholdCount: 2,
          avgScorePercent: '45.00',
          severity: 'CRITICAL',
        },
        {
          topicKey: 'topic-1',
          topicTitle: 'Linear Equations',
          chapterTitle: 'Algebra',
          subjectId: 'sub-1',
          subjectName: 'Math',
          assessedCount: 2,
          passedCount: 1,
          belowThresholdCount: 1,
          avgScorePercent: '70.00',
          severity: 'NEEDS_ATTENTION',
          affectedStudentsAttendanceRatePercent: 72,
        },
      ],
      byTopic,
      new Map(),
      '70.00',
    );

    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]?.topicKey).toBe('topic-2');
    expect(suggestions[0]?.priority).toBe('HIGH');
    expect(suggestions[0]?.resourceGap).toBe(true);
    expect(suggestions[0]?.status).toBe('DRAFT_ADVISORY');
    expect(suggestions[0]?.requiresTeacherReview).toBe(true);
    expect(suggestions[1]?.topicKey).toBe('topic-1');
    expect(suggestions[1]?.resourceGap).toBe(false);
    expect(suggestions[1]?.recommendedResources).toHaveLength(1);
  });

  it('uses exact Decimal averaging (no IEEE-754 float truncation) and gates cohort prediction', () => {
    expect(averageNumbersAsDecimalDown([0.29])).toBe(0.29);
    expect(averageNumbersAsDecimalDown([70, 70.01])).toBe(70);

    const cohortPred = buildCohortPredictionUnavailable();
    expect(cohortPred.available).toBe(false);
    expect(cohortPred.requiresTeacherReview).toBe(true);
    expect(cohortPred.reason).toContain('Select a specific student');
  });

  it('uses centralized attendance risk threshold and includes exam weak topics as draft advisory', () => {
    const resMap = new Map<string, RevisionResourceRef[]>([
      [
        'sub-phy',
        [
          { sourceType: 'VIDEO_LECTURE', id: 'v-1', title: 'Intro', url: null, topicHint: 'Basics' },
          { sourceType: 'VIDEO_LECTURE', id: 'v-2', title: 'Optics Deep Dive', url: null, topicHint: 'Optics' },
        ],
      ],
    ]);
    const suggestions = buildRevisionSuggestions(
      [
        {
          topicKey: 't-opt',
          topicTitle: 'Optics',
          chapterTitle: 'Light',
          subjectId: 'sub-phy',
          subjectName: 'Physics',
          assessedCount: 1,
          passedCount: 0,
          belowThresholdCount: 1,
          avgScorePercent: '60.00',
          severity: 'CRITICAL',
          affectedStudentsAttendanceRatePercent: ATTENDANCE_RISK_THRESHOLD_PERCENT - 1,
        },
        {
          topicKey: 't-kin',
          topicTitle: 'Kinematics',
          chapterTitle: 'Motion',
          subjectId: 'sub-phy',
          subjectName: 'Physics',
          assessedCount: 1,
          passedCount: 0,
          belowThresholdCount: 1,
          avgScorePercent: '65.00',
          severity: 'NEEDS_ATTENTION',
          affectedStudentsAttendanceRatePercent: ATTENDANCE_RISK_THRESHOLD_PERCENT,
        },
      ],
      new Map(),
      resMap,
      '70.00',
      [{ topic: 'Thermodynamics', count: 2, subjectName: 'Physics', subjectId: 'sub-phy' }],
    );

    const optics = suggestions.find((s) => s.topicKey === 't-opt');
    const kinematics = suggestions.find((s) => s.topicKey === 't-kin');
    const thermo = suggestions.find((s) => s.topicTitle === 'Thermodynamics');

    expect(optics?.recommendedResources[0]?.id).toBe('v-2');
    expect(optics?.suggestedActions.some((a) => a.includes('Attendance'))).toBe(true);
    expect(kinematics?.suggestedActions.some((a) => a.includes('Attendance'))).toBe(false);
    expect(thermo?.status).toBe('DRAFT_ADVISORY');
    expect(thermo?.requiresTeacherReview).toBe(true);
    expect(thermo?.priority).toBe('HIGH');
  });
});

const tmpStorageDir = path.join(os.tmpdir(), `lms-aipa-${crypto.randomUUID().slice(0, 8)}`);
const env = parseEnv({
  ...process.env,
  RATE_LIMIT_MAX: '1000',
  AUTH_RATE_LIMIT_MAX: '500',
  LOCAL_STORAGE_DIR: tmpStorageDir,
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(tmpStorageDir, env.STORAGE_SIGNING_SECRET);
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
let boardId = '';
let sectionAId = '';
let sectionBId = '';
let subject1Id = '';
let subject2Id = '';
let syl1Id = '';
let ch1Id = '';
let t1Key = '';
let studentA1Id = '';
let studentA2Id = '';
let alloc1Id = '';
let superAdminToken = '';
let coordAToken = '';
let teacherAToken = '';
let adminBToken = '';
let studentA1Token = '';
let parentAToken = '';
let supportToken = '';
let reviewerToken = '';
let subject2Name = '';
let teacherAId = '';
let yearAId = '';
let class9Id = '';
let superAdminId = '';
let syl2Id = '';
let t2Key = '';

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
      email: opts.email.trim().toLowerCase(),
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

beforeAll(async () => {
  const c9 = await prisma.class.upsert({
    where: { level: 9 },
    update: {},
    create: { level: 9, code: 'CLASS_9', name: 'Class 9', displayOrder: 9 },
  });
  const cbse = await prisma.board.upsert({
    where: { code: BoardCode.CBSE },
    update: {},
    create: { code: BoardCode.CBSE, name: 'CBSE', jurisdiction: 'India' },
  });
  boardId = cbse.id;

  const schoolA = await prisma.school.create({
    data: { code: `AIPA_A_${runId}`, name: `Analytics School A ${runId}` },
  });
  const schoolB = await prisma.school.create({
    data: { code: `AIPA_B_${runId}`, name: `Analytics School B ${runId}` },
  });
  schoolAId = schoolA.id;
  schoolBId = schoolB.id;

  const yearA = await prisma.academicYear.create({
    data: {
      schoolId: schoolAId,
      label: `2026-2027-AIPA-A-${runId}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });

  const superAdmin = await createActiveUser({
    email: `aipa.sup.${runId}@lms.test`,
    fullName: 'Super',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  const coordA = await createActiveUser({
    email: `aipa.coord.${runId}@lms.test`,
    fullName: 'Coordinator A',
    role: RoleCode.COORDINATOR,
    schoolId: schoolAId,
  });
  const teacherA = await createActiveUser({
    email: `aipa.teach.${runId}@lms.test`,
    fullName: 'Teacher A',
    role: RoleCode.TEACHER,
    schoolId: schoolAId,
  });
  const adminB = await createActiveUser({
    email: `aipa.admb.${runId}@lms.test`,
    fullName: 'Admin B',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolBId,
  });
  const stuA1 = await createActiveUser({
    email: `aipa.st1.${runId}@lms.test`,
    fullName: 'Student One',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  const stuA2 = await createActiveUser({
    email: `aipa.st2.${runId}@lms.test`,
    fullName: 'Student Two',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  const parentA = await createActiveUser({
    email: `aipa.par.${runId}@lms.test`,
    fullName: 'Parent A',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });
  const support = await createActiveUser({
    email: `aipa.suppt.${runId}@lms.test`,
    fullName: 'Support',
    role: RoleCode.SUPPORT,
    schoolId: null,
  });
  const reviewer = await createActiveUser({
    email: `aipa.rev.${runId}@lms.test`,
    fullName: 'Reviewer',
    role: RoleCode.CONTENT_REVIEWER,
    schoolId: null,
  });

  studentA1Id = stuA1.id;
  studentA2Id = stuA2.id;
  teacherAId = teacherA.id;
  yearAId = yearA.id;
  class9Id = c9.id;
  superAdminId = superAdmin.id;
  superAdminToken = await loginAs(superAdmin.email);
  coordAToken = await loginAs(coordA.email);
  teacherAToken = await loginAs(teacherA.email);
  adminBToken = await loginAs(adminB.email);
  studentA1Token = await loginAs(stuA1.email);
  parentAToken = await loginAs(parentA.email);
  supportToken = await loginAs(support.email);
  reviewerToken = await loginAs(reviewer.email);

  const sub1 = await prisma.subject.create({
    data: { boardId, code: `AIPA_S1_${runId}`, name: `Physics ${runId}` },
  });
  const sub2 = await prisma.subject.create({
    data: { boardId, code: `AIPA_S2_${runId}`, name: `History ${runId}` },
  });
  subject1Id = sub1.id;
  subject2Id = sub2.id;
  subject2Name = sub2.name;

  const syl = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: c9.id,
      subjectId: subject1Id,
      medium: Medium.ENGLISH,
      academicYearLabel: yearA.label,
      title: `Physics Syllabus ${runId}`,
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  syl1Id = syl.id;
  const u1 = await prisma.unit.create({
    data: { syllabusVersionId: syl1Id, code: 'U1', title: 'Mechanics', sequenceOrder: 1 },
  });
  const ch1 = await prisma.chapter.create({
    data: { syllabusVersionId: syl1Id, unitId: u1.id, code: 'C1', title: 'Motion', sequenceOrder: 1 },
  });
  ch1Id = ch1.id;
  const t1 = await prisma.topic.create({
    data: { syllabusVersionId: syl1Id, chapterId: ch1Id, code: 'T1', title: 'Velocity', sequenceOrder: 1 },
  });
  t1Key = t1.topicKey;

  const syl2 = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: class9Id,
      subjectId: subject2Id,
      medium: Medium.ENGLISH,
      academicYearLabel: yearA.label,
      title: `History Syllabus ${runId}`,
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdminId,
    },
  });
  syl2Id = syl2.id;
  const u2 = await prisma.unit.create({
    data: { syllabusVersionId: syl2Id, code: 'U1', title: 'Ancient', sequenceOrder: 1 },
  });
  const ch2 = await prisma.chapter.create({
    data: { syllabusVersionId: syl2Id, unitId: u2.id, code: 'C1', title: 'Civilizations', sequenceOrder: 1 },
  });
  const t2 = await prisma.topic.create({
    data: { syllabusVersionId: syl2Id, chapterId: ch2.id, code: 'T1', title: 'Indus Valley', sequenceOrder: 1 },
  });
  t2Key = t2.topicKey;

  // Publish a real lesson linked to t1Key so revision suggestions reference it
  await prisma.lesson.create({
    data: {
      schoolId: schoolAId,
      boardId,
      topicKey: t1Key,
      title: 'Velocity Deep Dive',
      body: 'Published revision notes on velocity.',
      status: ContentStatus.PUBLISHED,
      createdById: teacherA.id,
      publishedAt: new Date(),
    },
  });

  const secA = await prisma.section.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearA.id,
      boardId,
      classId: c9.id,
      medium: Medium.ENGLISH,
      code: `SECA_${runId}`,
      name: '9A',
    },
  });
  const secB = await prisma.section.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearA.id,
      boardId,
      classId: c9.id,
      medium: Medium.ENGLISH,
      code: `SECB_${runId}`,
      name: '9B',
    },
  });
  sectionAId = secA.id;
  sectionBId = secB.id;

  const enr1 = await prisma.enrolment.create({
    data: { schoolId: schoolAId, academicYearId: yearA.id, sectionId: sectionAId, studentUserId: studentA1Id },
  });
  await prisma.studentSubjectSelection.create({
    data: { schoolId: schoolAId, enrolmentId: enr1.id, subjectId: subject1Id },
  });
  const enr2 = await prisma.enrolment.create({
    data: { schoolId: schoolAId, academicYearId: yearA.id, sectionId: sectionBId, studentUserId: studentA2Id },
  });
  await prisma.studentSubjectSelection.create({
    data: { schoolId: schoolAId, enrolmentId: enr2.id, subjectId: subject2Id },
  });

  const alloc = await prisma.teacherAllocation.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearA.id,
      sectionId: sectionAId,
      subjectId: subject1Id,
      teacherUserId: teacherA.id,
    },
  });
  alloc1Id = alloc.id;

  // Attendance records for Student One (within the default lookback window)
  const attSession = await prisma.attendanceSession.create({
    data: {
      schoolId: schoolAId,
      sectionId: sectionAId,
      sessionDate: new Date(Date.now() - 2 * 86_400_000),
      takenById: teacherA.id,
    },
  });
  await prisma.attendanceRecord.create({
    data: {
      schoolId: schoolAId,
      attendanceSessionId: attSession.id,
      studentUserId: studentA1Id,
      status: AttendanceStatus.PRESENT,
    },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  await fs.rm(tmpStorageDir, { recursive: true, force: true });
});

describe('GET /api/v1/analytics/performance', () => {
  it('enforces role-based and cross-school tenant authorization', async () => {
    expect((await request(app).get('/api/v1/analytics/performance')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/analytics/performance').set('Authorization', `Bearer ${studentA1Token}`))
        .status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/analytics/performance').set('Authorization', `Bearer ${parentAToken}`))
        .status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/analytics/performance').set('Authorization', `Bearer ${supportToken}`))
        .status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/analytics/performance').set('Authorization', `Bearer ${reviewerToken}`))
        .status,
    ).toBe(403);

    // Cross-school blocked
    expect(
      (
        await request(app)
          .get(`/api/v1/analytics/performance?schoolId=${schoolAId}`)
          .set('Authorization', `Bearer ${adminBToken}`)
      ).status,
    ).toBe(403);

    // Teacher blocked from unallocated subject, section, and student
    expect(
      (
        await request(app)
          .get(`/api/v1/analytics/performance?subjectId=${subject2Id}`)
          .set('Authorization', `Bearer ${teacherAToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/analytics/performance?sectionId=${sectionBId}`)
          .set('Authorization', `Bearer ${teacherAToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/analytics/performance?studentUserId=${studentA2Id}`)
          .set('Authorization', `Bearer ${teacherAToken}`)
      ).status,
    ).toBe(403);
  });

  it('computes real marks (strict >70), attendance, weak topics, draft revision suggestions, and gates prediction', async () => {
    // Video completion must NOT count as mastery
    await request(app)
      .put(`/api/v1/learning/progress/${t1Key}`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ videoPositionSeconds: 180, videoDurationSeconds: 180, videoCompleted: true });

    // Create assessment with two questions (70 marks + 30 marks) where student scores EXACTLY 70.00/100 (MUST FAIL strict >70)
    const q1 = await request(app)
      .post('/api/v1/assessment/questions')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        subjectId: subject1Id,
        topicKey: t1Key,
        questionType: QuestionType.NUMERIC,
        prompt: 'Velocity check part 1 (70 marks)',
        correctAnswer: '10',
        maxMarks: '70',
      });
    const qv1Id = (q1.body as { version: { id: string } }).version.id;

    const q2 = await request(app)
      .post('/api/v1/assessment/questions')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        subjectId: subject1Id,
        topicKey: t1Key,
        questionType: QuestionType.NUMERIC,
        prompt: 'Velocity check part 2 (30 marks)',
        correctAnswer: '20',
        maxMarks: '30',
      });
    const qv2Id = (q2.body as { version: { id: string } }).version.id;

    const assess = await request(app)
      .post('/api/v1/assessment/assessments')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        syllabusVersionId: syl1Id,
        chapterId: ch1Id,
        subjectId: subject1Id,
        topicKey: t1Key,
        title: 'Velocity Check 1',
        isRequiredForProgression: false,
        maxAttempts: 2,
      });
    const aId = (assess.body as { assessment: { id: string } }).assessment.id;
    const item1 = await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/items`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ questionVersionId: qv1Id, sequenceOrder: 1, marks: '70' });
    const item1Id = (item1.body as { item: { id: string } }).item.id;
    const item2 = await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/items`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ questionVersionId: qv2Id, sequenceOrder: 2, marks: '30' });
    const item2Id = (item2.body as { item: { id: string } }).item.id;
    await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/publish`)
      .set('Authorization', `Bearer ${coordAToken}`);

    const att = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${aId}/attempts`)
          .set('Authorization', `Bearer ${studentA1Token}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${att}/submit`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({
        idempotencyKey: `aipa-sub-${runId}`,
        responses: [
          { assessmentItemId: item1Id, answer: '10' },
          { assessmentItemId: item2Id, answer: '99' },
        ],
      });

    const res = await request(app)
      .get('/api/v1/analytics/performance')
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(res.status).toBe(200);

    const body = res.body as {
      scope: { studentCount: number; policy: { thresholdPercent: string; operator: string } };
      kpis: { averageScorePercent: string; passedCount: number; belowThresholdCount: number; attendanceRatePercent: string };
      scoreDistribution: Array<{ label: string; count: number; isPassing: boolean }>;
      learningProgress: { videoCompletedCount: number; videoCompletionCountedAsMastery: boolean };
      weakTopics: Array<{ topicKey: string; topicTitle: string; isWeak: boolean }>;
      revisionSuggestions: Array<{
        topicKey: string;
        status: string;
        requiresTeacherReview: boolean;
        recommendedResources: Array<{ title: string }>;
      }>;
      prediction: { available: boolean; dataPointsCount: number; reason: string | null };
      students: Array<{ studentUserId: string }>;
    };

    // Teacher sees ONLY Student One (not Student Two from unallocated section/subject)
    expect(body.scope.studentCount).toBe(1);
    expect(body.students.map((s) => s.studentUserId)).toEqual([studentA1Id]);
    expect(body.scope.policy).toMatchObject({ thresholdPercent: '70.00', operator: 'GT' });
    expect(body.kpis.averageScorePercent).toBe('70.00');
    expect(body.kpis.passedCount).toBe(0);
    expect(body.kpis.belowThresholdCount).toBe(1);
    expect(body.scoreDistribution[2]?.count).toBe(1);
    expect(body.scoreDistribution[2]?.isPassing).toBe(false);
    expect(body.kpis.attendanceRatePercent).toBe('100.00');
    expect(body.learningProgress.videoCompletionCountedAsMastery).toBe(false);
    expect(body.weakTopics[0]?.topicKey).toBe(t1Key);
    expect(body.revisionSuggestions[0]?.status).toBe('DRAFT_ADVISORY');
    expect(body.revisionSuggestions[0]?.requiresTeacherReview).toBe(true);
    expect(body.revisionSuggestions[0]?.recommendedResources[0]?.title).toBe('Velocity Deep Dive');
    // Cohort request (no studentUserId filter) must never compute/pool individual predictions
    expect(body.prediction.available).toBe(false);
    expect(body.prediction.dataPointsCount).toBe(0);
    expect(body.prediction.reason).toContain('Select a specific student');

    // Individual student request counts that student's finalized chapter assessment (still < 3 points)
    const individualRes = await request(app)
      .get(`/api/v1/analytics/performance?studentUserId=${studentA1Id}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(individualRes.status).toBe(200);
    const individualPred = (
      individualRes.body as {
        prediction: { available: boolean; dataPointsCount: number; reason: string | null };
      }
    ).prediction;
    expect(individualPred.available).toBe(false);
    expect(individualPred.dataPointsCount).toBe(1);
    expect(individualPred.reason).toContain('insufficient historical data');

    // Ending allocation immediately revokes teacher access to Student One
    await prisma.teacherAllocation.update({
      where: { id: alloc1Id },
      data: { status: 'ENDED', endedAt: new Date() },
    });
    const afterEnd = await request(app)
      .get('/api/v1/analytics/performance')
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(afterEnd.status).toBe(200);
    expect((afterEnd.body as { scope: { studentCount: number } }).scope.studentCount).toBe(0);
  });

  it('prevents multi-allocation teacher cross-subject leaks, excludes EXCUSED attendance, and checks SUPER_ADMIN school existence', async () => {
    // Re-activate teacherA on (9A, Physics) AND allocate teacherA on (9B, History)
    await prisma.teacherAllocation.update({
      where: { id: alloc1Id },
      data: { status: 'ACTIVE', endedAt: null },
    });
    await prisma.teacherAllocation.create({
      data: {
        schoolId: schoolAId,
        academicYearId: yearAId,
        sectionId: sectionBId,
        subjectId: subject2Id,
        teacherUserId: teacherAId,
      },
    });
    // Student One also selects History inside 9A (NOT allocated to teacherA in 9A!)
    const enr1 = await prisma.enrolment.findFirstOrThrow({
      where: { schoolId: schoolAId, studentUserId: studentA1Id },
    });
    await prisma.studentSubjectSelection.create({
      data: { schoolId: schoolAId, enrolmentId: enr1.id, subjectId: subject2Id },
    });

    // Seed History data for Student One (must NEVER leak to teacherA when inspecting Student One)
    await prisma.topicProgress.create({
      data: {
        schoolId: schoolAId,
        studentUserId: studentA1Id,
        topicKey: t2Key,
        videoCompleted: true,
        notesViewed: true,
      },
    });
    const histExam = await prisma.examination.create({
      data: {
        schoolId: schoolAId,
        createdById: teacherAId,
        title: `History Exam ${runId}`,
        gradeLevel: 9,
        subjectName: subject2Name,
      },
    });
    await prisma.examSession.create({
      data: {
        schoolId: schoolAId,
        examinationId: histExam.id,
        studentUserId: studentA1Id,
        status: ExamSessionStatus.SUBMITTED,
        deadlineAt: new Date(Date.now() + 3600_000),
        submittedAt: new Date(),
        percentage: 55,
        isPassed: false,
        weakTopics: ['Secret History Weakness'],
      },
    });
    const histMat = await prisma.studyMaterial.create({
      data: {
        schoolId: schoolAId,
        createdById: teacherAId,
        subjectName: subject2Name,
        title: `History Reader ${runId}`,
        status: 'PUBLISHED',
      },
    });
    await prisma.materialReadingProgress.create({
      data: {
        schoolId: schoolAId,
        materialId: histMat.id,
        studentUserId: studentA1Id,
        completionPercent: 90,
        isCompleted: true,
      },
    });
    const unallocCourse = await prisma.course.create({
      data: {
        schoolId: schoolAId,
        code: `UNALLOC_${runId}`,
        name: 'Unallocated Course',
      },
    });
    await prisma.courseCompletionRecord.create({
      data: {
        schoolId: schoolAId,
        courseId: unallocCourse.id,
        studentUserId: studentA1Id,
        weightedPercent: 100,
        isCompleted: true,
      },
    });

    // Add EXCUSED attendance for Student One (1 PRESENT + 1 EXCUSED must remain 100.00%, not 50.00%)
    const attSession2 = await prisma.attendanceSession.create({
      data: {
        schoolId: schoolAId,
        sectionId: sectionAId,
        sessionDate: new Date(Date.now() - 1 * 86_400_000),
        takenById: teacherAId,
      },
    });
    await prisma.attendanceRecord.create({
      data: {
        schoolId: schoolAId,
        attendanceSessionId: attSession2.id,
        studentUserId: studentA1Id,
        status: AttendanceStatus.EXCUSED,
      },
    });
    // Old section attendance (sectionB) for Student One must not mix into sectionA
    const attSessionOld = await prisma.attendanceSession.create({
      data: {
        schoolId: schoolAId,
        sectionId: sectionBId,
        sessionDate: new Date(Date.now() - 3 * 86_400_000),
        takenById: teacherAId,
      },
    });
    await prisma.attendanceRecord.create({
      data: {
        schoolId: schoolAId,
        attendanceSessionId: attSessionOld.id,
        studentUserId: studentA1Id,
        status: AttendanceStatus.ABSENT,
      },
    });

    const teacherInspect = await request(app)
      .get(`/api/v1/analytics/performance?studentUserId=${studentA1Id}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(teacherInspect.status).toBe(200);
    const tBody = teacherInspect.body as {
      kpis: { attendanceRatePercent: string };
      attendanceBreakdown: { excused: number; absent: number };
      examSummary: { totalSubmittedSessions: number; weakTopics: Array<{ topic: string }> };
      learningProgress: {
        materialsTracked: number;
        coursesTracked: number;
        topicsAccessed: number;
      };
    };

    expect(tBody.examSummary.totalSubmittedSessions).toBe(0);
    expect(tBody.examSummary.weakTopics).toEqual([]);
    expect(tBody.learningProgress.materialsTracked).toBe(0);
    expect(tBody.learningProgress.coursesTracked).toBe(0);
    expect(tBody.learningProgress.topicsAccessed).toBe(1); // only Physics t1Key, not History t2Key
    expect(tBody.attendanceBreakdown.excused).toBe(1);
    expect(tBody.attendanceBreakdown.absent).toBe(0);
    expect(tBody.kpis.attendanceRatePercent).toBe('100.00');

    // Verify assessment.attemptPolicyOverride and TEACHER_SELECTED pending count
    const qOverride = await request(app)
      .post('/api/v1/assessment/questions')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        subjectId: subject1Id,
        topicKey: t1Key,
        questionType: QuestionType.NUMERIC,
        prompt: 'Override policy Q',
        correctAnswer: '5',
        maxMarks: '100',
      });
    const qvOvId = (qOverride.body as { version: { id: string } }).version.id;
    const ovAssess = await request(app)
      .post('/api/v1/assessment/assessments')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        syllabusVersionId: syl1Id,
        chapterId: ch1Id,
        subjectId: subject1Id,
        topicKey: t1Key,
        title: 'Teacher Selected Override Check',
        attemptPolicyOverride: AttemptPolicy.TEACHER_SELECTED,
        isRequiredForProgression: false,
        maxAttempts: 2,
      });
    const ovAId = (ovAssess.body as { assessment: { id: string } }).assessment.id;
    const ovItem = await request(app)
      .post(`/api/v1/assessment/assessments/${ovAId}/items`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ questionVersionId: qvOvId, sequenceOrder: 1, marks: '100' });
    const ovItemId = (ovItem.body as { item: { id: string } }).item.id;
    await request(app)
      .post(`/api/v1/assessment/assessments/${ovAId}/publish`)
      .set('Authorization', `Bearer ${coordAToken}`);
    const ovAtt = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${ovAId}/attempts`)
          .set('Authorization', `Bearer ${studentA1Token}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${ovAtt}/submit`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ idempotencyKey: `aipa-ov-${runId}`, responses: [{ assessmentItemId: ovItemId, answer: '5' }] });

    const ovCheck = await request(app)
      .get(`/api/v1/analytics/performance?studentUserId=${studentA1Id}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect((ovCheck.body as { kpis: { pendingTeacherSelectionCount: number } }).kpis.pendingTeacherSelectionCount).toBe(1);

    // Non-existent schoolId for SUPER_ADMIN must return 404
    const missingSchool = await request(app)
      .get('/api/v1/analytics/performance?schoolId=00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(missingSchool.status).toBe(404);
  });
});
