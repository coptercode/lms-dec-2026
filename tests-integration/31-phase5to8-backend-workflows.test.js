require('./helpers/envSetup');

const { describe, it, before, after, afterEach } = require('node:test');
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
const { setProviderOverride, resetProviderOverride } = require('../src/modules/ai-tutor/providers');

describe('Phases 5-8 Integration: Video Streaming, Targeting, Jitsi RBAC, AI Limits & Reports', () => {
  const tracker = createTracker();
  let ctxA;
  let adminToken;
  let teacherToken;
  let studentToken;
  let student2Token;
  let student2Profile;
  let sectionB;
  let createdFileIds = [];

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'p58');
    // Second section + second student in same grade (for ContentAssignment & AssignmentTarget isolation tests)
    sectionB =
      ctxA.sectionB ||
      (await prisma.section.findFirst({ where: { classRoomId: ctxA.classRoom.id, name: 'B' } })) ||
      (await prisma.section.create({
        data: { classRoomId: ctxA.classRoom.id, name: 'C' },
      }));
    const stu2User = await prisma.user.create({
      data: {
        email: `stu2_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Second Student',
        role: 'student',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(stu2User.id);
    student2Profile = await prisma.studentProfile.create({
      data: {
        userId: stu2User.id,
        schoolId: ctxA.school.id,
        sectionId: sectionB.id,
        academicYearId: ctxA.academicYear.id,
        admissionNo: `ADM2_${ctxA.runId.slice(-6)}`,
      },
    });

    adminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    teacherToken = await loginAs(app, ctxA.users.teacher.email, ctxA.password);
    studentToken = await loginAs(app, ctxA.users.student.email, ctxA.password);
    student2Token = await loginAs(app, stu2User.email, ctxA.password);
  });

  afterEach(() => {
    resetProviderOverride();
  });

  after(async () => {
    try {
      for (const fid of createdFileIds) {
        await request(app)
          .delete(`/api/v1/files/${fid}?schoolId=${ctxA.school.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .catch(() => {});
      }
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('streams MP4 video upload, supports HTTP 206 Range seeking, thumbnail metadata, and ContentAssignment scoping', async () => {
    const mp4Bytes = Buffer.concat([
      Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]),
      Buffer.alloc(200, 0x41),
    ]);

    const up = await request(app)
      .post('/api/v1/files/upload-stream')
      .set('Authorization', `Bearer ${teacherToken}`)
      .set('Content-Type', 'application/octet-stream')
      .set('x-filename', 'lesson1.mp4')
      .set('x-mime-type', 'video/mp4')
      .set('x-purpose', 'video')
      .send(mp4Bytes);
    assert.equal(up.status, 201);
    const videoFileId = up.body.data.id;
    createdFileIds.push(videoFileId);

    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const thumbUp = await request(app)
      .post('/api/v1/files/upload-stream')
      .set('Authorization', `Bearer ${teacherToken}`)
      .set('Content-Type', 'application/octet-stream')
      .set('x-filename', 'thumb.png')
      .set('x-mime-type', 'image/png')
      .set('x-purpose', 'thumbnail')
      .send(pngBytes);
    assert.equal(thumbUp.status, 201);
    const thumbFileId = thumbUp.body.data.id;
    createdFileIds.push(thumbFileId);

    const mat = await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        topicId: ctxA.topic1.id,
        title: 'Lesson Video 1',
        type: 'video',
        storedFileId: videoFileId,
        thumbnailFileId: thumbFileId,
        durationSeconds: 180,
        format: 'mp4',
        processingStatus: 'ready',
      });
    assert.equal(mat.status, 201);
    assert.equal(mat.body.data.durationSeconds, 180);
    assert.equal(mat.body.data.processingStatus, 'ready');
    assert.ok(mat.body.data.thumbnailFile?.id === thumbFileId);
    const materialId = mat.body.data.id;

    const stu1Id = ctxA.studentProfile?.id || ctxA.profiles?.student?.id;
    // Assign explicitly to Student 1 only
    const ca = await request(app)
      .post('/api/v1/content-assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        contentKind: 'study_material',
        studyMaterialId: materialId,
        targetType: 'student',
        studentId: stu1Id,
      });
    assert.equal(ca.status, 201);

    // Assigned Student 1 can stream Range 0-15 (206 Partial Content)
    const rangeRes = await request(app)
      .get(`/api/v1/study-materials/${materialId}/download`)
      .set('Authorization', `Bearer ${studentToken}`)
      .set('Range', 'bytes=0-15')
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers['accept-ranges'], 'bytes');
    assert.match(rangeRes.headers['content-range'], /^bytes 0-15\/\d+$/);
    assert.equal(rangeRes.body.length, 16);

    // Unassigned Student 2 in same grade is blocked (403)
    const blocked = await request(app)
      .get(`/api/v1/study-materials/${materialId}/download`)
      .set('Authorization', `Bearer ${student2Token}`);
    assert.equal(blocked.status, 403);

    const blockedDirectFile = await request(app)
      .get(`/api/v1/files/${videoFileId}/download`)
      .set('Authorization', `Bearer ${student2Token}`);
    assert.equal(blockedDirectFile.status, 403);

    // Unpublish works
    const unpub = await request(app)
      .post(`/api/v1/study-materials/${materialId}/unpublish`)
      .set('Authorization', `Bearer ${teacherToken}`);
    assert.equal(unpub.status, 200);
    assert.equal(unpub.body.data.status, 'draft');
  });

  it('supports AssignmentTarget individual targeting, draft notification guard, resubmission request, and student dashboard filtering', async () => {
    const dueFuture = new Date(Date.now() + 7 * 86400000).toISOString();
    const asg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        schoolId: ctxA.school.id,
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        title: 'Targeted Draft Assignment',
        description: 'Only for student 2',
        dueDate: dueFuture,
        maxMarks: 20,
        status: 'draft',
        targets: [{ targetType: 'student', studentId: student2Profile.id }],
      });
    assert.equal(asg.status, 201);
    const assignmentId = asg.body.data.id;
    tracker.assignmentIds.add(assignmentId);

    // Draft assignment must NOT notify student 2 or appear on student dashboard
    const dashDraft = await request(app)
      .get('/api/v1/analytics/student-dashboard')
      .set('Authorization', `Bearer ${student2Token}`);
    assert.equal(dashDraft.status, 200);
    assert.equal(dashDraft.body.data.assignments.pending.some((a) => a.id === assignmentId), false);

    // Publish assignment -> student 2 sees it, student 1 does NOT
    const pub = await request(app)
      .patch(`/api/v1/assignments/${assignmentId}?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'published' });
    assert.equal(pub.status, 200);

    const stu2List = await request(app)
      .get('/api/v1/assignments?dueStatus=pending')
      .set('Authorization', `Bearer ${student2Token}`);
    assert.equal(stu2List.status, 200);
    assert.ok(stu2List.body.data.items.some((a) => a.id === assignmentId));

    const stu1Read = await request(app)
      .get(`/api/v1/assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(stu1Read.status, 403);

    // Student 2 submits, Admin requests resubmission (returned), Student 2 resubmits
    const sub1 = await request(app)
      .post(`/api/v1/assignments/${assignmentId}/submit`)
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ submissionText: 'Initial answer' });
    assert.equal(sub1.status, 201);
    const submissionId = sub1.body.data.id;

    const reqResub = await request(app)
      .post(`/api/v1/assignments/${assignmentId}/submissions/${submissionId}/grade?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        marks: 10,
        feedback: 'Please expand your answer',
        status: 'returned',
        resubmissionDueDate: new Date(Date.now() + 10 * 86400000).toISOString(),
      });
    assert.equal(reqResub.status, 200);
    assert.equal(reqResub.body.data.status, 'returned');
    assert.ok(reqResub.body.data.resubmissionRequestedAt);

    const sub2 = await request(app)
      .post(`/api/v1/assignments/${assignmentId}/submit`)
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ submissionText: 'Improved answer' });
    assert.equal(sub2.status, 201);
    assert.equal(sub2.body.data.attemptNumber, 2);
  });

  it('enforces LiveClass teacher RBAC and honest Jitsi unconfigured status', async () => {
    const statusRes = await request(app)
      .get('/api/v1/communication/live-classes/provider-status')
      .set('Authorization', `Bearer ${teacherToken}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.data.configured, false);

    // Unassigned section B blocked for teacher
    const blocked = await request(app)
      .post('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        sectionId: sectionB.id,
        subjectId: ctxA.subject.id,
        title: 'Unauthorized Section Class',
        meetingUrl: 'https://meet.jit.si/test-unauth',
        scheduledStart: new Date(Date.now() + 3600000).toISOString(),
        scheduledEnd: new Date(Date.now() + 7200000).toISOString(),
      });
    assert.equal(blocked.status, 403);

    // autoGenerateMeeting returns honest 503 when Jitsi isn't configured
    const uncfg = await request(app)
      .post('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        title: 'Auto Room Class',
        autoGenerateMeeting: true,
        scheduledStart: new Date(Date.now() + 3600000).toISOString(),
        scheduledEnd: new Date(Date.now() + 7200000).toISOString(),
      });
    assert.equal(uncfg.status, 503);
  });

  it('enforces AI Tutor daily limit, saves practice mode, and serves Admin usage breakdown & reports', async () => {
    const lim = await request(app)
      .patch(`/api/v1/ai-tutor/limits?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ aiDailyMessageLimit: 1, aiTokenLimit: 50000 });
    assert.equal(lim.status, 200);
    assert.equal(lim.body.data.aiDailyMessageLimit, 1);

    setProviderOverride({
      name: 'mock_ai',
      model: 'mock-model',
      isConfigured: () => true,
      generateResponse: async () => ({
        content: 'Practice Q1: Solve 2x + 3 = 7.',
        provider: 'mock_ai',
        model: 'mock-model',
        promptTokens: 10,
        completionTokens: 15,
        totalTokens: 25,
      }),
    });

    const ses = await request(app)
      .post('/api/v1/ai-tutor/sessions')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ topicId: ctxA.topic1.id, title: 'Practice Session' });
    assert.equal(ses.status, 201);
    const sid = ses.body.data.id;

    const msg1 = await request(app)
      .post(`/api/v1/ai-tutor/sessions/${sid}/messages`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ content: 'Give me a practice problem', mode: 'practice' });
    assert.equal(msg1.status, 201);
    assert.equal(msg1.body.data.studentMessage.mode, 'practice');
    assert.equal(msg1.body.data.assistantMessage.mode, 'practice');

    // Second message same UTC day blocked by aiDailyMessageLimit=1
    const msg2 = await request(app)
      .post(`/api/v1/ai-tutor/sessions/${sid}/messages`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ content: 'Another one please', mode: 'practice' });
    assert.equal(msg2.status, 429);

    const breakdown = await request(app)
      .get(`/api/v1/ai-tutor/usage/breakdown?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(breakdown.status, 200);
    assert.ok(breakdown.body.data.tokensUsedThisMonth >= 25);

    // Admin expanded overview + 4 new report endpoints
    const overview = await request(app)
      .get('/api/v1/analytics/platform-overview')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(overview.status, 200);
    assert.ok(typeof overview.body.data.totalStudents === 'number');
    assert.ok(typeof overview.body.data.assignments?.overdue === 'number');
    assert.ok(Array.isArray(overview.body.data.recentActivities));

    for (const r of ['faculty-activity', 'assignment-performance', 'attendance', 'curriculum']) {
      const rep = await request(app)
        .get(`/api/v1/analytics/reports/${r}?schoolId=${ctxA.school.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(rep.status, 200, `Report ${r} should return 200`);
    }
  });

  it('scopes getFacultyActivityReport graded submissions to the requested schoolId', async () => {
    const ctxB = await seedSchoolContext(prisma, tracker, 'p58b');
    const teacherAUserId = ctxA.users.teacher.id;
    const studentAProfileId = ctxA.studentProfile?.id || ctxA.profiles?.student?.id;
    const studentBProfileId = ctxB.studentProfile?.id || ctxB.profiles?.student?.id;

    // One graded submission by Teacher A on a School A assignment
    const asgA = await prisma.assignment.create({
      data: {
        schoolId: ctxA.school.id,
        subjectId: ctxA.subject.id,
        sectionId: ctxA.sectionA.id,
        teacherId: teacherAUserId,
        title: 'School A Graded Assignment',
        description: 'In-school assignment',
        dueDate: new Date(Date.now() + 7 * 86400000),
        maxMarks: 20,
        status: 'published',
      },
    });
    tracker.assignmentIds.add(asgA.id);
    await prisma.assignmentSubmission.create({
      data: {
        assignmentId: asgA.id,
        studentId: studentAProfileId,
        submissionText: 'School A answer',
        status: 'graded',
        marks: 18,
        gradedById: teacherAUserId,
        gradedAt: new Date(),
      },
    });

    // Cross-school submission in School B graded by Teacher A
    const asgB = await prisma.assignment.create({
      data: {
        schoolId: ctxB.school.id,
        subjectId: ctxB.subject.id,
        sectionId: ctxB.sectionA.id,
        teacherId: ctxB.users.teacher.id,
        title: 'School B Cross-School Assignment',
        description: 'Out-of-school assignment',
        dueDate: new Date(Date.now() + 7 * 86400000),
        maxMarks: 20,
        status: 'published',
      },
    });
    tracker.assignmentIds.add(asgB.id);
    await prisma.assignmentSubmission.create({
      data: {
        assignmentId: asgB.id,
        studentId: studentBProfileId,
        submissionText: 'School B answer',
        status: 'graded',
        marks: 15,
        gradedById: teacherAUserId,
        gradedAt: new Date(),
      },
    });

    // School-scoped report must exclude School B's submission
    const scopedRes = await request(app)
      .get(`/api/v1/analytics/reports/faculty-activity?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(scopedRes.status, 200);
    const teacherARowScoped = scopedRes.body.data.find((r) => r.user.id === teacherAUserId);
    assert.ok(teacherARowScoped, 'Teacher A row should be present in School A report');
    assert.equal(teacherARowScoped.submissionsGradedCount, 1);

    // Unscoped (platform-wide) report must preserve counts across both schools
    const globalRes = await request(app)
      .get('/api/v1/analytics/reports/faculty-activity')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(globalRes.status, 200);
    const teacherARowGlobal = globalRes.body.data.find((r) => r.user.id === teacherAUserId);
    assert.ok(teacherARowGlobal, 'Teacher A row should be present in platform report');
    assert.equal(teacherARowGlobal.submissionsGradedCount, 2);
  });
});
