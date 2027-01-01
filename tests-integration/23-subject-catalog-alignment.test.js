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
const { serializeCsv, buildXlsxBuffer, parseXlsxBuffer } = require('../src/utils/csv');

describe('Option A Integration: Shared SubjectCatalog & School Subject Configuration', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let fourBoards = [];
  let boardCodes = [];
  const createdCatalogIds = [];

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'catA');
    ctxB = await seedSchoolContext(prisma, tracker, 'catB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    // Ensure ctxA.board also has Grades 11 & 12
    for (const gn of [11, 12]) {
      await prisma.gradeLevel.create({
        data: { boardId: ctxA.board.id, gradeNumber: gn, name: `Class ${gn}` },
      });
    }

    // Create 3 additional isolated boards to represent all 4 boards (TN, CBSE, ICSE, ISC)
    fourBoards = [ctxA.board];
    for (const suffix of ['TN', 'ICSE', 'ISC']) {
      const code = `B_${suffix}_${ctxA.runId.slice(-6).toUpperCase()}`;
      const b = await prisma.board.create({
        data: { name: `Test ${suffix} ${ctxA.runId}`, code, isActive: true },
      });
      tracker.boardIds.add(b.id);
      for (const gn of [9, 10, 11, 12]) {
        await prisma.gradeLevel.create({
          data: { boardId: b.id, gradeNumber: gn, name: `Class ${gn}` },
        });
      }
      fourBoards.push(b);
    }
    boardCodes = fourBoards.map((b) => b.code);

    tokensA = {
      super_admin: await loginAs(app, ctxA.users.superAdmin.email, ctxA.password),
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
    };
    tokensB = {
      student: await loginAs(app, ctxB.users.student.email, ctxB.password),
    };
  });

  after(async () => {
    try {
      // Remove global subjects created under our tracked boards (cascade removes them when board deletes)
      for (const cid of createdCatalogIds) tracker.catalogIds.add(cid);
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. creates/edits canonical catalog entries, prevents duplicates, and enforces super_admin RBAC', async () => {
    const uniqueCode = `CUSTOM_${ctxA.runId.slice(-6).toUpperCase()}`;
    const uniqueName = `Custom Subject ${ctxA.runId.slice(-6)}`;

    // Non-super_admin forbidden
    assert.equal(
      (await request(app).post('/api/v1/subject-catalog').set('Authorization', `Bearer ${tokensA.teacher}`).send({ code: uniqueCode, name: uniqueName })).status,
      403
    );

    const createRes = await request(app)
      .post('/api/v1/subject-catalog')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ code: uniqueCode.toLowerCase(), name: uniqueName, description: 'Canonical shared def' });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.code, uniqueCode);
    const catId = createRes.body.data.id;
    createdCatalogIds.push(catId);

    // Duplicate code (case-insensitive) -> 409
    assert.equal(
      (await request(app).post('/api/v1/subject-catalog').set('Authorization', `Bearer ${tokensA.super_admin}`).send({ code: uniqueCode.toLowerCase(), name: 'Different Name' })).status,
      409
    );
    // Duplicate name (case-insensitive) -> 409
    assert.equal(
      (await request(app).post('/api/v1/subject-catalog').set('Authorization', `Bearer ${tokensA.super_admin}`).send({ code: `${uniqueCode}_2`, name: uniqueName.toUpperCase() })).status,
      409
    );

    // Edit name & map to multiple boards without duplicating catalog row
    const editRes = await request(app)
      .patch(`/api/v1/subject-catalog/${catId}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ name: `${uniqueName} Edited` });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.name, `${uniqueName} Edited`);

    const mapRes = await request(app)
      .post(`/api/v1/subject-catalog/${catId}/map-offerings`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        mappings: [
          { boardCode: boardCodes[0], gradeNumber: 10 },
          { boardCode: boardCodes[1], gradeNumber: 10 },
        ],
      });
    assert.equal(mapRes.status, 201);
    assert.equal(mapRes.body.data.createdCount, 2);
    assert.equal(mapRes.body.data.skippedCount, 0);

    // Re-mapping same offerings is idempotent (skipped)
    const remap = await request(app)
      .post(`/api/v1/subject-catalog/${catId}/map-offerings`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        mappings: [{ boardCode: boardCodes[0], gradeNumber: 10 }],
      });
    assert.equal(remap.status, 201);
    assert.equal(remap.body.data.createdCount, 0);
    assert.equal(remap.body.data.skippedCount, 1);

    // School-board mismatch on mapping rejected -> 400
    const badBoardMap = await request(app)
      .post(`/api/v1/subject-catalog/${catId}/map-offerings`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        mappings: [{ boardCode: boardCodes[1], gradeNumber: 9, schoolId: ctxA.school.id }],
      });
    assert.equal(badBoardMap.status, 400);

    // Inactive board rejected -> 400
    const inactBoard = await prisma.board.create({
      data: { name: `Inactive ${ctxA.runId}`, code: `IN_${ctxA.runId.slice(-6).toUpperCase()}`, isActive: false },
    });
    tracker.boardIds.add(inactBoard.id);
    await prisma.gradeLevel.create({ data: { boardId: inactBoard.id, gradeNumber: 10, name: 'Class 10' } });
    assert.equal(
      (await request(app).post(`/api/v1/subject-catalog/${catId}/map-offerings`).set('Authorization', `Bearer ${tokensA.super_admin}`).send({ mappings: [{ boardCode: inactBoard.code, gradeNumber: 10 }] })).status,
      400
    );

    // Admin viewing catalog scoped to School A sees ONLY board 0 offerings (not board 1)
    const catViewA = await request(app)
      .get(`/api/v1/subject-catalog/${catId}?schoolId=${ctxA.school.id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`);
    assert.equal(catViewA.status, 200);
    assert.equal(catViewA.body.data.subjects.length, 2);
  });

  it('2. applies preset structure across all 4 boards x Classes 9-12 with zero duplicate catalog rows and zero syllabus records', async () => {
    // Remember pre-existing catalogs so test is safe even if lms_test had pre-existing catalog rows
    const presetCodes = ['MATHEMATICS', 'SCIENCE', 'SOCIAL_SCIENCE', 'BIOLOGY', 'PHYSICS', 'CHEMISTRY', 'COMPUTER_SCIENCE'];
    const preExisting = await prisma.subjectCatalog.findMany({ where: { code: { in: presetCodes } }, select: { id: true, code: true } });
    const preExistingSet = new Set(preExisting.map((c) => c.code));

    // Preview writes nothing
    const preview = await request(app)
      .post('/api/v1/subject-catalog/apply-preset')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ boardCodes, gradeNumbers: [9, 10, 11, 12], previewOnly: true });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.data.valid, true);
    assert.equal(preview.body.data.totalRows, 104); // 4 boards * (6 + 6 + 7 + 7) = 104

    // Commit creates 104 offerings across all 4 boards without duplicating canonical catalog rows
    const commit = await request(app)
      .post('/api/v1/subject-catalog/apply-preset')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ boardCodes, gradeNumbers: [9, 10, 11, 12] });
    assert.equal(commit.status, 201);
    assert.equal(commit.body.data.offeringsCreated, 104);

    const postCatalogs = await prisma.subjectCatalog.findMany({ where: { code: { in: presetCodes } } });
    assert.equal(postCatalogs.length, 7);
    for (const c of postCatalogs) {
      if (!preExistingSet.has(c.code)) createdCatalogIds.push(c.id);
    }

    // Re-running preset is idempotent (0 created, 104 skipped)
    const rerun = await request(app)
      .post('/api/v1/subject-catalog/apply-preset')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ boardCodes, gradeNumbers: [9, 10, 11, 12] });
    assert.equal(rerun.status, 201);
    assert.equal(rerun.body.data.offeringsCreated, 0);
    assert.equal(rerun.body.data.offeringsSkipped, 104);

    // Verify exact grade counts per board AND zero chapters/topics created
    for (const b of fourBoards) {
      const subs = await prisma.subject.findMany({
        where: { schoolId: null, gradeLevel: { boardId: b.id }, catalog: { code: { in: presetCodes } } },
        include: { gradeLevel: true, _count: { select: { chapters: true } } },
      });
      const byGrade = (gn) => subs.filter((s) => s.gradeLevel.gradeNumber === gn).map((s) => s.name).sort();
      assert.deepEqual(byGrade(9), ['Biology', 'Chemistry', 'Mathematics', 'Physics', 'Science', 'Social Science']);
      assert.deepEqual(byGrade(10), ['Biology', 'Chemistry', 'Mathematics', 'Physics', 'Science', 'Social Science']);
      assert.deepEqual(byGrade(11), ['Biology', 'Chemistry', 'Computer Science', 'Mathematics', 'Physics', 'Science', 'Social Science']);
      assert.deepEqual(byGrade(12), ['Biology', 'Chemistry', 'Computer Science', 'Mathematics', 'Physics', 'Science', 'Social Science']);
      assert.ok(subs.every((s) => s._count.chapters === 0));
    }
  });

  it('3. supports school-specific independent activation/deactivation and preserves existing Subject records', async () => {
    const chem10 = await prisma.subject.findFirst({
      where: {
        schoolId: null,
        gradeLevelId: ctxA.grade10.id,
        catalog: { code: 'CHEMISTRY' },
      },
    });
    assert.ok(chem10);

    // Teacher/student cannot configure school subjects -> 403
    assert.equal(
      (await request(app).put(`/api/v1/subject-catalog/school-subjects/${chem10.id}`).set('Authorization', `Bearer ${tokensA.teacher}`).send({ isActive: false })).status,
      403
    );

    // School A deactivates CHEMISTRY-10 independently
    const deactA = await request(app)
      .put(`/api/v1/subject-catalog/school-subjects/${chem10.id}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, isActive: false });
    assert.equal(deactA.status, 200);
    assert.equal(deactA.body.data.isActive, false);

    // Student A & School A default list do NOT see CHEMISTRY-10; School A admin with includeInactive=true DOES
    const stuAList = await request(app).get('/api/v1/subject-catalog/school-subjects').set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuAList.status, 200);
    assert.equal(stuAList.body.data.some((s) => s.id === chem10.id), false);

    const currA = await request(app).get('/api/v1/curriculum/subjects').set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(currA.status, 200);
    assert.equal(currA.body.data.some((s) => s.id === chem10.id), false);
    // Existing pre-catalog subject ctxA.subject (no catalogId) remains intact & visible!
    assert.equal(currA.body.data.some((s) => s.id === ctxA.subject.id), true);

    const adminAllA = await request(app)
      .get(`/api/v1/subject-catalog/school-subjects?schoolId=${ctxA.school.id}&includeInactive=true`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`);
    const chemRowA = adminAllA.body.data.find((s) => s.id === chem10.id);
    assert.ok(chemRowA);
    assert.equal(chemRowA.effectiveIsActive, false);

    // School B (same board!) still sees CHEMISTRY-10 as ACTIVE
    const stuBList = await request(app).get('/api/v1/subject-catalog/school-subjects').set('Authorization', `Bearer ${tokensB.student}`);
    assert.equal(stuBList.status, 200);
    assert.equal(stuBList.body.data.some((s) => s.id === chem10.id), true);

    // Bulk re-enable for School A
    const bulkRes = await request(app)
      .post('/api/v1/subject-catalog/school-subjects/bulk')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ schoolId: ctxA.school.id, configs: [{ subjectId: chem10.id, isActive: true }] });
    assert.equal(bulkRes.status, 200);

    // Cross-board subject config rejected -> 403
    const otherBoardSub = await prisma.subject.findFirst({
      where: { schoolId: null, gradeLevel: { boardId: fourBoards[1].id } },
    });
    assert.equal(
      (await request(app).put(`/api/v1/subject-catalog/school-subjects/${otherBoardSub.id}`).set('Authorization', `Bearer ${tokensA.super_admin}`).send({ schoolId: ctxA.school.id, isActive: false })).status,
      403
    );

    // Duplicate catalogId on same grade via curriculum API rejected -> 409
    const dupCatCreate = await request(app)
      .post('/api/v1/curriculum/subjects')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        gradeLevelId: ctxA.grade10.id,
        catalogId: chem10.catalogId,
        code: `CHEMDUP_${ctxA.runId.slice(-5).toUpperCase()}`,
        name: 'Chemistry Dup',
        isGlobal: true,
      });
    assert.equal(dupCatCreate.status, 409);

    // Deactivating canonical catalog hides effective visibility without deleting offerings
    await request(app)
      .patch(`/api/v1/subject-catalog/${chem10.catalogId}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ isActive: false })
      .expect(200);
    const afterCatOff = await request(app).get('/api/v1/subject-catalog/school-subjects').set('Authorization', `Bearer ${tokensB.student}`);
    assert.equal(afterCatOff.body.data.some((s) => s.id === chem10.id), false);
    // Restore canonical catalog active status
    await request(app)
      .patch(`/api/v1/subject-catalog/${chem10.catalogId}`)
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ isActive: true })
      .expect(200);
  });

  it('4. supports header-only bulk template and CSV/XLSX bulk import with validation', async () => {
    const tpl = await request(app)
      .get('/api/v1/subject-catalog/templates/bulk?format=xlsx')
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .set('Authorization', `Bearer ${tokensA.super_admin}`);
    assert.equal(tpl.status, 200);
    assert.equal(tpl.headers['x-content-type-options'], 'nosniff');
    const parsedTpl = await parseXlsxBuffer(tpl.body);
    assert.ok(parsedTpl.headers.includes('catalogCode'));
    assert.equal(parsedTpl.rows.length, 0);

    const impCode = `IMP_${ctxA.runId.slice(-6).toUpperCase()}`;
    const csv = serializeCsv(
      ['catalogCode', 'catalogName', 'boardCode', 'gradeNumber'],
      [[impCode, `Imported ${impCode}`, boardCodes[0], '11']]
    );
    const csvRes = await request(app)
      .post('/api/v1/subject-catalog/bulk-import')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ format: 'csv', contentBase64: Buffer.from(csv, 'utf8').toString('base64') });
    assert.equal(csvRes.status, 201);
    assert.equal(csvRes.body.data.catalogCreated, 1);
    assert.equal(csvRes.body.data.offeringsCreated, 1);

    const createdCat = await prisma.subjectCatalog.findUnique({ where: { code: impCode } });
    if (createdCat) createdCatalogIds.push(createdCat.id);

    const xlsxBuf = await buildXlsxBuffer(
      'Catalog',
      ['catalogCode', 'catalogName', 'boardCode', 'gradeNumber'],
      [[impCode, `Imported ${impCode}`, boardCodes[1], '12']]
    );
    const xlsxRes = await request(app)
      .post('/api/v1/subject-catalog/bulk-import')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({ format: 'xlsx', contentBase64: xlsxBuf.toString('base64') });
    assert.equal(xlsxRes.status, 201);
    assert.equal(xlsxRes.body.data.catalogCreated, 0);
    assert.equal(xlsxRes.body.data.offeringsCreated, 1);
  });
});
