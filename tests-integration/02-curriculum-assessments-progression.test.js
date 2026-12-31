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

describe('Integration D/E/F: Curriculum, Assessments, Auto-Grading, and Chapter Progression', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let superAdminToken;
  let globalSubject;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'currA');
    ctxB = await seedSchoolContext(prisma, tracker, 'currB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    tokensA = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    tokensB = {
      teacher: await loginAs(app, ctxB.users.teacher.email, ctxB.password),
      student: await loginAs(app, ctxB.users.student.email, ctxB.password),
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  describe('D. Curriculum & Exam Patterns', () => {
    it('supports boards, grades, global/school subjects, chapters, topics, and persists them in PostgreSQL', async () => {
      const boardRes = await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: `Custom Board ${ctxA.runId}`, code: `CB_${ctxA.runId.slice(-10).toUpperCase()}` });
      assert.equal(boardRes.status, 201);
      const customBoardId = boardRes.body.data.id;
      tracker.boardIds.add(customBoardId);

      const gradeRes = await request(app)
        .post(`/api/v1/boards/${customBoardId}/grades`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ gradeNumber: 11, name: 'Class 11' });
      assert.equal(gradeRes.status, 201);

      const listGrades = await request(app)
        .get(`/api/v1/boards/${customBoardId}/grades`)
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(listGrades.status, 200);
      assert.equal(listGrades.body.data.length, 1);

      // Super admin creates a global subject
      const globalRes = await request(app)
        .post('/api/v1/curriculum/subjects')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          gradeLevelId: ctxA.grade10.id,
          isGlobal: true,
          name: `Global Physics ${ctxA.runId}`,
          code: `GPHY_${ctxA.runId.slice(-8).toUpperCase()}`,
        });
      assert.equal(globalRes.status, 201);
      assert.equal(globalRes.body.data.schoolId, null);
      globalSubject = globalRes.body.data;
      tracker.subjectIds.add(globalSubject.id);

      // Admin creates school-scoped subject, chapter, and topic for School A
      const subRes = await request(app)
        .post('/api/v1/curriculum/subjects')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          gradeLevelId: ctxA.grade10.id,
          name: `Chemistry ${ctxA.runId}`,
          code: `CHM_${ctxA.runId.slice(-8).toUpperCase()}`,
        });
      assert.equal(subRes.status, 201);
      assert.equal(subRes.body.data.schoolId, ctxA.school.id);
      tracker.subjectIds.add(subRes.body.data.id);

      const chRes = await request(app)
        .post('/api/v1/curriculum/chapters')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id, subjectId: subRes.body.data.id, title: 'Acids and Bases', orderIndex: 1 });
      assert.equal(chRes.status, 201);

      const topicRes = await request(app)
        .post('/api/v1/curriculum/topics')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id, chapterId: chRes.body.data.id, title: 'pH Scale', orderIndex: 1 });
      assert.equal(topicRes.status, 201);

      // Student in School A can read both school-scoped and global subjects
      const stuSubs = await request(app)
        .get(`/api/v1/curriculum/subjects?gradeLevelId=${ctxA.grade10.id}`)
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuSubs.status, 200);
      const ids = stuSubs.body.data.map((s) => s.id);
      assert.ok(ids.includes(subRes.body.data.id));
      assert.ok(ids.includes(globalSubject.id));
      assert.ok(!ids.includes(ctxB.subject.id));

      // Verify persistence directly in DB
      const dbTopic = await prisma.topic.findUnique({ where: { id: topicRes.body.data.id } });
      assert.equal(dbTopic.title, 'pH Scale');
    });

    it('enforces curriculum ownership and exam pattern access restrictions', async () => {
      // Teacher and student cannot create/update subjects
      for (const role of ['teacher', 'student', 'parent']) {
        const res = await request(app)
          .post('/api/v1/curriculum/subjects')
          .set('Authorization', `Bearer ${tokensA[role]}`)
          .send({ gradeLevelId: ctxA.grade10.id, name: 'Blocked Subject', code: 'BLK' });
        assert.equal(res.status, 403);
      }

      // School B student cannot read School A subject chapters; Faculty cannot mutate curriculum
      const listChaptersCross = await request(app)
        .get(`/api/v1/curriculum/subjects/${ctxA.subject.id}/chapters`)
        .set('Authorization', `Bearer ${tokensB.student}`);
      assert.equal(listChaptersCross.status, 404);

      const updateSubjectCross = await request(app)
        .patch(`/api/v1/curriculum/subjects/${ctxA.subject.id}`)
        .set('Authorization', `Bearer ${tokensB.teacher}`)
        .send({ name: 'Cross-School Hack' });
      assert.equal(updateSubjectCross.status, 403);

      const createChapterCross = await request(app)
        .post('/api/v1/curriculum/chapters')
        .set('Authorization', `Bearer ${tokensB.teacher}`)
        .send({ subjectId: ctxA.subject.id, title: 'Injected Chapter', orderIndex: 99 });
      assert.equal(createChapterCross.status, 403);

      // Faculty cannot modify global subject or create exam pattern on global subject
      const modGlobal = await request(app)
        .patch(`/api/v1/curriculum/subjects/${globalSubject.id}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ name: 'Modified Global' });
      assert.equal(modGlobal.status, 403);

      const globalPattern = await request(app)
        .post('/api/v1/exam-patterns')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          boardId: ctxA.board.id,
          gradeLevelId: ctxA.grade10.id,
          subjectId: globalSubject.id,
          name: 'Unauthorized Global Pattern',
          totalMarks: 80,
          durationMinutes: 180,
          sections: [{ name: 'A', questionType: 'mcq', count: 10, marksPerQuestion: 1 }],
        });
      assert.equal(globalPattern.status, 403);

      // Admin CAN create exam pattern for School A subject; School B faculty cannot modify it
      const ownPattern = await request(app)
        .post('/api/v1/exam-patterns')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          boardId: ctxA.board.id,
          gradeLevelId: ctxA.grade10.id,
          subjectId: ctxA.subject.id,
          name: 'Term 1 Blueprint',
          totalMarks: 100,
          durationMinutes: 180,
          sections: [
            { name: 'A', questionType: 'mcq', count: 20, marksPerQuestion: 1 },
            { name: 'B', questionType: 'long_answer', count: 16, marksPerQuestion: 5 },
          ],
        });
      assert.equal(ownPattern.status, 201);

      const crossPattern = await request(app)
        .patch(`/api/v1/exam-patterns/${ownPattern.body.data.id}`)
        .set('Authorization', `Bearer ${tokensB.teacher}`)
        .send({ name: 'Hijacked Pattern' });
      assert.equal(crossPattern.status, 403);
    });
  });

  describe('E. Assessments and Automatic Grading', () => {
    it('creates assessment with all question types, hides answer keys from students, auto-grades objectives, and grades subjective', async () => {
      const createRes = await request(app)
        .post('/api/v1/assessments')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          subjectId: ctxA.subject.id,
          chapterId: ctxA.chapter1.id,
          sectionId: ctxA.sectionA.id,
          title: 'Mixed Assessment',
          type: 'unit_test',
          durationMinutes: 45,
          totalMarks: 20,
        });
      assert.equal(createRes.status, 201);
      const assessmentId = createRes.body.data.id;

      // Cannot publish empty assessment
      const emptyPub = await request(app)
        .post(`/api/v1/assessments/${assessmentId}/publish`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(emptyPub.status, 400);

      // Unpublished assessment is hidden from student
      const hidden = await request(app)
        .get(`/api/v1/assessments/${assessmentId}`)
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(hidden.status, 404);

      const questionsToAdd = [
        { questionType: 'mcq', prompt: '2+2=?', options: ['3', '4', '5'], correctAnswer: '4', marks: 2, orderIndex: 1, explanation: 'Basic addition' },
        { questionType: 'multiple_select', prompt: 'Primes?', options: ['2', '3', '4'], correctAnswer: ['2', '3'], marks: 4, orderIndex: 2 },
        { questionType: 'fill_in_the_blank', prompt: 'Theorem by ___', correctAnswer: ['Euclid'], marks: 2, orderIndex: 3 },
        { questionType: 'matching', prompt: 'Match', correctAnswer: { A: '1', B: '2' }, marks: 4, orderIndex: 4 },
        { questionType: 'numerical', prompt: 'Pi approx', correctAnswer: 3.14, marks: 3, orderIndex: 5 },
        { questionType: 'short_answer', prompt: 'Explain prime factorization', marks: 5, orderIndex: 6 },
      ];

      const createdQs = [];
      for (const q of questionsToAdd) {
        const qRes = await request(app)
          .post(`/api/v1/assessments/${assessmentId}/questions`)
          .set('Authorization', `Bearer ${tokensA.teacher}`)
          .send(q);
        assert.equal(qRes.status, 201);
        createdQs.push(qRes.body.data);
      }

      const pubRes = await request(app)
        .post(`/api/v1/assessments/${assessmentId}/publish`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(pubRes.status, 200);
      assert.equal(pubRes.body.data.isPublished, true);

      // Student sees questions WITHOUT correctAnswer or explanation
      const stuView = await request(app)
        .get(`/api/v1/assessments/${assessmentId}`)
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuView.status, 200);
      for (const q of stuView.body.data.questions) {
        assert.equal(q.correctAnswer, undefined);
        assert.equal(q.explanation, undefined);
      }

      // School B student cannot view or start School A assessment
      const foreignView = await request(app)
        .get(`/api/v1/assessments/${assessmentId}`)
        .set('Authorization', `Bearer ${tokensB.student}`);
      assert.equal(foreignView.status, 404);

      const startRes = await request(app)
        .post('/api/v1/attempts')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ assessmentId });
      assert.equal(startRes.status, 201);
      const attemptId = startRes.body.data.id;

      // Teacher cannot grade before student submits
      const earlyGrade = await request(app)
        .post(`/api/v1/attempts/${attemptId}/grade`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ grades: [{ questionId: createdQs[5].id, marksAwarded: 4 }] });
      assert.equal(earlyGrade.status, 400);

      // Submit answers: 2 + 4 + 2 + 0 (wrong match) + 3 = 11 autoScore, subjective pending
      const submitRes = await request(app)
        .post(`/api/v1/attempts/${attemptId}/submit`)
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({
          responses: [
            { questionId: createdQs[0].id, answer: '4' },
            { questionId: createdQs[1].id, answer: ['3', '2'] },
            { questionId: createdQs[2].id, answer: '  euclid ' },
            { questionId: createdQs[3].id, answer: { A: '2', B: '1' } },
            { questionId: createdQs[4].id, answer: 3.14002 },
            { questionId: createdQs[5].id, answer: 'Every integer > 1 factors into primes uniquely.' },
          ],
        });
      assert.equal(submitRes.status, 200);
      assert.equal(submitRes.body.data.status, 'submitted');
      assert.equal(submitRes.body.data.autoScore, 11);

      // Duplicate submission rejected
      const dupSubmit = await request(app)
        .post(`/api/v1/attempts/${attemptId}/submit`)
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ responses: [] });
      assert.equal(dupSubmit.status, 400);

      // Exceeding max marks rejected
      const overGrade = await request(app)
        .post(`/api/v1/attempts/${attemptId}/grade`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ grades: [{ questionId: createdQs[5].id, marksAwarded: 10 }] });
      assert.equal(overGrade.status, 400);

      // Grade subjective question: 4/5 -> total = 15/20 = 75%
      const gradeRes = await request(app)
        .post(`/api/v1/attempts/${attemptId}/grade`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          grades: [{ questionId: createdQs[5].id, marksAwarded: 4, graderComment: 'Clear explanation' }],
        });
      assert.equal(gradeRes.status, 200);
      assert.equal(gradeRes.body.data.status, 'graded');
      assert.equal(gradeRes.body.data.autoScore, 11);
      assert.equal(gradeRes.body.data.manualScore, 4);
      assert.equal(gradeRes.body.data.totalScore, 15);
      assert.equal(gradeRes.body.data.percentage, 75);
      assert.equal(gradeRes.body.data.isPassed, true);

      // Verify persistence in PostgreSQL
      const dbAttempt = await prisma.assessmentAttempt.findUnique({
        where: { id: attemptId },
        include: { responses: true },
      });
      assert.equal(dbAttempt.status, 'graded');
      assert.equal(dbAttempt.totalScore, 15);
      assert.equal(dbAttempt.responses.length, 6);
      const subjResp = dbAttempt.responses.find((r) => r.questionId === createdQs[5].id);
      assert.equal(subjResp.marksAwarded, 4);
      assert.equal(subjResp.graderComment, 'Clear explanation');
      assert.equal(subjResp.gradedById, ctxA.users.teacher.id);
    });
  });

  describe('F. Chapter Progression (strict >70% boundary and teacher override)', () => {
    async function createPublishedChapterQuiz(chapterId, totalMarks, correctMarks) {
      const aRes = await request(app)
        .post('/api/v1/assessments')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          subjectId: ctxA.subject.id,
          chapterId,
          sectionId: ctxA.sectionA.id,
          title: `Quiz ${totalMarks}/${correctMarks}`,
          type: 'chapter_quiz',
          durationMinutes: 20,
          totalMarks,
        });
      assert.equal(aRes.status, 201);
      const assessmentId = aRes.body.data.id;

      const q1 = await request(app)
        .post(`/api/v1/assessments/${assessmentId}/questions`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ questionType: 'mcq', prompt: 'Q1', options: ['A', 'B'], correctAnswer: 'A', marks: correctMarks, orderIndex: 1 });
      const q2 = await request(app)
        .post(`/api/v1/assessments/${assessmentId}/questions`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ questionType: 'mcq', prompt: 'Q2', options: ['A', 'B'], correctAnswer: 'A', marks: Number((totalMarks - correctMarks).toFixed(2)), orderIndex: 2 });
      assert.equal(q1.status, 201);
      assert.equal(q2.status, 201);

      const pub = await request(app)
        .post(`/api/v1/assessments/${assessmentId}/publish`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(pub.status, 200);

      return { assessmentId, q1Id: q1.body.data.id, q2Id: q2.body.data.id };
    }

    it('keeps chapter locked at 70% and 70.00%, unlocks strictly above 70%, and enforces override audit reason', async () => {
      // Reset progression cleanly for this test student's chapters 1, 2, 3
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
      await prisma.chapterProgression.upsert({
        where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter3.id } },
        update: { status: 'locked', bestPercentage: 0 },
        create: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter3.id, status: 'locked' },
      });

      // Chapter 2 quiz cannot be started while locked
      const ch2Quiz = await createPublishedChapterQuiz(ctxA.chapter2.id, 10, 8);
      const blockedStart = await request(app)
        .post('/api/v1/attempts')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ assessmentId: ch2Quiz.assessmentId });
      assert.equal(blockedStart.status, 403);

      // 1) Exactly 70% (7 / 10) -> must stay LOCKED
      const q70 = await createPublishedChapterQuiz(ctxA.chapter1.id, 10, 7);
      const att70 = await request(app)
        .post('/api/v1/attempts')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ assessmentId: q70.assessmentId });
      assert.equal(att70.status, 201);
      const sub70 = await request(app)
        .post(`/api/v1/attempts/${att70.body.data.id}/submit`)
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ responses: [{ questionId: q70.q1Id, answer: 'A' }, { questionId: q70.q2Id, answer: 'B' }] });
      assert.equal(sub70.status, 200);
      assert.equal(sub70.body.data.percentage, 70);
      assert.equal(sub70.body.data.isPassed, false);

      let ch2Prog = await prisma.chapterProgression.findUnique({
        where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter2.id } },
      });
      assert.equal(ch2Prog.status, 'locked');

      // 2) Exactly 70.00% (70.00 / 100) -> must stay LOCKED
      const q7000 = await createPublishedChapterQuiz(ctxA.chapter1.id, 100, 70);
      const att7000 = await request(app)
        .post('/api/v1/attempts')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ assessmentId: q7000.assessmentId });
      assert.equal(att7000.status, 201);
      const sub7000 = await request(app)
        .post(`/api/v1/attempts/${att7000.body.data.id}/submit`)
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ responses: [{ questionId: q7000.q1Id, answer: 'A' }, { questionId: q7000.q2Id, answer: 'B' }] });
      assert.equal(sub7000.status, 200);
      assert.equal(sub7000.body.data.percentage.toFixed(2), '70.00');
      assert.equal(sub7000.body.data.isPassed, false);

      ch2Prog = await prisma.chapterProgression.findUnique({
        where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter2.id } },
      });
      assert.equal(ch2Prog.status, 'locked');

      // 3) Strictly above 70% (70.01 / 100) -> Chapter 1 completed, Chapter 2 UNLOCKED
      const q7001 = await createPublishedChapterQuiz(ctxA.chapter1.id, 100, 70.01);
      const att7001 = await request(app)
        .post('/api/v1/attempts')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ assessmentId: q7001.assessmentId });
      assert.equal(att7001.status, 201);
      const sub7001 = await request(app)
        .post(`/api/v1/attempts/${att7001.body.data.id}/submit`)
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ responses: [{ questionId: q7001.q1Id, answer: 'A' }, { questionId: q7001.q2Id, answer: 'B' }] });
      assert.equal(sub7001.status, 200);
      assert.equal(sub7001.body.data.percentage, 70.01);
      assert.equal(sub7001.body.data.isPassed, true);

      const ch1Prog = await prisma.chapterProgression.findUnique({
        where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter1.id } },
      });
      ch2Prog = await prisma.chapterProgression.findUnique({
        where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter2.id } },
      });
      assert.equal(ch1Prog.status, 'completed');
      assert.equal(ch2Prog.status, 'unlocked');

      // Now student can start Chapter 2 quiz
      const allowedStart = await request(app)
        .post('/api/v1/attempts')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ assessmentId: ch2Quiz.assessmentId });
      assert.equal(allowedStart.status, 201);

      // 4) Teacher override requires mandatory reason and writes audit log
      const noReason = await request(app)
        .post('/api/v1/progression/override')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          studentId: ctxA.profiles.student.id,
          chapterId: ctxA.chapter3.id,
          status: 'unlocked',
        });
      assert.equal(noReason.status, 400);

      const shortReason = await request(app)
        .post('/api/v1/progression/override')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          studentId: ctxA.profiles.student.id,
          chapterId: ctxA.chapter3.id,
          status: 'unlocked',
          overrideReason: 'ok',
        });
      assert.equal(shortReason.status, 400);

      const studentOverride = await request(app)
        .post('/api/v1/progression/override')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({
          studentId: ctxA.profiles.student.id,
          chapterId: ctxA.chapter3.id,
          status: 'unlocked',
          overrideReason: 'Trying to unlock myself',
        });
      assert.equal(studentOverride.status, 403);

      const crossOverride = await request(app)
        .post('/api/v1/progression/override')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          studentId: ctxB.profiles.student.id,
          chapterId: ctxA.chapter3.id,
          status: 'unlocked',
          overrideReason: 'Cross school override attempt',
        });
      assert.equal(crossOverride.status, 404);

      const reason = 'Medical leave makeup approved by department head';
      const overrideOk = await request(app)
        .post('/api/v1/progression/override')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          studentId: ctxA.profiles.student.id,
          chapterId: ctxA.chapter3.id,
          status: 'unlocked',
          overrideReason: reason,
        });
      assert.equal(overrideOk.status, 200);
      assert.equal(overrideOk.body.data.status, 'unlocked');
      assert.equal(overrideOk.body.data.overrideReason, reason);
      assert.equal(overrideOk.body.data.overriddenById, ctxA.users.teacher.id);

      const dbAudit = await prisma.auditLog.findFirst({
        where: {
          schoolId: ctxA.school.id,
          userId: ctxA.users.teacher.id,
          action: 'CHAPTER_PROGRESSION_OVERRIDDEN',
          entityId: overrideOk.body.data.id,
        },
      });
      assert.ok(dbAudit);
    });
  });
});
