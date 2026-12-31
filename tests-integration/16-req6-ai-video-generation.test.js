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
const { AppError } = require('../src/utils/errors');
const { setProviderOverride, resetProviderOverride } = require('../src/modules/ai-tutor/providers');
const { setVideoProviderOverride, resetVideoProviderOverride } = require('../src/modules/ai-videos/providers');

describe('Integration Req 6: AI Animated Concept Video Generation Workflow', () => {
  const tracker = createTracker();
  let ctxCBSE;
  let ctxOtherCBSE;
  let ctxTN;
  let boards = {};
  let grades = {};
  let tokensCBSE;
  let tokensOtherCBSE;
  let tokensTN;
  let grade9Topic;
  let teacher2Token;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    const suffix = Date.now().toString(36).toUpperCase().slice(-5);
    boards.CBSE = await prisma.board.create({ data: { code: `R6CB_${suffix}`, name: `Req6 CBSE ${suffix}` } });
    boards.TN = await prisma.board.create({ data: { code: `R6TN_${suffix}`, name: `Req6 TN ${suffix}` } });
    tracker.boardIds.add(boards.CBSE.id);
    tracker.boardIds.add(boards.TN.id);

    for (const n of [9, 10]) {
      grades[`CBSE_${n}`] = await prisma.gradeLevel.create({ data: { boardId: boards.CBSE.id, gradeNumber: n, name: `Class ${n}` } });
      grades[`TN_${n}`] = await prisma.gradeLevel.create({ data: { boardId: boards.TN.id, gradeNumber: n, name: `Class ${n}` } });
    }

    ctxCBSE = await seedSchoolContext(prisma, tracker, 'r6cb', {
      board: boards.CBSE,
      grade9: grades.CBSE_9,
      grade10: grades.CBSE_10,
    });
    ctxOtherCBSE = await seedSchoolContext(prisma, tracker, 'r6cb2', {
      board: boards.CBSE,
      grade9: grades.CBSE_9,
      grade10: grades.CBSE_10,
      superAdmin: ctxCBSE.users.superAdmin,
      password: ctxCBSE.password,
      passwordHash: ctxCBSE.passwordHash,
    });
    ctxTN = await seedSchoolContext(prisma, tracker, 'r6tn', {
      board: boards.TN,
      grade9: grades.TN_9,
      grade10: grades.TN_10,
      superAdmin: ctxCBSE.users.superAdmin,
      password: ctxCBSE.password,
      passwordHash: ctxCBSE.passwordHash,
    });

    const teacher2User = await prisma.user.create({
      data: {
        email: `t2_${ctxCBSE.runId}@lms-test.local`,
        passwordHash: ctxCBSE.passwordHash,
        fullName: 'Teacher Two R6',
        role: 'teacher',
        schoolId: ctxCBSE.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxCBSE.school.id,
        employeeCode: `EMPR6_${ctxCBSE.runId.slice(-8)}`,
      },
    });

    const g9Sub = await prisma.subject.create({
      data: { gradeLevelId: grades.CBSE_9.id, schoolId: ctxCBSE.school.id, name: 'G9 Science', code: 'S9R6' },
    });
    tracker.subjectIds.add(g9Sub.id);
    const g9Ch = await prisma.chapter.create({ data: { subjectId: g9Sub.id, title: 'G9 Ch1', orderIndex: 1 } });
    grade9Topic = await prisma.topic.create({ data: { chapterId: g9Ch.id, title: 'G9 Topic', orderIndex: 1 } });

    const superAdminToken = await loginAs(app, ctxCBSE.users.superAdmin.email, ctxCBSE.password);
    tokensCBSE = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxCBSE.users.teacher.email, ctxCBSE.password),
      student: await loginAs(app, ctxCBSE.users.student.email, ctxCBSE.password),
      parent: await loginAs(app, ctxCBSE.users.parent.email, ctxCBSE.password),
    };
    teacher2Token = await loginAs(app, teacher2User.email, ctxCBSE.password);
    tokensOtherCBSE = {
      student: await loginAs(app, ctxOtherCBSE.users.student.email, ctxOtherCBSE.password),
    };
    tokensTN = {
      teacher: await loginAs(app, ctxTN.users.teacher.email, ctxTN.password),
      student: await loginAs(app, ctxTN.users.student.email, ctxTN.password),
    };
  });

  afterEach(() => {
    resetProviderOverride();
    resetVideoProviderOverride();
  });

  after(async () => {
    resetProviderOverride();
    resetVideoProviderOverride();
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('reports unconfigured capabilities honestly, enforces hierarchy/board/grade validation, and returns 503 without faking generation', async () => {
    const capRes = await request(app).get('/api/v1/ai-videos/capabilities').set('Authorization', `Bearer ${tokensCBSE.teacher}`);
    assert.equal(capRes.status, 200);
    assert.equal(capRes.body.data.scriptProvider.configured, false);
    assert.equal(capRes.body.data.videoProvider.configured, false);
    assert.equal(capRes.body.data.streaming.hlsDashConfigured, false);

    // Students & parents cannot create videos
    assert.equal((await request(app).post('/api/v1/ai-videos').set('Authorization', `Bearer ${tokensCBSE.student}`).send({ topicId: ctxCBSE.topic1.id, title: 'Blocked' })).status, 403);
    assert.equal((await request(app).post('/api/v1/ai-videos').set('Authorization', `Bearer ${tokensCBSE.parent}`).send({ topicId: ctxCBSE.topic1.id, title: 'Blocked' })).status, 403);

    // Mismatched boardId/gradeLevelId/subjectId/chapterId rejected (400)
    assert.equal(
      (
        await request(app)
          .post('/api/v1/ai-videos')
          .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
          .send({ topicId: ctxCBSE.topic1.id, boardId: boards.TN.id, title: 'Mismatch Board' })
      ).status,
      400
    );
    // Cross-board topic rejected (403)
    assert.equal(
      (
        await request(app)
          .post('/api/v1/ai-videos')
          .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
          .send({ topicId: ctxTN.topic1.id, title: 'Foreign Board Topic' })
      ).status,
      403
    );

    // Create script-only draft (no fake videoUrl required)
    const draftRes = await request(app)
      .post('/api/v1/ai-videos')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({
        topicId: ctxCBSE.topic1.id,
        boardId: boards.CBSE.id,
        gradeLevelId: grades.CBSE_10.id,
        subjectId: ctxCBSE.subject.id,
        chapterId: ctxCBSE.chapter1.id,
        title: 'Prime Trees Animated Concept',
      });
    assert.equal(draftRes.status, 201);
    assert.equal(draftRes.body.data.videoUrl, null);
    assert.equal(draftRes.body.data.jobStatus, 'idle');
    assert.equal(draftRes.body.data.playback.hlsDashConfigured, false);
    const videoId = draftRes.body.data.id;

    // Script generation returns honest 503 when LLM unconfigured
    const genScriptUnconf = await request(app)
      .post(`/api/v1/ai-videos/${videoId}/generate-script`)
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({ targetDurationSeconds: 120 });
    assert.equal(genScriptUnconf.status, 503);

    // Cannot start video render without a script (400)
    assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/generate`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).status, 400);

    // Add script, then try render without video provider -> honest 503
    await request(app)
      .patch(`/api/v1/ai-videos/${videoId}`)
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({ script: 'Every integer > 1 factors uniquely into primes.' });
    const genVidUnconf = await request(app).post(`/api/v1/ai-videos/${videoId}/generate`).set('Authorization', `Bearer ${tokensCBSE.teacher}`);
    assert.equal(genVidUnconf.status, 503);

    // Cannot approve a video without a rendered videoUrl or storedFileId (400)
    assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/approve`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`).send({ schoolId: ctxCBSE.school.id })).status, 400);
  });

  it('runs full script generation, failure/retry controls, reject/reopen, approve, publish + StudyMaterial link, and strict student isolation', async () => {
    // Mock LLM for script/storyboard generation (no external paid call)
    setProviderOverride({
      name: 'mock_llm',
      model: 'mock-script-v1',
      isConfigured: () => true,
      async generateResponse() {
        return {
          content: JSON.stringify({
            script: 'Step 1: Divide by smallest prime factor until reaching 1.',
            scenes: [
              { sceneNumber: 1, narration: 'Start with 36.', visualDirection: 'Draw factor tree root 36', durationSeconds: 20 },
              { sceneNumber: 2, narration: 'Split into 2 and 18.', visualDirection: 'Animate branches', durationSeconds: 25 },
            ],
          }),
          provider: 'mock_llm',
          model: 'mock-script-v1',
          promptTokens: 80,
          completionTokens: 60,
          totalTokens: 140,
        };
      },
    });

    const createRes = await request(app)
      .post('/api/v1/ai-videos')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({ topicId: ctxCBSE.topic1.id, title: 'Factor Tree Visual' });
    assert.equal(createRes.status, 201);
    const videoId = createRes.body.data.id;

    // Generate script & storyboard
    const scriptRes = await request(app)
      .post(`/api/v1/ai-videos/${videoId}/generate-script`)
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({ targetDurationSeconds: 60 });
    assert.equal(scriptRes.status, 200);
    assert.equal(scriptRes.body.data.video.storyboard.scenes.length, 2);
    assert.equal(scriptRes.body.data.video.durationSeconds, 45);
    assert.equal(scriptRes.body.data.tokensUsed, 140);

    // Non-owner teacher cannot edit/approve-script/reject/generate
    assert.equal((await request(app).patch(`/api/v1/ai-videos/${videoId}`).set('Authorization', `Bearer ${teacher2Token}`).send({ title: 'No' })).status, 403);
    assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/approve-script`).set('Authorization', `Bearer ${teacher2Token}`)).status, 403);

    // Teacher approves script, then edits script -> resets scriptApproved to false
    assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/approve-script`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).body.data.scriptApproved, true);
    const editRes = await request(app)
      .patch(`/api/v1/ai-videos/${videoId}`)
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({ script: 'Edited narration: divide 36 step by step into prime factors.' });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.scriptApproved, false);

    // 1st render attempt fails -> marks jobStatus=failed & logs AI_VIDEO_JOB_FAILED
    setVideoProviderOverride({
      name: 'mock_video',
      isConfigured: () => true,
      async submitJob() {
        throw new AppError(502, 'Render worker crashed');
      },
      async getJobStatus() {
        return { status: 'failed' };
      },
    });
    const fail1 = await request(app).post(`/api/v1/ai-videos/${videoId}/generate`).set('Authorization', `Bearer ${tokensCBSE.teacher}`);
    assert.equal(fail1.status, 502);
    const afterFail = await request(app).get(`/api/v1/ai-videos/${videoId}`).set('Authorization', `Bearer ${tokensCBSE.teacher}`);
    assert.equal(afterFail.body.data.jobStatus, 'failed');
    assert.match(afterFail.body.data.errorMessage, /Render worker crashed/);

    // Retry succeeds (queued) -> poll completes with metadata & HLS-ready placeholder
    setVideoProviderOverride({
      name: 'mock_video',
      isConfigured: () => true,
      async submitJob() {
        return { externalJobId: 'ext-vid-42', status: 'queued' };
      },
      async getJobStatus(jobId) {
        assert.equal(jobId, 'ext-vid-42');
        return {
          status: 'completed',
          videoUrl: 'https://cdn.example.com/factor-tree.mp4',
          thumbnailUrl: 'https://cdn.example.com/factor-tree.jpg',
          durationSeconds: 48,
          format: 'mp4',
          streamingManifestUrl: null,
        };
      },
    });
    const retryRes = await request(app).post(`/api/v1/ai-videos/${videoId}/retry`).set('Authorization', `Bearer ${tokensCBSE.teacher}`);
    assert.equal(retryRes.status, 202);
    assert.equal(retryRes.body.data.jobStatus, 'queued');
    assert.equal(retryRes.body.data.retryCount, 1);

    const pollRes = await request(app).post(`/api/v1/ai-videos/${videoId}/refresh-status`).set('Authorization', `Bearer ${tokensCBSE.teacher}`);
    assert.equal(pollRes.status, 200);
    assert.equal(pollRes.body.data.jobStatus, 'completed');
    assert.equal(pollRes.body.data.playback.videoUrl, 'https://cdn.example.com/factor-tree.mp4');
    assert.equal(pollRes.body.data.playback.protocol, 'progressive_url');
    assert.equal(pollRes.body.data.playback.hlsDashConfigured, false);

    // Reject requires reason -> sets status=rejected; reopen brings back to draft
    assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/reject`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`).send({ schoolId: ctxCBSE.school.id, reason: 'x' })).status, 400);
    const rejRes = await request(app)
      .post(`/api/v1/ai-videos/${videoId}/reject`)
      .set('Authorization', `Bearer ${tokensCBSE.super_admin}`)
      .send({ schoolId: ctxCBSE.school.id, reason: 'Clarify step 2 diagram label' });
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.body.data.status, 'rejected');
    assert.equal(rejRes.body.data.reviewNotes, 'Clarify step 2 diagram label');

    // Student cannot see rejected video
    assert.equal((await request(app).get(`/api/v1/ai-videos/${videoId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 404);

    // Reopen -> Approve -> Publish with publishAsStudyMaterial=true
    assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/reopen`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).body.data.status, 'draft');
    assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/approve`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).status, 403);
    assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/approve`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`).send({ schoolId: ctxCBSE.school.id })).body.data.status, 'approved');

    // Approved-but-unpublished video still hidden from students
    assert.equal((await request(app).get(`/api/v1/ai-videos/${videoId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 404);

    const pubRes = await request(app)
      .post(`/api/v1/ai-videos/${videoId}/publish`)
      .set('Authorization', `Bearer ${tokensCBSE.super_admin}`)
      .send({ schoolId: ctxCBSE.school.id, publishAsStudyMaterial: true });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.status, 'published');
    assert.ok(pubRes.body.data.studyMaterialId);
    assert.equal(pubRes.body.data.studyMaterial.type, 'video');
    assert.equal(pubRes.body.data.studyMaterial.status, 'published');

    // Permitted CBSE Grade 10 student sees video; cross-school & TN students blocked
    assert.equal((await request(app).get(`/api/v1/ai-videos/${videoId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/ai-videos/${videoId}`).set('Authorization', `Bearer ${tokensOtherCBSE.student}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/ai-videos/${videoId}`).set('Authorization', `Bearer ${tokensTN.student}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/ai-videos?boardId=${boards.TN.id}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 403);

    // Grade 9 published video is hidden from Grade 10 student (403)
    const g9Vid = await request(app)
      .post('/api/v1/ai-videos')
      .set('Authorization', `Bearer ${tokensCBSE.super_admin}`)
      .send({ schoolId: ctxCBSE.school.id, topicId: grade9Topic.id, title: 'G9 Video', videoUrl: 'https://cdn.example.com/g9.mp4' });
    await request(app).post(`/api/v1/ai-videos/${g9Vid.body.data.id}/approve`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`).send({ schoolId: ctxCBSE.school.id });
    await request(app).post(`/api/v1/ai-videos/${g9Vid.body.data.id}/publish`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`).send({ schoolId: ctxCBSE.school.id });
    assert.equal((await request(app).get(`/api/v1/ai-videos/${g9Vid.body.data.id}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 403);

    // Verify audit trail
    for (const action of [
      'AI_VIDEO_CREATED',
      'AI_VIDEO_SCRIPT_GENERATED',
      'AI_VIDEO_SCRIPT_APPROVED',
      'AI_VIDEO_JOB_FAILED',
      'AI_VIDEO_JOB_RETRIED',
      'AI_VIDEO_JOB_POLLED',
      'AI_VIDEO_REJECTED',
      'AI_VIDEO_REOPENED',
      'AI_VIDEO_APPROVED',
      'AI_VIDEO_PUBLISHED',
    ]) {
      const log = await prisma.auditLog.findFirst({ where: { schoolId: ctxCBSE.school.id, action, entityId: videoId } });
      assert.ok(log, `Expected audit log ${action}`);
    }
  });
});
