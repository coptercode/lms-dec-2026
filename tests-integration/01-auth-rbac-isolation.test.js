require('./helpers/envSetup');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const { assertTestDatabase } = require('./helpers/envSetup');
const {
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
  generateTestPassword,
} = require('./helpers/dbFixture');

const env = require('../src/config/env');
const prisma = require('../src/config/prisma');
const app = require('../src/app');

describe('Integration A/B/C: Authentication, RBAC, and Multi-School Isolation', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let superAdminToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'schA');
    ctxB = await seedSchoolContext(prisma, tracker, 'schB', {
      board: ctxA.board,
      grade9: ctxA.grade9,
      grade10: ctxA.grade10,
      superAdmin: ctxA.users.superAdmin,
      password: ctxA.password,
      passwordHash: ctxA.passwordHash,
    });

    superAdminToken = await loginAs(app, ctxA.users.superAdmin.email, ctxA.password);

    tokensA = {
      super_admin: superAdminToken,
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      student2: await loginAs(app, ctxA.users.student2.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };

    tokensB = {
      teacher: await loginAs(app, ctxB.users.teacher.email, ctxB.password),
      student: await loginAs(app, ctxB.users.student.email, ctxB.password),
      parent: await loginAs(app, ctxB.users.parent.email, ctxB.password),
    };
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  describe('A. Authentication', () => {
    it('registers a student with bcrypt-hashed password and encrypted phone persisted in PostgreSQL', async () => {
      const email = `reg_student_${ctxA.runId}@lms-test.local`;
      const rawPassword = generateTestPassword();
      const rawPhone = '+91-9876501234';
      tracker.extraUserIdsByEmail.add(email);

      const res = await request(app)
        .post('/api/v1/auth/register')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          email,
          password: rawPassword,
          fullName: 'Registered Student',
          role: 'student',
          phone: rawPhone,
          admissionNo: `REG_${ctxA.runId.slice(-10)}`,
          sectionId: ctxA.sectionA.id,
          academicYearId: ctxA.academicYear.id,
          guardianContact: '+91-9876509999',
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.email, email);
      assert.equal(res.body.data.phone, rawPhone);
      assert.equal(res.body.data.passwordHash, undefined);
      assert.equal(res.body.data.schoolId, ctxA.school.id);
      assert.ok(res.body.data.studentProfile?.id);

      const dbUser = await prisma.user.findUnique({
        where: { email },
        include: { studentProfile: true },
      });
      assert.ok(dbUser);
      assert.notEqual(dbUser.passwordHash, rawPassword);
      assert.match(dbUser.passwordHash, /^\$2[aby]\$/);
      assert.equal(await bcrypt.compare(rawPassword, dbUser.passwordHash), true);
      // Encrypted phone at rest (iv:tag:cipher)
      assert.notEqual(dbUser.phone, rawPhone);
      assert.equal(dbUser.phone.split(':').length, 3);
      assert.notEqual(dbUser.studentProfile.guardianContact, '+91-9876509999');
      assert.equal(dbUser.studentProfile.guardianContact.split(':').length, 3);

      const audit = await prisma.auditLog.findFirst({
        where: { entityId: dbUser.id, action: 'USER_REGISTERED' },
      });
      assert.ok(audit);
    });

    it('rejects unauthenticated or privileged role escalation during registration', async () => {
      const noAuth = await request(app).post('/api/v1/auth/register').send({
        email: `unauth_${ctxA.runId}@lms-test.local`,
        password: generateTestPassword(),
        fullName: 'Unauth User',
        role: 'student',
        admissionNo: `UA_${ctxA.runId.slice(-8)}`,
      });
      assert.equal(noAuth.status, 401);

      const studentAttempt = await request(app)
        .post('/api/v1/auth/register')
        .set('Authorization', `Bearer ${tokensA.student}`)
        .send({
          email: `stu_reg_${ctxA.runId}@lms-test.local`,
          password: generateTestPassword(),
          fullName: 'Student Attempt',
          role: 'student',
          admissionNo: `SA_${ctxA.runId.slice(-8)}`,
        });
      assert.equal(studentAttempt.status, 403);

      const teacherAttempt = await request(app)
        .post('/api/v1/auth/register')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({
          email: `tea_reg_${ctxA.runId}@lms-test.local`,
          password: generateTestPassword(),
          fullName: 'Teacher Attempt',
          role: 'student',
          admissionNo: `TA_${ctxA.runId.slice(-8)}`,
        });
      assert.equal(teacherAttempt.status, 403);

      const retiredSchoolAdminReg = await request(app)
        .post('/api/v1/auth/register')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          email: `ret_sa_${ctxA.runId}@lms-test.local`,
          password: generateTestPassword(),
          fullName: 'Retired School Admin',
          role: 'school_admin',
        });
      assert.equal(retiredSchoolAdminReg.status, 400);

      const retiredCoordReg = await request(app)
        .post('/api/v1/auth/register')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          schoolId: ctxA.school.id,
          email: `ret_ac_${ctxA.runId}@lms-test.local`,
          password: generateTestPassword(),
          fullName: 'Retired Coordinator',
          role: 'academic_coordinator',
        });
      assert.equal(retiredCoordReg.status, 400);
    });

    it('blocks retired roles (school_admin, academic_coordinator) from login and pre-minted JWT access while preserving DB records', async () => {
      for (const retiredUser of [ctxA.users.schoolAdmin, ctxA.users.coordinator]) {
        const loginRes = await request(app)
          .post('/api/v1/auth/login')
          .send({ email: retiredUser.email, password: ctxA.password });
        assert.equal(loginRes.status, 403, `${retiredUser.role} login must be rejected with 403`);

        const minted = jwt.sign(
          {
            userId: retiredUser.id,
            role: retiredUser.role,
            schoolId: retiredUser.schoolId,
            tokenVersion: retiredUser.tokenVersion ?? 0,
          },
          env.jwtSecret,
          { expiresIn: '1h' }
        );
        const meRes = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${minted}`);
        assert.equal(meRes.status, 403, `${retiredUser.role} JWT must be rejected with 403`);

        const usersRes = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${minted}`);
        assert.equal(usersRes.status, 403, `${retiredUser.role} must not access protected admin APIs`);

        const dbRow = await prisma.user.findUnique({ where: { id: retiredUser.id } });
        assert.ok(dbRow, 'Historical DB user row must remain preserved');
        assert.equal(dbRow.role, retiredUser.role);
      }

      const failAudit = await prisma.auditLog.findFirst({
        where: { userId: ctxA.users.schoolAdmin.id, action: 'AUTH_LOGIN_FAILED' },
      });
      assert.ok(failAudit);
    });

    it('logs in with valid credentials, rejects invalid/unknown credentials, and writes audit logs', async () => {
      const okRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: ctxA.users.student.email, password: ctxA.password });
      assert.equal(okRes.status, 200);
      assert.equal(okRes.body.success, true);
      assert.equal(typeof okRes.body.data.token, 'string');
      assert.equal(okRes.body.data.user.email, ctxA.users.student.email);

      const dbAfter = await prisma.user.findUnique({ where: { id: ctxA.users.student.id } });
      assert.ok(dbAfter.lastLoginAt);

      const badPwd = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: ctxA.users.student.email, password: 'WrongPassword123!' });
      assert.equal(badPwd.status, 401);

      const failAudit = await prisma.auditLog.findFirst({
        where: { userId: ctxA.users.student.id, action: 'AUTH_LOGIN_FAILED' },
      });
      assert.ok(failAudit);

      const unknownEmail = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: `missing_${ctxA.runId}@lms-test.local`, password: ctxA.password });
      assert.equal(unknownEmail.status, 401);
    });

    it('validates JWT authentication and rejects missing, malformed, wrong-secret, and expired tokens', async () => {
      const meOk = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(meOk.status, 200);
      assert.equal(meOk.body.data.id, ctxA.users.student.id);
      assert.equal(meOk.body.data.school.id, ctxA.school.id);

      const missing = await request(app).get('/api/v1/auth/me');
      assert.equal(missing.status, 401);

      const malformed = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer not.a.valid.jwt');
      assert.equal(malformed.status, 401);

      const wrongSecret = jwt.sign(
        { userId: ctxA.users.student.id, role: 'student', schoolId: ctxA.school.id },
        'different-invalid-secret',
        { expiresIn: '1h' }
      );
      const badSig = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${wrongSecret}`);
      assert.equal(badSig.status, 401);

      const expired = jwt.sign(
        { userId: ctxA.users.student.id, role: 'student', schoolId: ctxA.school.id },
        env.jwtSecret,
        { expiresIn: -10 }
      );
      const expRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expired}`);
      assert.equal(expRes.status, 401);

      const wrongAlg = jwt.sign(
        { userId: ctxA.users.student.id, role: 'student', schoolId: ctxA.school.id },
        env.jwtSecret,
        { algorithm: 'HS512', expiresIn: '1h' }
      );
      const algRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${wrongAlg}`);
      assert.equal(algRes.status, 401);
    });

    it('rejects inactive users on login and authenticated requests', async () => {
      const email = `inactive_${ctxA.runId}@lms-test.local`;
      const pwd = generateTestPassword();
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: await bcrypt.hash(pwd, 4),
          fullName: 'Inactive User',
          role: 'parent',
          schoolId: ctxA.school.id,
          isActive: false,
        },
      });
      tracker.userIds.add(user.id);

      const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password: pwd });
      assert.equal(loginRes.status, 401);

      const token = jwt.sign({ userId: user.id, role: 'parent', schoolId: ctxA.school.id }, env.jwtSecret, { expiresIn: '1h' });
      const meRes = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
      assert.equal(meRes.status, 401);
    });

    it('changes password and verifies old password stops working while new password works', async () => {
      const email = `chpwd_${ctxA.runId}@lms-test.local`;
      const oldPwd = generateTestPassword();
      const newPwd = generateTestPassword();
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: await bcrypt.hash(oldPwd, 4),
          fullName: 'Password Changer',
          role: 'parent',
          schoolId: ctxA.school.id,
        },
      });
      tracker.userIds.add(user.id);

      const token = await loginAs(app, email, oldPwd);

      const wrongCurrent = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'WrongCurrentPassword!', newPassword: newPwd });
      assert.equal(wrongCurrent.status, 400);

      const ok = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: oldPwd, newPassword: newPwd });
      assert.equal(ok.status, 200);

      const oldLogin = await request(app).post('/api/v1/auth/login').send({ email, password: oldPwd });
      assert.equal(oldLogin.status, 401);

      const newLogin = await request(app).post('/api/v1/auth/login').send({ email, password: newPwd });
      assert.equal(newLogin.status, 200);

      const audit = await prisma.auditLog.findFirst({
        where: { userId: user.id, action: 'AUTH_PASSWORD_CHANGED' },
      });
      assert.ok(audit);
    });
  });

  describe('B. Role-based access control (4 active roles)', () => {
    const matrix = [
      {
        name: 'GET /api/v1/schools (Admin only)',
        method: 'get',
        path: '/api/v1/schools',
        allowed: ['super_admin'],
        forbidden: ['teacher', 'student', 'parent'],
      },
      {
        name: 'GET /api/v1/users (Admin only)',
        method: 'get',
        path: '/api/v1/users',
        allowed: ['super_admin'],
        forbidden: ['teacher', 'student', 'parent'],
      },
      {
        name: 'GET /api/v1/audit-logs (Admin only)',
        method: 'get',
        path: '/api/v1/audit-logs',
        allowed: ['super_admin'],
        forbidden: ['teacher', 'student', 'parent'],
      },
      {
        name: 'GET /api/v1/analytics/platform-overview (Admin only)',
        method: 'get',
        path: '/api/v1/analytics/platform-overview',
        allowed: ['super_admin'],
        forbidden: ['teacher', 'student', 'parent'],
      },
      {
        name: 'GET /api/v1/analytics/school-overview (Admin only)',
        method: 'get',
        path: '/api/v1/analytics/school-overview',
        allowed: ['super_admin'],
        forbidden: ['teacher', 'student', 'parent'],
      },
      {
        name: 'GET /api/v1/users/my-children (Parent only)',
        method: 'get',
        path: '/api/v1/users/my-children',
        allowed: ['parent'],
        forbidden: ['super_admin', 'teacher', 'student'],
      },
      {
        name: 'GET /api/v1/billing/subscriptions (Admin only)',
        method: 'get',
        path: '/api/v1/billing/subscriptions',
        allowed: ['super_admin'],
        forbidden: ['teacher', 'student', 'parent'],
      },
      {
        name: 'GET /api/v1/attendance/teachers (Admin & Faculty)',
        method: 'get',
        path: '/api/v1/attendance/teachers',
        allowed: ['super_admin', 'teacher'],
        forbidden: ['student', 'parent'],
      },
    ];

    for (const tc of matrix) {
      it(`enforces RBAC on ${tc.name}`, async () => {
        for (const role of tc.allowed) {
          const url =
            role === 'super_admin' && tc.path.includes('school-overview')
              ? `${tc.path}?schoolId=${ctxA.school.id}`
              : role === 'super_admin' && tc.path === '/api/v1/attendance/teachers'
                ? `${tc.path}?schoolId=${ctxA.school.id}`
                : tc.path;
          const res = await request(app)[tc.method](url).set('Authorization', `Bearer ${tokensA[role]}`);
          assert.equal(res.status, 200, `${role} should be allowed on ${tc.path}`);
        }
        for (const role of tc.forbidden) {
          const res = await request(app)[tc.method](tc.path).set('Authorization', `Bearer ${tokensA[role]}`);
          assert.equal(res.status, 403, `${role} should be forbidden on ${tc.path}`);
        }
      });
    }

    it('enforces RBAC on mutating endpoints across roles', async () => {
      for (const role of ['teacher', 'student', 'parent']) {
        const res = await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${tokensA[role]}`)
          .send({ name: `Forbidden Board ${ctxA.runId}`, code: `FB_${role.slice(0, 4).toUpperCase()}` });
        assert.equal(res.status, 403);
      }

      for (const role of ['student', 'parent']) {
        const res = await request(app)
          .post('/api/v1/assessments')
          .set('Authorization', `Bearer ${tokensA[role]}`)
          .send({
            subjectId: ctxA.subject.id,
            title: 'Unauthorized Quiz',
            type: 'chapter_quiz',
            durationMinutes: 15,
            totalMarks: 10,
          });
        assert.equal(res.status, 403);
      }

      for (const role of ['super_admin', 'teacher', 'parent']) {
        const res = await request(app)
          .post('/api/v1/attempts')
          .set('Authorization', `Bearer ${tokensA[role]}`)
          .send({ assessmentId: ctxA.subject.id });
        assert.equal(res.status, 403);
      }

      for (const role of ['teacher', 'student', 'parent']) {
        const res = await request(app)
          .post('/api/v1/scheduling/timetable')
          .set('Authorization', `Bearer ${tokensA[role]}`)
          .send({
            sectionId: ctxA.sectionA.id,
            subjectId: ctxA.subject.id,
            teacherId: ctxA.profiles.teacher.id,
            dayOfWeek: 1,
            startTime: '09:00',
            endTime: '09:45',
          });
        assert.equal(res.status, 403);
      }
    });
  });

  describe('C. Multi-school isolation', () => {
    it('allows Admin platform-wide school access while isolating school-scoped Faculty/Student/Parent roles', async () => {
      const superListA = await request(app)
        .get(`/api/v1/users?schoolId=${ctxA.school.id}&limit=100`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(superListA.status, 200);
      assert.ok(superListA.body.data.items.length > 0);
      assert.ok(superListA.body.data.items.every((u) => u.schoolId === ctxA.school.id));

      const superGetB = await request(app)
        .get(`/api/v1/users/${ctxB.users.student.id}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(superGetB.status, 200);
      assert.equal(superGetB.body.data.schoolId, ctxB.school.id);

      // School A teacher cannot access School B student attendance summary (404 prevents tenant enumeration)
      const teacherCrossAtt = await request(app)
        .get(`/api/v1/attendance/students/summary?studentId=${ctxB.profiles.student.id}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(teacherCrossAtt.status, 404);

      // School A teacher cannot spoof schoolId query param to read School B classrooms
      const spoofClassroomsTeacher = await request(app)
        .get(`/api/v1/academics/classrooms?schoolId=${ctxB.school.id}`)
        .set('Authorization', `Bearer ${tokensA.teacher}`);
      assert.equal(spoofClassroomsTeacher.status, 200);
      assert.ok(spoofClassroomsTeacher.body.data.every((c) => c.schoolId === ctxA.school.id));
    });

    it('prevents cross-school parent-student linking and parent snooping on unlinked or foreign students', async () => {
      const crossLink = await request(app)
        .post('/api/v1/users/parent-links')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          parentId: ctxA.users.parent.id,
          studentId: ctxB.profiles.student.id,
          relationship: 'guardian',
        });
      assert.equal(crossLink.status, 400);

      // School A parent accessing School B student attendance summary
      const foreignAtt = await request(app)
        .get(`/api/v1/attendance/students/summary?studentId=${ctxB.profiles.student.id}`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(foreignAtt.status, 403);

      // School A parent accessing unlinked student2 inside same school
      const unlinkedAtt = await request(app)
        .get(`/api/v1/attendance/students/summary?studentId=${ctxA.profiles.student2.id}`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(unlinkedAtt.status, 403);

      // School A parent accessing linked child succeeds
      const linkedAtt = await request(app)
        .get(`/api/v1/attendance/students/summary?studentId=${ctxA.profiles.student.id}`)
        .set('Authorization', `Bearer ${tokensA.parent}`);
      assert.equal(linkedAtt.status, 200);
    });

    it('prevents cross-school academic resource access while allowing super_admin scoped queries', async () => {
      const spoofClassrooms = await request(app)
        .get(`/api/v1/academics/classrooms?schoolId=${ctxB.school.id}`)
        .set('Authorization', `Bearer ${tokensA.student}`);
      assert.equal(spoofClassrooms.status, 200);
      assert.ok(spoofClassrooms.body.data.every((c) => c.schoolId === ctxA.school.id));

      const crossSection = await request(app)
        .post('/api/v1/academics/sections')
        .set('Authorization', `Bearer ${tokensA.teacher}`)
        .send({ classRoomId: ctxB.classRoom.id, name: 'Z' });
      assert.equal(crossSection.status, 403);

      const superGetB = await request(app)
        .get(`/api/v1/schools/${ctxB.school.id}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(superGetB.status, 200);
      assert.equal(superGetB.body.data.id, ctxB.school.id);

      const superClassroomsB = await request(app)
        .get(`/api/v1/academics/classrooms?schoolId=${ctxB.school.id}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      assert.equal(superClassroomsB.status, 200);
      assert.ok(superClassroomsB.body.data.some((c) => c.id === ctxB.classRoom.id));
    });
  });
});
