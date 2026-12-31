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

describe('Integration Req 5: AI-Powered Personal Tutor, RAG Grounding & Provider Safety', () => {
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
  let unassignedStudentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    const suffix = Date.now().toString(36).toUpperCase().slice(-5);
    boards.CBSE = await prisma.board.create({
      data: { code: `R5CB_${suffix}`, name: `Req5 CBSE ${suffix}` },
    });
    boards.TN = await prisma.board.create({
      data: { code: `R5TN_${suffix}`, name: `Req5 TN ${suffix}` },
    });
    tracker.boardIds.add(boards.CBSE.id);
    tracker.boardIds.add(boards.TN.id);

    for (const n of [9, 10]) {
      grades[`CBSE_${n}`] = await prisma.gradeLevel.create({
        data: { boardId: boards.CBSE.id, gradeNumber: n, name: `Class ${n}` },
      });
      grades[`TN_${n}`] = await prisma.gradeLevel.create({
        data: { boardId: boards.TN.id, gradeNumber: n, name: `Class ${n}` },
      });
    }

    ctxCBSE = await seedSchoolContext(prisma, tracker, 'r5cb', {
      board: boards.CBSE,
      grade9: grades.CBSE_9,
      grade10: grades.CBSE_10,
    });
    ctxOtherCBSE = await seedSchoolContext(prisma, tracker, 'r5cb2', {
      board: boards.CBSE,
      grade9: grades.CBSE_9,
      grade10: grades.CBSE_10,
      superAdmin: ctxCBSE.users.superAdmin,
      password: ctxCBSE.password,
      passwordHash: ctxCBSE.passwordHash,
    });
    ctxTN = await seedSchoolContext(prisma, tracker, 'r5tn', {
      board: boards.TN,
      grade9: grades.TN_9,
      grade10: grades.TN_10,
      superAdmin: ctxCBSE.users.superAdmin,
      password: ctxCBSE.password,
      passwordHash: ctxCBSE.passwordHash,
    });

    // Grade 9 subject/chapter/topic in ctxCBSE
    const g9Sub = await prisma.subject.create({
      data: { gradeLevelId: grades.CBSE_9.id, schoolId: ctxCBSE.school.id, name: 'Grade 9 Science', code: 'S9R5' },
    });
    tracker.subjectIds.add(g9Sub.id);
    const g9Ch = await prisma.chapter.create({ data: { subjectId: g9Sub.id, title: 'G9 Matter', orderIndex: 1 } });
    grade9Topic = await prisma.topic.create({ data: { chapterId: g9Ch.id, title: 'G9 Atoms', orderIndex: 1 } });

    // Sectionless student in ctxCBSE
    const noSecUser = await prisma.user.create({
      data: {
        email: `nosec_${ctxCBSE.runId}@lms-test.local`,
        passwordHash: ctxCBSE.passwordHash,
        fullName: 'No Section R5',
        role: 'student',
        schoolId: ctxCBSE.school.id,
      },
    });
    tracker.userIds.add(noSecUser.id);
    await prisma.studentProfile.create({
      data: {
        userId: noSecUser.id,
        schoolId: ctxCBSE.school.id,
        sectionId: null,
        academicYearId: ctxCBSE.academicYear.id,
        admissionNo: `NSR5_${ctxCBSE.runId.slice(-8)}`,
      },
    });

    const superAdminToken = await loginAs(app, ctxCBSE.users.superAdmin.email, ctxCBSE.password);
    tokensCBSE = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxCBSE.users.teacher.email, ctxCBSE.password),
      student: await loginAs(app, ctxCBSE.users.student.email, ctxCBSE.password),
      student2: await loginAs(app, ctxCBSE.users.student2.email, ctxCBSE.password),
      parent: await loginAs(app, ctxCBSE.users.parent.email, ctxCBSE.password),
    };
    tokensOtherCBSE = {
      teacher: await loginAs(app, ctxOtherCBSE.users.teacher.email, ctxOtherCBSE.password),
      student: await loginAs(app, ctxOtherCBSE.users.student.email, ctxOtherCBSE.password),
    };
    tokensTN = {
      teacher: await loginAs(app, ctxTN.users.teacher.email, ctxTN.password),
      student: await loginAs(app, ctxTN.users.student.email, ctxTN.password),
    };
    unassignedStudentToken = await loginAs(app, noSecUser.email, ctxCBSE.password);
  });

  afterEach(() => {
    resetProviderOverride();
  });

  after(async () => {
    resetProviderOverride();
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('reports honest unconfigured status and returns 503 with no fake reply or token charge', async () => {
    const statusRes = await request(app)
      .get('/api/v1/ai-tutor/status')
      .set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.data.configured, false);
    assert.equal(statusRes.body.data.rag.vectorSearchConfigured, false);
    assert.equal(statusRes.body.data.rag.binaryParsingConfigured, false);
    assert.equal(statusRes.body.data.rag.embeddingModelConfigured, false);
    assert.ok(statusRes.body.data.modes.includes('revision'));

    // Cross-board, wrong-grade, and sectionless topic session creation rejected
    assert.equal(
      (await request(app).post('/api/v1/ai-tutor/sessions').set('Authorization', `Bearer ${tokensCBSE.student}`).send({ topicId: ctxTN.topic1.id, title: 'TN Topic' })).status,
      403
    );
    assert.equal(
      (await request(app).post('/api/v1/ai-tutor/sessions').set('Authorization', `Bearer ${tokensCBSE.student}`).send({ topicId: grade9Topic.id, title: 'G9 Topic' })).status,
      403
    );
    assert.equal(
      (await request(app).post('/api/v1/ai-tutor/sessions').set('Authorization', `Bearer ${unassignedStudentToken}`).send({ topicId: ctxCBSE.topic1.id, title: 'No Section' })).status,
      403
    );

    const sessRes = await request(app)
      .post('/api/v1/ai-tutor/sessions')
      .set('Authorization', `Bearer ${tokensCBSE.student}`)
      .send({ topicId: ctxCBSE.topic1.id, title: 'Unconfigured Check' });
    assert.equal(sessRes.status, 201);
    const sessionId = sessRes.body.data.id;

    // Input validation checks
    assert.equal(
      (await request(app).post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`).set('Authorization', `Bearer ${tokensCBSE.student}`).send({ content: '   ' })).status,
      400
    );
    assert.equal(
      (await request(app).post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`).set('Authorization', `Bearer ${tokensCBSE.student}`).send({ content: 'Help', mode: 'bogus' })).status,
      400
    );

    // Send message without credentials -> 503, no messages persisted, no tokens charged, audit logged
    const msgRes = await request(app)
      .post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${tokensCBSE.student}`)
      .send({ content: 'Explain prime factorization', mode: 'explain' });
    assert.equal(msgRes.status, 503);
    assert.equal(await prisma.aiTutorMessage.count({ where: { sessionId } }), 0);
    assert.equal(await prisma.aiUsageLog.count({ where: { schoolId: ctxCBSE.school.id, userId: ctxCBSE.users.student.id } }), 0);

    const audit = await prisma.auditLog.findFirst({
      where: { schoolId: ctxCBSE.school.id, action: 'AI_TUTOR_PROVIDER_UNAVAILABLE', entityId: sessionId },
    });
    assert.ok(audit);
  });

  it('grounds responses in published school materials only, injects performance context, tracks real usage, and isolates conversations', async () => {
    // 1. Upload published text study material (preferred RAG source)
    const pubText = 'UNIQUE_PUB_FACT: Prime factorization of 36 is 2^2 * 3^2. Every composite number has a unique prime factorization.';
    const upPub = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({
        filename: 'prime-guide.txt',
        mimeType: 'text/plain',
        purpose: 'study_material',
        contentBase64: Buffer.from(pubText, 'utf8').toString('base64'),
      });
    assert.equal(upPub.status, 201);
    const pubMat = await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({
        topicId: ctxCBSE.topic1.id,
        title: 'Prime Factorization Study Guide',
        type: 'notes',
        storedFileId: upPub.body.data.id,
        description: 'Official teacher notes on primes',
        status: 'published',
      });
    assert.equal(pubMat.status, 201);

    // 2. Create draft, archived, wrong-grade, and foreign-school materials that MUST NOT enter RAG context
    await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({ topicId: ctxCBSE.topic1.id, title: 'Draft Secret', type: 'notes', url: 'https://cdn.example.com/d', description: 'DRAFT_SECRET_DO_NOT_LEAK', status: 'draft' });
    await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({ topicId: ctxCBSE.topic1.id, title: 'Archived Secret', type: 'notes', url: 'https://cdn.example.com/a', description: 'ARCHIVED_SECRET_DO_NOT_LEAK', status: 'archived' });
    await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${tokensCBSE.super_admin}`)
      .send({ schoolId: ctxCBSE.school.id, topicId: grade9Topic.id, title: 'Grade 9 Secret', type: 'notes', url: 'https://cdn.example.com/g9', description: 'WRONG_GRADE_SECRET', status: 'published' });
    await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${tokensOtherCBSE.teacher}`)
      .send({ topicId: ctxOtherCBSE.topic1.id, title: 'Foreign Secret', type: 'notes', url: 'https://cdn.example.com/f', description: 'FOREIGN_SCHOOL_SECRET', status: 'published' });

    // 3. Seed student performance snapshot (locked chapter + graded 60% attempt)
    await prisma.chapterProgression.upsert({
      where: { studentId_chapterId: { studentId: ctxCBSE.profiles.student.id, chapterId: ctxCBSE.chapter1.id } },
      update: { status: 'locked', bestPercentage: 60 },
      create: { studentId: ctxCBSE.profiles.student.id, chapterId: ctxCBSE.chapter1.id, status: 'locked', bestPercentage: 60 },
    });
    const assessment = await prisma.assessment.create({
      data: {
        schoolId: ctxCBSE.school.id,
        subjectId: ctxCBSE.subject.id,
        chapterId: ctxCBSE.chapter1.id,
        sectionId: ctxCBSE.sectionA.id,
        createdById: ctxCBSE.users.teacher.id,
        title: 'R5 Primes Quiz',
        type: 'chapter_quiz',
        durationMinutes: 15,
        totalMarks: 10,
        isPublished: true,
      },
    });
    await prisma.assessmentAttempt.create({
      data: {
        assessmentId: assessment.id,
        studentId: ctxCBSE.profiles.student.id,
        status: 'graded',
        submittedAt: new Date(),
        totalScore: 6,
        percentage: 60,
        isPassed: false,
      },
    });

    // 4. Register mock LLM adapter (no external paid call) that records prompts & returns real-shaped usage
    const capturedCalls = [];
    setProviderOverride({
      name: 'mock_llm',
      model: 'mock-tutor-v1',
      isConfigured: () => true,
      async generateResponse(params) {
        capturedCalls.push(params);
        return {
          content: `AI response #${capturedCalls.length}: Grounded guidance ready.`,
          provider: 'mock_llm',
          model: 'mock-tutor-v1',
          promptTokens: 120,
          completionTokens: 45,
          totalTokens: 165,
          finishReason: 'stop',
        };
      },
    });

    const sessRes = await request(app)
      .post('/api/v1/ai-tutor/sessions')
      .set('Authorization', `Bearer ${tokensCBSE.student}`)
      .send({ topicId: ctxCBSE.topic1.id, title: 'Prime Factorization Help' });
    assert.equal(sessRes.status, 201);
    const sessionId = sessRes.body.data.id;

    // First message (explain mode)
    const r1 = await request(app)
      .post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${tokensCBSE.student}`)
      .send({ content: 'How do I do prime factorization of 36?', mode: 'explain' });
    assert.equal(r1.status, 201);
    assert.equal(r1.body.data.provider, 'mock_llm');
    assert.equal(r1.body.data.model, 'mock-tutor-v1');
    assert.equal(r1.body.data.tokensUsed, 165);
    assert.equal(r1.body.data.usage.promptTokens, 120);
    assert.equal(r1.body.data.usage.completionTokens, 45);
    assert.equal(r1.body.data.mode, 'explain');
    assert.equal(r1.body.data.sources.length, 1);
    assert.equal(r1.body.data.sources[0].materialId, pubMat.body.data.id);
    assert.equal(r1.body.data.sources[0].hasExtractedText, true);
    assert.equal(r1.body.data.sources[0].storageKey, undefined);

    const sys1 = capturedCalls[0].systemPrompt;
    assert.ok(sys1.includes(boards.CBSE.name));
    assert.ok(sys1.includes('Class 10'));
    assert.ok(sys1.includes('UNIQUE_PUB_FACT'));
    assert.ok(sys1.includes('60%'));
    assert.ok(!sys1.includes('DRAFT_SECRET_DO_NOT_LEAK'));
    assert.ok(!sys1.includes('ARCHIVED_SECRET_DO_NOT_LEAK'));
    assert.ok(!sys1.includes('WRONG_GRADE_SECRET'));
    assert.ok(!sys1.includes('FOREIGN_SCHOOL_SECRET'));

    // Follow-up message (revision mode) forwards prior conversation history
    const r2 = await request(app)
      .post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${tokensCBSE.student}`)
      .send({ content: 'Give me a revision plan based on my quiz score.', mode: 'revision' });
    assert.equal(r2.status, 201);
    assert.equal(capturedCalls[1].messages.length, 3); // prior user + assistant + new user
    assert.ok(capturedCalls[1].systemPrompt.includes('TUTORING MODE (revision)'));

    // Audit log must NOT store raw prompt text
    const sentAudit = await prisma.auditLog.findFirst({
      where: { schoolId: ctxCBSE.school.id, action: 'AI_TUTOR_MESSAGE_SENT', entityId: sessionId },
    });
    assert.ok(sentAudit);
    assert.equal(sentAudit.metadata.provider, 'mock_llm');
    assert.equal(sentAudit.metadata.tokensUsed, 165);
    assert.ok(!JSON.stringify(sentAudit.metadata).includes('prime factorization of 36'));

    // Conversation isolation: student2, teacher, parent, and foreign student blocked
    assert.equal((await request(app).get(`/api/v1/ai-tutor/sessions/${sessionId}`).set('Authorization', `Bearer ${tokensCBSE.student2}`)).status, 403);
    assert.equal((await request(app).delete(`/api/v1/ai-tutor/sessions/${sessionId}`).set('Authorization', `Bearer ${tokensCBSE.student2}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/ai-tutor/sessions/${sessionId}`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/ai-tutor/sessions/${sessionId}`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/ai-tutor/sessions/${sessionId}`).set('Authorization', `Bearer ${tokensOtherCBSE.student}`)).status, 404);

    // Owner student can delete own session
    assert.equal((await request(app).delete(`/api/v1/ai-tutor/sessions/${sessionId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 200);
    assert.equal(await prisma.aiTutorSession.findUnique({ where: { id: sessionId } }), null);
  });

  it('handles provider failure gracefully without saving fake replies or charging tokens', async () => {
    setProviderOverride({
      name: 'failing_mock',
      model: 'fail-v1',
      isConfigured: () => true,
      async generateResponse() {
        throw new AppError(502, 'AI tutor provider returned an error (HTTP 500)');
      },
    });

    const sessRes = await request(app)
      .post('/api/v1/ai-tutor/sessions')
      .set('Authorization', `Bearer ${tokensCBSE.student}`)
      .send({ title: 'Failure Handling Test' });
    assert.equal(sessRes.status, 201);
    const sessionId = sessRes.body.data.id;

    const usageBefore = await prisma.aiUsageLog.count({ where: { schoolId: ctxCBSE.school.id } });
    const failRes = await request(app)
      .post(`/api/v1/ai-tutor/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${tokensCBSE.student}`)
      .send({ content: 'Trigger provider failure', mode: 'doubt' });
    assert.equal(failRes.status, 502);
    assert.equal(await prisma.aiTutorMessage.count({ where: { sessionId } }), 0);
    assert.equal(await prisma.aiUsageLog.count({ where: { schoolId: ctxCBSE.school.id } }), usageBefore);

    const errAudit = await prisma.auditLog.findFirst({
      where: { schoolId: ctxCBSE.school.id, action: 'AI_TUTOR_PROVIDER_ERROR', entityId: sessionId },
    });
    assert.ok(errAudit);
    assert.equal(errAudit.metadata.provider, 'failing_mock');
    assert.equal(errAudit.metadata.statusCode, 502);
  });
});
