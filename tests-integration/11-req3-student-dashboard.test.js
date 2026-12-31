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

describe('Integration Req 3: Aggregated Student Dashboard API', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let superAdminToken;
  let bareStudentUser;
  let bareStudentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'sdA');
    ctxB = await seedSchoolContext(prisma, tracker, 'sdB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    // Partially populated student with NO section and NO academic year assigned
    bareStudentUser = await prisma.user.create({
      data: {
        email: `bare_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Unassigned Student',
        role: 'student',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(bareStudentUser.id);
    await prisma.studentProfile.create({
      data: {
        userId: bareStudentUser.id,
        schoolId: ctxA.school.id,
        admissionNo: `BARE_${ctxA.runId.slice(-8)}`,
      },
    });

    superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    tokensA = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      student2: await loginAs(app, ctxA.users.student2.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    bareStudentToken = await loginAs(app, bareStudentUser.email, ctxA.password);
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('returns all 12 populated dashboard sections strictly scoped to the authenticated student', async () => {
    // Seed real data in School A Section A
    // 1) Upcoming scheduled exam for Section A + exam calendar event
    const futureExamDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const examA = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Upcoming Section A Exam',
        type: 'term_exam',
        durationMinutes: 60,
        totalMarks: 100,
        scheduledAt: futureExamDate.toISOString(),
      });
    await request(app)
      .post(`/api/v1/assessments/${examA.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q1', options: ['A', 'B'], correctAnswer: 'A', marks: 100, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${examA.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);

    // Section B exam (must NOT appear on Student A dashboard)
    const examB = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionB.id,
        title: 'Section B Only Exam',
        type: 'term_exam',
        durationMinutes: 60,
        totalMarks: 100,
        scheduledAt: futureExamDate.toISOString(),
      });
    await request(app)
      .post(`/api/v1/assessments/${examB.body.data.id}/questions`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, questionType: 'mcq', prompt: 'Q1', options: ['A', 'B'], correctAnswer: 'A', marks: 100, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${examB.body.data.id}/publish`).set('Authorization', `Bearer ${superAdminToken}`).send({ schoolId: ctxA.school.id });

    await request(app)
      .post('/api/v1/scheduling/calendar-events')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        title: 'Final Board Prep',
        eventType: 'exam',
        startDate: futureExamDate.toISOString(),
        endDate: new Date(futureExamDate.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      });

    // 2) Graded 70.00% chapter 1 quiz -> Chapter 2 stays locked, triggers retry_chapter_quiz recommendation
    const quiz70 = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        chapterId: ctxA.chapter1.id,
        sectionId: ctxA.sectionA.id,
        title: 'Ch1 Quiz 70%',
        type: 'chapter_quiz',
        durationMinutes: 20,
        totalMarks: 100,
      });
    const q1 = await request(app)
      .post(`/api/v1/assessments/${quiz70.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Correct?', options: ['A', 'B'], correctAnswer: 'A', marks: 70, orderIndex: 1 });
    const q2 = await request(app)
      .post(`/api/v1/assessments/${quiz70.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Wrong?', options: ['A', 'B'], correctAnswer: 'A', marks: 30, orderIndex: 2 });
    await request(app).post(`/api/v1/assessments/${quiz70.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);
    const att = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: quiz70.body.data.id });
    await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ responses: [{ questionId: q1.body.data.id, answer: 'A' }, { questionId: q2.body.data.id, answer: 'B' }] });

    // 3) Pending + overdue assignment
    await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Pending Algebra HW',
        description: 'Complete worksheet',
        dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
        maxMarks: 25,
      });
    await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Overdue HW',
        description: 'Past due',
        dueDate: '2026-01-01T00:00:00Z',
        maxMarks: 10,
      });

    // 4) Attendance (3 days: 1 present, 2 absent -> 33.33% -> triggers improve_attendance recommendation)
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

    // 5) Announcement for Section A students + Section B announcement (excluded)
    await request(app)
      .post('/api/v1/communication/announcements')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, title: 'Notice for Sec A', body: 'Hello Section A', targetRole: 'student', sectionId: ctxA.sectionA.id });
    await request(app)
      .post('/api/v1/communication/announcements')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, title: 'Notice for Sec B', body: 'Hello Section B', targetRole: 'student', sectionId: ctxA.sectionB.id });

    // Query dashboard (attempting to spoof studentId=student2 must still return Student A!)
    const res = await request(app)
      .get(`/api/v1/analytics/student-dashboard?studentId=${ctxA.profiles.student2.id}`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(res.status, 200);
    const d = res.body.data;

    // 1. Profile (no sensitive fields leaked)
    assert.equal(d.profile.studentProfileId, ctxA.profiles.student.id);
    assert.equal(d.profile.passwordHash, undefined);
    assert.equal(d.profile.guardianContact, undefined);
    assert.equal(d.profile.phone, undefined);

    // 2. Academics
    assert.equal(d.academics.school.id, ctxA.school.id);
    assert.equal(d.academics.board.id, ctxA.board.id);
    assert.equal(d.academics.academicYear.id, ctxA.academicYear.id);
    assert.equal(d.academics.gradeLevel.id, ctxA.grade10.id);
    assert.equal(d.academics.classRoom.id, ctxA.classRoom.id);
    assert.equal(d.academics.section.id, ctxA.sectionA.id);

    // 3. Subjects & assigned teachers & chapters/topics
    assert.equal(d.subjects.length, 1);
    assert.equal(d.subjects[0].id, ctxA.subject.id);
    assert.equal(d.subjects[0].teachers.length, 1);
    assert.equal(d.subjects[0].teachers[0].userId, ctxA.users.teacher.id);
    assert.equal(d.subjects[0].chapters.length, 3);
    assert.equal(d.subjects[0].chapters[0].topics.length, 1);

    // 4 & 10. Progress & strict >70% chapter locks
    assert.equal(d.progress.overall.totalChapters, 3);
    assert.equal(d.progress.overall.completedChapters, 0);
    assert.equal(d.progress.overall.lockedChapters, 2);
    const ch2Lock = d.chapterLocks.find((c) => c.chapterId === ctxA.chapter2.id);
    assert.equal(ch2Lock.isLocked, true);
    assert.equal(ch2Lock.unlockRule, 'strictly_above_70_percent');

    // 5. Upcoming exams (Section B exam excluded!)
    assert.ok(d.upcomingExams.assessments.some((a) => a.id === examA.body.data.id));
    assert.ok(!d.upcomingExams.assessments.some((a) => a.id === examB.body.data.id));
    assert.ok(d.upcomingExams.calendarEvents.some((e) => e.title === 'Final Board Prep'));

    // 6. Pending & overdue assignments
    assert.equal(d.assignments.summary.pendingCount, 2);
    assert.equal(d.assignments.summary.overdueCount, 1);
    assert.ok(d.assignments.pending.some((a) => a.title === 'Overdue HW' && a.isOverdue === true));

    // 7. Attendance summary & recent
    assert.equal(d.attendance.summary.totalDays, 3);
    assert.equal(d.attendance.summary.counts.present, 1);
    assert.equal(d.attendance.summary.counts.absent, 2);
    assert.equal(d.attendance.recent.length, 3);

    // 8. Assessment results
    assert.equal(d.assessmentResults.summary.gradedCount, 1);
    assert.equal(d.assessmentResults.summary.averagePercentage, 70);
    assert.equal(d.assessmentResults.summary.passedCount, 0);
    assert.equal(d.assessmentResults.summary.failedCount, 1);

    // 9. Recommendations (real data only)
    const recTypes = new Set(d.recommendations.map((r) => r.type));
    assert.ok(recTypes.has('retry_chapter_quiz'));
    assert.ok(recTypes.has('overdue_assignment'));
    assert.ok(recTypes.has('improve_attendance'));

    // 11. Announcements (Section B excluded!)
    assert.ok(d.announcements.some((a) => a.title === 'Notice for Sec A'));
    assert.ok(!d.announcements.some((a) => a.title === 'Notice for Sec B'));

    // 12. Notifications
    assert.ok(d.notifications.unreadCount > 0);
    assert.ok(d.notifications.recent.length > 0);

    // Verify School B data never leaks
    const dashB = await request(app)
      .get('/api/v1/analytics/student-dashboard')
      .set('Authorization', `Bearer ${ctxB ? await loginAs(app, ctxB.users.student.email, ctxB.password) : ''}`);
    assert.equal(dashB.status, 200);
    assert.equal(dashB.body.data.academics.school.id, ctxB.school.id);
    assert.equal(dashB.body.data.upcomingExams.assessments.length, 0);
    assert.equal(dashB.body.data.assignments.summary.totalCount, 0);
    assert.equal(dashB.body.data.attendance.summary.totalDays, 0);
  });

  it('denies non-student roles and safely handles empty/unassigned student records without inventing data', async () => {
    // Non-student roles rejected (403)
    for (const token of [
      superAdminToken,
      tokensA.teacher,
      tokensA.parent,
    ]) {
      const res = await request(app)
        .get('/api/v1/analytics/student-dashboard')
        .set('Authorization', `Bearer ${token}`);
      assert.equal(res.status, 403);
    }

    // Bare student with no section/academicYear returns clean empty arrays/zeroes
    const res = await request(app)
      .get('/api/v1/analytics/student-dashboard')
      .set('Authorization', `Bearer ${bareStudentToken}`);
    assert.equal(res.status, 200);
    const d = res.body.data;
    assert.equal(d.academics.section, null);
    assert.equal(d.academics.classRoom, null);
    assert.equal(d.academics.gradeLevel, null);
    assert.deepEqual(d.subjects, []);
    assert.equal(d.progress.overall.totalChapters, 0);
    assert.equal(d.progress.overall.completionPercentage, 0);
    assert.deepEqual(d.assignments.pending, []);
    assert.equal(d.attendance.summary.totalDays, 0);
    assert.equal(d.assessmentResults.summary.gradedCount, 0);
    assert.deepEqual(d.recommendations, []);
  });
});
