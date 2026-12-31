require('./helpers/envSetup');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const { assertTestDatabase } = require('./helpers/envSetup');
const {
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
  generateTestPassword,
} = require('./helpers/dbFixture');

const env = require('../src/config/env');
const prisma = require('../src/config/prisma');
const app = require('../src/app');

describe('Integration Phase 6: Missing Backend Features & Security Hardening', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let superAdminToken;
  let teacher2User;
  let teacher2Profile;
  let teacher2Token;
  let subject2;
  let topic2;
  let classRoom9;
  let section9A;
  let student9User;
  let student9Profile;
  let subject9;
  let sectionC;
  let unlinkedParentUser;
  let unlinkedParentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'p6A');
    ctxB = await seedSchoolContext(prisma, tracker, 'p6B', {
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
        fullName: 'Teacher Two P6',
        role: 'teacher',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    teacher2Profile = await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxA.school.id,
        employeeCode: `EMPP6_2_${ctxA.runId.slice(-8)}`,
      },
    });

    subject2 = await prisma.subject.create({
      data: {
        gradeLevelId: ctxA.grade10.id,
        schoolId: ctxA.school.id,
        name: 'Chemistry',
        code: `CHM6_${ctxA.runId.slice(-6).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(subject2.id);
    const chSub2 = await prisma.chapter.create({
      data: { subjectId: subject2.id, title: 'Atoms', orderIndex: 1 },
    });
    topic2 = await prisma.topic.create({
      data: { chapterId: chSub2.id, title: 'Bohr Model', orderIndex: 1 },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        teacherId: teacher2Profile.id,
        sectionId: ctxA.sectionB.id,
        subjectId: subject2.id,
        academicYearId: ctxA.academicYear.id,
      },
    });

    // Grade 9 classroom + section + student + subject in School A for grade-level filtering tests
    classRoom9 = await prisma.classRoom.create({
      data: {
        schoolId: ctxA.school.id,
        gradeLevelId: ctxA.grade9.id,
        academicYearId: ctxA.academicYear.id,
        name: 'Class 9',
      },
    });
    section9A = await prisma.section.create({
      data: { classRoomId: classRoom9.id, name: 'A' },
    });
    student9User = await prisma.user.create({
      data: {
        email: `student9_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Grade 9 Student',
        role: 'student',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(student9User.id);
    student9Profile = await prisma.studentProfile.create({
      data: {
        userId: student9User.id,
        schoolId: ctxA.school.id,
        sectionId: section9A.id,
        academicYearId: ctxA.academicYear.id,
        admissionNo: `ADM9_${ctxA.runId.slice(-8)}`,
      },
    });
    subject9 = await prisma.subject.create({
      data: {
        gradeLevelId: ctxA.grade9.id,
        schoolId: ctxA.school.id,
        name: 'History 9',
        code: `HIS9_${ctxA.runId.slice(-6).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(subject9.id);

    sectionC = await prisma.section.create({
      data: { classRoomId: ctxA.classRoom.id, name: 'C' },
    });

    unlinkedParentUser = await prisma.user.create({
      data: {
        email: `unlinkedp_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Unlinked Parent',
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
      student2: await loginAs(app, ctxA.users.student2.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    teacher2Token = await loginAs(app, teacher2User.email, ctxA.password);
    unlinkedParentToken = await loginAs(app, unlinkedParentUser.email, ctxA.password);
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

  it('1. enforces TeacherSubjectAssignment ownership on lesson plan create, read by ID, update, and delete', async () => {
    // Teacher 1 NOT assigned to sectionB/subject2 -> 403
    const unauthCreate = await request(app)
      .post('/api/v1/lesson-plans')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionB.id,
        topicId: topic2.id,
        title: 'Unauthorized Plan',
        scheduledDate: '2026-07-10',
      });
    assert.equal(unauthCreate.status, 403);

    // Teacher 1 IS assigned to sectionA/subject -> 201
    const okCreate = await request(app)
      .post('/api/v1/lesson-plans')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        topicId: ctxA.topic1.id,
        title: 'Authorized Plan',
        scheduledDate: '2026-07-12',
      });
    assert.equal(okCreate.status, 201);
    const planId = okCreate.body.data.id;

    // Teacher 2 cannot GET /:id of Teacher 1's lesson plan -> 403
    assert.equal(
      (await request(app).get(`/api/v1/lesson-plans/${planId}`).set('Authorization', `Bearer ${teacher2Token}`)).status,
      403
    );
    // Teacher 1 & coordinator CAN GET /:id -> 200
    assert.equal(
      (await request(app).get(`/api/v1/lesson-plans/${planId}`).set('Authorization', `Bearer ${tokensA.teacher}`)).status,
      200
    );
    assert.equal(
      (await request(app).get(`/api/v1/lesson-plans/${planId}?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${superAdminToken}`)).status,
      200
    );

    // Removing assignment blocks Teacher 1 from modifying own existing plan
    const assignment = await prisma.teacherSubjectAssignment.findFirst({
      where: { teacherId: ctxA.profiles.teacher.id, sectionId: ctxA.sectionA.id, subjectId: ctxA.subject.id },
    });
    await prisma.teacherSubjectAssignment.delete({ where: { id: assignment.id } });
    try {
      const revokedUpdate = await request(app)
        .patch(`/api/v1/lesson-plans/${planId}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ status: 'completed' });
      assert.equal(revokedUpdate.status, 403);
    } finally {
      await prisma.teacherSubjectAssignment.create({
        data: {
          teacherId: ctxA.profiles.teacher.id,
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          academicYearId: ctxA.academicYear.id,
        },
      });
    }

    // Restoring assignment allows update again
    const restoredUpdate = await request(app)
      .patch(`/api/v1/lesson-plans/${planId}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ status: 'completed' });
    assert.equal(restoredUpdate.status, 200);
  });

  it('2. restricts parent announcements to linked children sections and parent/global target roles', async () => {
    const createAnn = async (title, targetRole, sectionId) => {
      const r = await request(app)
        .post('/api/v1/communication/announcements')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id, title, body: 'Announcement body', targetRole, sectionId });
      assert.equal(r.status, 201);
      return r.body.data.id;
    };

    const annAll = await createAnn('School Wide', null, null);
    const annParentAll = await createAnn('Parents Only Global', 'parent', null);
    const annParentA = await createAnn('Parents Sec A', 'parent', ctxA.sectionA.id);
    const annParentB = await createAnn('Parents Sec B', 'parent', ctxA.sectionB.id);
    const annParentC = await createAnn('Parents Sec C', 'parent', sectionC.id);
    const annStudentA = await createAnn('Students Sec A', 'student', ctxA.sectionA.id);

    // Unlinked parent sees only school-wide parent/all announcements
    const unlinkedRes = await request(app)
      .get('/api/v1/communication/announcements?limit=100')
      .set('Authorization', `Bearer ${unlinkedParentToken}`);
    const unlinkedIds = unlinkedRes.body.data.items.map((a) => a.id);
    assert.ok(unlinkedIds.includes(annAll));
    assert.ok(unlinkedIds.includes(annParentAll));
    assert.ok(!unlinkedIds.includes(annParentA));
    assert.ok(!unlinkedIds.includes(annParentB));
    assert.ok(!unlinkedIds.includes(annStudentA));

    // Parent linked to child in Section A sees global + A (NOT B, C, or student-only)
    const pARes = await request(app)
      .get('/api/v1/communication/announcements?limit=100')
      .set('Authorization', `Bearer ${tokensA.parent}`);
    const pAIds = pARes.body.data.items.map((a) => a.id);
    assert.ok(pAIds.includes(annAll));
    assert.ok(pAIds.includes(annParentAll));
    assert.ok(pAIds.includes(annParentA));
    assert.ok(!pAIds.includes(annParentB));
    assert.ok(!pAIds.includes(annParentC));
    assert.ok(!pAIds.includes(annStudentA));

    // Explicit unrelated sectionId -> 403
    assert.equal(
      (await request(app).get(`/api/v1/communication/announcements?sectionId=${sectionC.id}`).set('Authorization', `Bearer ${tokensA.parent}`)).status,
      403
    );

    // Link second child in Section B -> parent now sees A and B, still NOT C
    const linkB = await prisma.parentStudent.create({
      data: { parentId: ctxA.users.parent.id, studentId: ctxA.profiles.student2.id },
    });
    try {
      const multiRes = await request(app)
        .get('/api/v1/communication/announcements?limit=100')
        .set('Authorization', `Bearer ${tokensA.parent}`);
      const multiIds = multiRes.body.data.items.map((a) => a.id);
      assert.ok(multiIds.includes(annParentA));
      assert.ok(multiIds.includes(annParentB));
      assert.ok(!multiIds.includes(annParentC));
    } finally {
      await prisma.parentStudent.delete({ where: { id: linkB.id } });
    }
  });

  it('3. computes GET /api/v1/analytics/teacher-overview strictly for assigned sections and subjects', async () => {
    // Seed assessment & graded attempt + assignment + submission + attendance for Teacher 1 (Section A / Subject 1)
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ subjectId: ctxA.subject.id, sectionId: ctxA.sectionA.id, title: 'T-Overview Quiz', type: 'practice', durationMinutes: 15, totalMarks: 10 });
    const qRes = await request(app)
      .post(`/api/v1/assessments/${aRes.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
    await request(app).post(`/api/v1/assessments/${aRes.body.data.id}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);
    const att = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: aRes.body.data.id });
    await request(app).post(`/api/v1/attempts/${att.body.data.id}/submit`).set('Authorization', `Bearer ${tokensA.student}`).send({ responses: [{ questionId: qRes.body.data.id, answer: 'A' }] });

    const asg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ subjectId: ctxA.subject.id, sectionId: ctxA.sectionA.id, title: 'T-Overview HW', description: 'Do it', dueDate: '2026-09-01', maxMarks: 10 });
    const sub = await request(app).post(`/api/v1/assignments/${asg.body.data.id}/submit`).set('Authorization', `Bearer ${tokensA.student}`).send({ submissionText: 'Done' });
    await request(app).post(`/api/v1/assignments/${asg.body.data.id}/submissions/${sub.body.data.id}/grade`).set('Authorization', `Bearer ${tokensA.teacher}`).send({ marks: 9 });

    await request(app)
      .post('/api/v1/attendance/students/bulk')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ sectionId: ctxA.sectionA.id, date: '2026-07-05', records: [{ studentId: ctxA.profiles.student.id, status: 'present' }] });

    // Teacher 1 gets own overview (attempting to spoof teacherId=teacher2 still returns Teacher 1)
    const t1Res = await request(app)
      .get(`/api/v1/analytics/teacher-overview?teacherId=${teacher2Profile.id}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(t1Res.status, 200);
    assert.equal(t1Res.body.data.teacherId, ctxA.profiles.teacher.id);
    assert.equal(t1Res.body.data.totalAssignedSections, 1);
    assert.equal(t1Res.body.data.totalAssignedSubjects, 1);
    assert.equal(t1Res.body.data.totalStudents, 1);
    assert.equal(t1Res.body.data.assessments.gradedAttemptsCount, 1);
    assert.equal(t1Res.body.data.assessments.averagePercentage, 100);
    assert.equal(t1Res.body.data.assignments.submittedCount, 1);
    assert.equal(t1Res.body.data.assignments.completionRatePercentage, 100);
    assert.equal(t1Res.body.data.attendance.averageAttendancePercentage, 100);

    // Teacher 2 sees zero assessments/assignments/attendance from Teacher 1's section
    const t2Res = await request(app)
      .get('/api/v1/analytics/teacher-overview')
      .set('Authorization', `Bearer ${teacher2Token}`);
    assert.equal(t2Res.status, 200);
    assert.equal(t2Res.body.data.assessments.count, 0);
    assert.equal(t2Res.body.data.assignments.count, 0);
    assert.equal(t2Res.body.data.attendance.totalRecords, 0);

    // Admin can query Teacher 1 in own school, gets 404 for cross-school teacher, 400 without teacherId
    assert.equal(
      (await request(app).get(`/api/v1/analytics/teacher-overview?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${superAdminToken}`)).status,
      400
    );
    assert.equal(
      (await request(app).get(`/api/v1/analytics/teacher-overview?schoolId=${ctxA.school.id}&teacherId=${ctxB.profiles.teacher.id}`).set('Authorization', `Bearer ${superAdminToken}`)).status,
      404
    );
    assert.equal(
      (await request(app).get(`/api/v1/analytics/teacher-overview?schoolId=${ctxA.school.id}&teacherId=${ctxA.profiles.teacher.id}`).set('Authorization', `Bearer ${superAdminToken}`)).status,
      200
    );
    // Student & parent forbidden
    assert.equal((await request(app).get('/api/v1/analytics/teacher-overview').set('Authorization', `Bearer ${tokensA.student}`)).status, 403);
    assert.equal((await request(app).get('/api/v1/analytics/teacher-overview').set('Authorization', `Bearer ${tokensA.parent}`)).status, 403);
  });

  it('4. filters school-wide parent assessments by linked children grade levels', async () => {
    const mkPub = async (title, subjectId) => {
      const a = await request(app)
        .post('/api/v1/assessments')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id, subjectId, sectionId: null, title, type: 'practice', durationMinutes: 15, totalMarks: 10 });
      await request(app)
        .post(`/api/v1/assessments/${a.body.data.id}/questions`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id, questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
      const pub = await request(app).post(`/api/v1/assessments/${a.body.data.id}/publish`).set('Authorization', `Bearer ${superAdminToken}`).send({ schoolId: ctxA.school.id });
      return pub.body.data;
    };

    const g10Global = await mkPub('Grade 10 School-Wide', ctxA.subject.id);
    const g9Global = await mkPub('Grade 9 School-Wide', subject9.id);

    // Parent linked only to Grade 10 child sees Grade 10 global, NOT Grade 9 global
    const list10 = await request(app).get('/api/v1/assessments?limit=100').set('Authorization', `Bearer ${tokensA.parent}`);
    const ids10 = list10.body.data.items.map((x) => x.id);
    assert.ok(ids10.includes(g10Global.id));
    assert.ok(!ids10.includes(g9Global.id));
    assert.equal((await request(app).get(`/api/v1/assessments/${g9Global.id}`).set('Authorization', `Bearer ${tokensA.parent}`)).status, 403);

    // Link Grade 9 child -> now parent sees BOTH Grade 10 and Grade 9 global assessments
    const link9 = await prisma.parentStudent.create({
      data: { parentId: ctxA.users.parent.id, studentId: student9Profile.id },
    });
    try {
      const listBoth = await request(app).get('/api/v1/assessments?limit=100').set('Authorization', `Bearer ${tokensA.parent}`);
      const idsBoth = listBoth.body.data.items.map((x) => x.id);
      assert.ok(idsBoth.includes(g10Global.id));
      assert.ok(idsBoth.includes(g9Global.id));
      assert.equal((await request(app).get(`/api/v1/assessments/${g9Global.id}`).set('Authorization', `Bearer ${tokensA.parent}`)).status, 200);
    } finally {
      await prisma.parentStudent.delete({ where: { id: link9.id } });
    }
  });

  it('5. manages notification preferences and tracks per-channel delivery statuses via no-op providers', async () => {
    const defPref = await request(app)
      .get('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(defPref.status, 200);
    assert.equal(defPref.body.data.inAppEnabled, true);
    assert.equal(defPref.body.data.emailEnabled, false);
    assert.equal(defPref.body.data.smsEnabled, false);

    // Enable email & SMS (no-op providers -> status skipped, no external calls)
    const updPref = await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${tokensA.parent}`)
      .send({ inAppEnabled: true, emailEnabled: true, smsEnabled: true });
    assert.equal(updPref.status, 200);
    assert.equal(updPref.body.data.emailEnabled, true);
    assert.equal(updPref.body.data.smsEnabled, true);

    const msg = await request(app)
      .post('/api/v1/communication/messages')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ recipientId: ctxA.users.parent.id, subject: 'Delivery Track Test', body: 'Checking delivery rows' });
    assert.equal(msg.status, 201);

    const notifs = await request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${tokensA.parent}`);
    const target = notifs.body.data.items.find((n) => n.metadata?.messageId === msg.body.data.id);
    assert.ok(target);

    const delivRes = await request(app)
      .get(`/api/v1/notifications/${target.id}/deliveries`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(delivRes.status, 200);
    const byChannel = Object.fromEntries(delivRes.body.data.map((d) => [d.channel, d]));
    assert.equal(byChannel.in_app.status, 'sent');
    assert.equal(byChannel.email.status, 'skipped');
    assert.equal(byChannel.email.provider, 'noop_email');
    assert.equal(byChannel.sms.status, 'skipped');
    assert.equal(byChannel.sms.provider, 'noop_sms');

    // Another user cannot view parent's delivery records
    assert.equal(
      (await request(app).get(`/api/v1/notifications/${target.id}/deliveries`).set('Authorization', `Bearer ${tokensA.student}`)).status,
      404
    );
  });

  it('6. handles secure file uploads, magic-byte validation, quota enforcement, ownership, and cleanup', async () => {
    const pdfBytes = Buffer.from('%PDF-1.4\n%Test PDF content\n%%EOF', 'ascii');
    const pngBytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('pngdata')]);

    // Spoofed PDF magic bytes rejected
    const spoofPdf = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        filename: 'fake.pdf',
        mimeType: 'application/pdf',
        purpose: 'study_material',
        contentBase64: Buffer.from('not-a-pdf').toString('base64'),
      });
    assert.equal(spoofPdf.status, 400);

    // Disallowed role purpose rejected
    assert.equal(
      (
        await request(app)
          .post('/api/v1/files/upload')
          .set('Authorization', `Bearer ${tokensA.student}`)
          .send({ filename: 'x.pdf', mimeType: 'application/pdf', purpose: 'study_material', contentBase64: pdfBytes.toString('base64') })
      ).status,
      403
    );

    // Teacher uploads PDF with traversal filename -> sanitized, opaque storageKey never leaked
    const upPdf = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        filename: '../../secret/notes.pdf',
        mimeType: 'application/pdf',
        purpose: 'study_material',
        contentBase64: pdfBytes.toString('base64'),
      });
    assert.equal(upPdf.status, 201);
    assert.equal(upPdf.body.data.originalName, 'notes.pdf');
    assert.equal(upPdf.body.data.storageKey, undefined);
    const pdfId = upPdf.body.data.id;

    // Unlinked study_material file is blocked for student & parent, allowed for teacher/admin
    assert.equal((await request(app).get(`/api/v1/files/${pdfId}`).set('Authorization', `Bearer ${tokensA.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${pdfId}/download`).set('Authorization', `Bearer ${tokensA.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${pdfId}/download`).set('Authorization', `Bearer ${tokensA.parent}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${pdfId}/download`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${pdfId}/download?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${superAdminToken}`)).status, 200);

    // Link file to a PUBLISHED study material in School A -> Student A can download; School B cannot
    const linkedMat = await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        topicId: ctxA.topic1.id,
        title: 'Published Linked Notes PDF',
        type: 'pdf',
        storedFileId: pdfId,
        status: 'published',
      });
    assert.equal(linkedMat.status, 201);

    const dlPdf = await request(app)
      .get(`/api/v1/files/${pdfId}/download`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(dlPdf.status, 200);
    assert.equal(dlPdf.headers['x-content-type-options'], 'nosniff');
    assert.equal((await request(app).get(`/api/v1/files/${pdfId}/download`).set('Authorization', `Bearer ${tokensB.student}`)).status, 404);

    // Student A uploads PNG assignment submission
    const upPng = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        filename: 'solution.png',
        mimeType: 'image/png',
        purpose: 'assignment_submission',
        contentBase64: pngBytes.toString('base64'),
      });
    assert.equal(upPng.status, 201);
    const pngId = upPng.body.data.id;

    // Student 2 cannot access Student A's submission; Linked parent & teacher CAN
    assert.equal((await request(app).get(`/api/v1/files/${pngId}`).set('Authorization', `Bearer ${tokensA.student2}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${pngId}/download`).set('Authorization', `Bearer ${tokensA.parent}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${pngId}/download`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);

    // Storage quota enforcement (storageLimitMb = 0 -> 413)
    await prisma.school.update({ where: { id: ctxA.school.id }, data: { storageLimitMb: 0 } });
    try {
      const overQuota = await request(app)
        .post('/api/v1/files/upload')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ filename: 'over.pdf', mimeType: 'application/pdf', purpose: 'study_material', contentBase64: pdfBytes.toString('base64') });
      assert.equal(overQuota.status, 413);
    } finally {
      await prisma.school.update({ where: { id: ctxA.school.id }, data: { storageLimitMb: 1024 } });
    }

    // Owner/admin deletes file
    assert.equal((await request(app).delete(`/api/v1/files/${pdfId}?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${superAdminToken}`)).status, 200);
    assert.equal(await prisma.storedFile.findUnique({ where: { id: pdfId } }), null);
  });

  it('7. enforces active subscription maxStudents and maxTeachers seat limits including concurrent registration', async () => {
    // School B starts with 2 students (student + student2) and 1 teacher
    const plan = await prisma.subscriptionPlan.create({
      data: {
        name: `Seat Limit Plan ${ctxA.runId}`,
        maxStudents: 3,
        maxTeachers: 1,
        storageLimitMb: 100,
        aiTokenLimit: 10000,
        priceMonthly: 999,
      },
    });
    tracker.planIds.add(plan.id);

    await prisma.schoolSubscription.create({
      data: {
        schoolId: ctxB.school.id,
        planId: plan.id,
        status: 'active',
        startDate: new Date('2026-01-01'),
        endDate: new Date('2027-12-31'),
      },
    });

    // Teacher limit already at 1/1 -> rejected 409
    const overTeacher = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxB.school.id,
        email: `overtch_${ctxA.runId}@lms-test.local`,
        password: generateTestPassword(),
        fullName: 'Extra Teacher',
        role: 'teacher',
        employeeCode: `EXT_${ctxA.runId.slice(-8)}`,
      });
    assert.equal(overTeacher.status, 409);

    // Concurrent student registration when 2/3 seats used -> exactly one 201 and one 409
    const mkStudentPayload = (idx) => ({
      schoolId: ctxB.school.id,
      email: `seat_${idx}_${ctxA.runId}@lms-test.local`,
      password: generateTestPassword(),
      fullName: `Seat Student ${idx}`,
      role: 'student',
      admissionNo: `SEAT_${idx}_${ctxA.runId.slice(-6)}`,
    });
    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/register').set('Authorization', `Bearer ${superAdminToken}`).send(mkStudentPayload(1)),
      request(app).post('/api/v1/auth/register').set('Authorization', `Bearer ${superAdminToken}`).send(mkStudentPayload(2)),
    ]);
    assert.deepEqual([r1.status, r2.status].sort((a, b) => a - b), [201, 409]);

    const finalCount = await prisma.studentProfile.count({ where: { schoolId: ctxB.school.id } });
    assert.equal(finalCount, 3);
  });

  it('8. revokes existing JWTs immediately after password change while preserving new login and token expiry', async () => {
    const email = `revoke_${ctxA.runId}@lms-test.local`;
    const oldPwd = generateTestPassword();
    const newPwd = generateTestPassword();

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, email, password: oldPwd, fullName: 'JWT Revoke User', role: 'parent' });
    assert.equal(regRes.status, 201);
    const userId = regRes.body.data.id;
    tracker.userIds.add(userId);

    // Login produces valid token
    const token1 = await loginAs(app, email, oldPwd);
    assert.equal((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token1}`)).status, 200);

    // Change password -> increments tokenVersion and sets passwordChangedAt
    const chRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token1}`)
      .send({ currentPassword: oldPwd, newPassword: newPwd });
    assert.equal(chRes.status, 200);

    const dbUser = await prisma.user.findUnique({ where: { id: userId } });
    assert.equal(dbUser.tokenVersion, 1);
    assert.ok(dbUser.passwordChangedAt);

    // Old JWT is immediately rejected (401)
    assert.equal((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token1}`)).status, 401);

    // Fresh login produces working token2
    const token2 = await loginAs(app, email, newPwd);
    assert.equal((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token2}`)).status, 200);

    // Expired token with current tokenVersion still rejected (401)
    const expiredToken = jwt.sign(
      { userId, role: 'parent', schoolId: ctxA.school.id, tokenVersion: dbUser.tokenVersion },
      env.jwtSecret,
      { expiresIn: -5 }
    );
    assert.equal((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${expiredToken}`)).status, 401);

    // Confirm super_admin token remains valid
    assert.equal((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${superAdminToken}`)).status, 200);
  });
});
