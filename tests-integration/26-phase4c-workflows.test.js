require('./helpers/envSetup');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');

const { assertTestDatabase } = require('./helpers/envSetup');
const {
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
} = require('./helpers/dbFixture');

const prisma = require('../src/config/prisma');
const app = require('../src/app');

describe('Phase 4C Integration: Complete Backend Workflows for Phase 4B Models', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let extraStudentA;
  let extraStudentAToken;
  let otherSectionA;
  let otherSubjectA;
  let publishedMaterial;
  let draftMaterial;
  let publishedVideo;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'ph4ca');
    ctxB = await seedSchoolContext(prisma, tracker, 'ph4cb');

    tokensA = {
      admin: await loginAs(app, ctxA.users.superAdmin.email, ctxA.password),
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    tokensB = {
      teacher: await loginAs(app, ctxB.users.teacher.email, ctxB.password),
      student: await loginAs(app, ctxB.users.student.email, ctxB.password),
    };

      // Keep convenient aliases matching test assertions
      otherSectionA = ctxA.sectionB;
      const extraEmail = `ph4ca_student_c_${Date.now()}@lms-test.local`;
      const extraUser = await prisma.user.create({
        data: {
          schoolId: ctxA.school.id,
          email: extraEmail,
          passwordHash: await bcrypt.hash(ctxA.password, 4),
          role: 'student',
          fullName: 'Extra Student C',
        },
      });
      tracker.userIds.add(extraUser.id);
      extraStudentA = await prisma.studentProfile.create({
        data: {
          userId: extraUser.id,
          schoolId: ctxA.school.id,
          admissionNo: `PH4C-C-${Date.now()}`,
          sectionId: otherSectionA.id,
          academicYearId: ctxA.academicYear.id,
        },
      });
      extraStudentAToken = await loginAs(app, extraEmail, ctxA.password);

      otherSubjectA = await prisma.subject.create({
        data: {
          schoolId: ctxA.school.id,
          gradeLevelId: ctxA.grade10.id,
          name: 'Other Subject 4C',
          code: `OTH4C-${Date.now()}`,
        },
      });

    publishedMaterial = await prisma.studyMaterial.create({
      data: {
        schoolId: ctxA.school.id,
        topicId: ctxA.topic1.id,
        createdById: ctxA.users.teacher.id,
        title: 'Published Guide 4C',
        type: 'pdf',
        url: null,
        status: 'published',
      },
    });
    draftMaterial = await prisma.studyMaterial.create({
      data: {
        schoolId: ctxA.school.id,
        topicId: ctxA.topic1.id,
        createdById: ctxA.users.teacher.id,
        title: 'Draft Guide 4C',
        type: 'pdf',
        url: null,
        status: 'draft',
      },
    });
    publishedVideo = await prisma.aiVideo.create({
      data: {
        schoolId: ctxA.school.id,
        topicId: ctxA.topic1.id,
        createdById: ctxA.users.teacher.id,
        title: 'Concept Video 4C',
        videoUrl: 'https://example.com/video-4c.mp4',
        durationSeconds: 100,
        status: 'published',
      },
    });
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. Content Assignment: validates hierarchy, rejects drafts/duplicates/cross-school, scopes student/parent', async () => {
    // Reject draft material assignment
    const draftRes = await request(app)
      .post('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        contentKind: 'study_material',
        studyMaterialId: draftMaterial.id,
        targetType: 'section',
        sectionId: ctxA.sectionA.id,
      });
    assert.equal(draftRes.status, 400);

    // Reject unassigned section for teacher
    const unauthSecRes = await request(app)
      .post('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        contentKind: 'study_material',
        studyMaterialId: publishedMaterial.id,
        targetType: 'section',
        sectionId: otherSectionA.id,
      });
    assert.equal(unauthSecRes.status, 403);

    // Reject cross-school assignment attempt
    const crossSchoolRes = await request(app)
      .post('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${tokensB.teacher}`)
      .send({
        contentKind: 'study_material',
        studyMaterialId: publishedMaterial.id,
        targetType: 'section',
        sectionId: ctxB.sectionA.id,
      });
    assert.equal(crossSchoolRes.status, 404);

    // Valid active section assignment
    const createRes = await request(app)
      .post('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        contentKind: 'ai_video',
        aiVideoId: publishedVideo.id,
        targetType: 'section',
        sectionId: ctxA.sectionA.id,
        availableFrom: new Date(Date.now() - 60_000).toISOString(),
        availableUntil: new Date(Date.now() + 86_400_000).toISOString(),
      });
    assert.equal(createRes.status, 201);
    const assignId = createRes.body.data.id;
    assert.equal(createRes.body.data.availabilityStatus, 'active');

    // Duplicate assignment rejected with 409
    const dupRes = await request(app)
      .post('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        contentKind: 'ai_video',
        aiVideoId: publishedVideo.id,
        targetType: 'section',
        sectionId: ctxA.sectionA.id,
      });
    assert.equal(dupRes.status, 409);

    // Scheduled future assignment hidden from student
    const futureRes = await request(app)
      .post('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        contentKind: 'study_material',
        studyMaterialId: publishedMaterial.id,
        targetType: 'student',
        studentId: ctxA.profiles.student.id,
        availableFrom: new Date(Date.now() + 86_400_000).toISOString(),
      });
    assert.equal(futureRes.status, 201);
    assert.equal(futureRes.body.data.availabilityStatus, 'scheduled');

    const stuList = await request(app)
      .get('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuList.status, 200);
    assert.equal(stuList.body.data.items.some((i) => i.id === assignId), true);
    assert.equal(stuList.body.data.items.some((i) => i.id === futureRes.body.data.id), false);

    // Other student cannot read section A assignment
    const otherStuGet = await request(app)
      .get(`/api/v1/content-assignments/${assignId}`)
      .set('Authorization', `Bearer ${extraStudentAToken}`);
    assert.equal(otherStuGet.status, 403);

    // Parent sees linked child's assignments
    const parentList = await request(app)
      .get('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(parentList.status, 200);
    assert.equal(parentList.body.data.items.some((i) => i.id === assignId), true);
  });

  it('2. Content Progress: tracks duration/resume/completion%, prevents regression & snooping', async () => {
    // Student B cannot record progress on video assigned strictly to section A
    const blockedRes = await request(app)
      .put('/api/v1/content-progress')
      .set('Authorization', `Bearer ${extraStudentAToken}`)
      .send({
        contentKind: 'ai_video',
        aiVideoId: publishedVideo.id,
        watchedSeconds: 20,
        lastPositionSeconds: 20,
      });
    assert.equal(blockedRes.status, 403);

    // Student A logs partial progress
    const p1 = await request(app)
      .put('/api/v1/content-progress')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        contentKind: 'ai_video',
        aiVideoId: publishedVideo.id,
        watchedSeconds: 50,
        lastPositionSeconds: 50,
      });
    assert.equal(p1.status, 200);
    assert.equal(p1.body.data.status, 'in_progress');
    assert.equal(p1.body.data.completionPercentage, 50);

    // Student A reaches completion (>=95%)
    const p2 = await request(app)
      .put('/api/v1/content-progress')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        contentKind: 'ai_video',
        aiVideoId: publishedVideo.id,
        watchedSeconds: 96,
        lastPositionSeconds: 96,
      });
    assert.equal(p2.status, 200);
    assert.equal(p2.body.data.status, 'completed');
    assert.ok(p2.body.data.completedAt);

    // Lower watchedSeconds does NOT regress completed status
    const p3 = await request(app)
      .put('/api/v1/content-progress')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        contentKind: 'ai_video',
        aiVideoId: publishedVideo.id,
        watchedSeconds: 10,
        lastPositionSeconds: 10,
      });
    assert.equal(p3.status, 200);
    assert.equal(p3.body.data.status, 'completed');
    assert.equal(p3.body.data.watchedSeconds, 96);

    // Student cannot query another student's progress
    const snoop = await request(app)
      .get(`/api/v1/content-progress?studentId=${extraStudentA.id}`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(snoop.status, 403);

    // Parent can view summary of linked child
    const parentSummary = await request(app)
      .get(`/api/v1/content-progress/summary?studentId=${ctxA.profiles.student.id}`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(parentSummary.status, 200);
    assert.equal(parentSummary.body.data.completed, 1);

    // Teacher sees assigned section/subject progress
    const teacherList = await request(app)
      .get('/api/v1/content-progress')
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(teacherList.status, 200);
    assert.ok(teacherList.body.data.items.length >= 1);
  });

  it('3. Live Class Attendance: prevents duplicates, cross-section students & unauthorized access', async () => {
    const start = new Date(Date.now() + 3_600_000);
    const end = new Date(start.getTime() + 3_600_000);
    const liveRes = await request(app)
      .post('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        title: 'Live Revision 4C',
        meetingUrl: 'https://example.com/live-4c',
        scheduledStart: start.toISOString(),
        scheduledEnd: end.toISOString(),
      });
    assert.equal(liveRes.status, 201);
    const liveClassId = liveRes.body.data.id;

    // Duplicate student in payload rejected
    const dupPayload = await request(app)
      .post(`/api/v1/communication/live-classes/${liveClassId}/attendance/bulk`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        records: [
          { studentId: ctxA.profiles.student.id, status: 'present' },
          { studentId: ctxA.profiles.student.id, status: 'late' },
        ],
      });
    assert.equal(dupPayload.status, 400);

    // Student from different section rejected
    const wrongSec = await request(app)
      .post(`/api/v1/communication/live-classes/${liveClassId}/attendance/bulk`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        records: [{ studentId: extraStudentA.id, status: 'present' }],
      });
    assert.equal(wrongSec.status, 400);

    // Invalid joinedAt/leftAt rejected
    const badTime = await request(app)
      .post(`/api/v1/communication/live-classes/${liveClassId}/attendance/bulk`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        records: [
          {
            studentId: ctxA.profiles.student.id,
            status: 'present',
            joinedAt: end.toISOString(),
            leftAt: start.toISOString(),
          },
        ],
      });
    assert.equal(badTime.status, 400);

    // Valid mark + upsert idempotency
    const mark1 = await request(app)
      .post(`/api/v1/communication/live-classes/${liveClassId}/attendance/bulk`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        records: [
          {
            studentId: ctxA.profiles.student.id,
            status: 'present',
            joinedAt: start.toISOString(),
            leftAt: new Date(start.getTime() + 45 * 60_000).toISOString(),
          },
        ],
      });
    assert.equal(mark1.status, 200);
    assert.equal(mark1.body.data.createdCount, 1);
    assert.equal(mark1.body.data.items[0].durationMinutes, 45);

    const mark2 = await request(app)
      .post(`/api/v1/communication/live-classes/${liveClassId}/attendance/bulk`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        records: [{ studentId: ctxA.profiles.student.id, status: 'late' }],
      });
    assert.equal(mark2.status, 200);
    assert.equal(mark2.body.data.updatedCount, 1);

    // Student & parent read own / linked child attendance; other student blocked
    const stuAtt = await request(app)
      .get(`/api/v1/communication/live-classes/${liveClassId}/attendance`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuAtt.status, 200);
    assert.equal(stuAtt.body.data.length, 1);
    assert.equal(stuAtt.body.data[0].status, 'late');

    const parentAtt = await request(app)
      .get(`/api/v1/communication/live-classes/${liveClassId}/attendance`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(parentAtt.status, 200);
    assert.equal(parentAtt.body.data.length, 1);

    const blockedStu = await request(app)
      .get(`/api/v1/communication/live-classes/${liveClassId}/attendance`)
      .set('Authorization', `Bearer ${extraStudentAToken}`);
    assert.equal(blockedStu.status, 403);
  });

  it('4. Reminders: validates target entity, deduplicates, enforces user isolation & state transitions', async () => {
    const asg = await prisma.assignment.create({
      data: {
        schoolId: ctxA.school.id,
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        teacherId: ctxA.users.teacher.id,
        title: 'Reminder Target Assignment',
        description: 'Reminder test',
        dueDate: new Date(Date.now() + 7 * 86_400_000),
        maxMarks: 20,
      },
    });

    const futureDate = new Date(Date.now() + 2 * 86_400_000).toISOString();

    // Past date rejected
    const pastRes = await request(app)
      .post('/api/v1/reminders')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        title: 'Past Reminder',
        remindAt: new Date(Date.now() - 86_400_000).toISOString(),
        entityType: 'assignment',
        entityId: asg.id,
      });
    assert.equal(pastRes.status, 400);

    // Valid creation
    const createRes = await request(app)
      .post('/api/v1/reminders')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        title: 'Submit assignment',
        remindAt: futureDate,
        entityType: 'assignment',
        entityId: asg.id,
      });
    assert.equal(createRes.status, 201);
    const remId = createRes.body.data.id;
    assert.equal(createRes.body.data.status, 'pending');

    // Duplicate active reminder rejected
    const dupRes = await request(app)
      .post('/api/v1/reminders')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        title: 'Submit assignment again',
        remindAt: futureDate,
        entityType: 'assignment',
        entityId: asg.id,
      });
    assert.equal(dupRes.status, 409);

    // Another user cannot view or dismiss
    const snoop = await request(app)
      .get(`/api/v1/reminders/${remId}`)
      .set('Authorization', `Bearer ${extraStudentAToken}`);
    assert.equal(snoop.status, 403);

    // Student cannot mark-sent (Admin only)
    const stuSent = await request(app)
      .post(`/api/v1/reminders/${remId}/mark-sent`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuSent.status, 403);

    // Admin marks sent
    const adminSent = await request(app)
      .post(`/api/v1/reminders/${remId}/mark-sent?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${tokensA.admin}`);
    assert.equal(adminSent.status, 200);
    assert.equal(adminSent.body.data.status, 'sent');

    // Editing sent reminder rejected
    const editSent = await request(app)
      .patch(`/api/v1/reminders/${remId}`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ title: 'Changed' });
    assert.equal(editSent.status, 400);

    // Dismiss works
    const dismissRes = await request(app)
      .post(`/api/v1/reminders/${remId}/dismiss`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(dismissRes.status, 200);
    assert.equal(dismissRes.body.data.status, 'dismissed');
  });

  it('5. Assignments & Projects: validates hierarchy, manages milestones, enforces limits & revision history', async () => {
    const dueDate = new Date(Date.now() + 10 * 86_400_000);

    // Mismatched chapter/subject rejected
    const badChap = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Bad Project',
        description: 'Wrong chapter',
        dueDate: dueDate.toISOString(),
        maxMarks: 30,
        assignmentType: 'project',
        chapterId: ctxB.chapter1.id,
      });
    assert.equal(badChap.status, 400);

    // Create draft assignment and verify hidden from student
    const draftAsg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Draft Assignment 4C',
        description: 'Hidden from students',
        dueDate: dueDate.toISOString(),
        maxMarks: 10,
        status: 'draft',
      });
    assert.equal(draftAsg.status, 201);
    const hiddenGet = await request(app)
      .get(`/api/v1/assignments/${draftAsg.body.data.id}`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(hiddenGet.status, 403);

    // Create project with maxResubmissions = 1
    const projRes = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        chapterId: ctxA.chapter1.id,
        topicId: ctxA.topic1.id,
        title: 'Science Project 4C',
        description: 'Complete milestones',
        dueDate: dueDate.toISOString(),
        maxMarks: 20,
        assignmentType: 'project',
        maxResubmissions: 1,
      });
    assert.equal(projRes.status, 201);
    const projId = projRes.body.data.id;

    // Milestone CRUD + validations
    const m1 = await request(app)
      .post(`/api/v1/assignments/${projId}/milestones`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        title: 'Phase 1 Proposal',
        orderIndex: 1,
        dueDate: new Date(Date.now() + 3 * 86_400_000).toISOString(),
        maxMarks: 12,
      });
    assert.equal(m1.status, 201);

    // Duplicate orderIndex rejected
    const dupOrder = await request(app)
      .post(`/api/v1/assignments/${projId}/milestones`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        title: 'Duplicate Order',
        orderIndex: 1,
        dueDate: new Date(Date.now() + 4 * 86_400_000).toISOString(),
      });
    assert.equal(dupOrder.status, 409);

    // Over maxMarks rejected
    const overMarks = await request(app)
      .post(`/api/v1/assignments/${projId}/milestones`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        title: 'Too Heavy Milestone',
        orderIndex: 2,
        dueDate: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        maxMarks: 10,
      });
    assert.equal(overMarks.status, 400);

    // Initial submit + 1 allowed resubmission + 2nd resubmission blocked
    const sub1 = await request(app)
      .post(`/api/v1/assignments/${projId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ submissionText: 'Draft 1' });
    assert.equal(sub1.status, 201);
    const submissionId = sub1.body.data.id;

    const sub2 = await request(app)
      .post(`/api/v1/assignments/${projId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ submissionText: 'Revision 2' });
    assert.equal(sub2.status, 201);
    assert.equal(sub2.body.data.attemptNumber, 2);

    const sub3 = await request(app)
      .post(`/api/v1/assignments/${projId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ submissionText: 'Revision 3 blocked' });
    assert.equal(sub3.status, 400);

    // Revisions API returns 2 snapshots ordered asc; unauthorized student blocked
    const revs = await request(app)
      .get(`/api/v1/assignments/${projId}/submissions/${submissionId}/revisions`)
      .set('Authorization', `Bearer ${tokensA.parent}`);
    assert.equal(revs.status, 200);
    assert.equal(revs.body.data.length, 2);
    assert.equal(revs.body.data[0].submissionText, 'Draft 1');
    assert.equal(revs.body.data[1].submissionText, 'Revision 2');

    const revsBlocked = await request(app)
      .get(`/api/v1/assignments/${projId}/submissions/${submissionId}/revisions`)
      .set('Authorization', `Bearer ${extraStudentAToken}`);
    assert.equal(revsBlocked.status, 403);
  });

  it('6. Leave Requests: validates dates, prevents overlaps, enforces reviewer RBAC & state machine', async () => {
    // Student submits leave request
    const createRes = await request(app)
      .post('/api/v1/leave-requests')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        startDate: '2027-02-10',
        endDate: '2027-02-12',
        reason: 'Family event',
      });
    assert.equal(createRes.status, 201);
    const leaveId = createRes.body.data.id;
    assert.equal(createRes.body.data.status, 'pending');

    // Overlapping leave rejected
    const overlapRes = await request(app)
      .post('/api/v1/leave-requests')
      .set('Authorization', `Bearer ${tokensA.parent}`)
      .send({
        studentId: ctxA.profiles.student.id,
        startDate: '2027-02-11',
        endDate: '2027-02-13',
        reason: 'Overlap test',
      });
    assert.equal(overlapRes.status, 409);

    // Cross-school teacher cannot review
    const crossReview = await request(app)
      .patch(`/api/v1/leave-requests/${leaveId}/review`)
      .set('Authorization', `Bearer ${tokensB.teacher}`)
      .send({ status: 'approved' });
    assert.equal(crossReview.status, 404);

    // Authorized teacher approves
    const approveRes = await request(app)
      .patch(`/api/v1/leave-requests/${leaveId}/review`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ status: 'approved', reviewNotes: 'Approved by teacher' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');
    assert.equal(approveRes.body.data.reviewedById, ctxA.users.teacher.id);
    assert.ok(approveRes.body.data.reviewedAt);

    // Cannot re-review or cancel approved request
    const reReview = await request(app)
      .patch(`/api/v1/leave-requests/${leaveId}/review`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ status: 'rejected' });
    assert.equal(reReview.status, 400);

    const cancelApproved = await request(app)
      .post(`/api/v1/leave-requests/${leaveId}/cancel`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(cancelApproved.status, 400);
  });

  it('7. Enrollment History & Rollover: preserves prior year, prevents overwrite/duplication, rolls back cleanly', async () => {
    const targetYear = await prisma.academicYear.create({
      data: {
        schoolId: ctxA.school.id,
        name: `2027-2028-4C-${Date.now()}`,
        startDate: new Date('2027-04-01'),
        endDate: new Date('2028-03-31'),
        isCurrent: false,
      },
    });

    const originalSectionId = ctxA.profiles.student.sectionId;

    // Failed rollover (invalid target section) does NOT mutate history or student
    const failRoll = await request(app)
      .post('/api/v1/academics/rollover/execute')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        sourceAcademicYearId: ctxA.academicYear.id,
        targetAcademicYearId: targetYear.id,
        classMappings: [],
        studentPromotions: [
          {
            studentId: ctxA.profiles.student.id,
            targetClassName: 'Nonexistent Class',
            targetSectionName: 'Z',
          },
        ],
      });
    assert.equal(failRoll.status, 400);
    const histBefore = await prisma.studentEnrollmentHistory.count({
      where: { studentId: ctxA.profiles.student.id },
    });
    assert.equal(histBefore, 0);

    // Execute valid rollover
    const roll1 = await request(app)
      .post('/api/v1/academics/rollover/execute')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        sourceAcademicYearId: ctxA.academicYear.id,
        targetAcademicYearId: targetYear.id,
        classMappings: [{ sourceClassRoomId: ctxA.classRoom.id, cloneSections: true }],
        studentPromotions: [
          {
            studentId: ctxA.profiles.student.id,
            targetClassName: ctxA.classRoom.name,
            targetSectionName: ctxA.sectionA.name,
            rollNumber: 'NEW-01',
          },
        ],
      });
    assert.equal(roll1.status, 200);
    assert.equal(roll1.body.data.historyRecordsCreated, 2);

    // Running rollover a second time creates 0 duplicate history rows and preserves snapshots
    const roll2 = await request(app)
      .post('/api/v1/academics/rollover/execute')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        sourceAcademicYearId: ctxA.academicYear.id,
        targetAcademicYearId: targetYear.id,
        classMappings: [],
        studentPromotions: [
          {
            studentId: ctxA.profiles.student.id,
            targetClassName: ctxA.classRoom.name,
            targetSectionName: ctxA.sectionA.name,
            rollNumber: 'NEW-02',
          },
        ],
      });
    assert.equal(roll2.status, 200);
    assert.equal(roll2.body.data.historyRecordsCreated, 0);

    const histRows = await prisma.studentEnrollmentHistory.findMany({
      where: { studentId: ctxA.profiles.student.id },
    });
    assert.equal(histRows.length, 2);
    const srcHist = histRows.find((h) => h.academicYearId === ctxA.academicYear.id);
    const tgtHist = histRows.find((h) => h.academicYearId === targetYear.id);
    assert.equal(srcHist.sectionId, originalSectionId);
    assert.equal(tgtHist.rollNumber, 'NEW-01');

    // RBAC on enrollment-history API
    const stuHist = await request(app)
      .get('/api/v1/academics/enrollment-history')
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuHist.status, 200);
    assert.equal(stuHist.body.data.items.length, 2);

    const blockedHist = await request(app)
      .get(`/api/v1/academics/enrollment-history?studentId=${ctxA.profiles.student.id}`)
      .set('Authorization', `Bearer ${extraStudentAToken}`);
    assert.equal(blockedHist.status, 403);
  });

  it('8. Calendar: persists createdById, validates section/subject scoping & filters by role', async () => {
    const startDate = new Date(ctxA.academicYear.startDate.getTime() + 5 * 86_400_000);
    const endDate = new Date(startDate.getTime() + 86_400_000);

    // Reject cross-school section
    const badSec = await request(app)
      .post('/api/v1/scheduling/calendar-events')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        sectionId: ctxB.sectionA.id,
        title: 'Bad Section Event',
        eventType: 'event',
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      });
    assert.equal(badSec.status, 404);

    // Create section-specific teacher-only event
    const teacherEvt = await request(app)
      .post('/api/v1/scheduling/calendar-events')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        targetRole: 'teacher',
        title: 'Faculty Review 4C',
        eventType: 'meeting',
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      });
    assert.equal(teacherEvt.status, 201);
    assert.equal(teacherEvt.body.data.createdById, ctxA.users.superAdmin.id);

    // Create global student event
    const stuEvt = await request(app)
      .post('/api/v1/scheduling/calendar-events')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        academicYearId: ctxA.academicYear.id,
        targetRole: 'student',
        title: 'Student Assembly 4C',
        eventType: 'event',
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      });
    assert.equal(stuEvt.status, 201);

    // Student sees student event, NOT teacher event
    const stuCal = await request(app)
      .get('/api/v1/scheduling/calendar')
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuCal.status, 200);
    assert.equal(stuCal.body.data.events.some((e) => e.id === stuEvt.body.data.id), true);
    assert.equal(stuCal.body.data.events.some((e) => e.id === teacherEvt.body.data.id), false);

    // Teacher sees teacher event, NOT student-only event
    const teachCal = await request(app)
      .get('/api/v1/scheduling/calendar')
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(teachCal.status, 200);
    assert.equal(teachCal.body.data.events.some((e) => e.id === teacherEvt.body.data.id), true);
    assert.equal(teachCal.body.data.events.some((e) => e.id === stuEvt.body.data.id), false);

    // Student cannot query another section's calendar events
    const badFilter = await request(app)
      .get(`/api/v1/scheduling/calendar-events?sectionId=${otherSectionA.id}`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(badFilter.status, 403);
  });
});
