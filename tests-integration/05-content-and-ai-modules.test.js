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

describe('Integration Modules 1-4: Study Materials, Lesson Plans, AI Videos, and AI Tutor', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let teacher2User;
  let teacher2Token;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'modA');
    ctxB = await seedSchoolContext(prisma, tracker, 'modB', {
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
        fullName: 'Second Teacher Mod',
        role: 'teacher',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxA.school.id,
        employeeCode: `EMPM2_${ctxA.runId.slice(-9)}`,
      },
    });

    const superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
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
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  describe('1. Study Materials', () => {
    it('supports CRUD, topic/chapter linkage, teacher/admin ownership, audit logs, and school isolation', async () => {
      // Student and parent cannot create study materials
      for (const role of ['student', 'parent']) {
        const res = await request(app)
          .post('/api/v1/study-materials')
          .set('Authorization', `Bearer ${tokensA[role]}`)
          .send({
            topicId: ctxA.topic1.id,
            title: 'Unauthorized Material',
            type: 'pdf',
            url: 'https://cdn.example.com/file.pdf',
          });
        assert.equal(res.status, 403);
      }

      // Cross-school topic rejected
      const crossTopic = await request(app)
        .post('/api/v1/study-materials')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          topicId: ctxB.topic1.id,
          title: 'Cross School Topic Material',
          type: 'pdf',
          url: 'https://cdn.example.com/cross.pdf',
        });
      assert.equal(crossTopic.status, 403);

      // Teacher 1 creates material linked to topic1 (chapter1)
      const createRes = await request(app)
        .post('/api/v1/study-materials')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          topicId: ctxA.topic1.id,
          title: 'Prime Factorization Notes',
          type: 'pdf',
          url: 'https://cdn.example.com/prime-notes.pdf',
          description: 'Reference sheet for chapter 1',
        });
      assert.equal(createRes.status, 201);
      const materialId = createRes.body.data.id;

      // Verify metadata & chapter relationship persisted in PostgreSQL
      const dbMat = await prisma.studyMaterial.findUnique({
        where: { id: materialId },
        include: { topic: { include: { chapter: true } } },
      });
      assert.equal(dbMat.title, 'Prime Factorization Notes');
      assert.equal(dbMat.type, 'pdf');
      assert.equal(dbMat.topic.chapterId, ctxA.chapter1.id);

      // Student in School A can list material with topic/chapter info; School B cannot
      const stuList = await request(app)
        .get(`/api/v1/study-materials?topicId=${ctxA.topic1.id}`)
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuList.status, 200);
      assert.equal(stuList.body.data.items.length, 1);
      assert.equal(stuList.body.data.items[0].topic.chapterId, ctxA.chapter1.id);

      const schoolBList = await request(app)
        .get(`/api/v1/study-materials?topicId=${ctxA.topic1.id}`)
        .set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(schoolBList.status, 200);
      assert.equal(schoolBList.body.data.items.length, 0);

      // Teacher 2 (same school, non-owner) cannot update or delete Teacher 1's material
      const t2Patch = await request(app)
        .patch(`/api/v1/study-materials/${materialId}`)
        .set('Authorization', `Bearer ${teacher2Token}`)
        .send({ title: 'Unauthorized Edit' });
      assert.equal(t2Patch.status, 403);

      const t2Del = await request(app)
        .delete(`/api/v1/study-materials/${materialId}`)
        .set('Authorization', `Bearer ${teacher2Token}`);
      assert.equal(t2Del.status, 403);

      // School B faculty cannot update School A material
      const crossPatch = await request(app)
        .patch(`/api/v1/study-materials/${materialId}`)
        .set('Authorization', `Bearer ${tokensB.teacher}`)
        .send({ title: 'Cross School Edit' });
      assert.equal(crossPatch.status, 404);

      // Owner teacher updates; Admin deletes
      const ownerPatch = await request(app)
        .patch(`/api/v1/study-materials/${materialId}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ title: 'Prime Factorization Notes v2' });
      assert.equal(ownerPatch.status, 200);
      assert.equal(ownerPatch.body.data.title, 'Prime Factorization Notes v2');

      const adminDel = await request(app)
        .delete(`/api/v1/study-materials/${materialId}?schoolId=${ctxA.school.id}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(adminDel.status, 200);

      assert.equal(await prisma.studyMaterial.findUnique({ where: { id: materialId } }), null);
      for (const action of ['STUDY_MATERIAL_CREATED', 'STUDY_MATERIAL_UPDATED', 'STUDY_MATERIAL_DELETED']) {
        const log = await prisma.auditLog.findFirst({ where: { schoolId: ctxA.school.id, action, entityId: materialId } });
        assert.ok(log, `Expected audit log ${action}`);
      }
    });
  });

  describe('2. Lesson Plans', () => {
    it('supports CRUD, teacher ownership filtering, and school isolation', async () => {
      // Student & parent forbidden
      for (const role of ['student', 'parent']) {
        const res = await request(app)
          .get('/api/v1/lesson-plans')
          .set('Authorization', `Bearer ${tokensA[role]}`);
        assert.equal(res.status, 403);
      }

      // Cross-school section or topic rejected
      const crossSec = await request(app)
        .post('/api/v1/lesson-plans')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxB.sectionA.id,
          topicId: ctxA.topic1.id,
          title: 'Cross School Section Plan',
          scheduledDate: '2026-07-10',
        });
      assert.equal(crossSec.status, 404);

      const crossTop = await request(app)
        .post('/api/v1/lesson-plans')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          topicId: ctxB.topic1.id,
          title: 'Cross School Topic Plan',
          scheduledDate: '2026-07-10',
        });
      assert.equal(crossTop.status, 403);

      // Teacher 1 creates lesson plan
      const createRes = await request(app)
        .post('/api/v1/lesson-plans')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          sectionId: ctxA.sectionA.id,
          topicId: ctxA.topic1.id,
          title: 'Intro to Prime Factorization',
          objectives: 'Understand fundamental theorem',
          scheduledDate: '2026-07-15',
        });
      assert.equal(createRes.status, 201);
      const planId = createRes.body.data.id;

      // Teacher 1 sees it; Teacher 2 does NOT see it; Coordinator sees it; School B sees none
      const t1List = await request(app).get('/api/v1/lesson-plans').set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(t1List.status, 200);
      assert.ok(t1List.body.data.items.some((p) => p.id === planId));

      const t2List = await request(app).get('/api/v1/lesson-plans').set('Authorization', `Bearer ${teacher2Token}`);
      assert.equal(t2List.status, 200);
      assert.ok(!t2List.body.data.items.some((p) => p.id === planId));

      const coordList = await request(app).get(`/api/v1/lesson-plans?schoolId=${ctxA.school.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(coordList.status, 200);
      assert.ok(coordList.body.data.items.some((p) => p.id === planId));

      const bList = await request(app).get('/api/v1/lesson-plans').set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(bList.status, 200);
      assert.equal(bList.body.data.items.length, 0);

      // Teacher 2 cannot edit/delete Teacher 1's plan
      assert.equal(
        (await request(app).patch(`/api/v1/lesson-plans/${planId}`).set('Authorization', `Bearer ${teacher2Token}`).send({ status: 'completed' })).status,
        403
      );
      assert.equal(
        (await request(app).delete(`/api/v1/lesson-plans/${planId}`).set('Authorization', `Bearer ${teacher2Token}`)).status,
        403
      );

      // Teacher 1 updates status; Admin deletes
      const upd = await request(app)
        .patch(`/api/v1/lesson-plans/${planId}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ status: 'completed', notes: 'Covered all examples' });
      assert.equal(upd.status, 200);
      assert.equal(upd.body.data.status, 'completed');

      const del = await request(app)
        .delete(`/api/v1/lesson-plans/${planId}?schoolId=${ctxA.school.id}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(del.status, 200);
      assert.equal(await prisma.lessonPlan.findUnique({ where: { id: planId } }), null);
    });
  });

  describe('3. AI Video Module (Workflow Only)', () => {
    it('enforces draft -> approve -> publish workflow, blocks unauthorized approval/publishing, and logs token usage', async () => {
      // Teacher creates draft with simulated tokensUsed
      const draftRes = await request(app)
        .post('/api/v1/ai-videos')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          topicId: ctxA.topic1.id,
          title: 'Factor Trees Explained',
          videoUrl: 'https://cdn.example.com/factor-trees.mp4',
          tokensUsed: 150,
        });
      assert.equal(draftRes.status, 201);
      assert.equal(draftRes.body.data.status, 'draft');
      const videoId = draftRes.body.data.id;

      // AiUsageLog persisted for video
      const usageLog = await prisma.aiUsageLog.findFirst({
        where: { schoolId: ctxA.school.id, userId: ctxA.users.teacher.id, feature: 'video' },
      });
      assert.ok(usageLog);
      assert.equal(usageLog.tokensUsed, 150);

      // Student cannot see draft video
      const stuDraftList = await request(app)
        .get('/api/v1/ai-videos')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuDraftList.status, 200);
      assert.equal(stuDraftList.body.data.items.length, 0);

      // Teacher/student cannot approve or publish
      for (const role of ['teacher', 'student', 'parent']) {
        assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/approve`).set('Authorization', `Bearer ${tokensA[role]}`)).status, 403);
        assert.equal((await request(app).post(`/api/v1/ai-videos/${videoId}/publish`).set('Authorization', `Bearer ${tokensA[role]}`)).status, 403);
      }

      // Cannot publish before approval
      const prematurePub = await request(app)
        .post(`/api/v1/ai-videos/${videoId}/publish`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(prematurePub.status, 400);

      // Admin approves draft
      const approveRes = await request(app)
        .post(`/api/v1/ai-videos/${videoId}/approve`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(approveRes.status, 200);
      assert.equal(approveRes.body.data.status, 'approved');
      assert.equal(approveRes.body.data.approvedById, ctxA.users.superAdmin.id);
      assert.ok(approveRes.body.data.approvedAt);

      // Cannot edit after leaving draft
      const postApproveEdit = await request(app)
        .patch(`/api/v1/ai-videos/${videoId}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, title: 'Should Fail' });
      assert.equal(postApproveEdit.status, 400);

      // Teacher cannot delete approved video
      const teacherDelApproved = await request(app)
        .delete(`/api/v1/ai-videos/${videoId}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(teacherDelApproved.status, 403);

      // School B faculty cannot publish School A video
      const crossPub = await request(app)
        .post(`/api/v1/ai-videos/${videoId}/publish`)
        .set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(crossPub.status, 403);

      // Admin publishes
      const pubRes = await request(app)
        .post(`/api/v1/ai-videos/${videoId}/publish`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(pubRes.status, 200);
      assert.equal(pubRes.body.data.status, 'published');
      assert.ok(pubRes.body.data.publishedAt);

      // Now Student in School A can see it; School B student cannot
      const stuPubList = await request(app)
        .get('/api/v1/ai-videos')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(stuPubList.status, 200);
      assert.ok(stuPubList.body.data.items.some((v) => v.id === videoId));

      const stuBList = await request(app)
        .get('/api/v1/ai-videos')
        .set('Authorization', `Bearer ${tokensB.student}`);
      assert.equal(stuBList.status, 200);
      assert.equal(stuBList.body.data.items.length, 0);
    });
  });

  describe('4. AI Tutor Module (Unconfigured Provider Returns Honest 503 + Ownership + Quota)', () => {
    it('enforces student ownership, curriculum context isolation, honest 503 when unconfigured, and quota limit', async () => {
      // Faculty/parent/admin cannot create sessions; student cannot view usage
      for (const role of ['teacher', 'parent', 'super_admin']) {
        assert.equal(
          (await request(app).post('/api/v1/ai-tutor/sessions').set('Authorization', `Bearer ${tokensA[role]}`).send({ title: 'Blocked' })).status,
          403
        );
      }
      assert.equal((await request(app).get('/api/v1/ai-tutor/usage').set('Authorization', `Bearer ${tokensA.student}`)).status, 403);

      // Status reports provider is not configured (never fakes availability)
      const statusRes = await request(app)
        .get('/api/v1/ai-tutor/status')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.body.data.configured, false);

      // Cross-school topic rejected
      const crossTopic = await request(app)
        .post('/api/v1/ai-tutor/sessions')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ topicId: ctxB.topic1.id, title: 'Foreign Topic Session' });
      assert.equal(crossTopic.status, 403);

      // Student creates session with valid topic
      const sessRes = await request(app)
        .post('/api/v1/ai-tutor/sessions')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ topicId: ctxA.topic1.id, title: 'Help with primes' });
      assert.equal(sessRes.status, 201);
      const sessionId = sessRes.body.data.id;

      // Without LLM provider credentials -> honest 503, NO fake messages persisted, NO tokens charged
      const msgRes = await request(app)
        .post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`)
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({ content: 'Why is 1 not a prime number?' });
      assert.equal(msgRes.status, 503);
      assert.equal(await prisma.aiTutorMessage.count({ where: { sessionId } }), 0);

      // Student 2 (same school) and School B student cannot access Student 1's session
      assert.equal(
        (await request(app).get(`/api/v1/ai-tutor/sessions/${sessionId}/messages`).set('Authorization', `Bearer ${tokensA.student2}`)).status,
        403
      );
      assert.equal(
        (await request(app).post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`).set('Authorization', `Bearer ${tokensA.student2}`).send({ content: 'Snooping' })).status,
        403
      );
      assert.equal(
        (await request(app).get(`/api/v1/ai-tutor/sessions/${sessionId}/messages`).set('Authorization', `Bearer ${tokensB.student}`)).status,
        404
      );

      // Admin can inspect usage summary
      const usageRes = await request(app)
        .get(`/api/v1/ai-tutor/usage?schoolId=${ctxA.school.id}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(usageRes.status, 200);

      // Enforce quota exceeded (429) when school aiTokenLimit is exhausted
      await prisma.school.update({ where: { id: ctxA.school.id }, data: { aiTokenLimit: 1 } });
      try {
        const quotaRes = await request(app)
          .post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`)
          .set('Authorization', `Bearer ${tokensA.student}`)
          .send({ content: 'Another question' });
        assert.equal(quotaRes.status, 429);
      } finally {
        await prisma.school.update({ where: { id: ctxA.school.id }, data: { aiTokenLimit: 100000 } });
      }
    });
  });
});
