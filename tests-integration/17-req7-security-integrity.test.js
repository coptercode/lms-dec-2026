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

describe('Integration Req 7 Phase 1: Assessment Security & Integrity Fixes', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let teacher2User;
  let teacher2Profile;
  let teacher2Token;
  let subject2;
  let subject2Ch1;
  let subject9;
  let classRoom9;
  let section9A;
  let student9User;
  let student9Profile;
  let student9Token;
  let unassignedStudentUser;
  let unassignedStudentToken;
  let foreignBoard;
  let foreignGrade10;
  let foreignGlobalSubject;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'r7sA');
    ctxB = await seedSchoolContext(prisma, tracker, 'r7sB', {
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
        name: 'Physics',
        code: `PHY_${ctxA.runId.slice(-8).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(subject2.id);

    subject2Ch1 = await prisma.chapter.create({
      data: { subjectId: subject2.id, title: 'Motion', orderIndex: 1 },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        teacherId: teacher2Profile.id,
        sectionId: ctxA.sectionB.id,
        subjectId: subject2.id,
        academicYearId: ctxA.academicYear.id,
      },
    });

    // Grade 9 classroom, section, subject, and student in School A
    subject9 = await prisma.subject.create({
      data: {
        gradeLevelId: ctxA.grade9.id,
        schoolId: ctxA.school.id,
        name: 'Grade 9 Math',
        code: `M9_${ctxA.runId.slice(-8).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(subject9.id);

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
        email: `stu9_${ctxA.runId}@lms-test.local`,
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
        admissionNo: `ADM9_${ctxA.runId.slice(-10)}`,
      },
    });

    // Student with no assigned section
    unassignedStudentUser = await prisma.user.create({
      data: {
        email: `unassigned_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Sectionless Student',
        role: 'student',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(unassignedStudentUser.id);
    await prisma.studentProfile.create({
      data: {
        userId: unassignedStudentUser.id,
        schoolId: ctxA.school.id,
        sectionId: null,
        academicYearId: ctxA.academicYear.id,
        admissionNo: `ADMU_${ctxA.runId.slice(-10)}`,
      },
    });

    // Separate board with global subject to verify board consistency
    foreignBoard = await prisma.board.create({
      data: {
        name: `Foreign Board ${ctxA.runId}`,
        code: `FB_${ctxA.runId.slice(-10).toUpperCase()}`,
      },
    });
    tracker.boardIds.add(foreignBoard.id);
    foreignGrade10 = await prisma.gradeLevel.create({
      data: { boardId: foreignBoard.id, gradeNumber: 10, name: 'Class 10' },
    });
    foreignGlobalSubject = await prisma.subject.create({
      data: {
        gradeLevelId: foreignGrade10.id,
        schoolId: null,
        name: 'Foreign Global Math',
        code: `FGM_${ctxA.runId.slice(-8).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(foreignGlobalSubject.id);

    const superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    tokensA = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      student2: await loginAs(app, ctxA.users.student2.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    teacher2Token = await loginAs(app, teacher2User.email, ctxA.password);
    student9Token = await loginAs(app, student9User.email, ctxA.password);
    unassignedStudentToken = await loginAs(app, unassignedStudentUser.email, ctxA.password);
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

  it('1. validates subjectId, chapterId, sectionId, board, and grade consistency on create and update', async () => {
    // Draft assessment created by Admin for School A
    const created = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        schoolId: ctxA.school.id,
        subjectId: ctxA.subject.id,
        chapterId: ctxA.chapter1.id,
        sectionId: ctxA.sectionA.id,
        title: 'Hierarchy Test Draft',
        type: 'unit_test',
        durationMinutes: 30,
        totalMarks: 10,
      });
    assert.equal(created.status, 201);
    const id = created.body.data.id;

    // Cross-school subjectId -> 404
    const crossSub = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, subjectId: ctxB.subject.id });
    assert.equal(crossSub.status, 404);

    // Cross-school sectionId -> 404
    const crossSec = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, sectionId: ctxB.sectionA.id });
    assert.equal(crossSec.status, 404);

    // Cross-school chapterId -> 400
    const crossCh = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, chapterId: ctxB.chapter1.id });
    assert.equal(crossCh.status, 400);

    // Mismatched chapterId (belongs to subject2, not ctxA.subject) -> 400
    const mismatchCh = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, chapterId: subject2Ch1.id });
    assert.equal(mismatchCh.status, 400);

    // Changing subjectId without changing chapterId -> 400
    const orphanCh = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, subjectId: subject2.id });
    assert.equal(orphanCh.status, 400);

    // Mismatched grade level section (Grade 9 section for Grade 10 subject) -> 400
    const mismatchGrade = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, sectionId: section9A.id });
    assert.equal(mismatchGrade.status, 400);

    // Foreign-board global subject -> 400
    const foreignBoardSub = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, subjectId: foreignGlobalSubject.id, chapterId: null });
    assert.equal(foreignBoardSub.status, 400);

    // Consistent update (subject2 + subject2Ch1 + sectionB) -> 200
    const validUpdate = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        schoolId: ctxA.school.id,
        subjectId: subject2.id,
        chapterId: subject2Ch1.id,
        sectionId: ctxA.sectionB.id,
      });
    assert.equal(validUpdate.status, 200);
    assert.equal(validUpdate.body.data.subjectId, subject2.id);
    assert.equal(validUpdate.body.data.chapterId, subject2Ch1.id);
    assert.equal(validUpdate.body.data.sectionId, ctxA.sectionB.id);
  });

  it('2. locks published assessments and questions from structural/grading edits while permitting safe metadata updates', async () => {
    const futureSchedule = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const created = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Lock Test Exam',
        type: 'unit_test',
        durationMinutes: 30,
        totalMarks: 10,
        scheduledAt: futureSchedule,
      });
    assert.equal(created.status, 201);
    const id = created.body.data.id;

    const qRes = await request(app)
      .post(`/api/v1/assessments/${id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        questionType: 'mcq',
        prompt: 'Original prompt?',
        options: ['A', 'B'],
        correctAnswer: 'A',
        marks: 10,
        orderIndex: 1,
      });
    assert.equal(qRes.status, 201);
    const qId = qRes.body.data.id;

    const pub = await request(app)
      .post(`/api/v1/assessments/${id}/publish`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(pub.status, 200);

    // Structural / grading / scope edits blocked after publish -> 409
    for (const payload of [
      { totalMarks: 20 },
      { durationMinutes: 60 },
      { type: 'term_exam' },
      { sectionId: ctxA.sectionB.id },
      { subjectId: subject2.id },
    ]) {
      const res = await request(app)
        .patch(`/api/v1/assessments/${id}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send(payload);
      assert.equal(res.status, 409, `Expected 409 for ${JSON.stringify(payload)}`);
    }

    // Question mutations blocked after publish -> 409
    assert.equal(
      (await request(app)
        .post(`/api/v1/assessments/${id}/questions`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ questionType: 'mcq', prompt: 'Extra?', options: ['A', 'B'], correctAnswer: 'A', marks: 5, orderIndex: 2 })).status,
      409
    );
    assert.equal(
      (await request(app)
        .patch(`/api/v1/assessments/${id}/questions/${qId}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ correctAnswer: 'B' })).status,
      409
    );
    assert.equal(
      (await request(app)
        .delete(`/api/v1/assessments/${id}/questions/${qId}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)).status,
      409
    );

    // Safe title update and rescheduling BEFORE attempts/start -> 200
    const rescheduled = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const safePatch = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ title: 'Lock Test Exam (Corrected Title)', totalMarks: 10, scheduledAt: rescheduled });
    assert.equal(safePatch.status, 200);
    assert.equal(safePatch.body.data.title, 'Lock Test Exam (Corrected Title)');

    // Move scheduledAt to the past in lms_test so exam window is open for attempt
    await prisma.assessment.update({
      where: { id },
      data: { scheduledAt: new Date(Date.now() - 60 * 1000) },
    });

    // Once a student starts an attempt, even rescheduling scheduledAt is blocked -> 409
    const att = await request(app)
      .post('/api/v1/attempts')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ assessmentId: id });
    assert.equal(att.status, 201);

    const lateReschedule = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ scheduledAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString() });
    assert.equal(lateReschedule.status, 409);

    // Still allow typo fix on title without altering exam rules
    const titleFix = await request(app)
      .patch(`/api/v1/assessments/${id}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ title: 'Lock Test Exam (Final Title)' });
    assert.equal(titleFix.status, 200);
  });

  it('3. enforces student section and grade-level access in listAssessments, getAssessment, and startAttempt', async () => {
    const mkPub = async (title, subjectId, sectionId) => {
      const a = await request(app)
        .post('/api/v1/assessments')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, subjectId, sectionId, title, type: 'practice', durationMinutes: 15, totalMarks: 10 });
      assert.equal(a.status, 201);
      await request(app)
        .post(`/api/v1/assessments/${a.body.data.id}/questions`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
      const pub = await request(app)
        .post(`/api/v1/assessments/${a.body.data.id}/publish`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(pub.status, 200);
      return pub.body.data;
    };

    const g10SecA = await mkPub('G10 SecA Only', ctxA.subject.id, ctxA.sectionA.id);
    const g10All = await mkPub('G10 All Sections', ctxA.subject.id, null);
    const g9All = await mkPub('G9 All Sections', subject9.id, null);

    // Grade 10 Section A student sees g10SecA and g10All, NOT g9All
    const stuAList = await request(app).get('/api/v1/assessments?limit=100').set('Authorization', `Bearer ${tokensA.student}`);
    const stuAIds = stuAList.body.data.items.map((x) => x.id);
    assert.ok(stuAIds.includes(g10SecA.id));
    assert.ok(stuAIds.includes(g10All.id));
    assert.ok(!stuAIds.includes(g9All.id));

    // Grade 10 Section A student CANNOT fetch or start Grade 9 assessment -> 403
    assert.equal((await request(app).get(`/api/v1/assessments/${g9All.id}`).set('Authorization', `Bearer ${tokensA.student}`)).status, 403);
    assert.equal((await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: g9All.id })).status, 403);

    // Grade 10 Section B student CANNOT fetch or start Section A assessment -> 403
    assert.equal((await request(app).get(`/api/v1/assessments/${g10SecA.id}`).set('Authorization', `Bearer ${tokensA.student2}`)).status, 403);
    assert.equal((await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student2}`).send({ assessmentId: g10SecA.id })).status, 403);

    // Grade 9 student sees g9All only, cannot access Grade 10 assessments
    const stu9List = await request(app).get('/api/v1/assessments?limit=100').set('Authorization', `Bearer ${student9Token}`);
    const stu9Ids = stu9List.body.data.items.map((x) => x.id);
    assert.ok(stu9Ids.includes(g9All.id));
    assert.ok(!stu9Ids.includes(g10SecA.id));
    assert.ok(!stu9Ids.includes(g10All.id));
    assert.equal((await request(app).get(`/api/v1/assessments/${g10All.id}`).set('Authorization', `Bearer ${student9Token}`)).status, 403);

    // Sectionless student sees ZERO assessments and cannot fetch/start any
    const emptyList = await request(app).get('/api/v1/assessments?limit=100').set('Authorization', `Bearer ${unassignedStudentToken}`);
    assert.equal(emptyList.status, 200);
    assert.equal(emptyList.body.data.items.length, 0);
    assert.equal((await request(app).get(`/api/v1/assessments/${g10SecA.id}`).set('Authorization', `Bearer ${unassignedStudentToken}`)).status, 403);
    assert.equal((await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${unassignedStudentToken}`).send({ assessmentId: g10All.id })).status, 403);
  });

  it('4. enforces consistent teacher assignment authorization across assessments and attempts', async () => {
    // Unassigned teacher cannot create assessment for another teacher's section/subject -> 403
    const unauthCreateSec = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${teacher2Token}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Unauthorized Create',
        type: 'practice',
        durationMinutes: 20,
        totalMarks: 10,
      });
    assert.equal(unauthCreateSec.status, 403);

    const unauthCreateGlobal = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${teacher2Token}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: null,
        title: 'Unauthorized Global Create',
        type: 'practice',
        durationMinutes: 20,
        totalMarks: 10,
      });
    assert.equal(unauthCreateGlobal.status, 403);

    // Teacher 1 creates draft assessment with answer key in Section A / Math
    const draft = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Teacher 1 Private Draft',
        type: 'unit_test',
        durationMinutes: 25,
        totalMarks: 10,
      });
    assert.equal(draft.status, 201);
    const draftId = draft.body.data.id;

    await request(app)
      .post(`/api/v1/assessments/${draftId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Secret Q?', options: ['X', 'Y'], correctAnswer: 'X', marks: 10, orderIndex: 1 });

    // Unassigned Teacher 2 cannot list or read Teacher 1's unpublished assessment or answer key
    const t2ListDraft = await request(app).get('/api/v1/assessments?limit=100').set('Authorization', `Bearer ${teacher2Token}`);
    assert.equal(t2ListDraft.status, 200);
    assert.ok(!t2ListDraft.body.data.items.some((a) => a.id === draftId));

    const t2GetDraft = await request(app).get(`/api/v1/assessments/${draftId}`).set('Authorization', `Bearer ${teacher2Token}`);
    assert.equal(t2GetDraft.status, 403);

    // Cross-school teacher gets 404
    const crossGet = await request(app).get(`/api/v1/assessments/${draftId}`).set('Authorization', `Bearer ${tokensB.teacher}`);
    assert.equal(crossGet.status, 404);

    // Teacher 1 publishes & Student A attempts
    await request(app).post(`/api/v1/assessments/${draftId}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);
    const att = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId: draftId });
    assert.equal(att.status, 201);
    const attemptId = att.body.data.id;

    // Unassigned Teacher 2 CANNOT list or read Student A's attempt (nor its answer key)
    const t2Attempts = await request(app).get('/api/v1/attempts?limit=100').set('Authorization', `Bearer ${teacher2Token}`);
    assert.equal(t2Attempts.status, 200);
    assert.ok(!t2Attempts.body.data.items.some((x) => x.id === attemptId));

    const t2GetAttempt = await request(app).get(`/api/v1/attempts/${attemptId}`).set('Authorization', `Bearer ${teacher2Token}`);
    assert.equal(t2GetAttempt.status, 403);

    // Cross-school teacher gets 404
    const crossAttempt = await request(app).get(`/api/v1/attempts/${attemptId}`).set('Authorization', `Bearer ${tokensB.teacher}`);
    assert.equal(crossAttempt.status, 404);

    // Assigned Teacher 1 CAN list and read the attempt (with correctAnswer)
    const t1Attempts = await request(app).get('/api/v1/attempts?limit=100').set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.ok(t1Attempts.body.data.items.some((x) => x.id === attemptId));

    const t1GetAttempt = await request(app).get(`/api/v1/attempts/${attemptId}`).set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(t1GetAttempt.status, 200);

    // Teacher 1 cannot move own draft assessment into Teacher 2's section/subject
    const draftMove = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Move Attempt Draft',
        type: 'practice',
        durationMinutes: 15,
        totalMarks: 10,
      });
    assert.equal(draftMove.status, 201);
    const moveRes = await request(app)
      .patch(`/api/v1/assessments/${draftMove.body.data.id}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ subjectId: subject2.id, sectionId: ctxA.sectionB.id });
    assert.equal(moveRes.status, 403);
  });

  it('5. rejects invalid numerical/matching answers and unknown/duplicate question IDs on submit and grade', async () => {
    const created = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Edge Case Grading Exam',
        type: 'unit_test',
        durationMinutes: 30,
        totalMarks: 15,
      });
    assert.equal(created.status, 201);
    const assessmentId = created.body.data.id;

    // Create another assessment to obtain a foreign questionId
    const other = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Other Assessment',
        type: 'practice',
        durationMinutes: 10,
        totalMarks: 5,
      });
    const otherQ = await request(app)
      .post(`/api/v1/assessments/${other.body.data.id}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'mcq', prompt: 'Other?', options: ['1', '2'], correctAnswer: '1', marks: 5, orderIndex: 1 });

    const qNum = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'numerical', prompt: 'Solve x - x', correctAnswer: 0, marks: 5, orderIndex: 1 });
    const qMatch = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'matching', prompt: 'Match capitals', correctAnswer: { India: 'Delhi', Japan: 'Tokyo' }, marks: 5, orderIndex: 2 });
    const qSubj = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'short_answer', prompt: 'Brief note', marks: 5, orderIndex: 3 });

    const pub = await request(app).post(`/api/v1/assessments/${assessmentId}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(pub.status, 200);

    // Attempt 1: unknown & duplicate questionId rejected BEFORE attempt closes
    const att1 = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId });
    assert.equal(att1.status, 201);
    const attemptId = att1.body.data.id;

    const unknownSub = await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        responses: [
          { questionId: qNum.body.data.id, answer: 0 },
          { questionId: otherQ.body.data.id, answer: '1' },
        ],
      });
    assert.equal(unknownSub.status, 400);

    const dupSub = await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        responses: [
          { questionId: qNum.body.data.id, answer: 0 },
          { questionId: qNum.body.data.id, answer: 1 },
        ],
      });
    assert.equal(dupSub.status, 400);

    // Attempt still in_progress; submit invalid numerical '' and empty matching {} -> 0 autoScore
    const badValSub = await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        responses: [
          { questionId: qNum.body.data.id, answer: '' },
          { questionId: qMatch.body.data.id, answer: {} },
          { questionId: qSubj.body.data.id, answer: 'Note' },
        ],
      });
    assert.equal(badValSub.status, 200);
    assert.equal(badValSub.body.data.autoScore, 0);

    // Duplicate & unknown questionId rejected on gradeAttempt
    const dupGrade = await request(app)
      .post(`/api/v1/attempts/${attemptId}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        grades: [
          { questionId: qSubj.body.data.id, marksAwarded: 3 },
          { questionId: qSubj.body.data.id, marksAwarded: 4 },
        ],
      });
    assert.equal(dupGrade.status, 400);

    const unknownGrade = await request(app)
      .post(`/api/v1/attempts/${attemptId}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        grades: [{ questionId: otherQ.body.data.id, marksAwarded: 2 }],
      });
    assert.equal(unknownGrade.status, 400);

    // Attempt 2: legitimate numerical 0 and case/whitespace-normalized matching -> full 10 autoScore
    const att2 = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId });
    const goodSub = await request(app)
      .post(`/api/v1/attempts/${att2.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        responses: [
          { questionId: qNum.body.data.id, answer: '0' },
          { questionId: qMatch.body.data.id, answer: { ' india ': 'DELHI', japan: ' tokyo ' } },
          { questionId: qSubj.body.data.id, answer: 'Good note' },
        ],
      });
    assert.equal(goodSub.status, 200);
    assert.equal(goodSub.body.data.autoScore, 10);

    const gradeOk = await request(app)
      .post(`/api/v1/attempts/${att2.body.data.id}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ grades: [{ questionId: qSubj.body.data.id, marksAwarded: 5 }] });
    assert.equal(gradeOk.status, 200);
    assert.equal(gradeOk.body.data.totalScore, 15);
    assert.equal(gradeOk.body.data.percentage, 100);
  });
});
