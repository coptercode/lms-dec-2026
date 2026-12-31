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

describe('Integration Req 8: Chapter Progression Override Authorization & Audit', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let teacher2User;
  let teacher2Profile;
  let teacher2Token;
  let subject2;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'req8A');
    ctxB = await seedSchoolContext(prisma, tracker, 'req8B', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    // Second teacher in School A assigned ONLY to subject2 in sectionB
    teacher2User = await prisma.user.create({
      data: {
        email: `teacher2_${ctxA.runId}@lms-test.local`,
        passwordHash: ctxA.passwordHash,
        fullName: 'Unassigned Teacher Req8',
        role: 'teacher',
        schoolId: ctxA.school.id,
      },
    });
    tracker.userIds.add(teacher2User.id);
    teacher2Profile = await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxA.school.id,
        employeeCode: `EMPR8_${ctxA.runId.slice(-9)}`,
      },
    });
    subject2 = await prisma.subject.create({
      data: {
        gradeLevelId: ctxA.grade10.id,
        schoolId: ctxA.school.id,
        name: 'Physics Req8',
        code: `PHY8_${ctxA.runId.slice(-6).toUpperCase()}`,
      },
    });
    tracker.subjectIds.add(subject2.id);
    await prisma.teacherSubjectAssignment.create({
      data: {
        teacherId: teacher2Profile.id,
        sectionId: ctxA.sectionB.id,
        subjectId: subject2.id,
        academicYearId: ctxA.academicYear.id,
      },
    });

    tokensA = {
      super_admin: await loginAs(app, ctxA.users.superAdmin.email, ctxA.password),
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    teacher2Token = await loginAs(app, teacher2User.email, ctxA.password);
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

  it('rejects unassigned teachers, whitespace reasons, students, parents, and cross-school teachers; logs full audit details for authorized overrides', async () => {
    // 1. Whitespace-only reason rejected (400)
    const blankReason = await request(app)
      .post('/api/v1/progression/override')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        studentId: ctxA.profiles.student.id,
        chapterId: ctxA.chapter2.id,
        status: 'unlocked',
        overrideReason: '     ',
      });
    assert.equal(blankReason.status, 400);

    // 2. Unauthorized teacher in SAME school (not assigned to student's sectionA/subject1) -> 403
    const wrongTeacher = await request(app)
      .post('/api/v1/progression/override')
      .set('Authorization', `Bearer ${teacher2Token}`)
      .send({
        studentId: ctxA.profiles.student.id,
        chapterId: ctxA.chapter2.id,
        status: 'unlocked',
        overrideReason: 'Trying to override another class',
      });
    assert.equal(wrongTeacher.status, 403);

    // 3. Assigned teacher overriding a student in an unassigned section (sectionB) -> 403
    const wrongSection = await request(app)
      .post('/api/v1/progression/override')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        studentId: ctxA.profiles.student2.id,
        chapterId: ctxA.chapter2.id,
        status: 'unlocked',
        overrideReason: 'Student is in another section',
      });
    assert.equal(wrongSection.status, 403);

    // 4. Student and parent forbidden (403)
    for (const role of ['student', 'parent']) {
      const res = await request(app)
        .post('/api/v1/progression/override')
        .set('Authorization', `Bearer ${tokensA[role]}`)
        .send({
          studentId: ctxA.profiles.student.id,
          chapterId: ctxA.chapter2.id,
          status: 'unlocked',
          overrideReason: 'Unauthorized role attempt',
        });
      assert.equal(res.status, 403);
    }

    // 5. Cross-school teacher -> 404
    const crossTeacher = await request(app)
      .post('/api/v1/progression/override')
      .set('Authorization', `Bearer ${tokensB.teacher}`)
      .send({
        studentId: ctxA.profiles.student.id,
        chapterId: ctxA.chapter2.id,
        status: 'unlocked',
        overrideReason: 'Cross school attempt',
      });
    assert.equal(crossTeacher.status, 404);

    // 6. Confirm Chapter 2 is still locked
    const stillLocked = await prisma.chapterProgression.findUnique({
      where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter2.id } },
    });
    assert.equal(stillLocked.status, 'locked');

    // 7. Authorized teacher (assigned to sectionA + subject1) succeeds and audit log captures teacher, student, chapter, and trimmed reason
    const rawReason = '  Approved makeup exam exemption  ';
    const expectedReason = 'Approved makeup exam exemption';
    const okRes = await request(app)
      .post('/api/v1/progression/override')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        studentId: ctxA.profiles.student.id,
        chapterId: ctxA.chapter2.id,
        status: 'unlocked',
        overrideReason: rawReason,
      });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.data.status, 'unlocked');
    assert.equal(okRes.body.data.overriddenById, ctxA.users.teacher.id);
    assert.equal(okRes.body.data.overrideReason, expectedReason);

    const audit = await prisma.auditLog.findFirst({
      where: {
        schoolId: ctxA.school.id,
        userId: ctxA.users.teacher.id,
        action: 'CHAPTER_PROGRESSION_OVERRIDDEN',
        entityId: okRes.body.data.id,
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(audit);
    assert.equal(audit.entityType, 'ChapterProgression');
    assert.equal(audit.metadata?.studentId, ctxA.profiles.student.id);
    assert.equal(audit.metadata?.chapterId, ctxA.chapter2.id);
    assert.equal(audit.metadata?.status, 'unlocked');
    assert.equal(audit.metadata?.overrideReason, expectedReason);

    // 8. Authorized Admin remains allowed
    const adminOverrideRes = await request(app)
      .post('/api/v1/progression/override')
      .set('Authorization', `Bearer ${tokensA.super_admin}`)
      .send({
        schoolId: ctxA.school.id,
        studentId: ctxA.profiles.student.id,
        chapterId: ctxA.chapter3.id,
        status: 'unlocked',
        overrideReason: 'Admin review approval',
      });
    assert.equal(adminOverrideRes.status, 200);
  });
});
