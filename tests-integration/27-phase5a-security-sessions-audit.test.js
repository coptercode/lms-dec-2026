require('./helpers/envSetup');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');

const { assertTestDatabase } = require('./helpers/envSetup');
const {
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
} = require('./helpers/dbFixture');

const prisma = require('../src/config/prisma');
const app = require('../src/app');

describe('Phase 5A Integration: Sessions, Refresh Rotation, AuditLog Immutability & Live-Class RBAC', () => {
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

    ctxA = await seedSchoolContext(prisma, tracker, 'ph5aa');
    ctxB = await seedSchoolContext(prisma, tracker, 'ph5ab');

    tokensA = {
      admin: await loginAs(app, ctxA.users.superAdmin.email, ctxA.password),
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    tokensB = {
      teacher: await loginAs(app, ctxB.users.teacher.email, ctxB.password),
    };

    // Second teacher in School A who is NOT assigned to sectionA/subject
    const t2Email = `ph5aa_teacher2_${Date.now()}@lms-test.local`;
    teacher2User = await prisma.user.create({
      data: {
        schoolId: ctxA.school.id,
        email: t2Email,
        passwordHash: await bcrypt.hash(ctxA.password, 4),
        role: 'teacher',
        fullName: 'Unassigned Teacher 5A',
      },
    });
    tracker.userIds.add(teacher2User.id);
    await prisma.teacherProfile.create({
      data: {
        userId: teacher2User.id,
        schoolId: ctxA.school.id,
        employeeCode: `T5A-${Date.now()}`,
      },
    });
    teacher2Token = await loginAs(app, t2Email, ctxA.password);
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. rotates refresh tokens atomically and revokes entire session family on reuse', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'Phase5A-TestAgent/1.0')
      .send({ email: ctxA.users.student.email, password: ctxA.password });
    assert.equal(loginRes.status, 200);
    const { token: access1, refreshToken: refresh1, session: sess1 } = loginRes.body.data;
    assert.ok(access1);
    assert.ok(refresh1);
    assert.ok(sess1?.id);
    assert.equal(sess1.refreshTokenHash, undefined);
    assert.equal(sess1.userAgent, 'Phase5A-TestAgent/1.0');

    // First refresh rotates token cleanly
    const refRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('User-Agent', 'Phase5A-TestAgent/2.0')
      .send({ refreshToken: refresh1 });
    assert.equal(refRes.status, 200);
    const { token: access2, refreshToken: refresh2, session: sess2 } = refRes.body.data;
    assert.notEqual(refresh2, refresh1);
    assert.equal(sess2.familyId, sess1.familyId);

    // Old rotated access token is rejected immediately
    const oldAccessCheck = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${access1}`);
    assert.equal(oldAccessCheck.status, 401);

    // New access token works
    const newAccessCheck = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${access2}`);
    assert.equal(newAccessCheck.status, 200);

    // Reuse detection: replaying refresh1 revokes the ENTIRE session family (including sess2)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refresh1 });
    assert.equal(reuseRes.status, 401);

    const revokedAccess2 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${access2}`);
    assert.equal(revokedAccess2.status, 401);

    const revokedRefresh2 = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refresh2 });
    assert.equal(revokedRefresh2.status, 401);

    const reuseAudit = await prisma.auditLog.findFirst({
      where: {
        userId: ctxA.users.student.id,
        action: 'AUTH_SESSION_REUSE_DETECTED',
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(reuseAudit);
    assert.equal(reuseAudit.actorRole, 'student');
    assert.equal(reuseAudit.reason, 'revoked_refresh_token_reused');
  });

  it('2. supports session listing, single revocation, logout, and revoke-all with strict ownership', async () => {
    const login1 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ctxA.users.parent.email, password: ctxA.password });
    const login2 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ctxA.users.parent.email, password: ctxA.password });

    const { token: tok1, session: s1 } = login1.body.data;
    const { token: tok2, session: s2 } = login2.body.data;

    // Parent lists own sessions (never includes refreshTokenHash)
    const listRes = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${tok1}`);
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.data.length >= 2);
    assert.equal(listRes.body.data[0].refreshTokenHash, undefined);

    // Another user cannot revoke parent's session
    const crossRevoke = await request(app)
      .delete(`/api/v1/auth/sessions/${s1.id}`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(crossRevoke.status, 404);

    // Revoking single session invalidates only s1, keeping s2 active
    const rev1 = await request(app)
      .delete(`/api/v1/auth/sessions/${s1.id}`)
      .set('Authorization', `Bearer ${tok2}`);
    assert.equal(rev1.status, 200);

    const check1 = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${tok1}`);
    assert.equal(check1.status, 401);
    const check2 = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${tok2}`);
    assert.equal(check2.status, 200);

    // Logout revokes s2
    const outRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${tok2}`)
      .send({});
    assert.equal(outRes.status, 200);
    const check2After = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${tok2}`);
    assert.equal(check2After.status, 401);
    assert.ok(s2.id);

    // Revoke-all revokes multiple sessions and bumps tokenVersion
    const login3 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ctxA.users.parent.email, password: ctxA.password });
    const revAll = await request(app)
      .post('/api/v1/auth/sessions/revoke-all')
      .set('Authorization', `Bearer ${login3.body.data.token}`);
    assert.equal(revAll.status, 200);
    const check3 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login3.body.data.token}`);
    assert.equal(check3.status, 401);
  });

  it('3. enforces PostgreSQL append-only immutability on AuditLog (UPDATE, DELETE, TRUNCATE)', async () => {
    const entry = await prisma.auditLog.create({
      data: {
        schoolId: ctxA.school.id,
        userId: ctxA.users.teacher.id,
        actorRole: 'teacher',
        action: 'PHASE5A_IMMUTABILITY_CHECK',
        entityType: 'AuditLog',
        entityId: 'self-check',
        reason: 'Verify append-only triggers',
        requestId: 'req-5a-001',
        userAgent: 'TestRunner/5A',
      },
    });
    assert.equal(entry.actorRole, 'teacher');
    assert.equal(entry.requestId, 'req-5a-001');

    await assert.rejects(
      () => prisma.auditLog.update({ where: { id: entry.id }, data: { action: 'TAMPERED' } }),
      /AuditLog is append-only: UPDATE operations are forbidden/
    );

    await assert.rejects(
      () => prisma.auditLog.delete({ where: { id: entry.id } }),
      /AuditLog is append-only: DELETE operations are forbidden/
    );

    await assert.rejects(
      () => prisma.$executeRawUnsafe('TRUNCATE TABLE "AuditLog"'),
      /AuditLog is append-only: TRUNCATE operations are forbidden/
    );

    // Confirm row remains intact
    const persisted = await prisma.auditLog.findUnique({ where: { id: entry.id } });
    assert.equal(persisted.action, 'PHASE5A_IMMUTABILITY_CHECK');
  });

  it('4. enforces teacher ownership/assignment authorization on live-class update and delete', async () => {
    const start = new Date(Date.now() + 7_200_000);
    const end = new Date(start.getTime() + 3_600_000);
    const createRes = await request(app)
      .post('/api/v1/communication/live-classes')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        sectionId: ctxA.sectionA.id,
        subjectId: ctxA.subject.id,
        title: 'Protected Live Class 5A',
        meetingUrl: 'https://example.com/live-5a',
        scheduledStart: start.toISOString(),
        scheduledEnd: end.toISOString(),
      });
    assert.equal(createRes.status, 201);
    const liveClassId = createRes.body.data.id;

    // Unassigned teacher in SAME school cannot update or delete
    const badPatch = await request(app)
      .patch(`/api/v1/communication/live-classes/${liveClassId}`)
      .set('Authorization', `Bearer ${teacher2Token}`)
      .send({ title: 'Hijacked Title' });
    assert.equal(badPatch.status, 403);

    const badDelete = await request(app)
      .delete(`/api/v1/communication/live-classes/${liveClassId}`)
      .set('Authorization', `Bearer ${teacher2Token}`);
    assert.equal(badDelete.status, 403);

    // Cross-school teacher gets 404
    const crossPatch = await request(app)
      .patch(`/api/v1/communication/live-classes/${liveClassId}`)
      .set('Authorization', `Bearer ${tokensB.teacher}`)
      .send({ title: 'Cross-School Hack' });
    assert.equal(crossPatch.status, 404);

    // Owning teacher can update & delete (writes audit logs with actorRole)
    const okPatch = await request(app)
      .patch(`/api/v1/communication/live-classes/${liveClassId}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ title: 'Updated Live Class 5A' });
    assert.equal(okPatch.status, 200);
    assert.equal(okPatch.body.data.title, 'Updated Live Class 5A');

    const okDelete = await request(app)
      .delete(`/api/v1/communication/live-classes/${liveClassId}`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(okDelete.status, 200);

    const delAudit = await prisma.auditLog.findFirst({
      where: {
        entityType: 'LiveClass',
        entityId: liveClassId,
        action: 'LIVE_CLASS_DELETED',
      },
    });
    assert.ok(delAudit);
    assert.equal(delAudit.actorRole, 'teacher');
  });
});
