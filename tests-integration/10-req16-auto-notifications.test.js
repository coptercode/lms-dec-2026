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
const { createAndDispatchNotifications } = require('../src/modules/notifications/notifications.service');

describe('Integration Req 16: Automatic Internal LMS Notifications', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let teacher2User;
  let teacher2Profile;
  let subject2;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'n16A');
    ctxB = await seedSchoolContext(prisma, tracker, 'n16B', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    // Second teacher in School A assigned ONLY to subject2 in sectionB
    teacher2User = await prisma.user.create({
      data: {
        email: `teacher2_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Unrelated Teacher N16',
        role: 'teacher',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    teacher2Profile = await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxA.school.id,
        employeeCode: `EMPN16_${ctxA.runId.slice(-8)}`,
      },
    });
    subject2 = await prisma.subject.create({
      data: {
        gradeLevelId: ctxA.grade10.id,
        schoolId: ctxA.school.id,
        name: 'Biology N16',
        code: `BIO16_${ctxA.runId.slice(-5).toUpperCase()}`,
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
      super_admin: await loginAs(app, ctxA.users.superAdmin.email, ctxA.password),
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('triggers exam_schedule notifications for exam calendar events and published scheduled assessments with strict scoping', async () => {
    // Non-exam calendar event must NOT send exam_schedule notifications
    const meetingRes = await request(app)
      .post('/api/v1/scheduling/calendar-events')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        title: 'PTA Meeting',
        eventType: 'meeting',
        startDate: '2026-09-01',
        endDate: '2026-09-01',
      });
    assert.equal(meetingRes.status, 201);
    const meetingNotifs = await prisma.notification.count({
      where: { schoolId: ctxA.school.id, type: 'exam_schedule', metadata: { path: ['calendarEventId'], equals: meetingRes.body.data.id } },
    });
    assert.equal(meetingNotifs, 0);

    // Exam calendar event notifies School A students, parents, teachers (NOT School B)
    const examRes = await request(app)
      .post('/api/v1/scheduling/calendar-events')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        title: 'Midterm Exams',
        eventType: 'exam',
        startDate: '2026-10-01',
        endDate: '2026-10-10',
      });
    assert.equal(examRes.status, 201);

    const examNotifs = await prisma.notification.findMany({
      where: { type: 'exam_schedule', metadata: { path: ['calendarEventId'], equals: examRes.body.data.id } },
    });
    const examRecipients = new Set(examNotifs.map((n) => n.userId));
    assert.ok(examRecipients.has(ctxA.users.student.id));
    assert.ok(examRecipients.has(ctxA.users.parent.id));
    assert.ok(examRecipients.has(ctxA.users.teacher.id));
    assert.ok(!examRecipients.has(ctxB.users.student.id));

    // Publishing section-A scheduled assessment notifies Section A student + parent ONLY (not Section B, not unrelated teacher2)
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Unit Exam 1',
        type: 'unit_test',
        durationMinutes: 30,
        totalMarks: 10,
        scheduledAt: '2026-10-05T09:00:00Z',
      });
    await request(app)
      .post(`/api/v1/assessments/${aRes.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q1', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
    const pub = await request(app)
      .post(`/api/v1/assessments/${aRes.body.data.id}/publish`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(pub.status, 200);

    const aNotifs = await prisma.notification.findMany({
      where: { type: 'exam_schedule', metadata: { path: ['assessmentId'], equals: aRes.body.data.id } },
    });
    const aRecipients = new Set(aNotifs.map((n) => n.userId));
    assert.ok(aRecipients.has(ctxA.users.student.id));
    assert.ok(aRecipients.has(ctxA.users.parent.id));
    assert.ok(!aRecipients.has(ctxA.users.student2.id));
    assert.ok(!aRecipients.has(teacher2User.id));
    assert.ok(!aRecipients.has(ctxB.users.student.id));
  });

  it('triggers assignment notifications with due date to section students and linked parents only', async () => {
    const asg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Trigonometry Sheet',
        description: 'Solve all problems',
        dueDate: '2026-10-15',
        maxMarks: 20,
      });
    assert.equal(asg.status, 201);

    const notifs = await prisma.notification.findMany({
      where: { type: 'assignment', metadata: { path: ['assignmentId'], equals: asg.body.data.id } },
    });
    const recipients = new Set(notifs.map((n) => n.userId));
    assert.ok(recipients.has(ctxA.users.student.id));
    assert.ok(recipients.has(ctxA.users.parent.id));
    assert.ok(!recipients.has(ctxA.users.student2.id));
    assert.ok(!recipients.has(teacher2User.id));
    assert.ok(!recipients.has(ctxB.users.parent.id));
    assert.match(notifs[0].body, /2026-10-15/);
  });

  it('triggers attendance alerts only for absent/late, scopes to student + linked parent, and deduplicates repeats', async () => {
    // Present -> zero notifications
    const presentRes = await request(app)
      .post('/api/v1/attendance/students/bulk')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        date: '2026-11-01',
        records: [{ studentId: ctxA.profiles.student.id, status: 'present' }],
      });
    assert.equal(presentRes.status, 201);
    assert.equal(
      await prisma.notification.count({
        where: { schoolId: ctxA.school.id, type: 'attendance', metadata: { path: ['date'], equals: '2026-11-01' } },
      }),
      0
    );

    // Absent -> notifies student + linked parent ONLY
    await request(app)
      .post('/api/v1/attendance/students/bulk')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        date: '2026-11-02',
        records: [{ studentId: ctxA.profiles.student.id, status: 'absent' }],
      });
    const absentNotifs1 = await prisma.notification.findMany({
      where: { schoolId: ctxA.school.id, type: 'attendance', metadata: { path: ['date'], equals: '2026-11-02' } },
    });
    assert.equal(absentNotifs1.length, 2);
    assert.deepEqual(
      new Set(absentNotifs1.map((n) => n.userId)),
      new Set([ctxA.users.student.id, ctxA.users.parent.id])
    );

    // Repeating same absent event -> NO duplicates
    await request(app)
      .post('/api/v1/attendance/students/bulk')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        date: '2026-11-02',
        records: [{ studentId: ctxA.profiles.student.id, status: 'absent' }],
      });
    const absentNotifs2 = await prisma.notification.count({
      where: { schoolId: ctxA.school.id, type: 'attendance', metadata: { path: ['date'], equals: '2026-11-02' } },
    });
    assert.equal(absentNotifs2, 2);

    // Changing status to late -> sends late alert (2 new rows)
    await request(app)
      .post('/api/v1/attendance/students/bulk')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        date: '2026-11-02',
        records: [{ studentId: ctxA.profiles.student.id, status: 'late' }],
      });
    const lateNotifs = await prisma.notification.findMany({
      where: {
        schoolId: ctxA.school.id,
        type: 'attendance',
        metadata: { path: ['status'], equals: 'late' },
      },
    });
    assert.equal(lateNotifs.length, 2);
  });

  it('triggers live_class, assessment_result (deduped), and announcement notifications with strict scoping', async () => {
    // 1. Live class scheduled for Section A
    const lc = await request(app)
      .post('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        title: 'Live Algebra Session',
        meetingUrl: 'https://meet.example.com/n16',
        scheduledStart: '2026-11-10T10:00:00Z',
        scheduledEnd: '2026-11-10T11:00:00Z',
      });
    assert.equal(lc.status, 201);
    const lcNotifs = await prisma.notification.findMany({
      where: { type: 'live_class', metadata: { path: ['liveClassId'], equals: lc.body.data.id } },
    });
    const lcRecipients = new Set(lcNotifs.map((n) => n.userId));
    assert.ok(lcRecipients.has(ctxA.users.student.id));
    assert.ok(lcRecipients.has(ctxA.users.parent.id));
    assert.ok(!lcRecipients.has(ctxA.users.student2.id));
    assert.ok(!lcRecipients.has(teacher2User.id));

    // 2. Assessment result (auto-graded objective -> notifies student + linked parent only)
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ subjectId: ctxA.subject.id, sectionId: ctxA.sectionA.id, title: 'Result Quiz', type: 'practice', durationMinutes: 20, totalMarks: 10 });
    const qRes = await request(app)
      .post(`/api/v1/assessments/${aRes.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${aRes.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);

    const att = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: aRes.body.data.id });
    const sub = await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ responses: [{ questionId: qRes.body.data.id, answer: 'A' }] });
    assert.equal(sub.status, 200);

    const resNotifs = await prisma.notification.findMany({
      where: { type: 'assessment_result', metadata: { path: ['attemptId'], equals: att.body.data.id } },
    });
    assert.deepEqual(
      new Set(resNotifs.map((n) => n.userId)),
      new Set([ctxA.users.student.id, ctxA.users.parent.id])
    );

    // Re-grading same attempt with identical score must NOT duplicate result notification
    await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ grades: [{ questionId: qRes.body.data.id, marksAwarded: 10 }] });
    const resNotifsAfter = await prisma.notification.count({
      where: { type: 'assessment_result', metadata: { path: ['attemptId'], equals: att.body.data.id } },
    });
    assert.equal(resNotifsAfter, 2);

    // 3. Announcement targeted to Section A teachers notifies ONLY assigned Teacher 1 (NOT unrelated Teacher 2)
    const annTeacher = await request(app)
      .post('/api/v1/communication/announcements')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, title: 'Section A Faculty Note', body: 'Prepare quiz review.', targetRole: 'teacher', sectionId: ctxA.sectionA.id });
    assert.equal(annTeacher.status, 201);
    const annTNotifs = await prisma.notification.findMany({
      where: { type: 'announcement', metadata: { path: ['announcementId'], equals: annTeacher.body.data.id } },
    });
    const annTRecipients = new Set(annTNotifs.map((n) => n.userId));
    assert.ok(annTRecipients.has(ctxA.users.teacher.id));
    assert.ok(!annTRecipients.has(teacher2User.id));
    assert.ok(!annTRecipients.has(ctxA.users.student.id));
    assert.ok(!annTRecipients.has(ctxA.users.parent.id));

    // Announcement targeted to Section A parents notifies ONLY Section A linked parents
    const annParent = await request(app)
      .post('/api/v1/communication/announcements')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, title: 'Section A Parent Notice', body: 'Field trip consent form.', targetRole: 'parent', sectionId: ctxA.sectionA.id });
    assert.equal(annParent.status, 201);
    const annPNotifs = await prisma.notification.findMany({
      where: { type: 'announcement', metadata: { path: ['announcementId'], equals: annParent.body.data.id } },
    });
    assert.deepEqual(new Set(annPNotifs.map((n) => n.userId)), new Set([ctxA.users.parent.id]));
  });

  it('respects user notification preferences (no-op email/SMS), prevents duplicates, and isolates provider errors', async () => {
    // Student disables in-app and enables email/SMS (no-op providers -> skipped)
    await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ inAppEnabled: false, emailEnabled: true, smsEnabled: true });

    const dedupeKey = `pref_test:${ctxA.runId}`;
    const first = await createAndDispatchNotifications({
      schoolId: ctxA.school.id,
      userIds: [ctxA.users.student.id, ctxB.users.student.id], // School B user must be filtered out
      title: 'Preference Check',
      body: 'Body text',
      type: 'system',
      dedupeKey,
    });
    assert.equal(first.length, 1);

    const deliveries = await prisma.notificationDelivery.findMany({
      where: { notificationId: first[0].id },
    });
    const byChannel = Object.fromEntries(deliveries.map((d) => [d.channel, d]));
    assert.equal(byChannel.in_app.status, 'skipped');
    assert.equal(byChannel.email.status, 'skipped');
    assert.equal(byChannel.email.provider, 'noop_email');
    assert.equal(byChannel.sms.status, 'skipped');
    assert.equal(byChannel.sms.provider, 'noop_sms');

    // Duplicate call with same dedupeKey creates 0 new rows
    const second = await createAndDispatchNotifications({
      schoolId: ctxA.school.id,
      userIds: [ctxA.users.student.id],
      title: 'Preference Check',
      body: 'Body text',
      type: 'system',
      dedupeKey,
    });
    assert.equal(second.length, 0);

    // Provider throwing an error does NOT throw out of createAndDispatchNotifications
    const failingProvider = {
      name: 'failing_email',
      async send() {
        throw new Error('Simulated provider outage');
      },
    };
    const safeRes = await createAndDispatchNotifications({
      schoolId: ctxA.school.id,
      userIds: [ctxA.users.student.id],
      title: 'Error Isolation Test',
      body: 'Should not throw',
      type: 'system',
      dedupeKey: `fail_test:${ctxA.runId}`,
      emailProvider: failingProvider,
    });
    assert.ok(Array.isArray(safeRes));
  });
});
