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

describe('Integration Req 10: Aggregated Parent Dashboard API', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let superAdminToken;
  let unlinkedParentUser;
  let unlinkedParentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'pdA');
    ctxB = await seedSchoolContext(prisma, tracker, 'pdB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    unlinkedParentUser = await prisma.user.create({
      data: {
        email: `unlinked_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'No Kids Parent',
        role: 'parent',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(unlinkedParentUser.id);

    superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    tokensA = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    unlinkedParentToken = await loginAs(app, unlinkedParentUser.email, ctxA.password);
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('returns accurate data for single-child and multi-child parents, including teacher feedback, exams, alerts, and notifications', async () => {
    const futureExamDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    // 1. Active chapter quiz for Section A + separate upcoming scheduled exam
    const quiz = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        chapterId: ctxA.chapter1.id,
        sectionId: ctxA.sectionA.id,
        title: 'Parent Dash Ch1 Quiz',
        type: 'chapter_quiz',
        durationMinutes: 20,
        totalMarks: 100,
      });
    const q1 = await request(app)
      .post(`/api/v1/assessments/${quiz.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q1', options: ['A', 'B'], correctAnswer: 'A', marks: 70, orderIndex: 1 });
    const q2 = await request(app)
      .post(`/api/v1/assessments/${quiz.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q2', options: ['A', 'B'], correctAnswer: 'A', marks: 30, orderIndex: 2 });
    await request(app).post(`/api/v1/assessments/${quiz.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);

    const upcomingQuiz = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Parent Dash Upcoming Exam',
        type: 'unit_test',
        durationMinutes: 30,
        totalMarks: 10,
        scheduledAt: futureExamDate.toISOString(),
      });
    await request(app)
      .post(`/api/v1/assessments/${upcomingQuiz.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${upcomingQuiz.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);

    // Student A scores 70.00% -> Chapter 2 stays locked, triggers alert + recommendation
    const att = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: quiz.body.data.id });
    await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ responses: [{ questionId: q1.body.data.id, answer: 'A' }, { questionId: q2.body.data.id, answer: 'B' }] });

    // 2. Assignment submitted & graded with feedback + one overdue pending assignment
    const asg1 = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Graded Worksheet',
        description: 'Done',
        dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        maxMarks: 20,
      });
    const sub1 = await request(app)
      .post(`/api/v1/assignments/${asg1.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ submissionText: 'Student work' });
    await request(app)
      .post(`/api/v1/assignments/${asg1.body.data.id}/submissions/${sub1.body.data.id}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ marks: 18, feedback: 'Great clarity in steps' });

    await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Overdue Project',
        description: 'Late',
        dueDate: '2026-01-05T00:00:00Z',
        maxMarks: 50,
      });

    // 3. Attendance (3 days: 1 present, 2 absent -> 33.33% -> triggers low_attendance + recent_absences alerts)
    for (const [date, status] of [
      ['2026-12-01', 'present'],
      ['2026-12-02', 'absent'],
      ['2026-12-03', 'absent'],
    ]) {
      await request(app)
        .post('/api/v1/attendance/students/bulk')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ sectionId: ctxA.sectionA.id, date, records: [{ studentId: ctxA.profiles.student.id, status }] });
    }

    // 4. Announcements (Section A parent notice vs Section B parent notice)
    await request(app)
      .post('/api/v1/communication/announcements')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, title: 'Sec A Parents', body: 'Hello A', targetRole: 'parent', sectionId: ctxA.sectionA.id });
    await request(app)
      .post('/api/v1/communication/announcements')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, title: 'Sec B Parents', body: 'Hello B', targetRole: 'parent', sectionId: ctxA.sectionB.id });

    // Single-child parent dashboard check
    const res1 = await request(app)
      .get('/api/v1/analytics/parent-dashboard')
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(res1.status, 200);
    const d1 = res1.body.data;

    assert.equal(d1.parent.id, ctxA.users.parent.id);
    assert.equal(d1.parent.passwordHash, undefined);
    assert.equal(d1.parent.phone, undefined);
    assert.equal(d1.summary.totalChildren, 1);
    assert.equal(d1.children.length, 1);

    const childA = d1.children[0];
    assert.equal(childA.profile.studentProfileId, ctxA.profiles.student.id);
    assert.equal(childA.profile.guardianContact, undefined);
    assert.equal(childA.academics.board.id, ctxA.board.id);
    assert.equal(childA.academics.section.id, ctxA.sectionA.id);
    assert.equal(childA.subjects.length, 1);
    assert.equal(childA.subjects[0].teachers.length, 1);
    assert.equal(childA.assessmentResults.summary.averagePercentage, 70);
    assert.equal(childA.assessmentResults.summary.passedCount, 0);
    assert.equal(childA.assignments.summary.pendingCount, 1);
    assert.equal(childA.assignments.summary.overdueCount, 1);
    assert.equal(childA.assignments.summary.gradedCount, 1);
    assert.equal(childA.attendance.summary.totalDays, 3);
    assert.equal(childA.attendance.summary.counts.absent, 2);
    assert.ok(childA.teacherFeedback.some((f) => f.comment === 'Great clarity in steps'));
    assert.ok(childA.upcomingExams.assessments.some((a) => a.id === upcomingQuiz.body.data.id));
    assert.ok(childA.alerts.some((a) => a.type === 'low_attendance'));
    assert.ok(childA.alerts.some((a) => a.type === 'overdue_assignments'));
    assert.ok(childA.alerts.some((a) => a.type === 'chapter_progression_blocked'));
    assert.ok(childA.recommendations.some((r) => r.type === 'retry_chapter_quiz'));
    assert.ok(d1.announcements.some((a) => a.title === 'Sec A Parents'));
    assert.ok(!d1.announcements.some((a) => a.title === 'Sec B Parents'));
    assert.ok(d1.notifications.unreadCount > 0);

    // Link second child in Section B -> parent now sees BOTH children and Sec B announcements
    const link2 = await prisma.parentStudent.create({
      data: { parentId: ctxA.users.parent.id, studentId: ctxA.profiles.student2.id, relationship: 'father' },
    });
    try {
      const res2 = await request(app)
        .get('/api/v1/analytics/parent-dashboard')
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(res2.status, 200);
      assert.equal(res2.body.data.summary.totalChildren, 2);
      assert.equal(res2.body.data.children.length, 2);
      assert.ok(res2.body.data.announcements.some((a) => a.title === 'Sec B Parents'));

      // Filtering by linked child B returns only child B
      const filtered = await request(app)
        .get(`/api/v1/analytics/parent-dashboard?studentId=${ctxA.profiles.student2.id}`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(filtered.status, 200);
      assert.equal(filtered.body.data.children.length, 1);
      assert.equal(filtered.body.data.children[0].profile.studentProfileId, ctxA.profiles.student2.id);
    } finally {
      await prisma.parentStudent.delete({ where: { id: link2.id } });
    }
  });

  it('handles parents with no linked children safely, blocks unauthorized/cross-school child access, and enforces RBAC', async () => {
    // Non-parent roles forbidden (403)
    for (const token of [
      superAdminToken,
      tokensA.teacher,
      tokensA.student,
    ]) {
      assert.equal(
        (await request(app).get('/api/v1/analytics/parent-dashboard').set('Authorization', `Bearer ${token}`)).status,
        403
      );
    }

    // Unlinked parent gets empty children list and zero alerts
    const emptyRes = await request(app)
      .get('/api/v1/analytics/parent-dashboard')
      .set('Authorization', `Bearer ${unlinkedParentToken}`);
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.body.data.summary.totalChildren, 0);
    assert.deepEqual(emptyRes.body.data.children, []);
    assert.equal(emptyRes.body.data.summary.totalAlerts, 0);

    // Unlinked parent trying to access Student A -> 403
    assert.equal(
      (await request(app).get(`/api/v1/analytics/parent-dashboard?studentId=${ctxA.profiles.student.id}`).set('Authorization', `Bearer ${unlinkedParentToken}`)).status,
      403
    );

    // School A parent trying to access School B student -> 403
    assert.equal(
      (await request(app).get(`/api/v1/analytics/parent-dashboard?studentId=${ctxB.profiles.student.id}`).set('Authorization', `Bearer ${tokensA.parent}`)).status,
      403
    );
  });
});
