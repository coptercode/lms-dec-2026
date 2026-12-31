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

describe('Integration Modules 5-8 & Room Conflicts: Communication, Notifications, Billing, Analytics', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let superAdminToken;
  let teacher2User;
  let teacher2Profile;
  let teacher2Token;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'finA');
    ctxB = await seedSchoolContext(prisma, tracker, 'finB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    teacher2User = await prisma.user.create({
      data: {
        email: `teacher2_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Second Teacher Room',
        role: 'teacher',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    teacher2Profile = await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxA.school.id,
        employeeCode: `EMPR2_${ctxA.runId.slice(-9)}`,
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

    superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    tokensA = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      student2: await loginAs(app, ctxA.users.student2.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    teacher2Token = await loginAs(app, teacher2User.email, ctxA.password);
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

  describe('5. Communication & 6. Notifications', () => {
    it('supports announcements with role/section targeting and school isolation', async () => {
      // Student cannot create announcements
      assert.equal(
        (await request(app).post('/api/v1/communication/announcements').set('Authorization', `Bearer ${tokensA.student}`).send({ title: 'No', body: 'Blocked' })).status,
        403
      );

      // Teacher creates section-A student announcement
      const annRes = await request(app)
        .post('/api/v1/communication/announcements')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          title: 'Section A Test Notice',
          body: 'Bring geometry box tomorrow.',
          targetRole: 'student',
          sectionId: ctxA.sectionA.id,
        });
      assert.equal(annRes.status, 201);
      const annId = annRes.body.data.id;

      // Student A sees it; Student B (section B) & Parent & School B do NOT
      const sAList = await request(app).get('/api/v1/communication/announcements').set('Authorization', `Bearer ${tokensA.student}`);
      assert.ok(sAList.body.data.items.some((a) => a.id === annId));

      const sBList = await request(app).get('/api/v1/communication/announcements').set('Authorization', `Bearer ${tokensA.student2}`);
      assert.ok(!sBList.body.data.items.some((a) => a.id === annId));

      const pList = await request(app).get('/api/v1/communication/announcements').set('Authorization', `Bearer ${tokensA.parent}`);
      assert.ok(!pList.body.data.items.some((a) => a.id === annId));

      const schoolBList = await request(app).get('/api/v1/communication/announcements').set('Authorization', `Bearer ${tokensB.student}`);
      assert.equal(schoolBList.body.data.items.length, 0);

      // Teacher 2 cannot delete Teacher 1's announcement; author can
      assert.equal(
        (await request(app).delete(`/api/v1/communication/announcements/${annId}`).set('Authorization', `Bearer ${teacher2Token}`)).status,
        403
      );
      assert.equal(
        (await request(app).delete(`/api/v1/communication/announcements/${annId}`).set('Authorization', `Bearer ${tokensA.teacher}`)).status,
        200
      );
    });

    it('supports teacher-parent messaging, automatic notification persistence, and read/unread scoping', async () => {
      // Cross-school message blocked
      const crossMsg = await request(app)
        .post('/api/v1/communication/messages')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          recipientId: ctxB.users.parent.id,
          subject: 'Cross School',
          body: 'Should fail',
        });
      assert.equal(crossMsg.status, 404);

      // Teacher sends message to linked parent in same school
      const sendRes = await request(app)
        .post('/api/v1/communication/messages')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          recipientId: ctxA.users.parent.id,
          subject: 'Progress Update',
          body: 'Arjun performed well in class.',
        });
      assert.equal(sendRes.status, 201);
      const msgId = sendRes.body.data.id;

      // Teacher sees in sent; Parent sees in inbox; Student does NOT see it
      const sent = await request(app).get('/api/v1/communication/messages/sent').set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.ok(sent.body.data.items.some((m) => m.id === msgId));

      const inbox = await request(app).get('/api/v1/communication/messages/inbox').set('Authorization', `Bearer ${tokensA.parent}`);
      assert.ok(inbox.body.data.items.some((m) => m.id === msgId && m.isRead === false));

      const stuInbox = await request(app).get('/api/v1/communication/messages/inbox').set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuInbox.body.data.items.length, 0);

      // Parent marks message read; sender cannot mark recipient's message read
      assert.equal(
        (await request(app).patch(`/api/v1/communication/messages/${msgId}/read`).set('Authorization', `Bearer ${tokensA.teacher}`)).status,
        404
      );
      const readMsg = await request(app)
        .patch(`/api/v1/communication/messages/${msgId}/read`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(readMsg.status, 200);
      assert.equal(readMsg.body.data.isRead, true);

      // Automatic notification was persisted for Parent only
      const parentNotifs = await request(app)
        .get('/api/v1/notifications?isRead=false')
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(parentNotifs.status, 200);
      const msgNotif = parentNotifs.body.data.items.find((n) => n.type === 'message' && n.metadata?.messageId === msgId);
      assert.ok(msgNotif);
      assert.equal(msgNotif.isRead, false);

      // Student cannot read or mark Parent's notification
      const stuNotifs = await request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${tokensA.student}`);
      assert.ok(!stuNotifs.body.data.items.some((n) => n.id === msgNotif.id));
      assert.equal(
        (await request(app).patch(`/api/v1/notifications/${msgNotif.id}/read`).set('Authorization', `Bearer ${tokensA.student}`)).status,
        404
      );

      // Parent marks single notification read and verifies persistence
      const markOne = await request(app)
        .patch(`/api/v1/notifications/${msgNotif.id}/read`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(markOne.status, 200);
      assert.equal(markOne.body.data.isRead, true);

      // Seed a second unread notification for Parent and test mark-all-read
      await prisma.notification.create({
        data: {
          userId: ctxA.users.parent.id,
          schoolId: ctxA.school.id,
          title: 'Reminder',
          body: 'PTM tomorrow',
          type: 'system',
        },
      });
      const markAll = await request(app)
        .post('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(markAll.status, 200);
      assert.ok(markAll.body.data.updatedCount >= 1);

      const remainingUnread = await prisma.notification.count({
        where: { userId: ctxA.users.parent.id, isRead: false },
      });
      assert.equal(remainingUnread, 0);
    });

    it('supports live class creation, retrieval, validation, and section/school isolation', async () => {
      // Student cannot create live classes
      assert.equal(
        (
          await request(app)
            .post('/api/v1/communication/live-classes')
            .set('Authorization', `Bearer ${tokensA.student}`)
            .send({
              sectionId: ctxA.sectionA.id,
              subjectId: ctxA.subject.id,
              title: 'Unauthorized',
              meetingUrl: 'https://meet.example.com/nope',
              scheduledStart: '2026-08-01T10:00:00Z',
              scheduledEnd: '2026-08-01T11:00:00Z',
            })
        ).status,
        403
      );

      // Invalid end <= start rejected
      const badTime = await request(app)
        .post('/api/v1/communication/live-classes')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          title: 'Bad Time',
          meetingUrl: 'https://meet.example.com/bad',
          scheduledStart: '2026-08-01T11:00:00Z',
          scheduledEnd: '2026-08-01T10:00:00Z',
        });
      assert.equal(badTime.status, 400);

      const lc = await request(app)
        .post('/api/v1/communication/live-classes')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          title: 'Algebra Revision',
          meetingUrl: 'https://meet.example.com/alg-1',
          scheduledStart: '2026-08-01T10:00:00Z',
          scheduledEnd: '2026-08-01T11:00:00Z',
        });
      assert.equal(lc.status, 201);
      const lcId = lc.body.data.id;

      // Student A sees it; Student B (section B) & School B do NOT
      const sAList = await request(app).get('/api/v1/communication/live-classes').set('Authorization', `Bearer ${tokensA.student}`);
      assert.ok(sAList.body.data.items.some((c) => c.id === lcId));

      const sBList = await request(app).get('/api/v1/communication/live-classes').set('Authorization', `Bearer ${tokensA.student2}`);
      assert.ok(!sBList.body.data.items.some((c) => c.id === lcId));

      const otherSchoolList = await request(app).get('/api/v1/communication/live-classes').set('Authorization', `Bearer ${tokensB.student}`);
      assert.equal(otherSchoolList.body.data.items.length, 0);

      assert.equal(
        (await request(app).delete(`/api/v1/communication/live-classes/${lcId}`).set('Authorization', `Bearer ${tokensA.teacher}`)).status,
        200
      );
    });
  });

  describe('7. Billing (Ledger Records Only — No External Gateway)', () => {
    it('supports plan, subscription, and payment record persistence with school isolation and super_admin permissions', async () => {
      // Teacher cannot create plans, subscriptions, or payment records
      const adminPlan = await request(app)
        .post('/api/v1/billing/plans')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ name: `Blocked Plan ${ctxA.runId}`, maxStudents: 10, maxTeachers: 5, storageLimitMb: 100, aiTokenLimit: 1000, priceMonthly: 100 });
      assert.equal(adminPlan.status, 403);

      // Super admin creates plan
      const planRes = await request(app)
        .post('/api/v1/billing/plans')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: `Test Plan ${ctxA.runId}`,
          maxStudents: 500,
          maxTeachers: 50,
          storageLimitMb: 2048,
          aiTokenLimit: 250000,
          priceMonthly: 4999,
        });
      assert.equal(planRes.status, 201);
      const planId = planRes.body.data.id;
      tracker.planIds.add(planId);

      // Super admin creates subscription for School A with limit sync
      const subRes = await request(app)
        .post('/api/v1/billing/subscriptions')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          planId,
          status: 'active',
          startDate: '2026-04-01',
          endDate: '2027-03-31',
          syncSchoolLimits: true,
        });
      assert.equal(subRes.status, 201);
      const subId = subRes.body.data.id;

      const updatedSchool = await prisma.school.findUnique({ where: { id: ctxA.school.id } });
      assert.equal(updatedSchool.storageLimitMb, 2048);
      assert.equal(updatedSchool.aiTokenLimit, 250000);

      // Cross-school payment referencing School A subscription on School B -> 400
      const mismatchPay = await request(app)
        .post('/api/v1/billing/payments')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxB.school.id,
          subscriptionId: subId,
          amount: 4999,
          status: 'paid',
          referenceNo: `PAY_BAD_${ctxA.runId}`,
        });
      assert.equal(mismatchPay.status, 400);

      // Valid payment record for School A
      const refNo = `PAY_${ctxA.runId}`;
      const payRes = await request(app)
        .post('/api/v1/billing/payments')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          subscriptionId: subId,
          amount: 4999,
          currency: 'INR',
          status: 'paid',
          referenceNo: refNo,
        });
      assert.equal(payRes.status, 201);
      assert.ok(payRes.body.data.paidAt);

      // Duplicate referenceNo -> 409
      const dupPay = await request(app)
        .post('/api/v1/billing/payments')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          amount: 4999,
          status: 'paid',
          referenceNo: refNo,
        });
      assert.equal(dupPay.status, 409);

      // Admin sees School A & B subscriptions/payments; non-admins are blocked
      const subA = await request(app).get(`/api/v1/billing/subscriptions?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${superAdminToken}`);
      assert.ok(subA.body.data.items.some((s) => s.id === subId));
      const subB = await request(app).get(`/api/v1/billing/subscriptions?schoolId=${ctxB.school.id}`).set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(subB.body.data.items.length, 0);
      assert.equal((await request(app).get('/api/v1/billing/subscriptions').set('Authorization', `Bearer ${tokensA.teacher}`)).status, 403);

      const payA = await request(app).get(`/api/v1/billing/payments?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${superAdminToken}`);
      assert.ok(payA.body.data.items.some((p) => p.referenceNo === refNo));
      const payB = await request(app).get(`/api/v1/billing/payments?schoolId=${ctxB.school.id}`).set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(payB.body.data.items.length, 0);
      assert.equal((await request(app).get('/api/v1/billing/payments').set('Authorization', `Bearer ${tokensA.teacher}`)).status, 403);
    });
  });

  describe('8. Analytics', () => {
    it('returns student progress, school overview, and platform overview with strict tenant isolation', async () => {
      // School overview returns accurate counts for School A (Admin platform-wide access)
      const schoolOverview = await request(app)
        .get(`/api/v1/analytics/school-overview?schoolId=${ctxA.school.id}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(schoolOverview.status, 200);
      assert.equal(schoolOverview.body.data.schoolId, ctxA.school.id);
      assert.equal(schoolOverview.body.data.studentsCount, 2);
      assert.equal(schoolOverview.body.data.teachersCount, 2);

      // Student progress: student own, linked parent, Admin OK; unlinked/cross-school blocked
      const stuProg = await request(app)
        .get('/api/v1/analytics/student-progress')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuProg.status, 200);
      assert.equal(stuProg.body.data.studentId, ctxA.profiles.student.id);
      assert.equal(stuProg.body.data.chapterProgression.unlocked, 1);
      assert.equal(stuProg.body.data.chapterProgression.locked, 2);

      const parentOk = await request(app)
        .get(`/api/v1/analytics/student-progress?studentId=${ctxA.profiles.student.id}`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(parentOk.status, 200);

      const parentUnlinked = await request(app)
        .get(`/api/v1/analytics/student-progress?studentId=${ctxA.profiles.student2.id}`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(parentUnlinked.status, 403);

      const teacherCross = await request(app)
        .get(`/api/v1/analytics/student-progress?studentId=${ctxB.profiles.student.id}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(teacherCross.status, 404);

      // Platform overview: super_admin only
      const platOk = await request(app)
        .get('/api/v1/analytics/platform-overview')
        .set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(platOk.status, 200);
      assert.ok(platOk.body.data.totalSchools >= 2);
      assert.ok(platOk.body.data.totalRevenue >= 4999);

      for (const role of ['teacher', 'student', 'parent']) {
        assert.equal(
          (await request(app).get('/api/v1/analytics/platform-overview').set('Authorization', `Bearer ${tokensA[role]}`)).status,
          403
        );
      }
    });
  });

  describe('Timetable Room Double-Booking Prevention', () => {
    it('prevents overlapping room bookings (case-insensitive, trimmed), allows adjacent slots and null rooms, and handles concurrency', async () => {
      // Create baseline slot in "Room 201"
      const base = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          teacherId: ctxA.profiles.teacher.id,
          dayOfWeek: 1,
          startTime: '10:00',
          endTime: '10:45',
          room: '  Room 201  ',
        });
      assert.equal(base.status, 201);
      assert.equal(base.body.data.room, 'Room 201');
      const baseId = base.body.data.id;

      // Different section AND different teacher, SAME room (different casing) overlapping -> 409
      const roomConflict = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionB.id,
          subjectId: ctxA.subject.id,
          teacherId: teacher2Profile.id,
          dayOfWeek: 1,
          startTime: '10:30',
          endTime: '11:15',
          room: 'room 201',
        });
      assert.equal(roomConflict.status, 409);
      assert.match(roomConflict.body.error, /Room "room 201" is already booked/i);

      // Adjacent back-to-back booking in same room -> ALLOWED (201)
      const adjacent = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionB.id,
          subjectId: ctxA.subject.id,
          teacherId: teacher2Profile.id,
          dayOfWeek: 1,
          startTime: '10:45',
          endTime: '11:30',
          room: 'Room 201',
        });
      assert.equal(adjacent.status, 201);

      // Updating adjacent slot to overlap base room slot -> 409
      const badUpdate = await request(app)
        .patch(`/api/v1/scheduling/timetable/${adjacent.body.data.id}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id, startTime: '10:15' });
      assert.equal(badUpdate.status, 409);

      // Updating base slot's own description/day-free room casing -> ALLOWED (200)
      const selfUpdate = await request(app)
        .patch(`/api/v1/scheduling/timetable/${baseId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ schoolId: ctxA.school.id, room: 'ROOM 201' });
      assert.equal(selfUpdate.status, 200);

      // Concurrent double-booking of same room with different sections & teachers -> exactly one 201, one 409
      const [c1, c2] = await Promise.all([
        request(app)
          .post('/api/v1/scheduling/timetable')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({
            schoolId: ctxA.school.id,
            sectionId: ctxA.sectionA.id,
            subjectId: ctxA.subject.id,
            teacherId: ctxA.profiles.teacher.id,
            dayOfWeek: 2,
            startTime: '13:00',
            endTime: '13:45',
            room: 'Lab A',
          }),
        request(app)
          .post('/api/v1/scheduling/timetable')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({
            schoolId: ctxA.school.id,
            sectionId: ctxA.sectionB.id,
            subjectId: ctxA.subject.id,
            teacherId: teacher2Profile.id,
            dayOfWeek: 2,
            startTime: '13:00',
            endTime: '13:45',
            room: 'lab a',
          }),
      ]);
      assert.deepEqual([c1.status, c2.status].sort((a, b) => a - b), [201, 409]);

      // Null rooms on overlapping times with different sections/teachers -> ALLOWED (no false conflict)
      const n1 = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionA.id,
          subjectId: ctxA.subject.id,
          teacherId: ctxA.profiles.teacher.id,
          dayOfWeek: 6,
          startTime: '09:00',
          endTime: '09:45',
          room: null,
        });
      const n2 = await request(app)
        .post('/api/v1/scheduling/timetable')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          sectionId: ctxA.sectionB.id,
          subjectId: ctxA.subject.id,
          teacherId: teacher2Profile.id,
          dayOfWeek: 6,
          startTime: '09:00',
          endTime: '09:45',
          room: null,
        });
      assert.equal(n1.status, 201);
      assert.equal(n2.status, 201);
    });
  });
});
