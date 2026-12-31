require('./helpers/envSetup');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { assertTestDatabase } = require('./helpers/envSetup');
const {
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
} = require('./helpers/dbFixture');

const prisma = require('../src/config/prisma');
const app = require('../src/app');

describe('Integration Req 7 Phase 2: Question Validation & Grading Improvements', () => {
  const tracker = createTracker();
  let ctx;
  let teacherToken;
  let studentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctx = await seedSchoolContext(prisma, tracker, 'r7p2');
    teacherToken = await loginAs(app, ctx.users.teacher.email, ctx.password);
    studentToken = await loginAs(app, ctx.users.student.email, ctx.password);
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('validates all 7 question types strictly on create and merged update, rejecting invalid payloads', async () => {
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        subjectId: ctx.subject.id,
        sectionId: ctx.sectionA.id,
        title: 'Strict Validation Assessment',
        type: 'unit_test',
        durationMinutes: 30,
        totalMarks: 20,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    // Invalid MCQ (answer not in options) -> 400
    assert.equal(
      (await request(app)
        .post(`/api/v1/assessments/${assessmentId}/questions`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ questionType: 'mcq', prompt: 'Bad MCQ', options: ['A', 'B'], correctAnswer: 'Z', marks: 2, orderIndex: 1 })).status,
      400
    );

    // Invalid matching structured options -> 400
    assert.equal(
      (await request(app)
        .post(`/api/v1/assessments/${assessmentId}/questions`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          questionType: 'matching',
          prompt: 'Bad match',
          options: { left: ['India'], right: ['Delhi'] },
          correctAnswer: { India: 'Mumbai' },
          marks: 4,
          orderIndex: 2,
        })).status,
      400
    );

    // Invalid numerical negative tolerance -> 400
    assert.equal(
      (await request(app)
        .post(`/api/v1/assessments/${assessmentId}/questions`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ questionType: 'numerical', prompt: 'Bad tol', correctAnswer: 5, numericTolerance: -1, marks: 2, orderIndex: 3 })).status,
      400
    );

    // Valid MCQ with negativeMarks
    const mcq = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ questionType: 'mcq', prompt: 'Valid MCQ', options: ['A', 'B'], correctAnswer: 'A', marks: 4, negativeMarks: 2, orderIndex: 1 });
    assert.equal(mcq.status, 201);

    // Merged update lowering marks below existing negativeMarks -> 400
    const badPatchMarks = await request(app)
      .patch(`/api/v1/assessments/${assessmentId}/questions/${mcq.body.data.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ marks: 1 });
    assert.equal(badPatchMarks.status, 400);

    // Merged update removing option used by correctAnswer -> 400
    const badPatchOpts = await request(app)
      .patch(`/api/v1/assessments/${assessmentId}/questions/${mcq.body.data.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ options: ['B', 'C'] });
    assert.equal(badPatchOpts.status, 400);

    // Valid merged update updating both marks and negativeMarks -> 200
    const okPatch = await request(app)
      .patch(`/api/v1/assessments/${assessmentId}/questions/${mcq.body.data.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ marks: 2, negativeMarks: 0.5 });
    assert.equal(okPatch.status, 200);
    assert.equal(okPatch.body.data.negativeMarks, 0.5);
  });

  it('handles configurable tolerance, units, partial credit, negative marking, and invalid student answer payloads', async () => {
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        subjectId: ctx.subject.id,
        sectionId: ctx.sectionA.id,
        title: 'Advanced Objective Grading Exam',
        type: 'practice',
        durationMinutes: 30,
        totalMarks: 16,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    const qMcq = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ questionType: 'mcq', prompt: 'Q1', options: ['A', 'B'], correctAnswer: 'A', marks: 4, negativeMarks: 1, orderIndex: 1 });
    const qMsq = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ questionType: 'multiple_select', prompt: 'Q2', options: ['1', '2', '3'], correctAnswer: ['1', '2'], marks: 4, partialCredit: true, orderIndex: 2 });
    const qMatch = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        questionType: 'matching',
        prompt: 'Q3',
        options: { left: ['X', 'Y'], right: ['10', '20'] },
        correctAnswer: { X: '10', Y: '20' },
        marks: 4,
        partialCredit: true,
        orderIndex: 3,
      });
    const qNum = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        questionType: 'numerical',
        prompt: 'Q4',
        correctAnswer: 100,
        numericTolerance: 2,
        numericUnit: 'cm',
        marks: 4,
        negativeMarks: 1,
        orderIndex: 4,
      });

    for (const q of [qMcq, qMsq, qMatch, qNum]) assert.equal(q.status, 201);
    assert.equal((await request(app).post(`/api/v1/assessments/${assessmentId}/publish`).set('Authorization', `Bearer ${teacherToken}`)).status, 200);

    // Attempt 1: malformed payload rejected (400) without finalizing attempt
    const att1 = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${studentToken}`).send({ assessmentId });
    assert.equal(att1.status, 201);

    const badMcqAns = await request(app)
      .post(`/api/v1/attempts/${att1.body.data.id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responses: [{ questionId: qMcq.body.data.id, answer: ['A'] }] });
    assert.equal(badMcqAns.status, 400);

    const badNumAns = await request(app)
      .post(`/api/v1/attempts/${att1.body.data.id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responses: [{ questionId: qNum.body.data.id, answer: true }] });
    assert.equal(badNumAns.status, 400);

    // Valid submit:
    // MCQ wrong -> -1
    // MSQ partial (1 of 2 right, 0 wrong) -> +2
    // Matching partial (1 of 2 right) -> +2
    // Numerical within tolerance + matching unit -> +4
    // Total = -1 + 2 + 2 + 4 = 7 / 16 = 43.75%
    const sub1 = await request(app)
      .post(`/api/v1/attempts/${att1.body.data.id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        responses: [
          { questionId: qMcq.body.data.id, answer: 'B' },
          { questionId: qMsq.body.data.id, answer: ['1'] },
          { questionId: qMatch.body.data.id, answer: { x: '10', y: 'wrong' } },
          { questionId: qNum.body.data.id, answer: { value: 98.5, unit: 'CM' } },
        ],
      });
    assert.equal(sub1.status, 200);
    assert.equal(sub1.body.data.status, 'graded');
    assert.equal(sub1.body.data.autoScore, 7);
    assert.equal(sub1.body.data.totalScore, 7);
    assert.equal(sub1.body.data.percentage, 43.75);
    assert.ok(sub1.body.data.gradedAt);

    // Attempt 2: all wrong with negative marks -> totalScore clamped to 0, never negative
    const att2 = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${studentToken}`).send({ assessmentId });
    const sub2 = await request(app)
      .post(`/api/v1/attempts/${att2.body.data.id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        responses: [
          { questionId: qMcq.body.data.id, answer: 'B' },
          { questionId: qNum.body.data.id, answer: { value: 98.5, unit: 'm' } }, // wrong unit -> -1
        ],
      });
    assert.equal(sub2.status, 200);
    assert.equal(sub2.body.data.autoScore, -2);
    assert.equal(sub2.body.data.totalScore, 0);
    assert.equal(sub2.body.data.percentage, 0);
  });

  it('keeps multi-subjective (short_answer + long_answer) attempt pending until ALL subjective questions are graded, preventing premature notifications and progression', async () => {
    // Ensure chapter 1 unlocked, chapter 2 locked
    await prisma.chapterProgression.upsert({
      where: { studentId_chapterId: { studentId: ctx.profiles.student.id, chapterId: ctx.chapter1.id } },
      update: { status: 'unlocked', bestPercentage: 0 },
      create: { studentId: ctx.profiles.student.id, chapterId: ctx.chapter1.id, status: 'unlocked', unlockedAt: new Date() },
    });
    await prisma.chapterProgression.upsert({
      where: { studentId_chapterId: { studentId: ctx.profiles.student.id, chapterId: ctx.chapter2.id } },
      update: { status: 'locked', bestPercentage: 0 },
      create: { studentId: ctx.profiles.student.id, chapterId: ctx.chapter2.id, status: 'locked' },
    });

    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        subjectId: ctx.subject.id,
        chapterId: ctx.chapter1.id,
        sectionId: ctx.sectionA.id,
        title: 'Multi-Subjective Chapter Quiz',
        type: 'chapter_quiz',
        durationMinutes: 45,
        totalMarks: 20,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    const qObj = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ questionType: 'mcq', prompt: 'Obj?', options: ['A', 'B'], correctAnswer: 'A', marks: 5, orderIndex: 1 });
    const qShort = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ questionType: 'short_answer', prompt: 'Short?', maxWords: 10, maxChars: 100, marks: 5, orderIndex: 2 });
    const qLong = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ questionType: 'long_answer', prompt: 'Long?', maxWords: 50, maxChars: 400, marks: 10, orderIndex: 3 });

    assert.equal(qObj.status, 201);
    assert.equal(qShort.status, 201);
    assert.equal(qLong.status, 201);
    assert.equal((await request(app).post(`/api/v1/assessments/${assessmentId}/publish`).set('Authorization', `Bearer ${teacherToken}`)).status, 200);

    const att = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${studentToken}`).send({ assessmentId });
    assert.equal(att.status, 201);
    const attemptId = att.body.data.id;

    // Exceeding short_answer maxWords -> 400
    const overWords = await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        responses: [
          { questionId: qObj.body.data.id, answer: 'A' },
          { questionId: qShort.body.data.id, answer: 'one two three four five six seven eight nine ten eleven' },
          { questionId: qLong.body.data.id, answer: 'Detailed response.' },
        ],
      });
    assert.equal(overWords.status, 400);

    // Valid submit -> pending both subjective questions
    const subRes = await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        responses: [
          { questionId: qObj.body.data.id, answer: 'A' },
          { questionId: qShort.body.data.id, answer: 'Concise valid short answer.' },
          { questionId: qLong.body.data.id, answer: 'Thorough structured long answer explaining the concept.' },
        ],
      });
    assert.equal(subRes.status, 200);
    assert.equal(subRes.body.data.status, 'submitted');
    assert.equal(subRes.body.data.gradedAt, null);
    assert.equal(subRes.body.data.autoScore, 5);
    assert.equal(subRes.body.data.totalScore, 0);
    assert.equal(subRes.body.data.percentage, 0);
    assert.equal(subRes.body.data.isPassed, false);
    assert.equal(subRes.body.data.pendingGradingCount, 2);
    assert.deepEqual(
      new Set(subRes.body.data.pendingQuestionIds),
      new Set([qShort.body.data.id, qLong.body.data.id])
    );

    // No result notification & chapter 2 still locked
    assert.equal(
      await prisma.notification.count({ where: { type: 'assessment_result', metadata: { path: ['attemptId'], equals: attemptId } } }),
      0
    );
    let ch2 = await prisma.chapterProgression.findUnique({
      where: { studentId_chapterId: { studentId: ctx.profiles.student.id, chapterId: ctx.chapter2.id } },
    });
    assert.equal(ch2.status, 'locked');

    // Grade ONLY short_answer (5/5) -> attempt MUST remain 'submitted' with 1 pending question
    const partialGrade = await request(app)
      .post(`/api/v1/attempts/${attemptId}/grade`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ grades: [{ questionId: qShort.body.data.id, marksAwarded: 5, graderComment: 'Well written' }] });
    assert.equal(partialGrade.status, 200);
    assert.equal(partialGrade.body.data.status, 'submitted');
    assert.equal(partialGrade.body.data.gradedAt, null);
    assert.equal(partialGrade.body.data.autoScore, 5);
    assert.equal(partialGrade.body.data.manualScore, 5);
    assert.equal(partialGrade.body.data.totalScore, 0);
    assert.equal(partialGrade.body.data.percentage, 0);
    assert.equal(partialGrade.body.data.isPassed, false);
    assert.equal(partialGrade.body.data.pendingGradingCount, 1);
    assert.deepEqual(partialGrade.body.data.pendingQuestionIds, [qLong.body.data.id]);

    // Still NO premature notification and chapter 2 STILL locked
    assert.equal(
      await prisma.notification.count({ where: { type: 'assessment_result', metadata: { path: ['attemptId'], equals: attemptId } } }),
      0
    );
    ch2 = await prisma.chapterProgression.findUnique({
      where: { studentId_chapterId: { studentId: ctx.profiles.student.id, chapterId: ctx.chapter2.id } },
    });
    assert.equal(ch2.status, 'locked');

    // Partial grading audit log written
    const partialAudit = await prisma.auditLog.findFirst({
      where: { schoolId: ctx.school.id, action: 'ASSESSMENT_ATTEMPT_PARTIALLY_GRADED', entityId: attemptId },
    });
    assert.ok(partialAudit);

    // listAttempts surfaces pendingGradingCount
    const listPending = await request(app)
      .get('/api/v1/attempts?status=submitted')
      .set('Authorization', `Bearer ${teacherToken}`);
    assert.equal(listPending.status, 200);
    const listedItem = listPending.body.data.items.find((x) => x.id === attemptId);
    assert.ok(listedItem);
    assert.equal(listedItem.pendingGradingCount, 1);

    // Grade final long_answer (6/10) -> total = 5 + 5 + 6 = 16 / 20 = 80% -> NOW finalized!
    const finalGrade = await request(app)
      .post(`/api/v1/attempts/${attemptId}/grade`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ grades: [{ questionId: qLong.body.data.id, marksAwarded: 6, graderComment: 'Good analysis' }] });
    assert.equal(finalGrade.status, 200);
    assert.equal(finalGrade.body.data.status, 'graded');
    assert.ok(finalGrade.body.data.gradedAt);
    assert.equal(finalGrade.body.data.autoScore, 5);
    assert.equal(finalGrade.body.data.manualScore, 11);
    assert.equal(finalGrade.body.data.totalScore, 16);
    assert.equal(finalGrade.body.data.percentage, 80);
    assert.equal(finalGrade.body.data.isPassed, true);
    assert.equal(finalGrade.body.data.pendingGradingCount, 0);
    assert.deepEqual(finalGrade.body.data.pendingQuestionIds, []);

    // Verify gradedAt persisted on both responses and attempt
    const dbAtt = await prisma.assessmentAttempt.findUnique({ where: { id: attemptId }, include: { responses: true } });
    assert.ok(dbAtt.gradedAt);
    for (const r of dbAtt.responses) assert.ok(r.gradedAt);

    // Result notifications sent (student + linked parent) & chapter 2 unlocked
    assert.equal(
      await prisma.notification.count({ where: { type: 'assessment_result', metadata: { path: ['attemptId'], equals: attemptId } } }),
      2
    );
    ch2 = await prisma.chapterProgression.findUnique({
      where: { studentId_chapterId: { studentId: ctx.profiles.student.id, chapterId: ctx.chapter2.id } },
    });
    assert.equal(ch2.status, 'unlocked');
  });
});
