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

describe('Integration G/H/I: Assignments, Attendance, Timetable, and Database Integrity', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'opsA');
    ctxB = await seedSchoolContext(prisma, tracker, 'opsB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    tokensA = {
      super_admin: await loginAs(app, ctxA.users.superAdmin.email, ctxA.password),
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      student2: await loginAs(app, ctxA.users.student2.email, ctxA.password),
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

  describe('G. Assignments', () => {
    it('creates assignment, enforces section/school isolation, handles upsert submission, and grades with feedback', async () => {
      const createRes = await request(app)
        .post('/api/v1/assignments')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          subjectId: ctxA.subject.id,
          sectionId: ctxA.sectionA.id,
          title: 'Polynomials Worksheet',
          description: 'Complete exercises 1 through 10',
          dueDate: '2026-08-15',
          maxMarks: 25,
        });
      assert.equal(createRes.status, 201);
      const assignmentId = createRes.body.data.id;

      // Student in Section B cannot submit Section A assignment
      const wrongSec = await request(app)
        .post(`/api/v1/assignments/${assignmentId}/submit`)
        .set('Authorization', `Bearer ${tokensA.student2}`)
        .send({ submissionText: 'Wrong section submission' });
      assert.equal(wrongSec.status, 403);

      // Student in School B cannot submit or list submissions
      const crossSchool = await request(app)
        .post(`/api/v1/assignments/${assignmentId}/submit`)
        .set('Authorization', `Bearer ${tokensB.student}`)
        .send({ submissionText: 'Cross school attempt' });
      assert.equal(crossSchool.status, 404);

      // Student A submits, then resubmits (upsert -> single DB record)
      const sub1 = await request(app)
        .post(`/api/v1/assignments/${assignmentId}/submit`)
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ submissionText: 'Draft solution' });
      assert.equal(sub1.status, 201);

      const sub2 = await request(app)
        .post(`/api/v1/assignments/${assignmentId}/submit`)
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ submissionText: 'Final revised solution', submissionUrl: 'https://example.com/final.pdf' });
      assert.equal(sub2.status, 201);
      assert.equal(sub2.body.data.id, sub1.body.data.id);

      const dbSubCount = await prisma.assignmentSubmission.count({ where: { assignmentId } });
      assert.equal(dbSubCount, 1);

      // Marks above maxMarks rejected
      const overGrade = await request(app)
        .post(`/api/v1/assignments/${assignmentId}/submissions/${sub2.body.data.id}/grade`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ marks: 30, feedback: 'Too high' });
      assert.equal(overGrade.status, 400);

      // Valid grading persisted with audit log
      const graded = await request(app)
        .post(`/api/v1/assignments/${assignmentId}/submissions/${sub2.body.data.id}/grade`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ marks: 22.5, feedback: 'Well structured steps' });
      assert.equal(graded.status, 200);
      assert.equal(graded.body.data.marks, 22.5);
      assert.equal(graded.body.data.feedback, 'Well structured steps');
      assert.equal(graded.body.data.gradedById, ctxA.users.teacher.id);
      assert.ok(graded.body.data.gradedAt);

      const dbSub = await prisma.assignmentSubmission.findUnique({ where: { id: sub2.body.data.id } });
      assert.equal(dbSub.marks, 22.5);
      assert.equal(dbSub.feedback, 'Well structured steps');

      // Linked parent can view submission; parent without studentId fails 400
      const parentNoId = await request(app)
        .get(`/api/v1/assignments/${assignmentId}/submissions`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(parentNoId.status, 400);

      const parentOk = await request(app)
        .get(`/api/v1/assignments/${assignmentId}/submissions?studentId=${ctxA.profiles.student.id}`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(parentOk.status, 200);
      assert.equal(parentOk.body.data.length, 1);
      assert.equal(parentOk.body.data[0].marks, 22.5);
    });
  });

  describe('H. Attendance and Timetable', () => {
    it('marks student attendance in bulk, upserts duplicates, computes summary, and enforces permissions', async () => {
      // Cross-school studentId rejected
      const crossMark = await request(app)
        .post('/api/v1/attendance/students/bulk')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          date: '2026-07-01',
          records: [{ studentId: ctxB.profiles.student.id, status: 'present' }],
        });
      assert.equal(crossMark.status, 400);

      // Student cannot mark attendance
      const stuMark = await request(app)
        .post('/api/v1/attendance/students/bulk')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({
          sectionId: ctxA.sectionA.id,
          date: '2026-07-01',
          records: [{ studentId: ctxA.profiles.student.id, status: 'present' }],
        });
      assert.equal(stuMark.status, 403);

      // Mark 3 days: present, late, absent -> attended 2 / 3 = 66.67%
      for (const [date, status] of [
        ['2026-07-01', 'present'],
        ['2026-07-02', 'late'],
        ['2026-07-03', 'absent'],
      ]) {
        const res = await request(app)
          .post('/api/v1/attendance/students/bulk')
          .set('Authorization', `Bearer ${tokensA.teacher}`)
          .send({
            sectionId: ctxA.sectionA.id,
            date,
            records: [{ studentId: ctxA.profiles.student.id, status, remarks: `Day ${date}` }],
          });
        assert.equal(res.status, 201);
      }

      // Re-mark 2026-07-03 as present (upsert) -> 3 / 3 = 100%
      const upsertRes = await request(app)
        .post('/api/v1/attendance/students/bulk')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          date: '2026-07-03',
          records: [{ studentId: ctxA.profiles.student.id, status: 'present', remarks: 'Corrected' }],
        });
      assert.equal(upsertRes.status, 201);

      const dbCount = await prisma.studentAttendance.count({
        where: { studentId: ctxA.profiles.student.id },
      });
      assert.equal(dbCount, 3);

      const summaryRes = await request(app)
        .get('/api/v1/attendance/students/summary')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(summaryRes.status, 200);
      assert.equal(summaryRes.body.data.totalDays, 3);
      assert.equal(summaryRes.body.data.counts.present, 2);
      assert.equal(summaryRes.body.data.counts.late, 1);
      assert.equal(summaryRes.body.data.attendancePercentage, 100);

      // Admin marks teacher attendance; teacher cannot mark teacher attendance
      const teacherBlocked = await request(app)
        .post('/api/v1/attendance/teachers/bulk')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          date: '2026-07-01',
          records: [{ teacherId: ctxA.profiles.teacher.id, status: 'present' }],
        });
      assert.equal(teacherBlocked.status, 403);

      const adminTeacherMark = await request(app)
        .post('/api/v1/attendance/teachers/bulk')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          date: '2026-07-01',
          records: [{ teacherId: ctxA.profiles.teacher.id, status: 'present' }],
        });
      assert.equal(adminTeacherMark.status, 201);

      const teacherList = await request(app)
        .get('/api/v1/attendance/teachers')
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(teacherList.status, 200);
      assert.equal(teacherList.body.data.items.length, 1);
      assert.equal(teacherList.body.data.items[0].teacherId, ctxA.profiles.teacher.id);
    });

    it('creates and retrieves timetable entries, holidays, and calendar events with validation and school isolation', async () => {
      // Invalid time range rejected
      const badTime = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          teacherId: ctxA.profiles.teacher.id,
          dayOfWeek: 1,
          startTime: '10:00',
          endTime: '09:00',
        });
      assert.equal(badTime.status, 400);

      // Cross-school teacher rejected
      const crossTeacher = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          teacherId: ctxB.profiles.teacher.id,
          dayOfWeek: 1,
          startTime: '09:00',
          endTime: '09:45',
        });
      assert.equal(crossTeacher.status, 404);

      const slotRes = await request(app)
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
          room: 'Room 101',
        });
      assert.equal(slotRes.status, 201);

      const stuGet = await request(app)
        .get(`/api/v1/scheduling/timetable?sectionId=${ctxA.sectionA.id}`)
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuGet.status, 200);
      assert.equal(stuGet.body.data.length, 1);
      assert.equal(stuGet.body.data[0].room, 'Room 101');

      const otherSchoolGet = await request(app)
        .get(`/api/v1/scheduling/timetable?sectionId=${ctxA.sectionA.id}`)
        .set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(otherSchoolGet.status, 403);

      // Holiday & Calendar event
      const holiday = await request(app)
        .post('/api/v1/scheduling/holidays')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          academicYearId: ctxA.academicYear.id,
          title: 'Independence Day',
          date: '2026-08-15',
        });
      assert.equal(holiday.status, 201);

      const calEvent = await request(app)
        .post('/api/v1/scheduling/calendar-events')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          academicYearId: ctxA.academicYear.id,
          title: 'Term 1 Exams',
          eventType: 'exam',
          startDate: '2026-09-10',
          endDate: '2026-09-20',
        });
      assert.equal(calEvent.status, 201);
    });
  });

  describe('I. Database Integration, Constraints, Rollback, and Cleanup', () => {
    it('confirms active database is lms_test and all 79 tables exist', async () => {
      const dbRow = await prisma.$queryRawUnsafe('SELECT current_database() AS db');
      assert.equal(dbRow[0].db, 'lms_test');

      const tableRows = await prisma.$queryRawUnsafe(
        "SELECT count(*)::int AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
      );
      assert.equal(tableRows[0].cnt, 79);
    });

    it('enforces unique constraints and foreign key constraints in PostgreSQL', async () => {
      // Duplicate User.email -> P2002
      await assert.rejects(
        () =>
          prisma.user.create({
            data: {
              email: ctxA.users.student.email,
              passwordHash: ctxA.passwordHash,
              fullName: 'Duplicate Email',
              role: 'student',
              schoolId: ctxA.school.id,
            },
          }),
        (err) => err.code === 'P2002'
      );

      // Duplicate StudentProfile (schoolId, admissionNo) -> P2002
      const tempUser = await prisma.user.create({
        data: {
          email: `dup_adm_${ctxA.runId}@lms-test.local`,
          passwordHash: ctxA.passwordHash,
          fullName: 'Dup Admission',
          role: 'student',
          schoolId: ctxA.school.id,
        },
      });
      tracker.userIds.add(tempUser.id);
      await assert.rejects(
        () =>
          prisma.studentProfile.create({
            data: {
              userId: tempUser.id,
              schoolId: ctxA.school.id,
              admissionNo: ctxA.profiles.student.admissionNo,
            },
          }),
        (err) => err.code === 'P2002'
      );

      // Duplicate Chapter (subjectId, orderIndex) -> P2002
      await assert.rejects(
        () =>
          prisma.chapter.create({
            data: { subjectId: ctxA.subject.id, title: 'Dup Order', orderIndex: 1 },
          }),
        (err) => err.code === 'P2002'
      );

      // Duplicate ParentStudent (parentId, studentId) -> P2002
      await assert.rejects(
        () =>
          prisma.parentStudent.create({
            data: { parentId: ctxA.users.parent.id, studentId: ctxA.profiles.student.id },
          }),
        (err) => err.code === 'P2002'
      );

      // Invalid foreign key (non-existent schoolId) -> P2003
      await assert.rejects(
        () =>
          prisma.academicYear.create({
            data: {
              schoolId: '00000000-0000-4000-8000-000000000000',
              name: 'Orphan Year',
              startDate: new Date('2026-04-01'),
              endDate: new Date('2027-03-31'),
            },
          }),
        (err) => err.code === 'P2003'
      );
    });

    it('rolls back transactions cleanly and cascades disposable board hierarchy on delete', async () => {
      const rollbackEmail = `rollback_${ctxA.runId}@lms-test.local`;
      await assert.rejects(
        () =>
          prisma.$transaction(async (tx) => {
            await tx.user.create({
              data: {
                email: rollbackEmail,
                passwordHash: ctxA.passwordHash,
                fullName: 'Should Roll Back',
                role: 'parent',
                schoolId: ctxA.school.id,
              },
            });
            throw new Error('Intentional rollback trigger');
          }),
        /Intentional rollback trigger/
      );

      const rolledBackUser = await prisma.user.findUnique({ where: { email: rollbackEmail } });
      assert.equal(rolledBackUser, null);

      // Cascade delete check: Board -> GradeLevel -> Subject -> Chapter -> Topic
      const tempBoard = await prisma.board.create({
        data: { name: `Cascade ${ctxA.runId}`, code: `CAS_${ctxA.runId.slice(-10).toUpperCase()}` },
      });
      const tempGrade = await prisma.gradeLevel.create({
        data: { boardId: tempBoard.id, gradeNumber: 9, name: 'Class 9' },
      });
      const tempSub = await prisma.subject.create({
        data: { gradeLevelId: tempGrade.id, name: 'Temp Sub', code: 'TMP' },
      });
      const tempCh = await prisma.chapter.create({
        data: { subjectId: tempSub.id, title: 'Temp Ch', orderIndex: 1 },
      });
      const tempTopic = await prisma.topic.create({
        data: { chapterId: tempCh.id, title: 'Temp Topic', orderIndex: 1 },
      });

      await prisma.board.delete({ where: { id: tempBoard.id } });

      assert.equal(await prisma.gradeLevel.findUnique({ where: { id: tempGrade.id } }), null);
      assert.equal(await prisma.subject.findUnique({ where: { id: tempSub.id } }), null);
      assert.equal(await prisma.chapter.findUnique({ where: { id: tempCh.id } }), null);
      assert.equal(await prisma.topic.findUnique({ where: { id: tempTopic.id } }), null);
    });
  });
});
