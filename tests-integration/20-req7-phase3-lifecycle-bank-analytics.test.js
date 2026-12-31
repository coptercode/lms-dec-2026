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

describe('Integration Req 7 Phase 3: Lifecycle, Question Bank, Autosave, Results Control & Analytics', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let teacher2User;
  let teacher2Profile;
  let teacher2Token;
  let subject2;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'r7p3A');
    ctxB = await seedSchoolContext(prisma, tracker, 'r7p3B', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    teacher2User = await prisma.user.create({
      data: {
        email: `t2_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Teacher Two',
        role: 'teacher',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    teacher2Profile = await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxA.school.id,
        employeeCode: `EMP2_${ctxA.runId.slice(-10)}`,
      },
    });
    subject2 = await prisma.subject.create({
      data: {
        gradeLevelId: ctxA.grade10.id,
        schoolId: ctxA.school.id,
        name: 'Biology',
        code: `BIO_${ctxA.runId.slice(-8).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(subject2.id);
    await prisma.teacherSubjectAssignment.create({
      data: {
        teacherId: teacher2Profile.id,
        sectionId: ctxA.sectionB.id,
        subjectId: subject2.id,
        academicYearId: ctxA.academicYear.id,
      },
    });

    tokensA = {
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      student2: await loginAs(app, ctxA.users.student2.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    teacher2Token = await loginAs(app, teacher2User.email, ctxA.password);
    tokensB = {
      teacher: await loginAs(app, ctxB.users.teacher.email, ctxB.password),
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. supports reusable question bank CRUD, filtering, authorization, archive/restore, from-bank reuse, and unique orderIndex', async () => {
    const itemRes = await request(app)
      .post('/api/v1/question-bank')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        chapterId: ctxA.chapter1.id,
        topicId: ctxA.topic1.id,
        questionType: 'mcq',
        prompt: 'Which number is prime?',
        options: ['4', '7', '9'],
        correctAnswer: '7',
        marks: 5,
        difficulty: 'easy',
        tags: ['primes', 'arithmetic'],
        explanation: '7 has only two positive divisors.',
      });
    assert.equal(itemRes.status, 201);
    const bankItemId = itemRes.body.data.id;

    // Unassigned teacher & student cannot access; cross-school gets 404
    assert.equal((await request(app).get(`/api/v1/question-bank/${bankItemId}`).set('Authorization', `Bearer ${teacher2Token}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/question-bank/${bankItemId}`).set('Authorization', `Bearer ${tokensA.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/question-bank/${bankItemId}`).set('Authorization', `Bearer ${tokensB.teacher}`)).status, 404);

    // Filter by difficulty, tag, and search
    const filtered = await request(app)
      .get('/api/v1/question-bank?difficulty=easy&tag=primes&search=prime')
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(filtered.status, 200);
    assert.ok(filtered.body.data.items.some((x) => x.id === bankItemId));

    // Create draft assessment and add question from bank
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Bank Reuse Quiz',
        type: 'practice',
        durationMinutes: 20,
        totalMarks: 10,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    const fromBank = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions/from-bank`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionBankItemId: bankItemId, orderIndex: 1, marks: 10 });
    assert.equal(fromBank.status, 201);
    assert.equal(fromBank.body.data.questionBankItemId, bankItemId);
    assert.equal(fromBank.body.data.marks, 10);

    // Duplicate orderIndex rejected -> 409
    const dupOrder = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Dup?', options: ['A', 'B'], correctAnswer: 'A', marks: 5, orderIndex: 1 });
    assert.equal(dupOrder.status, 409);

    // Archive & restore
    assert.equal((await request(app).post(`/api/v1/question-bank/${bankItemId}/archive`).set('Authorization', `Bearer ${tokensA.teacher}`)).body.data.isArchived, true);
    assert.equal(
      (await request(app).post(`/api/v1/assessments/${assessmentId}/questions/from-bank`).set('Authorization', `Bearer ${tokensA.teacher}`).send({ questionBankItemId: bankItemId, orderIndex: 2 })).status,
      404
    );
    assert.equal((await request(app).post(`/api/v1/question-bank/${bankItemId}/restore`).set('Authorization', `Bearer ${tokensA.teacher}`)).body.data.isArchived, false);

    // Deleting bank item preserves copied question on assessment (questionBankItemId -> null)
    assert.equal((await request(app).delete(`/api/v1/question-bank/${bankItemId}`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);
    const keptQ = await prisma.question.findUnique({ where: { id: fromBank.body.data.id } });
    assert.ok(keptQ);
    assert.equal(keptQ.questionBankItemId, null);

    // Unpublish & delete unused assessment
    assert.equal((await request(app).post(`/api/v1/assessments/${assessmentId}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);
    assert.equal((await request(app).post(`/api/v1/assessments/${assessmentId}/unpublish`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);
    assert.equal((await request(app).delete(`/api/v1/assessments/${assessmentId}`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);
  });

  it('2. enforces scheduledAt, endsAt, maxAttempts (including concurrency), and blocks unpublish/delete when attempts exist', async () => {
    // Future exam -> cannot start yet (403)
    const futureA = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Future Exam',
        type: 'unit_test',
        durationMinutes: 20,
        totalMarks: 10,
        scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      });
    assert.equal(futureA.status, 201);
    await request(app)
      .post(`/api/v1/assessments/${futureA.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${futureA.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(
      (await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: futureA.body.data.id })).status,
      403
    );

    // Closed exam -> cannot start (403)
    const closedA = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Closed Exam',
        type: 'unit_test',
        durationMinutes: 20,
        totalMarks: 10,
        scheduledAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        endsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      });
    await request(app)
      .post(`/api/v1/assessments/${closedA.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${closedA.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(
      (await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: closedA.body.data.id })).status,
      403
    );

    // maxAttempts = 1 enforced even under concurrent starts
    const limitedA = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Single Attempt Exam',
        type: 'unit_test',
        durationMinutes: 20,
        totalMarks: 10,
        maxAttempts: 1,
      });
    await request(app)
      .post(`/api/v1/assessments/${limitedA.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${limitedA.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);

    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: limitedA.body.data.id }),
      request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: limitedA.body.data.id }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort((a, b) => a - b), [201, 403]);
    const createdAttempt = r1.status === 201 ? r1.body.data : r2.body.data;
    assert.equal(createdAttempt.attemptNumber, 1);

    // Cannot unpublish or delete once attempt exists -> 409
    assert.equal((await request(app).post(`/api/v1/assessments/${limitedA.body.data.id}/unpublish`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 409);
    assert.equal((await request(app).delete(`/api/v1/assessments/${limitedA.body.data.id}`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 409);
  });

  it('3. supports draft autosave, resume after disconnect, and auto-submit of expired attempts', async () => {
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Autosave Exam',
        type: 'practice',
        durationMinutes: 10,
        totalMarks: 10,
      });
    const assessmentId = aRes.body.data.id;
    const q1 = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: '5+5=?', options: ['9', '10', '11'], correctAnswer: '10', marks: 10, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${assessmentId}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);

    const att = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId });
    assert.equal(att.status, 201);
    const attemptId = att.body.data.id;

    // Autosave draft answer
    const saveRes = await request(app)
      .post(`/api/v1/attempts/${attemptId}/autosave`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ responses: [{ questionId: q1.body.data.id, answer: '10' }] });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.body.data.savedCount, 1);
    assert.ok(saveRes.body.data.lastSavedAt);

    // Resume via GET returns saved draft response without correctAnswer
    const resumed = await request(app).get(`/api/v1/attempts/${attemptId}`).set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(resumed.status, 200);
    assert.ok(resumed.body.data.lastSavedAt);
    assert.equal(resumed.body.data.responses[0].answer, '10');
    assert.equal(resumed.body.data.responses[0].question.correctAnswer, undefined);

    // Cannot auto-submit before expiry -> 400
    assert.equal(
      (await request(app).post(`/api/v1/attempts/${attemptId}/auto-submit`).set('Authorization', `Bearer ${tokensA.student}`)).status,
      400
    );

    // Backdate startedAt in lms_test so attempt expires
    await prisma.assessmentAttempt.update({
      where: { id: attemptId },
      data: { startedAt: new Date(Date.now() - 12 * 60 * 1000) },
    });

    // Autosave after expiry rejected -> 403
    assert.equal(
      (await request(app).post(`/api/v1/attempts/${attemptId}/autosave`).set('Authorization', `Bearer ${tokensA.student}`).send({ responses: [{ questionId: q1.body.data.id, answer: '9' }] })).status,
      403
    );

    // Auto-submit finalizes using saved draft answer ('10' -> 10/10 = 100%)
    const autoSub = await request(app)
      .post(`/api/v1/attempts/${attemptId}/auto-submit`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(autoSub.status, 200);
    assert.equal(autoSub.body.data.status, 'graded');
    assert.equal(autoSub.body.data.isAutoSubmitted, true);
    assert.equal(autoSub.body.data.totalScore, 10);
    assert.equal(autoSub.body.data.percentage, 100);

    const audit = await prisma.auditLog.findFirst({
      where: { schoolId: ctxA.school.id, action: 'ASSESSMENT_ATTEMPT_AUTO_SUBMITTED', entityId: attemptId },
    });
    assert.ok(audit);
  });

  it('4. hides unpublished results, keeps chapter progression strictly >70%, reveals explanation after release, and computes analytics + CSV export', async () => {
    // Reset chapter1 unlocked, chapter2 locked
    await prisma.chapterProgression.upsert({
      where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter1.id } },
      update: { status: 'unlocked', bestPercentage: 0 },
      create: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter1.id, status: 'unlocked', unlockedAt: new Date() },
    });
    await prisma.chapterProgression.upsert({
      where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter2.id } },
      update: { status: 'locked', bestPercentage: 0 },
      create: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter2.id, status: 'locked' },
    });

    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        chapterId: ctxA.chapter1.id,
        sectionId: null, // accessible to both Section A and Section B for sectionBreakdown
        title: 'Held Results Exam',
        type: 'chapter_quiz',
        durationMinutes: 30,
        totalMarks: 10,
        passPercentage: 50,
        shuffleQuestions: true,
        shuffleOptions: true,
        isResultPublished: false,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    const q1 = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        questionType: 'mcq',
        prompt: 'Q1',
        options: ['A', 'B', 'C'],
        correctAnswer: 'A',
        marks: 6,
        orderIndex: 1,
        explanation: 'Option A is correct because ...',
      });
    const q2 = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        questionType: 'mcq',
        prompt: 'Q2',
        options: ['X', 'Y'],
        correctAnswer: 'X',
        marks: 4,
        orderIndex: 2,
      });
    await request(app).post(`/api/v1/assessments/${assessmentId}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);

    // Student A scores 6/10 = 60% (>50% exam passPercentage, BUT <=70% chapter progression rule!)
    const attA = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId });
    const subA = await request(app)
      .post(`/api/v1/attempts/${attA.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        responses: [
          { questionId: q1.body.data.id, answer: 'A' },
          { questionId: q2.body.data.id, answer: 'Y' },
        ],
      });
    assert.equal(subA.status, 200);
    // Result is masked for student while isResultPublished=false
    assert.equal(subA.body.data.resultsPending, true);
    assert.equal(subA.body.data.totalScore, 0);
    assert.equal(subA.body.data.percentage, 0);
    assert.equal(subA.body.data.isPassed, false);

    // DB stores real score (6/10 = 60%, isPassed=true under custom 50% threshold)
    const dbAttA = await prisma.assessmentAttempt.findUnique({ where: { id: attA.body.data.id } });
    assert.equal(dbAttA.totalScore, 6);
    assert.equal(dbAttA.percentage, 60);
    assert.equal(dbAttA.isPassed, true);

    // Chapter 2 MUST remain locked (60% <= 70% strict rule!)
    const ch2 = await prisma.chapterProgression.findUnique({
      where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter2.id } },
    });
    assert.equal(ch2.status, 'locked');

    // No premature notification; dashboards hide unpublished result; explanation hidden
    assert.equal(
      await prisma.notification.count({ where: { type: 'assessment_result', metadata: { path: ['attemptId'], equals: attA.body.data.id } } }),
      0
    );
    const stuDashBefore = await request(app).get('/api/v1/analytics/student-dashboard').set('Authorization', `Bearer ${tokensA.student}`);
    assert.ok(!stuDashBefore.body.data.assessmentResults.history.some((h) => h.assessmentId === assessmentId));
    const parDashBefore = await request(app).get('/api/v1/analytics/parent-dashboard').set('Authorization', `Bearer ${tokensA.parent}`);
    assert.ok(!parDashBefore.body.data.children[0].assessmentResults.history.some((h) => h.assessmentId === assessmentId));

    const stuAttBefore = await request(app).get(`/api/v1/attempts/${attA.body.data.id}`).set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuAttBefore.body.data.resultsPending, true);
    assert.equal(stuAttBefore.body.data.responses[0].question.explanation, undefined);

    // Teacher still sees real scores & correctAnswer
    const teacherAtt = await request(app).get(`/api/v1/attempts/${attA.body.data.id}`).set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(teacherAtt.body.data.totalScore, 6);

    // Student B (Section B) scores 10/10 = 100%
    const attB = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student2}`).send({ assessmentId });
    await request(app)
      .post(`/api/v1/attempts/${attB.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student2}`)
      .send({
        responses: [
          { questionId: q1.body.data.id, answer: 'A' },
          { questionId: q2.body.data.id, answer: 'X' },
        ],
      });

    // Publish results -> student & parent now see scores + explanation (still NO correctAnswer), notifications sent
    const relRes = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/publish-results`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(relRes.status, 200);
    assert.equal(relRes.body.data.isResultPublished, true);
    assert.ok(relRes.body.data.resultsReleasedAt);

    const stuAttAfter = await request(app).get(`/api/v1/attempts/${attA.body.data.id}`).set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuAttAfter.body.data.totalScore, 6);
    assert.equal(stuAttAfter.body.data.percentage, 60);
    const r1 = stuAttAfter.body.data.responses.find((r) => r.questionId === q1.body.data.id);
    assert.equal(r1.question.explanation, 'Option A is correct because ...');
    assert.equal(r1.question.correctAnswer, undefined);

    assert.equal(
      await prisma.notification.count({ where: { type: 'assessment_result', metadata: { path: ['attemptId'], equals: attA.body.data.id } } }),
      2
    );

    // Per-assessment analytics (Teacher 1 allowed; Teacher 2 -> 403; Student -> 403; Cross-school -> 404)
    assert.equal((await request(app).get(`/api/v1/assessments/${assessmentId}/analytics`).set('Authorization', `Bearer ${teacher2Token}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/assessments/${assessmentId}/analytics`).set('Authorization', `Bearer ${tokensA.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/assessments/${assessmentId}/analytics`).set('Authorization', `Bearer ${tokensB.teacher}`)).status, 404);

    const analyticsRes = await request(app)
      .get(`/api/v1/assessments/${assessmentId}/analytics`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(analyticsRes.status, 200);
    const a = analyticsRes.body.data;
    assert.equal(a.summary.gradedCount, 2);
    assert.equal(a.summary.passCount, 2);
    assert.equal(a.summary.passRatePercentage, 100);
    assert.equal(a.summary.averagePercentage, 80);
    assert.equal(a.summary.minPercentage, 60);
    assert.equal(a.summary.maxPercentage, 100);
    assert.equal(a.summary.medianPercentage, 80);
    assert.equal(a.sectionBreakdown.length, 2);
    const item1 = a.itemAnalysis.find((i) => i.questionId === q1.body.data.id);
    assert.equal(item1.accuracyPercentage, 100);
    assert.equal(item1.distractorCounts.A, 2);

    // CSV export
    const csvRes = await request(app)
      .get(`/api/v1/assessments/${assessmentId}/analytics/export?format=csv`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers['content-type'], /text\/csv/);
    assert.equal(csvRes.headers['x-content-type-options'], 'nosniff');
    assert.match(csvRes.text, /AttemptNumber,StudentName,AdmissionNo/);
    assert.match(csvRes.text, /60/);
    assert.match(csvRes.text, /100/);
  });
});
