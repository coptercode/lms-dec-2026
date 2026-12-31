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
const { computeHotp, getCurrentStep } = require('../src/utils/totp');

const prisma = require('../src/config/prisma');
const app = require('../src/app');

describe('Phase 5B Integration: Governance, Consent, Privacy, Enrolment, Progression Policy, Overrides & MFA', () => {
  const tracker = createTracker();
  let ctxA;
  let ctxB;
  let tokensA;
  let tokensB;
  let pendingParentUser;
  let pendingParentToken;

  before(async () => {
    const activeDb = await assertTestDatabase(prisma);
    assert.equal(activeDb, 'lms_test');

    ctxA = await seedSchoolContext(prisma, tracker, 'ph5ba');
    ctxB = await seedSchoolContext(prisma, tracker, 'ph5bb');

    tokensA = {
      admin: await loginAs(app, ctxA.users.superAdmin.email, ctxA.password),
      teacher: await loginAs(app, ctxA.users.teacher.email, ctxA.password),
      student: await loginAs(app, ctxA.users.student.email, ctxA.password),
      parent: await loginAs(app, ctxA.users.parent.email, ctxA.password),
    };
    tokensB = {
      teacher: await loginAs(app, ctxB.users.teacher.email, ctxB.password),
    };

    const pEmail = `ph5ba_parent2_${Date.now()}@lms-test.local`;
    pendingParentUser = await prisma.user.create({
      data: {
        schoolId: ctxA.school.id,
        email: pEmail,
        passwordHash: await bcrypt.hash(ctxA.password, 4),
        role: 'parent',
        fullName: 'Pending Guardian 5B',
      },
    });
    tracker.userIds.add(pendingParentUser.id);
    pendingParentToken = await loginAs(app, pEmail, ctxA.password);
  });

  after(async () => {
    try {
      await cleanupTracked(prisma, tracker);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. enforces GuardianLink approval lifecycle, ConsentRecord grant/revoke & X-Request-Id header', async () => {
    // Create pending guardian link
    const linkRes = await request(app)
      .post('/api/v1/users/parent-links')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        parentId: pendingParentUser.id,
        studentId: ctxA.profiles.student.id,
        relationship: 'guardian',
        status: 'pending',
      });
    assert.equal(linkRes.status, 201);
    assert.ok(linkRes.headers['x-request-id']);
    const linkId = linkRes.body.data.id;
    assert.equal(linkRes.body.data.status, 'pending');

    // Pending guardian cannot see child in my-children or record consent
    const myKidsPending = await request(app)
      .get('/api/v1/users/my-children')
      .set('Authorization', `Bearer ${pendingParentToken}`);
    assert.equal(myKidsPending.status, 200);
    assert.equal(myKidsPending.body.data.length, 0);

    const consentPending = await request(app)
      .post('/api/v1/privacy/consents')
      .set('Authorization', `Bearer ${pendingParentToken}`)
      .send({
        guardianLinkId: linkId,
        purpose: 'live_class_recording',
        policyVersion: 'v1.0',
        granted: true,
        method: 'verified_email',
      });
    assert.equal(consentPending.status, 400);

    // Admin approves link
    const approveLink = await request(app)
      .patch(`/api/v1/users/parent-links/${linkId}/status`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, status: 'approved' });
    assert.equal(approveLink.status, 200);
    assert.equal(approveLink.body.data.status, 'approved');

    // Approved guardian records & revokes consent
    const grantRes = await request(app)
      .post('/api/v1/privacy/consents')
      .set('Authorization', `Bearer ${pendingParentToken}`)
      .send({
        guardianLinkId: linkId,
        purpose: 'live_class_recording',
        policyVersion: 'v1.0',
        granted: true,
        method: 'verified_email',
      });
    assert.equal(grantRes.status, 201);
    const consentId = grantRes.body.data.id;

    const revokeConsent = await request(app)
      .post(`/api/v1/privacy/consents/${consentId}/revoke`)
      .set('Authorization', `Bearer ${pendingParentToken}`);
    assert.equal(revokeConsent.status, 200);
    assert.equal(revokeConsent.body.data.granted, false);
    assert.ok(revokeConsent.body.data.revokedAt);

    // Revoking guardian link blocks child access immediately
    const revokeLink = await request(app)
      .patch(`/api/v1/users/parent-links/${linkId}/status`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, status: 'revoked' });
    assert.equal(revokeLink.status, 200);

    const myKidsRevoked = await request(app)
      .get('/api/v1/users/my-children')
      .set('Authorization', `Bearer ${pendingParentToken}`);
    assert.equal(myKidsRevoked.body.data.length, 0);
  });

  it('2. completes DataRequest workflow (pending -> approved -> completed) with isolation', async () => {
    const reqRes = await request(app)
      .post('/api/v1/privacy/data-requests')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        type: 'export',
        reason: 'Need a copy of my academic data',
      });
    assert.equal(reqRes.status, 201);
    const reqId = reqRes.body.data.id;
    assert.equal(reqRes.body.data.status, 'pending');

    // Other user cannot view
    const snoop = await request(app)
      .get(`/api/v1/privacy/data-requests/${reqId}`)
      .set('Authorization', `Bearer ${pendingParentToken}`);
    assert.equal(snoop.status, 403);

    // Student cannot approve or complete
    const stuApprove = await request(app)
      .patch(`/api/v1/privacy/data-requests/${reqId}/review`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ status: 'approved' });
    assert.equal(stuApprove.status, 403);

    // Admin approves & completes
    const appRes = await request(app)
      .patch(`/api/v1/privacy/data-requests/${reqId}/review`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ status: 'approved', reviewNote: 'Verified identity' });
    assert.equal(appRes.status, 200);

    const compRes = await request(app)
      .post(`/api/v1/privacy/data-requests/${reqId}/complete`)
      .set('Authorization', `Bearer ${tokensA.admin}`);
    assert.equal(compRes.status, 200);
    assert.equal(compRes.body.data.status, 'completed');
  });

  it('3. manages StudentSubjectSelection with duplicate guard & role scoping', async () => {
    const createRes = await request(app)
      .post('/api/v1/academics/subject-selections')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        studentId: ctxA.profiles.student.id,
        academicYearId: ctxA.academicYear.id,
        subjectId: ctxA.subject.id,
      });
    assert.equal(createRes.status, 201);
    const selId = createRes.body.data.id;

    // Duplicate selection rejected
    const dupRes = await request(app)
      .post('/api/v1/academics/subject-selections')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        studentId: ctxA.profiles.student.id,
        academicYearId: ctxA.academicYear.id,
        subjectId: ctxA.subject.id,
      });
    assert.equal(dupRes.status, 409);

    // Student reads own selection
    const stuList = await request(app)
      .get('/api/v1/academics/subject-selections')
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(stuList.status, 200);
    assert.equal(stuList.body.data.items.length, 1);

    // Admin marks dropped
    const dropRes = await request(app)
      .patch(`/api/v1/academics/subject-selections/${selId}`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, status: 'dropped' });
    assert.equal(dropRes.status, 200);
    assert.equal(dropRes.body.data.status, 'dropped');
  });

  it('4. applies versioned ProgressionPolicy, writes Evaluation & Score history, supports idempotent submit, RegradeRequest & FacultyOverride', async () => {
    // Configure school policy: GTE 60%
    const pol1 = await request(app)
      .post('/api/v1/progression/policies')
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({
        schoolId: ctxA.school.id,
        thresholdPercent: 60,
        operator: 'GTE',
        attemptPolicy: 'highest',
      });
    assert.equal(pol1.status, 201);
    assert.equal(pol1.body.data.versionNumber, 1);

    // Create published chapter quiz worth 10 marks
    const asgRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        subjectId: ctxA.subject.id,
        chapterId: ctxA.chapter1.id,
        sectionId: ctxA.sectionA.id,
        title: 'Policy Test Quiz 5B',
        type: 'chapter_quiz',
        durationMinutes: 20,
        totalMarks: 10,
        passPercentage: 40,
      });
    assert.equal(asgRes.status, 201);
    const assessmentId = asgRes.body.data.id;

    const qRes = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        questionType: 'mcq',
        prompt: 'Pick A',
        options: ['A', 'B'],
        correctAnswer: 'A',
        marks: 6,
        orderIndex: 1,
      });
    const q2Res = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/questions`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        questionType: 'mcq',
        prompt: 'Pick B',
        options: ['A', 'B'],
        correctAnswer: 'B',
        marks: 4,
        orderIndex: 2,
      });
    assert.equal(qRes.status, 201);
    assert.equal(q2Res.status, 201);

    const pubRes = await request(app)
      .post(`/api/v1/assessments/${assessmentId}/publish`)
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(pubRes.status, 200);

    // Start & submit scoring 6/10 = 60% (passes under GTE 60% policy!)
    const startRes = await request(app)
      .post('/api/v1/attempts')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ assessmentId });
    assert.equal(startRes.status, 201);
    const attemptId = startRes.body.data.id;

    const idemKey = `idem-5b-${Date.now()}`;
    const sub1 = await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        submitIdempotencyKey: idemKey,
        responses: [
          { questionId: qRes.body.data.id, answer: 'A' },
          { questionId: q2Res.body.data.id, answer: 'A' },
        ],
      });
    assert.equal(sub1.status, 200);
    assert.equal(sub1.body.data.percentage, 60);

    // Replaying submit with identical idempotency key succeeds idempotently
    const subReplay = await request(app)
      .post(`/api/v1/attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({
        submitIdempotencyKey: idemKey,
        responses: [],
      });
    assert.equal(subReplay.status, 200);
    assert.equal(subReplay.body.data.id, attemptId);

    // Check Evaluation snapshot & Score history
    const evalRes = await request(app)
      .get(`/api/v1/progression/evaluations?attemptId=${attemptId}`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(evalRes.status, 200);
    assert.equal(evalRes.body.data.items.length, 1);
    assert.equal(evalRes.body.data.items[0].passed, true);
    assert.equal(evalRes.body.data.items[0].policyVersionNumber, 1);

    const scoresRes = await request(app)
      .get(`/api/v1/attempts/${attemptId}/scores`)
      .set('Authorization', `Bearer ${tokensA.student}`);
    assert.equal(scoresRes.status, 200);
    assert.equal(scoresRes.body.data.length, 1);
    assert.equal(scoresRes.body.data[0].isFinal, true);

    // Chapter 2 unlocked automatically by GTE 60% policy!
    const ch2Prog = await prisma.chapterProgression.findUnique({
      where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter2.id } },
    });
    assert.equal(ch2Prog.status, 'unlocked');

    // RegradeRequest workflow
    const rgRes = await request(app)
      .post('/api/v1/progression/regrade-requests')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ attemptId, reason: 'Please recheck question 2.' });
    assert.equal(rgRes.status, 201);

    const rgDup = await request(app)
      .post('/api/v1/progression/regrade-requests')
      .set('Authorization', `Bearer ${tokensA.student}`)
      .send({ attemptId, reason: 'Duplicate dispute request.' });
    assert.equal(rgDup.status, 409);

    const rgCross = await request(app)
      .patch(`/api/v1/progression/regrade-requests/${rgRes.body.data.id}/review`)
      .set('Authorization', `Bearer ${tokensB.teacher}`)
      .send({ status: 'approved' });
    assert.equal(rgCross.status, 404);

    const rgOk = await request(app)
      .patch(`/api/v1/progression/regrade-requests/${rgRes.body.data.id}/review`)
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ status: 'rejected', resolutionNote: 'Key verified correct' });
    assert.equal(rgOk.status, 200);

    // FacultyOverride workflow unlocks chapter3 upon Admin approval
    const foReq = await request(app)
      .post('/api/v1/progression/faculty-overrides')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({
        studentId: ctxA.profiles.student.id,
        chapterId: ctxA.chapter3.id,
        reasonCode: 'REMEDIAL_COMPLETE',
        writtenEvidence: 'Completed remedial oral assessment.',
      });
    assert.equal(foReq.status, 201);

    const foApprove = await request(app)
      .patch(`/api/v1/progression/faculty-overrides/${foReq.body.data.id}/review`)
      .set('Authorization', `Bearer ${tokensA.admin}`)
      .send({ schoolId: ctxA.school.id, status: 'approved', decisionNote: 'Approved' });
    assert.equal(foApprove.status, 200);

    const ch3Prog = await prisma.chapterProgression.findUnique({
      where: { studentId_chapterId: { studentId: ctxA.profiles.student.id, chapterId: ctxA.chapter3.id } },
    });
    assert.equal(ch3Prog.status, 'unlocked');
  });

  it('5. completes opt-in TOTP MFA lifecycle (setup -> enable -> login challenge -> replay block -> recovery code -> disable)', async () => {
    const setupRes = await request(app)
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${tokensA.teacher}`);
    assert.equal(setupRes.status, 200);
    const { secret, otpauthUri, recoveryCodes } = setupRes.body.data;
    assert.ok(otpauthUri.startsWith('otpauth://totp/'));
    assert.equal(recoveryCodes.length, 8);

    const code1 = computeHotp(secret, getCurrentStep());
    const enableRes = await request(app)
      .post('/api/v1/auth/mfa/enable')
      .set('Authorization', `Bearer ${tokensA.teacher}`)
      .send({ code: code1 });
    assert.equal(enableRes.status, 200);
    assert.equal(enableRes.body.data.mfaEnabled, true);

    // Login now issues MFA challenge instead of token
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ctxA.users.teacher.email, password: ctxA.password });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.data.mfaRequired, true);
    assert.equal(loginRes.body.data.token, undefined);
    const { challengeToken } = loginRes.body.data;

    // Replaying the same TOTP code used at enable is rejected
    const replayRes = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken, code: code1 });
    assert.equal(replayRes.status, 401);

    // Single-use recovery code succeeds and returns full token+session bundle
    const recRes = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken, code: recoveryCodes[0] });
    assert.equal(recRes.status, 200);
    assert.ok(recRes.body.data.token);
    assert.ok(recRes.body.data.refreshToken);

    // Challenge cannot be reused
    const reuseChall = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken, code: recoveryCodes[1] });
    assert.equal(reuseChall.status, 401);

    // Disable MFA cleanly
    const disableRes = await request(app)
      .post('/api/v1/auth/mfa/disable')
      .set('Authorization', `Bearer ${recRes.body.data.token}`)
      .send({ currentPassword: ctxA.password });
    assert.equal(disableRes.status, 200);
    assert.equal(disableRes.body.data.mfaEnabled, false);
  });
});
