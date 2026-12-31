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

describe('Integration Phase A: Cross-Module Security & Bug Fixes', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let teacher2User;
  let teacher2Profile;
  let teacher2Token;
  let subject2;
  let sectionC;
  let student3User;
  let student3Profile;
  let unlinkedParentUser;
  let unlinkedParentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'phAA');
    ctxB = await seedSchoolContext(prisma, tracker, 'phAB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    // Teacher 2 in School A assigned ONLY to subject2 in sectionB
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
        name: 'Chemistry',
        code: `CHM_${ctxA.runId.slice(-8).toUpperCase()}`,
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

    // Section C + unrelated student 3
    sectionC = await prisma.section.create({
      data: { classRoomId: ctxA.classRoom.id, name: 'C' },
    });
    student3User = await prisma.user.create({
      data: {
        email: `stu3_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Student C',
        role: 'student',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(student3User.id);
    student3Profile = await prisma.studentProfile.create({
      data: {
        userId: student3User.id,
        schoolId: ctxA.school.id,
        sectionId: sectionC.id,
        academicYearId: ctxA.academicYear.id,
        admissionNo: `ADM3_${ctxA.runId.slice(-10)}`,
      },
    });

    unlinkedParentUser = await prisma.user.create({
      data: {
        email: `unlinked_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Unlinked Parent',
        role: 'parent',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(unlinkedParentUser.id);

    const superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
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
      parent: await loginAs(app, ctxB.users.parent.email, ctxB.password),
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. restricts parent listLiveClasses strictly to linked children sections including multi-child parents', async () => {
    const mkLive = async (title, sectionId, subjectId, teacherId) => {
      const res = await request(app)
        .post('/api/v1/communication/live-classes')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          title,
          sectionId,
          subjectId,
          teacherId,
          meetingUrl: 'https://meet.example.com/phasea',
          scheduledStart: '2026-12-20T09:00:00Z',
          scheduledEnd: '2026-12-20T10:00:00Z',
        });
      assert.equal(res.status, 201);
      return res.body.data;
    };

    const lcA = await mkLive('Live Sec A', ctxA.sectionA.id, ctxA.subject.id, ctxA.profiles.teacher.id);
    const lcB = await mkLive('Live Sec B', ctxA.sectionB.id, subject2.id, teacher2Profile.id);
    const lcC = await mkLive('Live Sec C', sectionC.id, ctxA.subject.id, ctxA.profiles.teacher.id);

    // Unlinked parent sees zero live classes and cannot filter to sectionA
    const unlinkedList = await request(app)
      .get('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${unlinkedParentToken}`);
    assert.equal(unlinkedList.status, 200);
    assert.equal(unlinkedList.body.data.items.length, 0);
    assert.equal(
      (await request(app).get(`/api/v1/communication/live-classes?sectionId=${ctxA.sectionA.id}`).set('Authorization', `Bearer ${unlinkedParentToken}`)).status,
      403
    );

    // Single-child parent (linked to Student A in Section A) sees ONLY lcA
    const singleList = await request(app)
      .get('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(singleList.status, 200);
    const singleIds = singleList.body.data.items.map((x) => x.id);
    assert.deepEqual(singleIds, [lcA.id]);

    // Filtering by unrelated section or unrelated student -> 403
    assert.equal(
      (await request(app).get(`/api/v1/communication/live-classes?sectionId=${ctxA.sectionB.id}`).set('Authorization', `Bearer ${tokensA.parent}`)).status,
      403
    );
    assert.equal(
      (await request(app).get(`/api/v1/communication/live-classes?studentId=${student3Profile.id}`).set('Authorization', `Bearer ${tokensA.parent}`)).status,
      403
    );

    // Link second child in Section B -> parent now sees lcA and lcB, NOT lcC
    const link2 = await prisma.parentStudent.create({
      data: { parentId: ctxA.users.parent.id, studentId: ctxA.profiles.student2.id, relationship: 'father' },
    });
    try {
      const multiList = await request(app)
        .get('/api/v1/communication/live-classes')
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(multiList.status, 200);
      const multiIds = new Set(multiList.body.data.items.map((x) => x.id));
      assert.ok(multiIds.has(lcA.id));
      assert.ok(multiIds.has(lcB.id));
      assert.ok(!multiIds.has(lcC.id));

      // Filtering by student2 returns only lcB
      const child2Only = await request(app)
        .get(`/api/v1/communication/live-classes?studentId=${ctxA.profiles.student2.id}`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(child2Only.status, 200);
      assert.deepEqual(child2Only.body.data.items.map((x) => x.id), [lcB.id]);

      // Cross-school parent cannot see School A live classes
      const schoolBList = await request(app)
        .get('/api/v1/communication/live-classes')
        .set('Authorization', `Bearer ${tokensB.parent}`);
      assert.equal(schoolBList.status, 200);
      assert.ok(!schoolBList.body.data.items.some((x) => [lcA.id, lcB.id, lcC.id].includes(x.id)));
    } finally {
      await prisma.parentStudent.delete({ where: { id: link2.id } });
    }

    // Student & school_admin behaviors preserved
    const stuList = await request(app)
      .get('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.deepEqual(stuList.body.data.items.map((x) => x.id), [lcA.id]);

    const adminList = await request(app)
      .get(`/api/v1/communication/live-classes?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`);
    assert.equal(adminList.body.data.items.length, 3);
  });

  it('2. enforces teacher assignment authorization on assignment create, update, delete, list, and listSubmissions', async () => {
    // Teacher 1 creates assignment in assigned sectionA / subject
    const okCreate = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Teacher 1 Math HW',
        description: 'Assigned section work',
        dueDate: '2026-12-25T00:00:00Z',
        maxMarks: 20,
      });
    assert.equal(okCreate.status, 201);
    const asgAId = okCreate.body.data.id;

    // Teacher 2 cannot create assignment in sectionA / subject -> 403
    const unauthCreate = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${teacher2Token}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Unauthorized HW',
        description: 'Should fail',
        dueDate: '2026-12-25T00:00:00Z',
        maxMarks: 20,
      });
    assert.equal(unauthCreate.status, 403);

    // Admin creates assignment in sectionB / subject2 (Teacher 2's scope)
    const asgB = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        schoolId: ctxA.school.id,
        subjectId: subject2.id,
        sectionId: ctxA.sectionB.id,
        title: 'Section B Chem HW',
        description: 'Admin created',
        dueDate: '2026-12-25T00:00:00Z',
        maxMarks: 25,
      });
    assert.equal(asgB.status, 201);
    const asgBId = asgB.body.data.id;

    // Teacher 1 lists ONLY asgA; Teacher 2 lists ONLY asgB; School admin lists both
    const t1List = await request(app).get('/api/v1/assignments').set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.deepEqual(t1List.body.data.items.map((x) => x.id), [asgAId]);

    const t2List = await request(app).get('/api/v1/assignments').set('Authorization', `Bearer ${teacher2Token}`);
    assert.deepEqual(t2List.body.data.items.map((x) => x.id), [asgBId]);

    const adminList = await request(app).get(`/api/v1/assignments?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`);
    assert.equal(adminList.body.data.items.length, 2);

    // updateAssignmentSchema omits sectionId/subjectId so teacher cannot reassign assignment scope
    const unauthMove = await request(app)
      .patch(`/api/v1/assignments/${asgAId}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ sectionId: ctxA.sectionB.id, subjectId: subject2.id, title: 'Teacher 1 Math HW' });
    assert.equal(unauthMove.status, 200);
    assert.equal(unauthMove.body.data.sectionId, ctxA.sectionA.id);
    assert.equal(unauthMove.body.data.subjectId, ctxA.subject.id);

    // Teacher 2 cannot update, delete, or view submissions of asgA -> 403
    assert.equal(
      (await request(app).patch(`/api/v1/assignments/${asgAId}`).set('Authorization', `Bearer ${teacher2Token}`).send({ title: 'Hijack' })).status,
      403
    );
    assert.equal(
      (await request(app).delete(`/api/v1/assignments/${asgAId}`).set('Authorization', `Bearer ${teacher2Token}`)).status,
      403
    );
    assert.equal(
      (await request(app).get(`/api/v1/assignments/${asgAId}/submissions`).set('Authorization', `Bearer ${teacher2Token}`)).status,
      403
    );

    // Assigned Teacher 1 and school_admin CAN view submissions of asgA
    assert.equal((await request(app).get(`/api/v1/assignments/${asgAId}/submissions`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/assignments/${asgAId}/submissions?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`)).status, 200);

    // Teacher 1 can delete own assignment once done testing, or leave for cleanup; verify delete works when admin deletes asgB
    assert.equal((await request(app).delete(`/api/v1/assignments/${asgBId}?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`)).status, 200);
  });

  it('3. secures assignment_submission files against unassigned teachers, other students, unlinked parents, and UUID guessing', async () => {
    const pngBytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('submission-data')]);
    const upRes = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        filename: 'homework.png',
        mimeType: 'image/png',
        purpose: 'assignment_submission',
        contentBase64: pngBytes.toString('base64'),
      });
    assert.equal(upRes.status, 201);
    const fileId = upRes.body.data.id;

    // Student A (owner), linked parent, assigned Teacher 1, and School A admin CAN access
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensA.student}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensA.parent}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`)).status, 200);

    // Unassigned Teacher 2 CANNOT list, read metadata, or download Student A's submission file -> 403
    const t2Files = await request(app).get('/api/v1/files?purpose=assignment_submission').set('Authorization', `Bearer ${teacher2Token}`);
    assert.equal(t2Files.status, 200);
    assert.ok(!t2Files.body.data.items.some((f) => f.id === fileId));
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${teacher2Token}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${teacher2Token}`)).status, 403);

    // Other student, unlinked parent -> 403; cross-school admin -> 404
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensA.student2}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${unlinkedParentToken}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensB.teacher}`)).status, 404);

    // Link file to a Chemistry (subject2) assignment in Section A -> Teacher 1 (Math only in Section A) MUST now get 403!
    const chemAsgSecA = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        schoolId: ctxA.school.id,
        subjectId: subject2.id,
        sectionId: ctxA.sectionA.id,
        title: 'Section A Chemistry HW',
        description: 'Attach file',
        dueDate: '2026-12-28T00:00:00Z',
        maxMarks: 10,
      });
    assert.equal(chemAsgSecA.status, 201);
    const submitLinked = await request(app)
      .post(`/api/v1/assignments/${chemAsgSecA.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ submissionUrl: `http://localhost:3000/api/v1/files/${fileId}/download` });
    assert.equal(submitLinked.status, 201);

    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`)).status, 200);
  });

  it('4. sorts parent dashboard assessment feedback by actual timestamp and returns real question maxMarks', async () => {
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Feedback Order Assessment',
        type: 'unit_test',
        durationMinutes: 30,
        totalMarks: 15,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    const q1 = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'short_answer', prompt: 'Q1', marks: 6, orderIndex: 1 });
    const q2 = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'long_answer', prompt: 'Q2', marks: 9, orderIndex: 2 });
    assert.equal((await request(app).post(`/api/v1/assessments/${assessmentId}/publish`).set('Authorization', `Bearer ${tokensA.teacher}`)).status, 200);

    const att = await request(app).post('/api/v1/attempts').set('Authorization', `Bearer ${tokensA.student}`).send({ assessmentId });
    const attemptId = att.body.data.id;
    await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        responses: [
          { questionId: q1.body.data.id, answer: 'First response' },
          { questionId: q2.body.data.id, answer: 'Second response' },
        ],
      });

    // Grade Q1 first (older), wait briefly, then grade Q2 (newer)
    await request(app)
      .post(`/api/v1/attempts/${attemptId}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ grades: [{ questionId: q1.body.data.id, marksAwarded: 5, graderComment: 'Older feedback' }] });

    // Partially graded attempt must NOT expose assessment feedback on parent dashboard yet
    const midDash = await request(app).get('/api/v1/analytics/parent-dashboard').set('Authorization', `Bearer ${tokensA.parent}`);
    const midFeedback = midDash.body.data.children[0].teacherFeedback.filter((f) => f.source === 'assessment');
    assert.equal(midFeedback.length, 0);

    // Grade Q2 with explicitly later gradedAt timestamp
    await request(app)
      .post(`/api/v1/attempts/${attemptId}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ grades: [{ questionId: q2.body.data.id, marksAwarded: 7, graderComment: 'Newer feedback' }] });

    // Set deterministic timestamps on responses so ordering does not depend on UUID or clock resolution
    await prisma.questionResponse.update({
      where: { attemptId_questionId: { attemptId, questionId: q1.body.data.id } },
      data: { gradedAt: new Date('2026-12-30T10:00:00.000Z') },
    });
    await prisma.questionResponse.update({
      where: { attemptId_questionId: { attemptId, questionId: q2.body.data.id } },
      data: { gradedAt: new Date('2026-12-30T12:00:00.000Z') },
    });

    const dash = await request(app).get('/api/v1/analytics/parent-dashboard').set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(dash.status, 200);
    const feedback = dash.body.data.children[0].teacherFeedback.filter((f) => f.source === 'assessment');
    assert.equal(feedback.length, 2);
    assert.equal(feedback[0].comment, 'Newer feedback');
    assert.equal(feedback[0].marks, 7);
    assert.equal(feedback[0].maxMarks, 9);
    assert.equal(feedback[1].comment, 'Older feedback');
    assert.equal(feedback[1].marks, 5);
    assert.equal(feedback[1].maxMarks, 6);
  });
});
