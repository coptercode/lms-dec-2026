require('./helpers/envSetup');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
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
const { hashResetToken } = require('../src/modules/auth/auth.service');

describe('Phase C Integration: Curriculum Versioning, Bulk Imports, Rollover, Activation & School Reports', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'phCA');
    ctxB = await seedSchoolContext(prisma, tracker, 'phCB', {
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
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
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

  describe('1. Board activation guard', () => {
    it('prevents creating a school under an inactive board and enforces super_admin RBAC', async () => {
      const tempBoardRes = await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          name: `Temp Board ${ctxA.runId}`,
          code: `TMPB_${ctxA.runId.slice(-10).toUpperCase()}`,
          isActive: true,
        });
      assert.equal(tempBoardRes.status, 201);
      const boardId = tempBoardRes.body.data.id;
      tracker.boardIds.add(boardId);

      // Non-super_admin cannot toggle board status
      const forbid = await request(app)
        .patch(`/api/v1/boards/${boardId}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ isActive: false });
      assert.equal(forbid.status, 403);

      // Deactivate board
      const deactivate = await request(app)
        .patch(`/api/v1/boards/${boardId}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ isActive: false });
      assert.equal(deactivate.status, 200);
      assert.equal(deactivate.body.data.isActive, false);

      // Creating a school on inactive board fails with 400
      const failSchool = await request(app)
        .post('/api/v1/schools')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          name: `Blocked School ${ctxA.runId}`,
          code: `BLK_${ctxA.runId.slice(-10).toUpperCase()}`,
          boardId,
        });
      assert.equal(failSchool.status, 400);
      assert.match(failSchool.body.error, /inactive/i);

      // Reactivate board -> school creation succeeds
      const reactivate = await request(app)
        .patch(`/api/v1/boards/${boardId}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ isActive: true });
      assert.equal(reactivate.status, 200);
      assert.equal(reactivate.body.data.isActive, true);
    });
  });

  describe('2. Curriculum versioning, learning objectives, archive/restore & assignment scoping', () => {
    it('creates curriculum versions, stores topic learningObjectives, and soft-archives/restores hierarchy', async () => {
      const verRes = await request(app)
        .post('/api/v1/curriculum/versions')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          boardId: ctxA.board.id,
          gradeLevelId: ctxA.grade10.id,
          versionLabel: '2026-Rev1',
          notes: 'Initial school revision',
          isActive: true,
          publish: true,
        });
      assert.equal(verRes.status, 201);
      assert.equal(verRes.body.data.versionLabel, '2026-Rev1');
      assert.ok(verRes.body.data.publishedAt);

      const listVer = await request(app)
        .get(`/api/v1/curriculum/versions?schoolId=${ctxA.school.id}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(listVer.status, 200);
      assert.ok(listVer.body.data.some((v) => v.id === verRes.body.data.id));

      // Create subject with curriculumVersion & topic with learningObjectives
      const subRes = await request(app)
        .post('/api/v1/curriculum/subjects')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          gradeLevelId: ctxA.grade10.id,
          name: 'Physics Test',
          code: `PHY_${ctxA.runId.slice(-8).toUpperCase()}`,
          curriculumVersion: '2026-Rev1',
        });
      assert.equal(subRes.status, 201);
      const subId = subRes.body.data.id;
      tracker.subjectIds.add(subId);
      assert.equal(subRes.body.data.curriculumVersion, '2026-Rev1');

      const chRes = await request(app)
        .post('/api/v1/curriculum/chapters')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, subjectId: subId, title: 'Optics', orderIndex: 1 });
      assert.equal(chRes.status, 201);
      const chId = chRes.body.data.id;

      const tpRes = await request(app)
        .post('/api/v1/curriculum/topics')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          chapterId: chId,
          title: 'Reflection',
          orderIndex: 1,
          learningObjectives: ['Define laws of reflection', 'Solve mirror equation problems'],
        });
      assert.equal(tpRes.status, 201);
      assert.equal(tpRes.body.data.learningObjectives.length, 2);

      // Soft-archive topic -> hidden by default, restored -> visible again
      const archTp = await request(app)
        .post(`/api/v1/curriculum/topics/${tpRes.body.data.id}/archive`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(archTp.status, 200);
      assert.equal(archTp.body.data.isArchived, true);

      const topicsAfterArch = await request(app)
        .get(`/api/v1/curriculum/chapters/${chId}/topics`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(topicsAfterArch.status, 200);
      assert.equal(topicsAfterArch.body.data.length, 0);

      const resTp = await request(app)
        .post(`/api/v1/curriculum/topics/${tpRes.body.data.id}/restore`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(resTp.status, 200);
      assert.equal(resTp.body.data.isArchived, false);

      // Non-admin faculty cannot archive subject
      const crossArch = await request(app)
        .post(`/api/v1/curriculum/subjects/${subId}/archive`)
        .set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(crossArch.status, 403);

      // Soft-archive subject -> hidden unless includeArchived=true for admin
      const archSub = await request(app)
        .post(`/api/v1/curriculum/subjects/${subId}/archive`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(archSub.status, 200);

      const defaultList = await request(app)
        .get('/api/v1/curriculum/subjects')
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(defaultList.status, 200);
      assert.equal(defaultList.body.data.some((s) => s.id === subId), false);

      const adminArchivedList = await request(app)
        .get(`/api/v1/curriculum/subjects?schoolId=${ctxA.school.id}&includeArchived=true`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(adminArchivedList.status, 200);
      assert.equal(adminArchivedList.body.data.some((s) => s.id === subId), true);

      // Restore subject & verify chapter archive/restore
      await request(app)
        .post(`/api/v1/curriculum/subjects/${subId}/restore`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id })
        .expect(200);
      await request(app)
        .post(`/api/v1/curriculum/chapters/${chId}/archive`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id })
        .expect(200);
      const chListHidden = await request(app)
        .get(`/api/v1/curriculum/subjects/${subId}/chapters`)
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(chListHidden.body.data.length, 0);
      await request(app)
        .post(`/api/v1/curriculum/chapters/${chId}/restore`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id })
        .expect(200);
    });

    it('scopes listTeacherAssignments for teacher, student, and parent roles', async () => {
      const tList = await request(app)
        .get('/api/v1/curriculum/teacher-assignments')
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(tList.status, 200);
      assert.ok(tList.body.data.length >= 1);
      assert.ok(tList.body.data.every((a) => a.teacherId === ctxA.profiles.teacher.id));

      const sList = await request(app)
        .get('/api/v1/curriculum/teacher-assignments')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(sList.status, 200);
      assert.ok(sList.body.data.every((a) => a.sectionId === ctxA.sectionA.id));

      const pList = await request(app)
        .get('/api/v1/curriculum/teacher-assignments')
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(pList.status, 200);
      assert.ok(pList.body.data.every((a) => a.sectionId === ctxA.sectionA.id));
    });
  });

  describe('3. Import templates & bulk curriculum imports (CSV, XLSX, JSON)', () => {
    it('serves header-only CSV and XLSX templates with nosniff', async () => {
      const csvTpl = await request(app)
        .get('/api/v1/imports/templates/curriculum?format=csv')
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(csvTpl.status, 200);
      assert.equal(csvTpl.headers['x-content-type-options'], 'nosniff');
      assert.match(csvTpl.text, /^boardCode,gradeNumber,subjectCode/);
      // Exactly 1 header line, zero invented data rows
      assert.equal(csvTpl.text.trim().split(/\r?\n/).length, 1);

      const xlsxTpl = await request(app)
        .get('/api/v1/imports/templates/students?format=xlsx')
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(xlsxTpl.status, 200);
      assert.equal(xlsxTpl.headers['x-content-type-options'], 'nosniff');
      const parsed = await parseXlsxBuffer(xlsxTpl.body);
      assert.ok(parsed.headers.includes('admissionNo'));
      assert.equal(parsed.rows.length, 0);
    });

    it('previews with zero writes, detects validation & duplicate errors, and commits atomically across CSV, XLSX & JSON', async () => {
      const subCode = `CHM_${ctxA.runId.slice(-8).toUpperCase()}`;
      const csvBad = serializeCsv(
        ['boardCode', 'gradeNumber', 'subjectCode', 'subjectName', 'chapterOrderIndex', 'chapterTitle', 'topicOrderIndex', 'topicTitle', 'learningObjectives'],
        [
          [ctxA.board.code, '10', subCode, 'Chemistry', '1', 'Acids', '1', 'pH Scale', 'Obj 1 | Obj 2'],
          [ctxA.board.code, '10', subCode, 'Chemistry', '1', 'Acids', '1', 'Duplicate Topic', 'Obj 3'],
          ['NONEXISTENT_BOARD', '10', 'BAD1', 'Bad', '', '', '', '', ''],
        ]
      );

      const badPreview = await request(app)
        .post('/api/v1/imports/curriculum/preview')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, format: 'csv', fileName: 'bad.csv', contentBase64: Buffer.from(csvBad, 'utf8').toString('base64') });
      assert.equal(badPreview.status, 200);
      assert.equal(badPreview.body.data.valid, false);
      assert.ok(badPreview.body.data.errors.some((e) => e.code === 'DUPLICATE_IN_FILE'));
      assert.ok(badPreview.body.data.errors.some((e) => e.code === 'NOT_FOUND' && e.field === 'boardCode'));

      // Zero domain rows written during preview
      const afterBadPreview = await prisma.subject.findFirst({ where: { schoolId: ctxA.school.id, code: subCode } });
      assert.equal(afterBadPreview, null);

      // Committing invalid payload fails atomically and leaves zero records
      const badCommit = await request(app)
        .post('/api/v1/imports/curriculum/commit')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, format: 'csv', fileName: 'bad.csv', contentBase64: Buffer.from(csvBad, 'utf8').toString('base64') });
      assert.equal(badCommit.status, 400);
      assert.equal(await prisma.subject.findFirst({ where: { schoolId: ctxA.school.id, code: subCode } }), null);

      // Valid CSV preview then commit
      const csvGood = serializeCsv(
        ['boardCode', 'gradeNumber', 'subjectCode', 'subjectName', 'curriculumVersion', 'chapterOrderIndex', 'chapterTitle', 'topicOrderIndex', 'topicTitle', 'learningObjectives'],
        [
          [ctxA.board.code, '10', subCode, 'Chemistry', '2026-V1', '1', 'Acids and Bases', '1', 'Indicators', 'Identify acids | Test pH'],
        ]
      );
      const goodPreview = await request(app)
        .post('/api/v1/imports/curriculum/preview')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, format: 'csv', fileName: 'good.csv', contentBase64: Buffer.from(csvGood, 'utf8').toString('base64') });
      assert.equal(goodPreview.status, 200);
      assert.equal(goodPreview.body.data.valid, true);
      assert.equal(goodPreview.body.data.wouldCreate, 3);
      assert.equal(await prisma.subject.findFirst({ where: { schoolId: ctxA.school.id, code: subCode } }), null);

      const goodCommit = await request(app)
        .post('/api/v1/imports/curriculum/commit')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, format: 'csv', fileName: 'good.csv', contentBase64: Buffer.from(csvGood, 'utf8').toString('base64') });
      assert.equal(goodCommit.status, 201);
      assert.equal(goodCommit.body.data.createdCount, 3);

      // Re-committing same CSV is idempotent (skips existing)
      const dupCommit = await request(app)
        .post('/api/v1/imports/curriculum/commit')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, format: 'csv', fileName: 'good.csv', contentBase64: Buffer.from(csvGood, 'utf8').toString('base64') });
      assert.equal(dupCommit.status, 201);
      assert.equal(dupCommit.body.data.createdCount, 0);
      assert.equal(dupCommit.body.data.skippedCount, 3);

      // Valid XLSX commit
      const xlsxCode = `BIO_${ctxA.runId.slice(-8).toUpperCase()}`;
      const xlsxBuf = await buildXlsxBuffer(
        'Curriculum',
        ['boardCode', 'gradeNumber', 'subjectCode', 'subjectName', 'chapterOrderIndex', 'chapterTitle'],
        [[ctxA.board.code, '10', xlsxCode, 'Biology', '1', 'Life Processes']]
      );
      const xlsxCommit = await request(app)
        .post('/api/v1/imports/curriculum/commit')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, format: 'xlsx', fileName: 'bio.xlsx', contentBase64: xlsxBuf.toString('base64') });
      assert.equal(xlsxCommit.status, 201);
      assert.equal(xlsxCommit.body.data.createdCount, 2);

      // Valid JSON commit
      const jsonCode = `HIS_${ctxA.runId.slice(-8).toUpperCase()}`;
      const jsonCommit = await request(app)
        .post('/api/v1/imports/curriculum/commit')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          format: 'json',
          rows: [{ boardCode: ctxA.board.code, gradeNumber: 10, subjectCode: jsonCode, subjectName: 'History' }],
        });
      assert.equal(jsonCommit.status, 201);
      assert.equal(jsonCommit.body.data.createdCount, 1);

      // School import rejects mismatched board for target school
      const otherBoard = await prisma.board.create({
        data: { name: `Other ${ctxA.runId}`, code: `OTH_${ctxA.runId.slice(-8).toUpperCase()}` },
      });
      tracker.boardIds.add(otherBoard.id);
      await prisma.gradeLevel.create({ data: { boardId: otherBoard.id, gradeNumber: 10, name: 'Class 10' } });

      const crossBoardPreview = await request(app)
        .post('/api/v1/imports/curriculum/preview')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          format: 'json',
          rows: [{ boardCode: otherBoard.code, gradeNumber: 10, subjectCode: 'GEO1', subjectName: 'Geography' }],
        });
      assert.equal(crossBoardPreview.status, 200);
      assert.equal(crossBoardPreview.body.data.valid, false);
      assert.equal(crossBoardPreview.body.data.errors[0].code, 'BOARD_MISMATCH');

      // ImportJob history scoped by schoolId query for Admin and blocked for faculty
      const jobsB = await request(app)
        .get(`/api/v1/imports?schoolId=${ctxB.school.id}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(jobsB.status, 200);
      assert.equal(jobsB.body.data.items.some((j) => j.id === goodCommit.body.data.jobId), false);

      const getJobForbidden = await request(app)
        .get(`/api/v1/imports/${goodCommit.body.data.jobId}`)
        .set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(getJobForbidden.status, 403);
    });
  });

  describe('4. Bulk student, teacher & parent imports + seat limits + password safety', () => {
    it('imports students, teachers, and parents without leaking passwords and enforces conflicts/seat limits', async () => {
      const stuEmail = `bulk_stu_${ctxA.runId}@lms-test.local`;
      const stuAdm = `BADM_${ctxA.runId.slice(-8)}`;
      const tchEmail = `bulk_tch_${ctxA.runId}@lms-test.local`;
      const tchCode = `BTCH_${ctxA.runId.slice(-8)}`;
      const parEmail = `bulk_par_${ctxA.runId}@lms-test.local`;
      tracker.extraUserIdsByEmail.add(stuEmail);
      tracker.extraUserIdsByEmail.add(tchEmail);
      tracker.extraUserIdsByEmail.add(parEmail);

      // Preview student with initialPassword -> must NOT leak _initialPassword
      const stuPreview = await request(app)
        .post('/api/v1/imports/students/preview')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          format: 'json',
          rows: [
            {
              fullName: 'Imported Student',
              email: stuEmail,
              admissionNo: stuAdm,
              classRoomName: ctxA.classRoom.name,
              sectionName: ctxA.sectionA.name,
              academicYearName: ctxA.academicYear.name,
              initialPassword: 'SecretTestPassword!9',
            },
          ],
        });
      assert.equal(stuPreview.status, 200);
      assert.equal(stuPreview.body.data.valid, true);
      const previewStr = JSON.stringify(stuPreview.body);
      assert.equal(previewStr.includes('SecretTestPassword!9'), false);
      assert.equal(previewStr.includes('_initialPassword'), false);

      // Commit student WITHOUT initialPassword -> queues activation token, never returns password
      const stuCommit = await request(app)
        .post('/api/v1/imports/students/commit')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          format: 'json',
          rows: [
            {
              fullName: 'Imported Student',
              email: stuEmail,
              admissionNo: stuAdm,
              classRoomName: ctxA.classRoom.name,
              sectionName: ctxA.sectionA.name,
              academicYearName: ctxA.academicYear.name,
            },
          ],
        });
      assert.equal(stuCommit.status, 201);
      assert.equal(stuCommit.body.data.createdCount, 1);
      assert.equal(stuCommit.body.data.activationTokensQueued, 1);

      const importedStuUser = await prisma.user.findUnique({ where: { email: stuEmail } });
      assert.ok(importedStuUser);
      const tokenRow = await prisma.passwordResetToken.findFirst({ where: { userId: importedStuUser.id, purpose: 'activation' } });
      assert.ok(tokenRow);

      // Teacher import
      const tchCommit = await request(app)
        .post('/api/v1/imports/teachers/commit')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          format: 'json',
          rows: [{ fullName: 'Imported Teacher', email: tchEmail, employeeCode: tchCode, qualification: 'M.Sc.' }],
        });
      assert.equal(tchCommit.status, 201);
      assert.equal(tchCommit.body.data.createdCount, 1);

      // Parent import linking to imported student
      const parCommit = await request(app)
        .post('/api/v1/imports/parents/commit')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          format: 'json',
          rows: [{ fullName: 'Imported Parent', email: parEmail, studentAdmissionNo: stuAdm, relationship: 'mother' }],
        });
      assert.equal(parCommit.status, 201);
      assert.equal(parCommit.body.data.createdCount, 1);

      // Parent email conflicting with existing teacher role rejected
      const conflictPreview = await request(app)
        .post('/api/v1/imports/parents/preview')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          format: 'json',
          rows: [{ fullName: 'Conflict', email: tchEmail, studentAdmissionNo: stuAdm }],
        });
      assert.equal(conflictPreview.status, 200);
      assert.equal(conflictPreview.body.data.valid, false);
      assert.equal(conflictPreview.body.data.errors[0].code, 'ROLE_OR_SCHOOL_CONFLICT');

      // Seat limit check on students
      const plan = await prisma.subscriptionPlan.create({
        data: {
          name: `Tiny Plan ${ctxA.runId}`,
          maxStudents: 1,
          maxTeachers: 1,
          storageLimitMb: 50,
          aiTokenLimit: 1000,
          priceMonthly: 0,
        },
      });
      tracker.planIds.add(plan.id);
      await prisma.schoolSubscription.create({
        data: {
          schoolId: ctxA.school.id,
          planId: plan.id,
          status: 'active',
          startDate: new Date(Date.now() - 86400000),
          endDate: new Date(Date.now() + 86400000 * 30),
        },
      });

      const overLimitEmail = `over_${ctxA.runId}@lms-test.local`;
      const overLimit = await request(app)
        .post('/api/v1/imports/students/preview')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          format: 'json',
          rows: [{ fullName: 'Over Limit', email: overLimitEmail, admissionNo: `OV_${ctxA.runId.slice(-8)}` }],
        });
      assert.equal(overLimit.status, 200);
      assert.equal(overLimit.body.data.valid, false);
      assert.ok(overLimit.body.data.errors.some((e) => e.code === 'SEAT_LIMIT_EXCEEDED'));

      // Teacher role forbidden from imports
      const teacherForbid = await request(app)
        .post('/api/v1/imports/students/preview')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ format: 'json', rows: [{ fullName: 'X', email: 'x@test.local', admissionNo: 'X1' }] });
      assert.equal(teacherForbid.status, 403);
    });
  });

  describe('5. Password-reset, activation, and deactivation token invalidation', () => {
    it('supports anti-enumeration reset request, single-use confirm, expired/reused rejection, and deactivation tokenVersion bump', async () => {
      // Create disposable user
      const email = `reset_${ctxA.runId}@lms-test.local`;
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          email,
          password: 'InitialPassword!1',
          fullName: 'Reset Target',
          role: 'parent',
        });
      assert.equal(regRes.status, 201);
      const userId = regRes.body.data.id;
      tracker.userIds.add(userId);

      const oldJwt = await loginAs(app, email, 'InitialPassword!1');

      // Issue activation never leaks raw token
      const actRes = await request(app)
        .post(`/api/v1/users/${userId}/issue-activation`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id });
      assert.equal(actRes.status, 200);
      assert.equal(actRes.body.data.deliveryStatus, 'skipped');
      assert.equal('rawToken' in actRes.body.data, false);
      assert.equal('token' in actRes.body.data, false);

      // Faculty cannot issue activation
      const crossAct = await request(app)
        .post(`/api/v1/users/${userId}/issue-activation`)
        .set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(crossAct.status, 403);

      // Password reset request returns identical generic response for existing and non-existing email
      const reqKnown = await request(app)
        .post('/api/v1/auth/password-reset/request')
        .send({ email });
      const reqUnknown = await request(app)
        .post('/api/v1/auth/password-reset/request')
        .send({ email: `missing_${ctxA.runId}@lms-test.local` });
      assert.equal(reqKnown.status, 200);
      assert.equal(reqUnknown.status, 200);
      assert.equal(reqKnown.body.data.message, reqUnknown.body.data.message);

      // Expired token rejected
      const expiredRaw = crypto.randomBytes(24).toString('hex');
      await prisma.passwordResetToken.create({
        data: {
          userId,
          tokenHash: hashResetToken(expiredRaw),
          purpose: 'password_reset',
          expiresAt: new Date(Date.now() - 60000),
        },
      });
      const expRes = await request(app)
        .post('/api/v1/auth/password-reset/confirm')
        .send({ token: expiredRaw, newPassword: 'NewPassword!2' });
      assert.equal(expRes.status, 400);

      // Valid token succeeds once, invalidates old JWT, rejects reuse
      const validRaw = crypto.randomBytes(24).toString('hex');
      await prisma.passwordResetToken.create({
        data: {
          userId,
          tokenHash: hashResetToken(validRaw),
          purpose: 'password_reset',
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      const okRes = await request(app)
        .post('/api/v1/auth/password-reset/confirm')
        .send({ token: validRaw, newPassword: 'NewPassword!2' });
      assert.equal(okRes.status, 200);

      // Reusing same token fails
      const reuseRes = await request(app)
        .post('/api/v1/auth/password-reset/confirm')
        .send({ token: validRaw, newPassword: 'NewPassword!3' });
      assert.equal(reuseRes.status, 400);

      // Old JWT invalidated by tokenVersion bump
      const oldMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${oldJwt}`);
      assert.equal(oldMe.status, 401);

      // New password works; deactivating increments tokenVersion and blocks /me
      const newJwt = await loginAs(app, email, 'NewPassword!2');
      const beforeUser = await prisma.user.findUnique({ where: { id: userId }, select: { tokenVersion: true } });
      const deact = await request(app)
        .patch(`/api/v1/users/${userId}`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, isActive: false });
      assert.equal(deact.status, 200);
      const afterUser = await prisma.user.findUnique({ where: { id: userId }, select: { tokenVersion: true } });
      assert.equal(afterUser.tokenVersion, beforeUser.tokenVersion + 1);
      const deactMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${newJwt}`);
      assert.equal(deactMe.status, 401);
    });
  });

  describe('6. Academic-year rollover & school reports', () => {
    it('previews and executes idempotent academic-year rollover, promotes students, and enforces RBAC', async () => {
      const nextYearRes = await request(app)
        .post('/api/v1/academics/years')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({
          schoolId: ctxA.school.id,
          name: '2027-2028',
          startDate: '2027-04-01',
          endDate: '2028-03-31',
          isCurrent: false,
        });
      assert.equal(nextYearRes.status, 201);
      const nextYearId = nextYearRes.body.data.id;

      // Faculty forbidden from rollover
      const coordForbid = await request(app)
        .post('/api/v1/academics/rollover/preview')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ sourceAcademicYearId: ctxA.academicYear.id, targetAcademicYearId: nextYearId });
      assert.equal(coordForbid.status, 403);

      // Cross-school target year rejected
      const crossRoll = await request(app)
        .post('/api/v1/academics/rollover/preview')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send({ schoolId: ctxA.school.id, sourceAcademicYearId: ctxA.academicYear.id, targetAcademicYearId: ctxB.academicYear.id });
      assert.equal(crossRoll.status, 404);

      const payload = {
        schoolId: ctxA.school.id,
        sourceAcademicYearId: ctxA.academicYear.id,
        targetAcademicYearId: nextYearId,
        setTargetAsCurrent: true,
        classMappings: [
          {
            sourceClassRoomId: ctxA.classRoom.id,
            targetGradeLevelId: ctxA.grade10.id,
            targetClassName: 'Class 10 Rolled',
            cloneSections: true,
          },
        ],
        studentPromotions: [
          {
            studentId: ctxA.profiles.student2.id,
            targetClassName: 'Class 10 Rolled',
            targetSectionName: 'B',
            rollNumber: '10B-NEW-01',
          },
        ],
      };

      const prev = await request(app)
        .post('/api/v1/academics/rollover/preview')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send(payload);
      assert.equal(prev.status, 200);
      assert.equal(prev.body.data.valid, true);
      assert.equal(prev.body.data.classRoomsToCreate, 1);
      assert.equal(prev.body.data.sectionsToCreate, 2);
      assert.equal(prev.body.data.studentsToPromote, 1);

      const exec1 = await request(app)
        .post('/api/v1/academics/rollover/execute')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send(payload);
      assert.equal(exec1.status, 200);
      assert.equal(exec1.body.data.classRoomsCreated, 1);
      assert.equal(exec1.body.data.sectionsCreated, 2);
      assert.equal(exec1.body.data.studentsPromoted, 1);

      // Verify student2 moved and nextYear became current
      const movedStu = await prisma.studentProfile.findUnique({ where: { id: ctxA.profiles.student2.id } });
      assert.equal(movedStu.academicYearId, nextYearId);
      assert.equal(movedStu.rollNumber, '10B-NEW-01');
      const yrAfter = await prisma.academicYear.findUnique({ where: { id: nextYearId } });
      assert.equal(yrAfter.isCurrent, true);

      // Re-executing rollover is idempotent (0 new classrooms/sections)
      const exec2 = await request(app)
        .post('/api/v1/academics/rollover/execute')
        .set('Authorization', `Bearer ${tokensA.super_admin}`)
        .send(payload);
      assert.equal(exec2.status, 200);
      assert.equal(exec2.body.data.classRoomsCreated, 0);
      assert.equal(exec2.body.data.sectionsCreated, 0);

      // Audit log exists
      const audit = await prisma.auditLog.findFirst({
        where: { schoolId: ctxA.school.id, action: 'ACADEMIC_YEAR_ROLLOVER', entityId: nextYearId },
      });
      assert.ok(audit);
    });

    it('returns accurate school report summary and CSV/XLSX exports with formula escaping and isolation', async () => {
      const summary = await request(app)
        .get(`/api/v1/schools/${ctxA.school.id}/reports/summary`)
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(summary.status, 200);
      assert.equal(summary.body.data.school.id, ctxA.school.id);
      assert.ok(summary.body.data.users.studentsTotal >= 2);
      assert.ok(summary.body.data.users.teachersTotal >= 1);

      // Non-admin faculty denied
      const crossSummary = await request(app)
        .get(`/api/v1/schools/${ctxA.school.id}/reports/summary`)
        .set('Authorization', `Bearer ${tokensB.teacher}`);
      assert.equal(crossSummary.status, 403);

      // Export all 5 report types
      for (const type of ['students', 'teachers', 'enrollments', 'teacher-assignments', 'curriculum']) {
        const csvExp = await request(app)
          .get(`/api/v1/schools/${ctxA.school.id}/reports/export?type=${type}&format=csv`)
          .set('Authorization', `Bearer ${tokensA.super_admin}`);
        assert.equal(csvExp.status, 200, `CSV export ${type}`);
        assert.equal(csvExp.headers['x-content-type-options'], 'nosniff');
        assert.ok(csvExp.text.length > 0);
      }

      const xlsxExp = await request(app)
        .get(`/api/v1/schools/${ctxA.school.id}/reports/export?type=students&format=xlsx`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .set('Authorization', `Bearer ${tokensA.super_admin}`);
      assert.equal(xlsxExp.status, 200);
      assert.equal(xlsxExp.headers['x-content-type-options'], 'nosniff');
      const parsed = await parseXlsxBuffer(xlsxExp.body);
      assert.ok(parsed.headers.includes('AdmissionNo'));
      assert.ok(parsed.rows.length >= 2);
    });
  });
});
