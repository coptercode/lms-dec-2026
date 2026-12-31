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
  generateTestPassword,
} = require('./helpers/dbFixture');

const prisma = require('../src/config/prisma');
const app = require('../src/app');
const { hashResetToken } = require('../src/modules/auth/auth.service');

describe('Phase 3 Integration: Admin Invitations, Activation, Parent Links & RBAC', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let superAdminToken;
  let tokensA;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'ph3A');
    ctxB = await seedSchoolContext(prisma, tracker, 'ph3B', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);
    tokensA = {
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('enforces Admin-only RBAC on invitations and parent-link listing', async () => {
    for (const role of ['teacher', 'student', 'parent']) {
      assert.equal(
        (await request(app).get('/api/v1/invitations').set('Authorization', `Bearer ${tokensA[role]}`)).status,
        403
      );
      assert.equal(
        (await request(app).post('/api/v1/invitations').set('Authorization', `Bearer ${tokensA[role]}`).send({
          email: `forbid_${role}_${ctxA.runId}@lms-test.local`,
          fullName: 'Forbidden Invite',
          role: 'student',
          schoolId: ctxA.school.id,
          admissionNo: `F_${role}`,
        })).status,
        403
      );
      assert.equal(
        (await request(app).get('/api/v1/users/parent-links').set('Authorization', `Bearer ${tokensA[role]}`)).status,
        403
      );
    }
  });

  it('creates, lists, filters, resends, and cancels invitations without ever leaking tokens', async () => {
    const stuEmail = `inv_stu_${ctxA.runId}@lms-test.local`;
    const created = await request(app)
      .post('/api/v1/invitations')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        fullName: 'Invited Student',
        email: stuEmail,
        role: 'student',
        admissionNo: `INVADM_${ctxA.runId.slice(-6)}`,
        academicYearId: ctxA.academicYear.id,
        sectionId: ctxA.sectionA.id,
        ttlHours: 48,
      });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.status, 'pending');
    assert.equal(created.body.data.deliveryStatus, 'skipped');
    assert.equal(created.body.data.tokenHash, undefined);
    assert.equal(created.body.data.rawToken, undefined);
    assert.equal(created.body.data.token, undefined);
    const invId = created.body.data.id;

    // Duplicate active pending invite rejected (409)
    const dup = await request(app)
      .post('/api/v1/invitations')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        fullName: 'Dup Invite',
        email: stuEmail,
        role: 'student',
        admissionNo: `INVADM2_${ctxA.runId.slice(-5)}`,
      });
    assert.equal(dup.status, 409);

    // Filter by school, status, search
    const listRes = await request(app)
      .get(`/api/v1/invitations?schoolId=${ctxA.school.id}&status=pending&search=${encodeURIComponent(stuEmail)}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.items.length, 1);
    assert.equal(listRes.body.data.items[0].id, invId);

    // Resend rotates tokenHash and increments resendCount
    const beforeRow = await prisma.userInvitation.findUnique({ where: { id: invId } });
    const resent = await request(app)
      .post(`/api/v1/invitations/${invId}/resend`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ ttlHours: 72 });
    assert.equal(resent.status, 200);
    assert.equal(resent.body.data.resendCount, 1);
    const afterRow = await prisma.userInvitation.findUnique({ where: { id: invId } });
    assert.notEqual(afterRow.tokenHash, beforeRow.tokenHash);

    // Cancel invalidates invitation & prevents further resend
    const cancelled = await request(app)
      .post(`/api/v1/invitations/${invId}/cancel`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.status, 'cancelled');

    const resendCancelled = await request(app)
      .post(`/api/v1/invitations/${invId}/resend`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});
    assert.equal(resendCancelled.status, 400);

    // Audit entries exist
    const audits = await prisma.auditLog.findMany({
      where: { entityType: 'UserInvitation', entityId: invId },
    });
    const actions = new Set(audits.map((a) => a.action));
    assert.ok(actions.has('INVITATION_CREATED'));
    assert.ok(actions.has('INVITATION_RESENT'));
    assert.ok(actions.has('INVITATION_CANCELLED'));
  });

  it('supports bulk invitation preview (zero writes) and atomic commit', async () => {
    const e1 = `bulk1_${ctxA.runId}@lms-test.local`;
    const e2 = `bulk2_${ctxA.runId}@lms-test.local`;

    // Preview with duplicate email fails validation with zero writes
    const badPrev = await request(app)
      .post('/api/v1/invitations/bulk')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        previewOnly: true,
        invitations: [
          { fullName: 'One', email: e1, role: 'parent' },
          { fullName: 'Dup', email: e1, role: 'parent' },
        ],
      });
    assert.equal(badPrev.status, 200);
    assert.equal(badPrev.body.data.valid, false);
    assert.equal(await prisma.userInvitation.count({ where: { email: e1 } }), 0);

    // Valid commit creates both invitations atomically
    const commit = await request(app)
      .post('/api/v1/invitations/bulk')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        invitations: [
          { fullName: 'Bulk Parent 1', email: e1, role: 'parent', linkedStudentIds: [ctxA.profiles.student.id] },
          { fullName: 'Bulk Parent 2', email: e2, role: 'parent' },
        ],
      });
    assert.equal(commit.status, 201);
    assert.equal(commit.body.data.createdCount, 2);
    assert.equal(commit.body.data.deliverySummary.skipped, 2);
  });

  it('verifies and accepts faculty & parent invitations atomically, applying assignments and child links', async () => {
    // 1. Faculty invite with pre-configured class/subject assignment
    const facEmail = `acc_fac_${ctxA.runId}@lms-test.local`;
    const facRawToken = crypto.randomBytes(32).toString('hex');
    tracker.extraUserIdsByEmail.add(facEmail);

    const facInv = await prisma.userInvitation.create({
      data: {
        schoolId: ctxA.school.id,
        email: facEmail,
        fullName: 'Accepted Faculty',
        role: 'teacher',
        employeeCode: `AFAC_${ctxA.runId.slice(-6)}`,
        qualification: 'M.Sc. Physics',
        facultyAssignments: [
          {
            sectionId: ctxA.sectionA.id,
            subjectId: ctxA.subject.id,
            academicYearId: ctxA.academicYear.id,
          },
        ],
        tokenHash: hashResetToken(facRawToken),
        status: 'pending',
        expiresAt: new Date(Date.now() + 3600 * 1000),
        invitedById: ctxA.users.superAdmin.id,
      },
    });

    const verifyRes = await request(app).get(`/api/v1/invitations/verify?token=${facRawToken}`);
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.data.email, facEmail);
    assert.equal(verifyRes.body.data.schoolName, ctxA.school.name);

    const pwd = generateTestPassword();
    const acceptRes = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: facRawToken, password: pwd });
    assert.equal(acceptRes.status, 201);
    assert.equal(acceptRes.body.data.role, 'teacher');
    assert.ok(acceptRes.body.data.teacherProfile?.id);

    // Pre-assigned teaching assignment was applied automatically
    const asg = await prisma.teacherSubjectAssignment.findFirst({
      where: {
        teacherId: acceptRes.body.data.teacherProfile.id,
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
      },
    });
    assert.ok(asg);

    // Single-use: reusing token fails (400)
    const reuse = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: facRawToken, password: generateTestPassword() });
    assert.equal(reuse.status, 400);

    // New faculty can log in immediately
    const facJwt = await loginAs(app, facEmail, pwd);
    assert.ok(facJwt);

    const dbInv = await prisma.userInvitation.findUnique({ where: { id: facInv.id } });
    assert.equal(dbInv.status, 'accepted');
    assert.equal(dbInv.createdUserId, acceptRes.body.data.id);

    // 2. Parent invite with linkedStudentIds automatically links child upon acceptance
    const parEmail = `acc_par_${ctxA.runId}@lms-test.local`;
    const parRawToken = crypto.randomBytes(32).toString('hex');
    tracker.extraUserIdsByEmail.add(parEmail);

    await prisma.userInvitation.create({
      data: {
        schoolId: ctxA.school.id,
        email: parEmail,
        fullName: 'Accepted Parent',
        role: 'parent',
        linkedStudentIds: [ctxA.profiles.student.id],
        tokenHash: hashResetToken(parRawToken),
        status: 'pending',
        expiresAt: new Date(Date.now() + 3600 * 1000),
        invitedById: ctxA.users.superAdmin.id,
      },
    });

    const parAccept = await request(app)
      .post('/api/v1/invitations/accept')
      .send({ token: parRawToken, password: pwd });
    assert.equal(parAccept.status, 201);

    // Verify GET /api/v1/users/parent-links lists the new link & enforces school scoping
    const linksA = await request(app)
      .get(`/api/v1/users/parent-links?schoolId=${ctxA.school.id}&search=${encodeURIComponent(parEmail)}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(linksA.status, 200);
    assert.equal(linksA.body.data.items.length, 1);
    assert.equal(linksA.body.data.items[0].studentId, ctxA.profiles.student.id);

    const linksB = await request(app)
      .get(`/api/v1/users/parent-links?schoolId=${ctxB.school.id}&search=${encodeURIComponent(parEmail)}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(linksB.status, 200);
    assert.equal(linksB.body.data.items.length, 0);

    // 3. Rejects cross-school parent link in invitation creation
    const crossInv = await request(app)
      .post('/api/v1/invitations')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        schoolId: ctxA.school.id,
        fullName: 'Cross Link Parent',
        email: `cross_par_${ctxA.runId}@lms-test.local`,
        role: 'parent',
        linkedStudentIds: [ctxB.profiles.student.id],
      });
    assert.equal(crossInv.status, 400);
  });
});
