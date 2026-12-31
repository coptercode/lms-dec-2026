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

describe('Integration Req 1: Multi-Board Curriculum Isolation, Validation & Import', () => {
  const tracker = createTracker();
  let ctxCBSE;
  let ctxTN;
  let boards = {};
  let grades = {};
  let superAdminToken;
  let tokensCBSE;
  let tokensTN;
  let cbseGlobalSubjectId;
  let tnGlobalSubjectId;
  let cbseGrade9;
  let cbseGrade9Subject;
  let cbseGlobalChapter;
  let tnGlobalChapter;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    // Create 4 isolated test boards representing TN_STATE, CBSE, ICSE, ISC with Classes 9-12
    const suffix = Date.now().toString(36).toUpperCase().slice(-5);
    const boardDefs = [
      { key: 'TN_STATE', code: `TN_${suffix}`, name: `Test TN State ${suffix}` },
      { key: 'CBSE', code: `CB_${suffix}`, name: `Test CBSE ${suffix}` },
      { key: 'ICSE', code: `IC_${suffix}`, name: `Test ICSE ${suffix}` },
      { key: 'ISC', code: `IS_${suffix}`, name: `Test ISC ${suffix}` },
    ];

    for (const def of boardDefs) {
      const b = await prisma.board.create({
        data: { code: def.code, name: def.name, description: 'Isolated Req 1 test board' },
      });
      tracker.boardIds.add(b.id);
      boards[def.key] = b;
      grades[def.key] = {};
      for (const gradeNumber of [9, 10, 11, 12]) {
        const g = await prisma.gradeLevel.create({
          data: { boardId: b.id, gradeNumber, name: `Class ${gradeNumber}` },
        });
        grades[def.key][gradeNumber] = g;
      }
    }

    ctxCBSE = await seedSchoolContext(prisma, tracker, 'r1cb', {
      board: boards.CBSE,
      grade9: grades.CBSE[9],
      grade10: grades.CBSE[10],
    });
    ctxTN = await seedSchoolContext(prisma, tracker, 'r1tn', {
      board: boards.TN_STATE,
      grade9: grades.TN_STATE[9],
      grade10: grades.TN_STATE[10],
      superAdmin: ctxCBSE.users.superAdmin,
      password: ctxCBSE.password,
      passwordHash: ctxCBSE.passwordHash,
    });

    cbseGrade9 = grades.CBSE[9];
    superAdminToken = await loginAs(app, ctxCBSE.users.superAdmin.email, ctxCBSE.password);
    tokensCBSE = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxCBSE.users.teacher.email, ctxCBSE.password),
      student: await loginAs(app, ctxCBSE.users.student.email, ctxCBSE.password),
      parent: await loginAs(app, ctxCBSE.users.parent.email, ctxCBSE.password),
    };
    tokensTN = {
      teacher: await loginAs(app, ctxTN.users.teacher.email, ctxTN.password),
      student: await loginAs(app, ctxTN.users.student.email, ctxTN.password),
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('supports all four boards and Classes 9-12 and prevents duplicate board and grade records', async () => {
    for (const key of ['TN_STATE', 'CBSE', 'ICSE', 'ISC']) {
      const gRes = await request(app)
        .get(`/api/v1/boards/${boards[key].id}/grades`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(gRes.status, 200);
      assert.deepEqual(
        gRes.body.data.map((g) => g.gradeNumber),
        [9, 10, 11, 12]
      );
    }

    // Duplicate board code rejected (409)
    const dupBoard = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Duplicate Board', code: boards.CBSE.code });
    assert.equal(dupBoard.status, 409);

    // Duplicate gradeNumber on same board rejected (409)
    const dupGrade = await request(app)
      .post(`/api/v1/boards/${boards.CBSE.id}/grades`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ gradeNumber: 10, name: 'Class 10 Dup' });
    assert.equal(dupGrade.status, 409);
  });

  it('enforces idempotent verified-data curriculum import and rejects duplicates or unauthorized roles', async () => {
    const payload = {
      boardCode: boards.CBSE.code,
      gradeNumber: 10,
      subjects: [
        {
          code: 'GLOB-SCI-10',
          name: 'Placeholder Science 10',
          chapters: [
            {
              orderIndex: 1,
              title: 'Placeholder Unit 1',
              topics: [{ orderIndex: 1, title: 'Placeholder Topic 1.1' }],
            },
          ],
        },
      ],
    };

    // Non-super_admin cannot import
    assert.equal(
      (await request(app).post('/api/v1/curriculum/import').set('Authorization', `Bearer ${tokensCBSE.teacher}`).send(payload)).status,
      403
    );

    // Duplicate orderIndex rejected (400)
    assert.equal(
      (
        await request(app)
          .post('/api/v1/curriculum/import')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({
            boardCode: boards.CBSE.code,
            gradeNumber: 10,
            subjects: [
              {
                code: 'DUP-ORD',
                name: 'Dup Order',
                chapters: [
                  { orderIndex: 1, title: 'Ch A' },
                  { orderIndex: 1, title: 'Ch B' },
                ],
              },
            ],
          })
      ).status,
      400
    );

    // First import creates records
    const imp1 = await request(app)
      .post('/api/v1/curriculum/import')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(payload);
    assert.equal(imp1.status, 201);
    assert.equal(imp1.body.data.subjectsCreated, 1);
    assert.equal(imp1.body.data.chaptersCreated, 1);
    assert.equal(imp1.body.data.topicsCreated, 1);

    // Second import is idempotent and non-destructive
    const imp2 = await request(app)
      .post('/api/v1/curriculum/import')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(payload);
    assert.equal(imp2.status, 201);
    assert.equal(imp2.body.data.subjectsCreated, 0);
    assert.equal(imp2.body.data.subjectsExisting, 1);
    assert.equal(imp2.body.data.chaptersExisting, 1);
    assert.equal(imp2.body.data.topicsExisting, 1);

    // Import a separate global subject for TN_STATE Class 10
    const impTN = await request(app)
      .post('/api/v1/curriculum/import')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        boardCode: boards.TN_STATE.code,
        gradeNumber: 10,
        subjects: [
          {
            code: 'TN-SCI-10',
            name: 'Placeholder TN Science 10',
            chapters: [{ orderIndex: 1, title: 'TN Unit 1', topics: [{ orderIndex: 1, title: 'TN Topic 1.1' }] }],
          },
        ],
      });
    assert.equal(impTN.status, 201);

    // Also create a global CBSE Grade 9 subject for student grade-level isolation testing
    const g9Res = await request(app)
      .post('/api/v1/curriculum/subjects')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ gradeLevelId: cbseGrade9.id, isGlobal: true, name: 'Placeholder CBSE 9', code: 'CB9-SUB' });
    assert.equal(g9Res.status, 201);
    cbseGrade9Subject = g9Res.body.data;
    tracker.subjectIds.add(cbseGrade9Subject.id);

    const cbSub = await prisma.subject.findFirst({
      where: { gradeLevelId: grades.CBSE[10].id, schoolId: null, code: 'GLOB-SCI-10' },
      include: { chapters: { include: { topics: true } } },
    });
    const tnSub = await prisma.subject.findFirst({
      where: { gradeLevelId: grades.TN_STATE[10].id, schoolId: null, code: 'TN-SCI-10' },
      include: { chapters: { include: { topics: true } } },
    });
    cbseGlobalSubjectId = cbSub.id;
    cbseGlobalChapter = cbSub.chapters[0];
    tnGlobalSubjectId = tnSub.id;
    tnGlobalChapter = tnSub.chapters[0];
    tracker.subjectIds.add(cbseGlobalSubjectId);
    tracker.subjectIds.add(tnGlobalSubjectId);
  });

  it('prevents cross-board subject, chapter, topic, and duplicate subject code access while scoping students to their board and grade', async () => {
    // Non-admin cannot create subject under any board -> 403
    const crossCreate = await request(app)
      .post('/api/v1/curriculum/subjects')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({ gradeLevelId: grades.TN_STATE[10].id, name: 'Cross Board Sub', code: 'XB-10' });
    assert.equal(crossCreate.status, 403);

    // Duplicate subject code (case-insensitive) in same gradeLevel/school -> 409
    const dupCode = await request(app)
      .post('/api/v1/curriculum/subjects')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ schoolId: ctxCBSE.school.id, gradeLevelId: grades.CBSE[10].id, name: 'Dup Math', code: ctxCBSE.subject.code.toLowerCase() });
    assert.equal(dupCode.status, 409);

    // CBSE Class 10 student sees ONLY CBSE Class 10 subjects (NOT TN_STATE, NOT CBSE Class 9)
    const stuSubs = await request(app)
      .get('/api/v1/curriculum/subjects')
      .set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(stuSubs.status, 200);
    const subIds = stuSubs.body.data.map((s) => s.id);
    assert.ok(subIds.includes(ctxCBSE.subject.id));
    assert.ok(subIds.includes(cbseGlobalSubjectId));
    assert.ok(!subIds.includes(tnGlobalSubjectId));
    assert.ok(!subIds.includes(cbseGrade9Subject.id));

    // CBSE student explicitly requesting TN_STATE gradeLevelId or CBSE Class 9 gradeLevelId -> 403
    assert.equal(
      (await request(app).get(`/api/v1/curriculum/subjects?gradeLevelId=${grades.TN_STATE[10].id}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      403
    );
    assert.equal(
      (await request(app).get(`/api/v1/curriculum/subjects?gradeLevelId=${cbseGrade9.id}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      403
    );

    // CBSE student reading global TN_STATE chapters or topics by UUID -> 403
    assert.equal(
      (await request(app).get(`/api/v1/curriculum/subjects/${tnGlobalSubjectId}/chapters`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      403
    );
    assert.equal(
      (await request(app).get(`/api/v1/curriculum/chapters/${tnGlobalChapter.id}/topics`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      403
    );

    // CBSE student reading global CBSE Class 10 chapters & topics -> 200
    assert.equal(
      (await request(app).get(`/api/v1/curriculum/subjects/${cbseGlobalSubjectId}/chapters`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      200
    );
    assert.equal(
      (await request(app).get(`/api/v1/curriculum/chapters/${cbseGlobalChapter.id}/topics`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      200
    );

    // CBSE teacher can read CBSE Class 9 subject (same board) but NOT TN_STATE subject (different board)
    assert.equal(
      (await request(app).get(`/api/v1/curriculum/subjects/${cbseGrade9Subject.id}/chapters`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).status,
      200
    );
    assert.equal(
      (await request(app).get(`/api/v1/curriculum/subjects/${tnGlobalSubjectId}/chapters`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).status,
      403
    );
  });

  it('enforces exam pattern board/grade/subject hierarchy consistency, marks sum validation, and cross-board isolation', async () => {
    // 1. Mismatched boardId vs gradeLevelId -> 400
    const badBoardGrade = await request(app)
      .post('/api/v1/exam-patterns')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        boardId: boards.CBSE.id,
        gradeLevelId: grades.TN_STATE[10].id,
        subjectId: tnGlobalSubjectId,
        name: 'Mismatch BG',
        totalMarks: 50,
        durationMinutes: 120,
        sections: [{ name: 'A', questionType: 'mcq', count: 50, marksPerQuestion: 1 }],
      });
    assert.equal(badBoardGrade.status, 400);

    // 2. Mismatched subjectId vs gradeLevelId -> 400
    const badSubjectGrade = await request(app)
      .post('/api/v1/exam-patterns')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        boardId: boards.CBSE.id,
        gradeLevelId: grades.CBSE[10].id,
        subjectId: cbseGrade9Subject.id,
        name: 'Mismatch SG',
        totalMarks: 50,
        durationMinutes: 120,
        sections: [{ name: 'A', questionType: 'mcq', count: 50, marksPerQuestion: 1 }],
      });
    assert.equal(badSubjectGrade.status, 400);

    // 3. Section marks sum mismatch (40 !== 50) -> 400
    const badSum = await request(app)
      .post('/api/v1/exam-patterns')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxCBSE.school.id,
        boardId: boards.CBSE.id,
        gradeLevelId: grades.CBSE[10].id,
        subjectId: ctxCBSE.subject.id,
        name: 'Bad Sum Pattern',
        totalMarks: 50,
        durationMinutes: 90,
        sections: [{ name: 'A', questionType: 'mcq', count: 40, marksPerQuestion: 1 }],
      });
    assert.equal(badSum.status, 400);

    // 4. Valid configurable exam pattern created for CBSE Class 10
    const okCBSE = await request(app)
      .post('/api/v1/exam-patterns')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        boardId: boards.CBSE.id,
        gradeLevelId: grades.CBSE[10].id,
        subjectId: cbseGlobalSubjectId,
        name: 'Placeholder CBSE 10 Pattern',
        totalMarks: 80,
        durationMinutes: 180,
        sections: [
          { name: 'Section A', questionType: 'mcq', count: 20, marksPerQuestion: 1 },
          { name: 'Section B', questionType: 'long_answer', count: 12, marksPerQuestion: 5 },
        ],
      });
    assert.equal(okCBSE.status, 201);

    // TN_STATE teacher explicitly requesting CBSE exam patterns -> 403
    assert.equal(
      (await request(app).get(`/api/v1/exam-patterns?boardId=${boards.CBSE.id}`).set('Authorization', `Bearer ${tokensTN.teacher}`)).status,
      403
    );

    // TN_STATE student list contains ZERO CBSE exam patterns
    const tnList = await request(app)
      .get('/api/v1/exam-patterns')
      .set('Authorization', `Bearer ${tokensTN.student}`);
    assert.equal(tnList.status, 200);
    assert.equal(tnList.body.data.length, 0);

    // CBSE student sees the CBSE Class 10 global exam pattern
    const cbseList = await request(app)
      .get('/api/v1/exam-patterns')
      .set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(cbseList.status, 200);
    assert.ok(cbseList.body.data.some((p) => p.id === okCBSE.body.data.id));
  });
});
