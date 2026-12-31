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

describe('Phase D Step D1: Attendance, Timetable, Holiday & Calendar Security/Integrity', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let teacher2User;
  let teacher2Profile;
  let teacher2Token;
  let classTeacherOnlyUser;
  let classTeacherOnlyProfile;
  let classTeacherOnlyToken;
  let unlinkedParentUser;
  let unlinkedParentToken;
  let grade9Subject;
  let archivedSubject;
  let sectionC;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'pd1A');
    ctxB = await seedSchoolContext(prisma, tracker, 'pd1B', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    // Teacher 2 assigned ONLY to sectionB (no sectionA access)
    teacher2User = await prisma.user.create({
      data: {
        email: `pd1_t2_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Teacher Two D1',
        role: 'teacher',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    teacher2Profile = await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxA.school.id,
        employeeCode: `D1T2_${ctxA.runId.slice(-8)}`,
      },
    });
    await prisma.teacherSubjectAssignment.create({
      data: {
        teacherId: teacher2Profile.id,
        sectionId: ctxA.sectionB.id,
        subjectId: ctxA.subject.id,
        academicYearId: ctxA.academicYear.id,
      },
    });

    // Class-teacher-only user (no subject assignment) assigned as classTeacher of sectionC
    classTeacherOnlyUser = await prisma.user.create({
      data: {
        email: `pd1_ct_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Class Teacher D1',
        role: 'teacher',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(classTeacherOnlyUser.id);
    classTeacherOnlyProfile = await prisma.teacherProfile.create({
      data: {
        userId: classTeacherOnlyUser.id,
        schoolId: ctxA.school.id,
        employeeCode: `D1CT_${ctxA.runId.slice(-8)}`,
      },
    });
    sectionC = await prisma.section.create({
      data: {
        classRoomId: ctxA.classRoom.id,
        name: 'C',
        classTeacherId: classTeacherOnlyUser.id,
      },
    });

    unlinkedParentUser = await prisma.user.create({
      data: {
        email: `pd1_up_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Unlinked Parent D1',
        role: 'parent',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(unlinkedParentUser.id);

    // Grade 9 subject (mismatch with Class 10 sectionA) & archived Class 10 subject
    grade9Subject = await prisma.subject.create({
      data: {
        gradeLevelId: ctxA.grade9.id,
        schoolId: ctxA.school.id,
        name: 'Grade 9 Science',
        code: `G9S_${ctxA.runId.slice(-8).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(grade9Subject.id);

    archivedSubject = await prisma.subject.create({
      data: {
        gradeLevelId: ctxA.grade10.id,
        schoolId: ctxA.school.id,
        name: 'Archived Subject',
        code: `ARC_${ctxA.runId.slice(-8).toUpperCase()}`,
        isArchived: true,
        archivedAt: new Date(),
      },
    });
    tracker.subjectIds.add(archivedSubject.id);

    const superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    tokensA = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      student2: await loginAs(app, ctxA.users.student2.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    teacher2Token = await loginAs(app, teacher2User.email, ctxA.password);
    classTeacherOnlyToken = await loginAs(app, classTeacherOnlyUser.email, ctxA.password);
    unlinkedParentToken = await loginAs(app, unlinkedParentUser.email, ctxA.password);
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

  describe('1. Attendance Security & Section Integrity', () => {
    it('restricts teachers to assigned/class-teacher sections and rejects wrong-section and duplicate student IDs', async () => {
      // Teacher 1 (assigned to sectionA) marks Student A attendance -> 201
      const okMark = await request(app)
        .post('/api/v1/attendance/students/bulk')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          date: '2026-07-10',
          records: [{ studentId: ctxA.profiles.student.id, status: 'present' }],
        });
      assert.equal(okMark.status, 201);

      // Duplicate studentId rejected -> 400
      const dupMark = await request(app)
        .post('/api/v1/attendance/students/bulk')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          date: '2026-07-11',
          records: [
            { studentId: ctxA.profiles.student.id, status: 'present' },
            { studentId: ctxA.profiles.student.id, status: 'absent' },
          ],
        });
      assert.equal(dupMark.status, 400);

      // Marking Student B (sectionB) inside sectionA bulk request rejected -> 400
      const wrongSecStu = await request(app)
        .post('/api/v1/attendance/students/bulk')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          date: '2026-07-11',
          records: [{ studentId: ctxA.profiles.student2.id, status: 'present' }],
        });
      assert.equal(wrongSecStu.status, 400);
      assert.match(wrongSecStu.body.error, /section/i);

      // Teacher 2 (assigned ONLY to sectionB) cannot mark/list/summarize sectionA -> 403
      const t2MarkA = await request(app)
        .post('/api/v1/attendance/students/bulk')
        .set('Authorization', `Bearer ${teacher2Token}`)
        .send({
          sectionId: ctxA.sectionA.id,
          date: '2026-07-12',
          records: [{ studentId: ctxA.profiles.student.id, status: 'absent' }],
        });
      assert.equal(t2MarkA.status, 403);

      const t2ListDefault = await request(app)
        .get('/api/v1/attendance/students')
        .set('Authorization', `Bearer ${teacher2Token}`);
      assert.equal(t2ListDefault.status, 200);
      assert.equal(t2ListDefault.body.data.items.length, 0);

      assert.equal(
        (await request(app).get(`/api/v1/attendance/students?sectionId=${ctxA.sectionA.id}`).set('Authorization', `Bearer ${teacher2Token}`)).status,
        403
      );
      assert.equal(
        (await request(app).get(`/api/v1/attendance/students?studentId=${ctxA.profiles.student.id}`).set('Authorization', `Bearer ${teacher2Token}`)).status,
        403
      );
      assert.equal(
        (await request(app).get(`/api/v1/attendance/students/summary?studentId=${ctxA.profiles.student.id}`).set('Authorization', `Bearer ${teacher2Token}`)).status,
        403
      );

      // Teacher 1 CAN list & summarize Student A
      const t1List = await request(app)
        .get('/api/v1/attendance/students')
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(t1List.status, 200);
      assert.equal(t1List.body.data.items.length, 1);

      const t1Sum = await request(app)
        .get(`/api/v1/attendance/students/summary?studentId=${ctxA.profiles.student.id}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(t1Sum.status, 200);
      assert.equal(t1Sum.body.data.totalDays, 1);

      // Class-teacher-only user CAN access sectionC but NOT sectionA -> 200 / 403
      assert.equal(
        (await request(app).get(`/api/v1/attendance/students?sectionId=${sectionC.id}`).set('Authorization', `Bearer ${classTeacherOnlyToken}`)).status,
        200
      );
      assert.equal(
        (await request(app).get(`/api/v1/attendance/students?sectionId=${ctxA.sectionA.id}`).set('Authorization', `Bearer ${classTeacherOnlyToken}`)).status,
        403
      );

      // Cross-school teacher cannot access School A attendance -> 404
      assert.equal(
        (await request(app).get(`/api/v1/attendance/students/summary?studentId=${ctxA.profiles.student.id}`).set('Authorization', `Bearer ${tokensB.teacher}`)).status,
        404
      );
    });
  });

  describe('2. Timetable Security & Consistency', () => {
    it('enforces assignment, grade-level, archived-subject checks and role-scoped listTimetable', async () => {
      // Valid slot for sectionA (Teacher 1 assigned) -> 201
      const slotA = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          teacherId: ctxA.profiles.teacher.id,
          dayOfWeek: 1,
          startTime: '09:00',
          endTime: '09:45',
          room: 'Room 10A',
        });
      assert.equal(slotA.status, 201);

      // Valid slot for sectionB (Teacher 2 assigned) -> 201
      const slotB = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionB.id,
          subjectId: ctxA.subject.id,
          teacherId: teacher2Profile.id,
          dayOfWeek: 1,
          startTime: '10:00',
          endTime: '10:45',
          room: 'Room 10B',
        });
      assert.equal(slotB.status, 201);

      // Unassigned teacher for sectionA rejected -> 400
      const unassigned = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          teacherId: teacher2Profile.id,
          dayOfWeek: 2,
          startTime: '09:00',
          endTime: '09:45',
        });
      assert.equal(unassigned.status, 400);
      assert.match(unassigned.body.error, /not assigned/i);

      // Grade-level mismatch rejected -> 400
      const gradeMismatch = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionA.id,
          subjectId: grade9Subject.id,
          teacherId: ctxA.profiles.teacher.id,
          dayOfWeek: 2,
          startTime: '09:00',
          endTime: '09:45',
        });
      assert.equal(gradeMismatch.status, 400);
      assert.match(gradeMismatch.body.error, /grade level/i);

      // Archived subject rejected -> 400
      const archivedAttempt = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionA.id,
          subjectId: archivedSubject.id,
          teacherId: ctxA.profiles.teacher.id,
          dayOfWeek: 2,
          startTime: '09:00',
          endTime: '09:45',
        });
      assert.equal(archivedAttempt.status, 400);
      assert.match(archivedAttempt.body.error, /archived/i);

      // Updating slot to an unassigned teacher rejected -> 400
      const badUpdate = await request(app)
        .patch(`/api/v1/scheduling/timetable/${slotA.body.data.id}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, teacherId: teacher2Profile.id });
      assert.equal(badUpdate.status, 400);

      // Student A sees ONLY slotA, cannot request sectionB -> 403
      const stuList = await request(app)
        .get('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuList.status, 200);
      assert.deepEqual(stuList.body.data.map((s) => s.id), [slotA.body.data.id]);
      assert.equal(
        (await request(app).get(`/api/v1/scheduling/timetable?sectionId=${ctxA.sectionB.id}`).set('Authorization', `Bearer ${tokensA.student}`)).status,
        403
      );

      // Parent linked to Student A sees ONLY slotA; unlinked parent sees []; requesting sectionB -> 403
      const parList = await request(app)
        .get('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(parList.status, 200);
      assert.deepEqual(parList.body.data.map((s) => s.id), [slotA.body.data.id]);
      assert.equal(
        (await request(app).get(`/api/v1/scheduling/timetable?sectionId=${ctxA.sectionB.id}`).set('Authorization', `Bearer ${tokensA.parent}`)).status,
        403
      );
      const unlinkedList = await request(app)
        .get('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${unlinkedParentToken}`);
      assert.equal(unlinkedList.status, 200);
      assert.equal(unlinkedList.body.data.length, 0);

      // Teacher 1 sees ONLY slotA, cannot request Teacher 2 or sectionB -> 403
      const t1List = await request(app)
        .get('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(t1List.status, 200);
      assert.deepEqual(t1List.body.data.map((s) => s.id), [slotA.body.data.id]);
      assert.equal(
        (await request(app).get(`/api/v1/scheduling/timetable?teacherId=${teacher2Profile.id}`).set('Authorization', `Bearer ${tokensA.teacher}`)).status,
        403
      );
      assert.equal(
        (await request(app).get(`/api/v1/scheduling/timetable?sectionId=${ctxA.sectionB.id}`).set('Authorization', `Bearer ${tokensA.teacher}`)).status,
        403
      );
    });
  });

  describe('3. Holidays, Calendar Boundaries & Unified Calendar', () => {
    it('supports PATCH /holidays/:id, duplicate guard, academic-year bounds, date filters, and unified /calendar', async () => {
      // Holiday outside academic year (2026-04-01 to 2027-03-31) rejected -> 400
      const outHol = await request(app)
        .post('/api/v1/scheduling/holidays')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, academicYearId: ctxA.academicYear.id, title: 'Out of Year', date: '2025-12-25' });
      assert.equal(outHol.status, 400);

      // Create holiday inside academic year -> 201
      const h1 = await request(app)
        .post('/api/v1/scheduling/holidays')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, academicYearId: ctxA.academicYear.id, title: 'Summer Break', date: '2026-05-15' });
      assert.equal(h1.status, 201);

      const h2 = await request(app)
        .post('/api/v1/scheduling/holidays')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, academicYearId: ctxA.academicYear.id, title: 'Annual Holiday', date: '2026-10-20' });
      assert.equal(h2.status, 201);

      // Duplicate holiday date in same academic year -> 409
      const dupHol = await request(app)
        .post('/api/v1/scheduling/holidays')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, academicYearId: ctxA.academicYear.id, title: 'Dup Holiday', date: '2026-05-15' });
      assert.equal(dupHol.status, 409);

      // PATCH holiday: teacher forbidden (403), duplicate date (409), out-of-year (400), cross-school (403 for faculty), valid (200 + audit)
      assert.equal(
        (await request(app).patch(`/api/v1/scheduling/holidays/${h1.body.data.id}`).set('Authorization', `Bearer ${tokensA.teacher}`).send({ title: 'No' })).status,
        403
      );
      assert.equal(
        (await request(app).patch(`/api/v1/scheduling/holidays/${h1.body.data.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`).send({ schoolId: ctxA.school.id, date: '2026-10-20' })).status,
        409
      );
      assert.equal(
        (await request(app).patch(`/api/v1/scheduling/holidays/${h1.body.data.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`).send({ schoolId: ctxA.school.id, date: '2028-01-01' })).status,
        400
      );
      assert.equal(
        (await request(app).patch(`/api/v1/scheduling/holidays/${h1.body.data.id}`).set('Authorization', `Bearer ${tokensB.teacher}`).send({ title: 'Cross' })).status,
        403
      );

      const h1Updated = await request(app)
        .patch(`/api/v1/scheduling/holidays/${h1.body.data.id}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, title: 'Summer Break Updated', date: '2026-05-16', description: 'SENSITIVE_HOL_NOTE' });
      assert.equal(h1Updated.status, 200);
      assert.equal(h1Updated.body.data.title, 'Summer Break Updated');

      const audit = await prisma.auditLog.findFirst({
        where: { schoolId: ctxA.school.id, action: 'HOLIDAY_UPDATED', entityId: h1.body.data.id },
      });
      assert.ok(audit);
      assert.ok(!JSON.stringify(audit.metadata || {}).includes('SENSITIVE_HOL_NOTE'));

      // Calendar event outside academic year rejected -> 400
      const outEv = await request(app)
        .post('/api/v1/scheduling/calendar-events')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          academicYearId: ctxA.academicYear.id,
          title: 'Future Event',
          eventType: 'event',
          startDate: '2027-04-05',
          endDate: '2027-04-06',
        });
      assert.equal(outEv.status, 400);

      // Valid multi-day calendar event inside academic year
      const ev = await request(app)
        .post('/api/v1/scheduling/calendar-events')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          academicYearId: ctxA.academicYear.id,
          title: 'Midterm Review',
          eventType: 'meeting',
          startDate: '2026-08-01',
          endDate: '2026-08-05',
        });
      assert.equal(ev.status, 201);

      // Updating event outside academic year rejected -> 400
      const badEvPatch = await request(app)
        .patch(`/api/v1/scheduling/calendar-events/${ev.body.data.id}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, endDate: '2027-05-01' });
      assert.equal(badEvPatch.status, 400);

      // Invalid from/to range rejected -> 400
      assert.equal(
        (await request(app).get('/api/v1/scheduling/holidays?from=2026-10-01&to=2026-05-01').set('Authorization', `Bearer ${tokensA.student}`)).status,
        400
      );

      // Date-range filter includes spanning multi-day event & excludes out-of-range holiday
      const filteredCal = await request(app)
        .get('/api/v1/scheduling/calendar?from=2026-08-03&to=2026-11-01')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(filteredCal.status, 200);
      assert.equal(filteredCal.body.data.holidays.length, 1);
      assert.equal(filteredCal.body.data.holidays[0].id, h2.body.data.id);
      assert.equal(filteredCal.body.data.events.length, 1);
      assert.equal(filteredCal.body.data.events[0].id, ev.body.data.id);
      assert.equal(filteredCal.body.data.items.length, 2);
      assert.equal(filteredCal.body.data.items[0].kind, 'calendar_event');
      assert.equal(filteredCal.body.data.items[1].kind, 'holiday');

      // eventType filter excludes holidays from unified calendar
      const onlyMeetings = await request(app)
        .get('/api/v1/scheduling/calendar?eventType=meeting')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(onlyMeetings.status, 200);
      assert.equal(onlyMeetings.body.data.holidays.length, 0);
      assert.equal(onlyMeetings.body.data.events.length, 1);

      // Cross-school isolation on unified calendar
      const calB = await request(app)
        .get('/api/v1/scheduling/calendar')
        .set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(calB.status, 200);
      assert.equal(calB.body.data.items.length, 0);
    });
  });
});
