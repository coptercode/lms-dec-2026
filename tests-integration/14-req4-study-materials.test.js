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
const { getStorageDriver } = require('../src/modules/files/storage');

describe('Integration Req 4: Digital Learning Materials & Secure Local Downloads', () => {
  const tracker = createTracker();
  let ctxCBSE;
  let ctxTN;
  let ctxOtherCBSE;
  let boards = {};
  let grades = {};
  let tokensCBSE;
  let tokensTN;
  let tokensOtherCBSE;
  let teacher2User;
  let teacher2Token;
  let unlinkedParentToken;
  let unassignedStudentToken;
  let grade9Topic;
  let grade9StudentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    const suffix = Date.now().toString(36).toUpperCase().slice(-5);
    boards.CBSE = await prisma.board.create({
      data: { code: `R4CB_${suffix}`, name: `Req4 CBSE ${suffix}` },
    });
    boards.TN = await prisma.board.create({
      data: { code: `R4TN_${suffix}`, name: `Req4 TN ${suffix}` },
    });
    tracker.boardIds.add(boards.CBSE.id);
    tracker.boardIds.add(boards.TN.id);

    for (const n of [9, 10]) {
      grades[`CBSE_${n}`] = await prisma.gradeLevel.create({ data: { boardId: boards.CBSE.id, gradeNumber: n, name: `Class ${n}` } });
      grades[`TN_${n}`] = await prisma.gradeLevel.create({ data: { boardId: boards.TN.id, gradeNumber: n, name: `Class ${n}` } });
    }

    ctxCBSE = await seedSchoolContext(prisma, tracker, 'r4cb', {
      board: boards.CBSE,
      grade9: grades.CBSE_9,
      grade10: grades.CBSE_10,
    });
    ctxOtherCBSE = await seedSchoolContext(prisma, tracker, 'r4cb2', {
      board: boards.CBSE,
      grade9: grades.CBSE_9,
      grade10: grades.CBSE_10,
      superAdmin: ctxCBSE.users.superAdmin,
      password: ctxCBSE.password,
      passwordHash: ctxCBSE.passwordHash,
    });
    ctxTN = await seedSchoolContext(prisma, tracker, 'r4tn', {
      board: boards.TN,
      grade9: grades.TN_9,
      grade10: grades.TN_10,
      superAdmin: ctxCBSE.users.superAdmin,
      password: ctxCBSE.password,
      passwordHash: ctxCBSE.passwordHash,
    });

    // Second teacher in ctxCBSE
    teacher2User = await prisma.user.create({
      data: {
        email: `teacher2_${ctxCBSE.runId}@lms-test.local`,
        passwordHash: ctxCBSE.passwordHash,
        fullName: 'Teacher Two R4',
        role: 'teacher',
        schoolId: ctxCBSE.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxCBSE.school.id,
        employeeCode: `EMPR4_${ctxCBSE.runId.slice(-8)}`,
      },
    });

    // Unlinked parent in ctxCBSE (no children linked)
    const unlinkedParentUser = await prisma.user.create({
      data: {
        email: `unlinkedp_${ctxCBSE.runId}@lms-test.local`,
        passwordHash: ctxCBSE.passwordHash,
        fullName: 'Unlinked Parent R4',
        role: 'parent',
        schoolId: ctxCBSE.school.id,
      },
    });
    tracker.userIds.add(unlinkedParentUser.id);

    // Student without section assignment in ctxCBSE
    const unassignedStudentUser = await prisma.user.create({
      data: {
        email: `nosecstu_${ctxCBSE.runId}@lms-test.local`,
        passwordHash: ctxCBSE.passwordHash,
        fullName: 'Unassigned Student R4',
        role: 'student',
        schoolId: ctxCBSE.school.id,
      },
    });
    tracker.userIds.add(unassignedStudentUser.id);
    await prisma.studentProfile.create({
      data: {
        userId: unassignedStudentUser.id,
        schoolId: ctxCBSE.school.id,
        sectionId: null,
        academicYearId: ctxCBSE.academicYear.id,
        admissionNo: `NOSEC_${ctxCBSE.runId.slice(-8)}`,
      },
    });

    // Grade 9 classroom + section + student + subject/chapter/topic in ctxCBSE for grade isolation test
    const g9Class = await prisma.classRoom.create({
      data: {
        schoolId: ctxCBSE.school.id,
        gradeLevelId: grades.CBSE_9.id,
        academicYearId: ctxCBSE.academicYear.id,
        name: 'Class 9 R4',
      },
    });
    const g9Section = await prisma.section.create({
      data: { classRoomId: g9Class.id, name: 'A' },
    });
    const g9StudentUser = await prisma.user.create({
      data: {
        email: `g9stu_${ctxCBSE.runId}@lms-test.local`,
        passwordHash: ctxCBSE.passwordHash,
        fullName: 'Grade 9 Student R4',
        role: 'student',
        schoolId: ctxCBSE.school.id,
      },
    });
    tracker.userIds.add(g9StudentUser.id);
    await prisma.studentProfile.create({
      data: {
        userId: g9StudentUser.id,
        schoolId: ctxCBSE.school.id,
        sectionId: g9Section.id,
        academicYearId: ctxCBSE.academicYear.id,
        admissionNo: `G9R4_${ctxCBSE.runId.slice(-8)}`,
      },
    });
    const g9Sub = await prisma.subject.create({
      data: { gradeLevelId: grades.CBSE_9.id, schoolId: ctxCBSE.school.id, name: 'Grade 9 Math', code: 'M9R4' },
    });
    tracker.subjectIds.add(g9Sub.id);
    const g9Ch = await prisma.chapter.create({ data: { subjectId: g9Sub.id, title: 'G9 Ch1', orderIndex: 1 } });
    grade9Topic = await prisma.topic.create({ data: { chapterId: g9Ch.id, title: 'G9 Topic 1', orderIndex: 1 } });

    const superAdminToken = await loginAs(app, ctxCBSE.users.superAdmin.email, ctxCBSE.password);
    tokensCBSE = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxCBSE.users.teacher.email, ctxCBSE.password),
      student: await loginAs(app, ctxCBSE.users.student.email, ctxCBSE.password),
      parent: await loginAs(app, ctxCBSE.users.parent.email, ctxCBSE.password),
    };
    teacher2Token = await loginAs(app, teacher2User.email, ctxCBSE.password);
    unlinkedParentToken = await loginAs(app, unlinkedParentUser.email, ctxCBSE.password);
    unassignedStudentToken = await loginAs(app, unassignedStudentUser.email, ctxCBSE.password);
    grade9StudentToken = await loginAs(app, g9StudentUser.email, ctxCBSE.password);
    tokensOtherCBSE = {
      student: await loginAs(app, ctxOtherCBSE.users.student.email, ctxOtherCBSE.password),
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

  it('supports all required digital learning material types organized by board/class/subject/chapter/topic', async () => {
    const types = ['video', 'pdf', 'presentation', 'diagram', 'example', 'practice_question', 'resource', 'notes', 'slides', 'worksheet', 'link'];

    for (const type of types) {
      const res = await request(app)
        .post('/api/v1/study-materials')
        .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
        .send({
          topicId: ctxCBSE.topic1.id,
          title: `Material (${type})`,
          type,
          url: `https://cdn.example.com/${type}`,
          description: `Sample ${type} description`,
          status: 'published',
        });
      assert.equal(res.status, 201, `type=${type} should succeed`);
      assert.equal(res.body.data.type, type);
      assert.equal(res.body.data.topic.chapter.subject.gradeLevel.boardId, boards.CBSE.id);
    }

    // Missing both url and storedFileId -> 400
    assert.equal(
      (
        await request(app)
          .post('/api/v1/study-materials')
          .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
          .send({ topicId: ctxCBSE.topic1.id, title: 'No Location', type: 'pdf' })
      ).status,
      400
    );

    // Filter by type, subjectId, chapterId
    const videoOnly = await request(app)
      .get(`/api/v1/study-materials?type=video&subjectId=${ctxCBSE.subject.id}&chapterId=${ctxCBSE.chapter1.id}`)
      .set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(videoOnly.status, 200);
    assert.equal(videoOnly.body.data.items.length, 1);
    assert.equal(videoOnly.body.data.items[0].type, 'video');
  });

  it('enforces draft -> published -> archived lifecycle, linked local file downloads, permissions, and missing file safety', async () => {
    const pdfBytes = Buffer.from('%PDF-1.4\n%Req4 textbook\n%%EOF', 'ascii');

    // Invalid file upload rejected (spoofed magic bytes + disallowed extension)
    assert.equal(
      (
        await request(app)
          .post('/api/v1/files/upload')
          .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
          .send({
            filename: 'bad.pdf',
            mimeType: 'application/pdf',
            purpose: 'study_material',
            contentBase64: Buffer.from('not-a-pdf').toString('base64'),
          })
      ).status,
      400
    );
    assert.equal(
      (
        await request(app)
          .post('/api/v1/files/upload')
          .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
          .send({
            filename: 'script.js',
            mimeType: 'application/pdf',
            purpose: 'study_material',
            contentBase64: pdfBytes.toString('base64'),
          })
      ).status,
      400
    );

    // Valid study_material file uploaded to local storage
    const upPdf = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({
        filename: 'chapter1-textbook.pdf',
        mimeType: 'application/pdf',
        purpose: 'study_material',
        contentBase64: pdfBytes.toString('base64'),
      });
    assert.equal(upPdf.status, 201);
    const fileId = upPdf.body.data.id;

    // Unlinked study_material file MUST NOT be visible or downloadable by students or parents,
    // even if they know the exact UUID; authorized staff keep access.
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download?schoolId=${ctxCBSE.school.id}`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`)).status, 200);

    const unlinkedStuList = await request(app).get('/api/v1/files?purpose=study_material').set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(unlinkedStuList.status, 200);
    assert.ok(!unlinkedStuList.body.data.items.some((f) => f.id === fileId));
    const unlinkedParList = await request(app).get('/api/v1/files?purpose=study_material').set('Authorization', `Bearer ${tokensCBSE.parent}`);
    assert.equal(unlinkedParList.status, 200);
    assert.ok(!unlinkedParList.body.data.items.some((f) => f.id === fileId));
    const unlinkedStaffList = await request(app).get(`/api/v1/files?purpose=study_material&schoolId=${ctxCBSE.school.id}`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`);
    assert.equal(unlinkedStaffList.status, 200);
    assert.ok(unlinkedStaffList.body.data.items.some((f) => f.id === fileId));

    // Student uploads an assignment_submission file — teacher CANNOT attach it as study material (400)
    const upStu = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${tokensCBSE.student}`)
      .send({
        filename: 'homework.pdf',
        mimeType: 'application/pdf',
        purpose: 'assignment_submission',
        contentBase64: pdfBytes.toString('base64'),
      });
    assert.equal(upStu.status, 201);
    assert.equal(
      (
        await request(app)
          .post('/api/v1/study-materials')
          .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
          .send({ topicId: ctxCBSE.topic1.id, title: 'Wrong Purpose', type: 'pdf', storedFileId: upStu.body.data.id })
      ).status,
      400
    );

    // Create DRAFT study material linked to storedFileId (no external URL required)
    const draftRes = await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
      .send({
        topicId: ctxCBSE.topic1.id,
        title: 'Draft Textbook PDF',
        type: 'pdf',
        storedFileId: fileId,
        status: 'draft',
      });
    assert.equal(draftRes.status, 201);
    assert.equal(draftRes.body.data.status, 'draft');
    const matId = draftRes.body.data.id;

    // Student and parent CANNOT list, view, or download draft (including direct /files/:id and /files/:id/download!)
    const stuDraftList = await request(app)
      .get('/api/v1/study-materials?status=draft')
      .set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(stuDraftList.status, 200);
    assert.ok(!stuDraftList.body.data.items.some((m) => m.id === matId));

    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}/download`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}/download`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download?schoolId=${ctxCBSE.school.id}`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`)).status, 200);

    // Non-owner Teacher 2 cannot edit/publish/archive/delete Teacher 1's material
    assert.equal((await request(app).post(`/api/v1/study-materials/${matId}/publish`).set('Authorization', `Bearer ${teacher2Token}`)).status, 403);
    assert.equal((await request(app).post(`/api/v1/study-materials/${matId}/archive`).set('Authorization', `Bearer ${teacher2Token}`)).status, 403);

    // Owner teacher publishes -> Student CAN view and download exact bytes
    const pubRes = await request(app)
      .post(`/api/v1/study-materials/${matId}/publish`)
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`);
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.status, 'published');
    assert.ok(pubRes.body.data.publishedAt);

    const stuView = await request(app)
      .get(`/api/v1/study-materials/${matId}`)
      .set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(stuView.status, 200);
    assert.equal(stuView.body.data.file.downloadPath, `/api/v1/study-materials/${matId}/download`);

    const stuDl = await request(app)
      .get(`/api/v1/study-materials/${matId}/download`)
      .set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(stuDl.status, 200);
    assert.equal(stuDl.headers['x-content-type-options'], 'nosniff');

    // Permitted student & linked parent can also read metadata/download via direct /files/:id endpoints and listFiles
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}/download`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 200);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 200);

    const pubStuFiles = await request(app).get('/api/v1/files?purpose=study_material').set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.ok(pubStuFiles.body.data.items.some((f) => f.id === fileId));
    const pubParFiles = await request(app).get('/api/v1/files?purpose=study_material').set('Authorization', `Bearer ${tokensCBSE.parent}`);
    assert.ok(pubParFiles.body.data.items.some((f) => f.id === fileId));

    // Unlinked parent, sectionless student, and wrong-grade student CANNOT access via direct /files/:id
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${unlinkedParentToken}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${unlinkedParentToken}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${unassignedStudentToken}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${unassignedStudentToken}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${grade9StudentToken}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${grade9StudentToken}`)).status, 403);
    const unlinkedParFiles = await request(app).get('/api/v1/files?purpose=study_material').set('Authorization', `Bearer ${unlinkedParentToken}`);
    assert.equal(unlinkedParFiles.body.data.items.length, 0);
    const g9Files = await request(app).get('/api/v1/files?purpose=study_material').set('Authorization', `Bearer ${grade9StudentToken}`);
    assert.ok(!g9Files.body.data.items.some((f) => f.id === fileId));

    // Cross-school student cannot view or download (404)
    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}/download`).set('Authorization', `Bearer ${tokensOtherCBSE.student}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}`).set('Authorization', `Bearer ${tokensTN.student}`)).status, 404);

    // Archive -> student and parent lose access immediately (including direct /files/:id endpoints)
    const archRes = await request(app)
      .post(`/api/v1/study-materials/${matId}/archive`)
      .set('Authorization', `Bearer ${tokensCBSE.teacher}`);
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.data.status, 'archived');
    assert.ok(archRes.body.data.archivedAt);
    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/study-materials/${matId}/download`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 404);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 403);
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download`).set('Authorization', `Bearer ${tokensCBSE.parent}`)).status, 403);
    // Staff still retains access to archived file
    assert.equal((await request(app).get(`/api/v1/files/${fileId}/download?schoolId=${ctxCBSE.school.id}`).set('Authorization', `Bearer ${tokensCBSE.super_admin}`)).status, 200);

    // Re-publish to verify missing physical file handled safely (404)
    assert.equal((await request(app).post(`/api/v1/study-materials/${matId}/publish`).set('Authorization', `Bearer ${tokensCBSE.teacher}`)).status, 200);
    const dbFile = await prisma.storedFile.findUnique({ where: { id: fileId } });
    await getStorageDriver(dbFile.storageDriver).delete(dbFile.storageKey);
    const missingDl = await request(app)
      .get(`/api/v1/study-materials/${matId}/download`)
      .set('Authorization', `Bearer ${tokensCBSE.student}`);
    assert.equal(missingDl.status, 404);
  });

  it('enforces cross-board and grade-level isolation on study materials', async () => {
    // CBSE teacher cannot attach material to TN_STATE topic (403)
    assert.equal(
      (
        await request(app)
          .post('/api/v1/study-materials')
          .set('Authorization', `Bearer ${tokensCBSE.teacher}`)
          .send({ topicId: ctxTN.topic1.id, title: 'Wrong Board', type: 'notes', url: 'https://cdn.example.com/n' })
      ).status,
      403
    );

    // Grade 9 material created in CBSE school
    const g9Mat = await request(app)
      .post('/api/v1/study-materials')
      .set('Authorization', `Bearer ${tokensCBSE.super_admin}`)
      .send({ schoolId: ctxCBSE.school.id, topicId: grade9Topic.id, title: 'Grade 9 Notes', type: 'notes', url: 'https://cdn.example.com/g9' });
    assert.equal(g9Mat.status, 201);

    // Class 10 student cannot access Grade 9 material (403)
    assert.equal(
      (await request(app).get(`/api/v1/study-materials/${g9Mat.body.data.id}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      403
    );
    assert.equal(
      (await request(app).get(`/api/v1/study-materials?boardId=${boards.TN.id}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      403
    );
    assert.equal(
      (await request(app).get(`/api/v1/study-materials?gradeLevelId=${grades.CBSE_9.id}`).set('Authorization', `Bearer ${tokensCBSE.student}`)).status,
      403
    );
  });
});
