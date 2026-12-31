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

describe('Integration Req 7: Server-Side Exam Timer & Publish Marks Validation', () => {
  const tracker = createTracker();
  let ctx;
  let teacherToken;
  let studentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctx = await seedSchoolContext(prisma, tracker, 'req7');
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

  it('rejects publishing when question marks sum is under or over totalMarks, and publishes when exact (including decimals)', async () => {
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        subjectId: ctx.subject.id,
        sectionId: ctx.sectionA.id,
        title: 'Publish Validation Quiz',
        type: 'unit_test',
        durationMinutes: 30,
        totalMarks: 100,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    // 1. Empty -> 400
    const emptyPub = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/publish`)
      .set('Authorization', `Bearer ${teacherToken}`);
    assert.equal(emptyPub.status, 400);

    // 2. Under totalMarks (70.01 vs 100) -> 400
    const q1 = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        questionType: 'mcq',
        prompt: 'Q1',
        options: ['A', 'B'],
        correctAnswer: 'A',
        marks: 70.01,
        orderIndex: 1,
      });
    assert.equal(q1.status, 201);

    const underPub = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/publish`)
      .set('Authorization', `Bearer ${teacherToken}`);
    assert.equal(underPub.status, 400);
    assert.match(underPub.body.error, /70\.01.*100/);

    let dbAssessment = await prisma.assessment.findUnique({ where: { id: assessmentId } });
    assert.equal(dbAssessment.isPublished, false);

    // 3. Over totalMarks (70.01 + 40 = 110.01 vs 100) -> 400
    const q2 = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        questionType: 'mcq',
        prompt: 'Q2',
        options: ['A', 'B'],
        correctAnswer: 'B',
        marks: 40,
        orderIndex: 2,
      });
    assert.equal(q2.status, 201);

    const overPub = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/publish`)
      .set('Authorization', `Bearer ${teacherToken}`);
    assert.equal(overPub.status, 400);
    assert.match(overPub.body.error, /110\.01.*100/);

    // 4. Exact decimal match (70.01 + 29.99 = 100) -> 200
    const patchQ2 = await request(app)
      .patch(`/api/v1/assessments/${assessmentId}/questions/${q2.body.data.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ marks: 29.99 });
    assert.equal(patchQ2.status, 200);

    const okPub = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/publish`)
      .set('Authorization', `Bearer ${teacherToken}`);
    assert.equal(okPub.status, 200);
    assert.equal(okPub.body.data.isPublished, true);

    dbAssessment = await prisma.assessment.findUnique({ where: { id: assessmentId } });
    assert.equal(dbAssessment.isPublished, true);
  });

  it('allows normal submission before expiry, blocks submission after expiry, and blocks duplicate/concurrent submission', async () => {
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        subjectId: ctx.subject.id,
        sectionId: ctx.sectionA.id,
        title: 'Timed Quiz',
        type: 'practice',
        durationMinutes: 10,
        totalMarks: 10,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    const qRes = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        questionType: 'mcq',
        prompt: 'What is 5 + 5?',
        options: ['9', '10', '11'],
        correctAnswer: '10',
        marks: 10,
        orderIndex: 1,
      });
    assert.equal(qRes.status, 201);

    const pubRes = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/publish`)
      .set('Authorization', `Bearer ${teacherToken}`);
    assert.equal(pubRes.status, 200);

    // 1. Normal submission within permitted time
    const start1 = await request(app)
      .post('/api/v1/attempts')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ assessmentId });
    assert.equal(start1.status, 201);
    assert.ok(start1.body.data.expiresAt);
    assert.ok(start1.body.data.remainingSeconds > 0 && start1.body.data.remainingSeconds <= 600);

    const [subA, subB] = await Promise.all([
      request(app)
        .post(`/api/v1/attempts/${start1.body.data.id}/submit`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ responses: [{ questionId: qRes.body.data.id, answer: '10' }] }),
      request(app)
        .post(`/api/v1/attempts/${start1.body.data.id}/submit`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ responses: [{ questionId: qRes.body.data.id, answer: '10' }] }),
    ]);
    assert.deepEqual([subA.status, subB.status].sort((a, b) => a - b), [200, 400]);

    const gradedAttempt = subA.status === 200 ? subA.body.data : subB.body.data;
    assert.equal(gradedAttempt.status, 'graded');
    assert.equal(gradedAttempt.totalScore, 10);
    assert.equal(gradedAttempt.percentage, 100);
    assert.equal(gradedAttempt.isPassed, true);

    // Duplicate sequential submission rejected safely
    const dupRes = await request(app)
      .post(`/api/v1/attempts/${start1.body.data.id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responses: [{ questionId: qRes.body.data.id, answer: '10' }] });
    assert.equal(dupRes.status, 400);

    // 2. Expired attempt submission rejected (server-side clock)
    const start2 = await request(app)
      .post('/api/v1/attempts')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ assessmentId });
    assert.equal(start2.status, 201);
    const expiredAttemptId = start2.body.data.id;

    // Backdate startedAt strictly in lms_test by 11 minutes (> 10 minute durationMinutes)
    const backdated = new Date(Date.now() - 11 * 60 * 1000);
    await prisma.assessmentAttempt.update({
      where: { id: expiredAttemptId },
      data: { startedAt: backdated },
    });

    const getExpired = await request(app)
      .get(`/api/v1/attempts/${expiredAttemptId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(getExpired.status, 200);
    assert.equal(getExpired.body.data.isExpired, true);
    assert.equal(getExpired.body.data.remainingSeconds, 0);

    const lateSubmit = await request(app)
      .post(`/api/v1/attempts/${expiredAttemptId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ responses: [{ questionId: qRes.body.data.id, answer: '10' }] });
    assert.equal(lateSubmit.status, 403);
    assert.match(lateSubmit.body.error, /expired/i);

    // Confirm late answers were NOT saved and status remains in_progress
    const dbExpired = await prisma.assessmentAttempt.findUnique({
      where: { id: expiredAttemptId },
      include: { responses: true },
    });
    assert.equal(dbExpired.status, 'in_progress');
    assert.equal(dbExpired.submittedAt, null);
    assert.equal(dbExpired.responses.length, 0);

    // Audit log recorded
    const expiredAudit = await prisma.auditLog.findFirst({
      where: {
        schoolId: ctx.school.id,
        userId: ctx.users.student.id,
        action: 'ASSESSMENT_ATTEMPT_EXPIRED',
        entityId: expiredAttemptId,
      },
    });
    assert.ok(expiredAudit);
  });
});
