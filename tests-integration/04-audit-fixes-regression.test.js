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

describe('Integration Regression: Five Backend Audit Fixes', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let superAdminToken;
  let teacher2User;
  let teacher2Profile;
  let teacher2Token;
  let sectionC;
  let student3User;
  let student3Profile;
  let unlinkedParentUser;
  let unlinkedParentToken;
  let subject2;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'regA');
    ctxB = await seedSchoolContext(prisma, tracker, 'regB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    // Extra teacher in School A assigned ONLY to subject2 in sectionB
    teacher2User = await prisma.user.create({
      data: {
        email: `teacher2_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Second Teacher',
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
        name: 'Science',
        code: `SCI_${ctxA.runId.slice(-8).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(subject2.id);

    await prisma.teacherSubjectAssignment.createMany({
      data: [
        {
          teacherId: teacher2Profile.id,
          sectionId: ctxA.sectionB.id,
          subjectId: subject2.id,
          academicYearId: ctxA.academicYear.id,
        },
        {
          teacherId: teacher2Profile.id,
          sectionId: ctxA.sectionA.id,
          subjectId: subject2.id,
          academicYearId: ctxA.academicYear.id,
        },
        {
          teacherId: ctxA.profiles.teacher.id,
          sectionId: ctxA.sectionB.id,
          subjectId: ctxA.subject.id,
          academicYearId: ctxA.academicYear.id,
        },
      ],
    });

    // Section C + unrelated Student 3 + Parent with zero linked children
    sectionC = await prisma.section.create({
      data: { classRoomId: ctxA.classRoom.id, name: 'C' },
    });
    student3User = await prisma.user.create({
      data: {
        email: `student3_${ctxA.runId}@lms-test.local`,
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
        email: `unlinkedparent_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Parent Without Links',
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
    teacher2Token = await loginAs(app, teacher2User.email, ctxA.password);
    unlinkedParentToken = await loginAs(app, unlinkedParentUser.email, ctxA.password);
    tokensB = {
      teacher: await loginAs(app, ctxB.users.teacher.email, ctxB.password),
    };
  });

  after(async () => {
    try {
      // Ensure school is active before teardown if any test left it inactive
      if (ctxA?.school?.id) {
        await prisma.school.update({ where: { id: ctxA.school.id }, data: { isActive: true } }).catch(() => {});
      }
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. rejects login for users in inactive schools while preserving super_admin login', async () => {
    // Deactivate School B (keeps School A active for other tests)
    await prisma.school.update({ where: { id: ctxB.school.id }, data: { isActive: false } });
    try {
      for (const user of [
        ctxB.users.teacher,
        ctxB.users.student,
        ctxB.users.parent,
      ]) {
        const res = await request(app)
          .post('/api/v1/auth/login')
          .send({ email: user.email, password: ctxB.password });
        assert.equal(res.status, 403, `${user.role} should be rejected when school is inactive`);
        assert.equal(res.body.success, false);
        assert.equal(res.body.data, undefined);
      }

      // Invalid password still returns 401 (does not leak school active status)
      const wrongPwd = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: ctxB.users.student.email, password: 'WrongPassword123!' });
      assert.equal(wrongPwd.status, 401);

      // Audit log captured inactive-school login rejection
      const audit = await prisma.auditLog.findFirst({
        where: {
          schoolId: ctxB.school.id,
          userId: ctxB.users.student.id,
          action: 'AUTH_LOGIN_FAILED',
          metadata: { path: ['reason'], equals: 'school_inactive' },
        },
        orderBy: { createdAt: 'desc' },
      });
      assert.ok(audit);
      assert.equal(audit.metadata?.reason, 'school_inactive');

      // super_admin login still works normally
      const superRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: ctxA.users.superAdmin.email, password: ctxA.password });
      assert.equal(superRes.status, 200);
      assert.equal(typeof superRes.body.data.token, 'string');
    } finally {
      await prisma.school.update({ where: { id: ctxB.school.id }, data: { isActive: true } });
    }

    // Re-activating allows login again
    const reactivated = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ctxB.users.student.email, password: ctxB.password });
    assert.equal(reactivated.status, 200);
  });

  it('2. detects timetable overlaps for sections and teachers on create, update, and concurrent requests', async () => {
    // Create baseline slot: Day 3, 09:00-09:45, Section A, Teacher 1
    const base = await request(app)
      .post('/api/v1/scheduling/timetable')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        teacherId: ctxA.profiles.teacher.id,
        dayOfWeek: 3,
        startTime: '09:00',
        endTime: '09:45',
        room: 'R1',
      });
    assert.equal(base.status, 201);
    const baseId = base.body.data.id;

    // Overlapping section slot (different teacher) -> 409
    const secOverlap = await request(app)
      .post('/api/v1/scheduling/timetable')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        sectionId: ctxA.sectionA.id,
        subjectId: subject2.id,
        teacherId: teacher2Profile.id,
        dayOfWeek: 3,
        startTime: '09:30',
        endTime: '10:15',
      });
    assert.equal(secOverlap.status, 409);
    assert.match(secOverlap.body.error, /Section already has an overlapping timetable slot/);

    // Overlapping teacher slot (different section) -> 409
    const teacherOverlap = await request(app)
      .post('/api/v1/scheduling/timetable')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        sectionId: ctxA.sectionB.id,
        subjectId: ctxA.subject.id,
        teacherId: ctxA.profiles.teacher.id,
        dayOfWeek: 3,
        startTime: '08:45',
        endTime: '09:15',
      });
    assert.equal(teacherOverlap.status, 409);
    assert.match(teacherOverlap.body.error, /Teacher is already assigned to an overlapping timetable slot/);

    // Adjacent back-to-back slot 09:45-10:30 -> ALLOWED (201)
    const adjacent = await request(app)
      .post('/api/v1/scheduling/timetable')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        teacherId: ctxA.profiles.teacher.id,
        dayOfWeek: 3,
        startTime: '09:45',
        endTime: '10:30',
      });
    assert.equal(adjacent.status, 201);
    const adjacentId = adjacent.body.data.id;

    // Updating base slot room only (same time) -> ALLOWED (200)
    const sameTimeUpdate = await request(app)
      .patch(`/api/v1/scheduling/timetable/${baseId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, room: 'R1-Updated' });
    assert.equal(sameTimeUpdate.status, 200);

    // Updating adjacent slot to overlap base slot -> 409
    const badUpdate = await request(app)
      .patch(`/api/v1/scheduling/timetable/${adjacentId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, startTime: '09:30' });
    assert.equal(badUpdate.status, 409);

    // Updating slot to use cross-school subject -> 404
    const crossSubUpdate = await request(app)
      .patch(`/api/v1/scheduling/timetable/${baseId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, subjectId: ctxB.subject.id });
    assert.equal(crossSubUpdate.status, 404);

    // Concurrent creation of identical slot: exactly one 201 and one 409
    const payload = {
      schoolId: ctxA.school.id,
      sectionId: ctxA.sectionA.id,
      subjectId: ctxA.subject.id,
      teacherId: ctxA.profiles.teacher.id,
      dayOfWeek: 4,
      startTime: '11:00',
      endTime: '11:45',
      room: 'RaceRoom',
    };
    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/scheduling/timetable').set('Authorization', `Bearer ${superAdminToken}`).send(payload),
      request(app).post('/api/v1/scheduling/timetable').set('Authorization', `Bearer ${superAdminToken}`).send(payload),
    ]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const day4Count = await prisma.timetableSlot.count({
      where: {
        schoolId: ctxA.school.id,
        sectionId: ctxA.sectionA.id,
        dayOfWeek: 4,
        startTime: '11:00',
      },
    });
    assert.equal(day4Count, 1);
  });

  it('3. enforces teacher teaching-assignment permissions on assessment and assignment grading', async () => {
    // --- Assessment attempt grading ---
    const aRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Teacher Grading Scope Test',
        type: 'unit_test',
        durationMinutes: 20,
        totalMarks: 10,
      });
    assert.equal(aRes.status, 201);
    const assessmentId = aRes.body.data.id;

    const qRes = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ questionType: 'short_answer', prompt: 'Explain concept', marks: 10, orderIndex: 1 });
    assert.equal(qRes.status, 201);

    await request(app)
      .post(`/api/v1/assessments/${assessmentId}/publish`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);

    const att = await request(app)
      .post('/api/v1/attempts')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ assessmentId });
    assert.equal(att.status, 201);

    await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ responses: [{ questionId: qRes.body.data.id, answer: 'My response' }] });

    // Unassigned teacher in SAME school -> 403
    const unauthTeacherGrade = await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/grade`)
      .set('Authorization', `Bearer ${teacher2Token}`)
      .send({ grades: [{ questionId: qRes.body.data.id, marksAwarded: 7 }] });
    assert.equal(unauthTeacherGrade.status, 403);

    // Cross-school teacher -> 404
    const crossTeacherGrade = await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/grade`)
      .set('Authorization', `Bearer ${tokensB.teacher}`)
      .send({ grades: [{ questionId: qRes.body.data.id, marksAwarded: 7 }] });
    assert.equal(crossTeacherGrade.status, 404);

    // Assigned teacher -> 200
    const authTeacherGrade = await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ grades: [{ questionId: qRes.body.data.id, marksAwarded: 8 }] });
    assert.equal(authTeacherGrade.status, 200);

    // Admin remains allowed -> 200
    const adminGrade = await request(app)
      .post(`/api/v1/attempts/${att.body.data.id}/grade`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, grades: [{ questionId: qRes.body.data.id, marksAwarded: 9 }] });
    assert.equal(adminGrade.status, 200);

    // --- Assignment submission grading ---
    const asgRes = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Grading Scope Homework',
        description: 'Submit work',
        dueDate: '2026-09-01',
        maxMarks: 20,
      });
    assert.equal(asgRes.status, 201);

    const subRes = await request(app)
      .post(`/api/v1/assignments/${asgRes.body.data.id}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ submissionText: 'Homework answer' });
    assert.equal(subRes.status, 201);

    const unauthAsgGrade = await request(app)
      .post(`/api/v1/assignments/${asgRes.body.data.id}/submissions/${subRes.body.data.id}/grade`)
      .set('Authorization', `Bearer ${teacher2Token}`)
      .send({ marks: 15 });
    assert.equal(unauthAsgGrade.status, 403);

    const crossAsgGrade = await request(app)
      .post(`/api/v1/assignments/${asgRes.body.data.id}/submissions/${subRes.body.data.id}/grade`)
      .set('Authorization', `Bearer ${tokensB.teacher}`)
      .send({ marks: 15 });
    assert.equal(crossAsgGrade.status, 404);

    const authAsgGrade = await request(app)
      .post(`/api/v1/assignments/${asgRes.body.data.id}/submissions/${subRes.body.data.id}/grade`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ marks: 18, feedback: 'Good job' });
    assert.equal(authAsgGrade.status, 200);

    const adminAsgGrade = await request(app)
      .post(`/api/v1/assignments/${asgRes.body.data.id}/submissions/${subRes.body.data.id}/grade`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, marks: 19, feedback: 'Reviewed by admin' });
    assert.equal(adminAsgGrade.status, 200);
  });

  it('4. scopes parent assessment visibility strictly to linked children including multi-child parents', async () => {
    async function createPublishedAssessment(title, sectionId) {
      const a = await request(app)
        .post('/api/v1/assessments')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          subjectId: ctxA.subject.id,
          sectionId,
          title,
          type: 'practice',
          durationMinutes: 15,
          totalMarks: 10,
        });
      assert.equal(a.status, 201);
      await request(app)
        .post(`/api/v1/assessments/${a.body.data.id}/questions`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id, questionType: 'mcq', prompt: 'Q?', options: ['A', 'B'], correctAnswer: 'A', marks: 10, orderIndex: 1 });
      const pub = await request(app)
        .post(`/api/v1/assessments/${a.body.data.id}/publish`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(pub.status, 200);
      return pub.body.data;
    }

    const aSecA = await createPublishedAssessment('ParentVis SecA', ctxA.sectionA.id);
    const aSecB = await createPublishedAssessment('ParentVis SecB', ctxA.sectionB.id);
    const aSecC = await createPublishedAssessment('ParentVis SecC', sectionC.id);
    const aAll = await createPublishedAssessment('ParentVis All', null);

    // Parent with NO linked children sees zero assessments and cannot open section A assessment
    const noneList = await request(app)
      .get('/api/v1/assessments?limit=100')
      .set('Authorization', `Bearer ${unlinkedParentToken}`);
    assert.equal(noneList.status, 200);
    assert.equal(noneList.body.data.items.length, 0);

    const noneGet = await request(app)
      .get(`/api/v1/assessments/${aSecA.id}`)
      .set('Authorization', `Bearer ${unlinkedParentToken}`);
    assert.equal(noneGet.status, 403);

    // Single-child parent (linked to student in Section A only)
    const oneList = await request(app)
      .get('/api/v1/assessments?limit=100')
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(oneList.status, 200);
    const oneIds = oneList.body.data.items.map((x) => x.id);
    assert.ok(oneIds.includes(aSecA.id));
    assert.ok(oneIds.includes(aAll.id));
    assert.ok(!oneIds.includes(aSecB.id));
    assert.ok(!oneIds.includes(aSecC.id));

    const forbiddenSecB = await request(app)
      .get(`/api/v1/assessments/${aSecB.id}`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(forbiddenSecB.status, 403);

    // Link second child in Section B -> parent now sees A, B, and school-wide, but NOT C
    await prisma.parentStudent.create({
      data: { parentId: ctxA.users.parent.id, studentId: ctxA.profiles.student2.id, relationship: 'father' },
    });

    const multiList = await request(app)
      .get('/api/v1/assessments?limit=100')
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(multiList.status, 200);
    const multiIds = multiList.body.data.items.map((x) => x.id);
    assert.ok(multiIds.includes(aSecA.id));
    assert.ok(multiIds.includes(aSecB.id));
    assert.ok(multiIds.includes(aAll.id));
    assert.ok(!multiIds.includes(aSecC.id));

    // Filter by specific linked child returns only that child's section + school-wide
    const childBOnly = await request(app)
      .get(`/api/v1/assessments?studentId=${ctxA.profiles.student2.id}&limit=100`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(childBOnly.status, 200);
    const childBIds = childBOnly.body.data.items.map((x) => x.id);
    assert.ok(childBIds.includes(aSecB.id));
    assert.ok(childBIds.includes(aAll.id));
    assert.ok(!childBIds.includes(aSecA.id));
    assert.ok(!childBIds.includes(aSecC.id));

    // Explicitly querying unrelated student or unrelated section -> 403
    const unrelatedStudent = await request(app)
      .get(`/api/v1/assessments?studentId=${student3Profile.id}`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(unrelatedStudent.status, 403);

    const unrelatedSection = await request(app)
      .get(`/api/v1/assessments?sectionId=${sectionC.id}`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(unrelatedSection.status, 403);

    const forbiddenSecC = await request(app)
      .get(`/api/v1/assessments/${aSecC.id}`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(forbiddenSecC.status, 403);

    // Student A and Teacher behaviors preserved
    const stuList = await request(app)
      .get('/api/v1/assessments?limit=100')
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuList.status, 200);
    const stuIds = stuList.body.data.items.map((x) => x.id);
    assert.ok(stuIds.includes(aSecA.id));
    assert.ok(stuIds.includes(aAll.id));
    assert.ok(!stuIds.includes(aSecC.id));

    // Teacher sees only assigned section/subject assessments (not unassigned Section C)
    const teacherList = await request(app)
      .get('/api/v1/assessments?limit=100')
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(teacherList.status, 200);
    const teacherIds = teacherList.body.data.items.map((x) => x.id);
    assert.ok(teacherIds.includes(aSecA.id));
    assert.ok(teacherIds.includes(aAll.id));
    assert.ok(!teacherIds.includes(aSecC.id));
  });

  it('5. writes audit logs for timetable, holiday, and calendar event create, update, and delete', async () => {
    // Timetable create -> update -> delete
    const ttCreate = await request(app)
      .post('/api/v1/scheduling/timetable')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        sectionId: ctxA.sectionB.id,
        subjectId: subject2.id,
        teacherId: teacher2Profile.id,
        dayOfWeek: 5,
        startTime: '14:00',
        endTime: '14:45',
        room: 'Lab 2',
      });
    assert.equal(ttCreate.status, 201);
    const ttId = ttCreate.body.data.id;

    const ttUpdate = await request(app)
      .patch(`/api/v1/scheduling/timetable/${ttId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, room: 'Lab 3' });
    assert.equal(ttUpdate.status, 200);

    const ttDelete = await request(app)
      .delete(`/api/v1/scheduling/timetable/${ttId}?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(ttDelete.status, 200);

    for (const action of ['TIMETABLE_SLOT_CREATED', 'TIMETABLE_SLOT_UPDATED', 'TIMETABLE_SLOT_DELETED']) {
      const log = await prisma.auditLog.findFirst({
        where: { schoolId: ctxA.school.id, userId: ctxA.users.superAdmin.id, action, entityId: ttId },
      });
      assert.ok(log, `Expected audit log ${action}`);
      assert.equal(log.entityType, 'TimetableSlot');
    }

    // Holiday create -> delete
    const sensitiveDesc = 'INTERNAL_NOTE_DO_NOT_LOG_123';
    const holCreate = await request(app)
      .post('/api/v1/scheduling/holidays')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        title: 'Founders Day',
        date: '2026-10-02',
        description: sensitiveDesc,
      });
    assert.equal(holCreate.status, 201);
    const holId = holCreate.body.data.id;

    const holDelete = await request(app)
      .delete(`/api/v1/scheduling/holidays/${holId}?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(holDelete.status, 200);

    for (const action of ['HOLIDAY_CREATED', 'HOLIDAY_DELETED']) {
      const log = await prisma.auditLog.findFirst({
        where: { schoolId: ctxA.school.id, userId: ctxA.users.superAdmin.id, action, entityId: holId },
      });
      assert.ok(log, `Expected audit log ${action}`);
      assert.equal(log.entityType, 'Holiday');
      assert.ok(!JSON.stringify(log.metadata || {}).includes(sensitiveDesc));
    }

    // Calendar event create -> update -> delete
    const evCreate = await request(app)
      .post('/api/v1/scheduling/calendar-events')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        title: 'Science Fair',
        eventType: 'event',
        startDate: '2026-11-01',
        endDate: '2026-11-02',
        description: sensitiveDesc,
      });
    assert.equal(evCreate.status, 201);
    const evId = evCreate.body.data.id;

    const evUpdate = await request(app)
      .patch(`/api/v1/scheduling/calendar-events/${evId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxA.school.id, title: 'Annual Science Fair' });
    assert.equal(evUpdate.status, 200);

    const evDelete = await request(app)
      .delete(`/api/v1/scheduling/calendar-events/${evId}?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(evDelete.status, 200);

    for (const action of ['CALENDAR_EVENT_CREATED', 'CALENDAR_EVENT_UPDATED', 'CALENDAR_EVENT_DELETED']) {
      const log = await prisma.auditLog.findFirst({
        where: { schoolId: ctxA.school.id, userId: ctxA.users.superAdmin.id, action, entityId: evId },
      });
      assert.ok(log, `Expected audit log ${action}`);
      assert.equal(log.entityType, 'CalendarEvent');
      assert.ok(!JSON.stringify(log.metadata || {}).includes(sensitiveDesc));
    }
  });
});
