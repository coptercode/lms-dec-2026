import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  AssessmentStatus,
  AttemptPolicy,
  AttemptStatus,
  BoardCode,
  Medium,
  QuestionType,
  RoleCode,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { computeTotpCode, encryptMfaSecret, generateTotpSecret } from '../src/shared/auth/mfa.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const env = parseEnv({
  ...process.env,
  RATE_LIMIT_MAX: '1000',
  AUTH_RATE_LIMIT_MAX: '500',
  CORS_ORIGINS: 'http://localhost:5173',
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
const scanner = new MockMalwareScanner(env.NODE_ENV);

const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
  storage,
  scanner,
});

const runId = crypto.randomUUID().slice(0, 8);
const TEST_PASS = 'Str0ng!MfaPass#2026';
const mfaKey = env.MFA_ENCRYPTION_KEY ?? env.OTP_HMAC_SECRET;

let schoolAId = '';
let schoolAName = '';
let schoolBId = '';
let adminEmail = '';
let adminUserId = '';
let adminTotpSecret = '';
let adminBToken = '';
let studentAToken = '';
let studentAUserId = '';
let syllabusId = '';
let ch1Id = '';
let ch2Id = '';
let unreleasedAssessmentId = '';
let unreleasedAttemptId = '';

describe('MFA Login Enforcement, OpenAPI Registration & Progression Metadata APIs', () => {
  beforeAll(async () => {
    const schoolA = await prisma.school.create({
      data: { code: `MFA-A-${runId}`, name: `MFA Test Academy ${runId}` },
    });
    const schoolB = await prisma.school.create({
      data: { code: `MFA-B-${runId}`, name: `MFA Other School ${runId}` },
    });
    schoolAId = schoolA.id;
    schoolAName = schoolA.name;
    schoolBId = schoolB.id;

    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.SCHOOL_ADMIN } });
    const stuRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.STUDENT } });
    adminTotpSecret = generateTotpSecret();
    adminEmail = `mfa-adm-a-${runId}@test.local`;

    const adminA = await prisma.user.create({
      data: {
        email: adminEmail,
        fullName: 'MFA Admin A',
        passwordHash: await hashPassword(TEST_PASS),
        schoolId: schoolAId,
        status: UserStatus.ACTIVE,
        mfaEnabled: true,
        mfaSecretEncrypted: encryptMfaSecret(adminTotpSecret, mfaKey),
      },
    });
    adminUserId = adminA.id;
    await prisma.userRole.create({ data: { userId: adminA.id, roleId: adminRole.id, schoolId: schoolAId } });

    const adminB = await prisma.user.create({
      data: {
        email: `mfa-adm-b-${runId}@test.local`,
        fullName: 'Admin B',
        passwordHash: await hashPassword(TEST_PASS),
        schoolId: schoolBId,
        status: UserStatus.ACTIVE,
      },
    });
    await prisma.userRole.create({ data: { userId: adminB.id, roleId: adminRole.id, schoolId: schoolBId } });
    const loginB = await request(app).post('/api/v1/auth/login').send({ email: adminB.email, password: TEST_PASS });
    adminBToken = (loginB.body as { accessToken: string }).accessToken;

    const studentA = await prisma.user.create({
      data: {
        email: `mfa-stu-a-${runId}@test.local`,
        fullName: 'Student A',
        passwordHash: await hashPassword(TEST_PASS),
        schoolId: schoolAId,
        status: UserStatus.ACTIVE,
      },
    });
    studentAUserId = studentA.id;
    await prisma.userRole.create({ data: { userId: studentA.id, roleId: stuRole.id, schoolId: schoolAId } });
    const loginStu = await request(app).post('/api/v1/auth/login').send({ email: studentA.email, password: TEST_PASS });
    studentAToken = (loginStu.body as { accessToken: string }).accessToken;

    // Seed syllabus with 2 chapters (Ch1 has 2 topics + 1 required test, Ch2 has 1 topic + 0 tests)
    const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
    const cls = await prisma.class.findFirstOrThrow({ where: { level: 10 } });
    const subject = await prisma.subject.create({
      data: { boardId: board.id, code: `MFA-MATH-${runId}`, name: 'MFA Math', subjectType: 'COMPULSORY' },
    });
    const syllabus = await prisma.syllabusVersion.create({
      data: {
        boardId: board.id,
        classId: cls.id,
        subjectId: subject.id,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-27',
        title: `MFA Syllabus ${runId}`,
        versionNumber: 1,
        status: SyllabusStatus.PUBLISHED,
        createdById: adminA.id,
        approvedById: adminB.id,
        publishedAt: new Date(),
      },
    });
    syllabusId = syllabus.id;

    const unit = await prisma.unit.create({
      data: { syllabusVersionId: syllabusId, code: 'U1', title: 'Unit 1', sequenceOrder: 1 },
    });
    const ch1 = await prisma.chapter.create({
      data: { syllabusVersionId: syllabusId, unitId: unit.id, code: 'C1', title: 'Chapter 1', sequenceOrder: 1 },
    });
    const ch2 = await prisma.chapter.create({
      data: { syllabusVersionId: syllabusId, unitId: unit.id, code: 'C2', title: 'Chapter 2', sequenceOrder: 2 },
    });
    ch1Id = ch1.id;
    ch2Id = ch2.id;

    const t1 = await prisma.topic.create({
      data: { syllabusVersionId: syllabusId, chapterId: ch1Id, topicKey: crypto.randomUUID(), code: 'T1', title: 'Topic 1', sequenceOrder: 1 },
    });
    await prisma.topic.create({
      data: { syllabusVersionId: syllabusId, chapterId: ch1Id, topicKey: crypto.randomUUID(), code: 'T2', title: 'Topic 2', sequenceOrder: 2 },
    });
    await prisma.topic.create({
      data: { syllabusVersionId: syllabusId, chapterId: ch2Id, topicKey: crypto.randomUUID(), code: 'T3', title: 'Topic 3', sequenceOrder: 1 },
    });

    const policy = await prisma.progressionPolicy.create({
      data: {
        schoolId: schoolAId,
        versionNumber: 1,
        thresholdPercent: 70,
        attemptPolicy: AttemptPolicy.LATEST,
        isActive: true,
        createdById: adminA.id,
      },
    });

    const assessment = await prisma.assessment.create({
      data: {
        schoolId: schoolAId,
        boardId: board.id,
        syllabusVersionId: syllabusId,
        chapterId: ch1Id,
        subjectId: subject.id,
        topicKey: t1.topicKey,
        title: `Unreleased Gate ${runId}`,
        isRequiredForProgression: true,
        resultsReleased: false,
        status: AssessmentStatus.PUBLISHED,
        createdById: adminA.id,
      },
    });
    unreleasedAssessmentId = assessment.id;

    const q = await prisma.question.create({
      data: { schoolId: schoolAId, boardId: board.id, subjectId: subject.id, topicKey: t1.topicKey, createdById: adminA.id },
    });
    const qv = await prisma.questionVersion.create({
      data: {
        questionId: q.id,
        versionNumber: 1,
        questionType: QuestionType.MCQ_SINGLE,
        prompt: '1 + 1 = ?',
        optionsJson: ['1', '2'],
        correctAnswerJson: '2',
        maxMarks: 10,
      },
    });
    await prisma.assessmentItem.create({
      data: { assessmentId: assessment.id, questionVersionId: qv.id, sequenceOrder: 1, marks: 10 },
    });

    const att = await prisma.attempt.create({
      data: {
        schoolId: schoolAId,
        assessmentId: assessment.id,
        studentUserId: studentAUserId,
        attemptNumber: 1,
        status: AttemptStatus.FINALIZED,
        policyId: policy.id,
        policyVersionNumber: 1,
        thresholdPercent: 70,
        attemptPolicy: AttemptPolicy.LATEST,
        expiresAt: new Date(Date.now() + 60_000),
        finalizedAt: new Date(),
      },
    });
    unreleasedAttemptId = att.id;
    await prisma.score.create({
      data: {
        attemptId: att.id,
        versionNumber: 1,
        earnedMarks: 8,
        maxMarks: 10,
        isFinal: true,
        createdById: adminA.id,
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('registers /api/v1/auth/mfa/verify in OpenAPI docs', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    const paths = (res.body as { paths: Record<string, unknown> }).paths;
    expect(paths['/api/v1/auth/mfa/verify']).toBeDefined();
    expect(paths['/api/v1/auth/mfa/enroll']).toBeDefined();
  });

  it('MFA-enabled admin cannot get tokens or cookies with only email and password (Bearer mode)', async () => {
    const sessionsBefore = await prisma.session.count({ where: { userId: adminUserId } });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: TEST_PASS });

    const loginBody = res.body as {
      mfaRequired?: boolean;
      challengeToken?: string;
      accessToken?: string;
      refreshToken?: string;
    };
    expect(res.status).toBe(200);
    expect(loginBody.mfaRequired).toBe(true);
    expect(typeof loginBody.challengeToken).toBe('string');
    expect(loginBody.accessToken).toBeUndefined();
    expect(loginBody.refreshToken).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();

    const sessionsAfter = await prisma.session.count({ where: { userId: adminUserId } });
    expect(sessionsAfter).toBe(sessionsBefore);

    const challengeToken = loginBody.challengeToken ?? '';
    // Using challengeToken as a Bearer token must fail
    const meRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${challengeToken}`);
    expect(meRes.status).toBe(401);

    // Completing MFA with valid TOTP code issues real Bearer tokens, and replay is rejected
    const step = Math.floor(Date.now() / 30_000);
    const code = computeTotpCode(adminTotpSecret, step);
    const verifyRes = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken, code });
    const verifyBody = verifyRes.body as {
      verified?: boolean;
      accessToken?: string;
      refreshToken?: string;
    };
    expect(verifyRes.status).toBe(200);
    expect(verifyBody.verified).toBe(true);
    expect(typeof verifyBody.accessToken).toBe('string');
    expect(typeof verifyBody.refreshToken).toBe('string');

    const replayRes = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken, code });
    expect(replayRes.status).toBe(401);
  });

  it('MFA-enabled admin cannot get cookies with only email and password (Cookie mode); verify sets HttpOnly cookies with no body tokens and /me returns schoolName', async () => {
    const sessionsBefore = await prisma.session.count({ where: { userId: adminUserId } });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Auth-Mode', 'cookie')
      .set('Origin', 'http://localhost:5173')
      .send({ email: adminEmail, password: TEST_PASS });

    const loginBody = loginRes.body as {
      mfaRequired?: boolean;
      challengeToken?: string;
      accessToken?: string;
      refreshToken?: string;
    };
    expect(loginRes.status).toBe(200);
    expect(loginBody.mfaRequired).toBe(true);
    expect(loginBody.accessToken).toBeUndefined();
    expect(loginBody.refreshToken).toBeUndefined();
    expect(loginRes.headers['set-cookie']).toBeUndefined();

    const sessionsAfterLogin = await prisma.session.count({ where: { userId: adminUserId } });
    expect(sessionsAfterLogin).toBe(sessionsBefore);

    const nextStep = Math.floor(Date.now() / 30_000) + 1;
    const code = computeTotpCode(adminTotpSecret, nextStep);
    const verifyRes = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .set('X-Auth-Mode', 'cookie')
      .set('Origin', 'http://localhost:5173')
      .send({ challengeToken: loginBody.challengeToken, code });

    const verifyBody = verifyRes.body as {
      verified?: boolean;
      accessToken?: string;
      refreshToken?: string;
      csrfToken?: string;
    };
    expect(verifyRes.status).toBe(200);
    expect(verifyBody.verified).toBe(true);
    expect(verifyBody.accessToken).toBeUndefined();
    expect(verifyBody.refreshToken).toBeUndefined();
    expect(typeof verifyBody.csrfToken).toBe('string');
    const cookies = verifyRes.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('lms_access=') && c.includes('HttpOnly'))).toBe(true);

    const meRes = await request(app).get('/api/v1/users/me').set('Cookie', cookies);
    const meBody = meRes.body as { schoolName?: string | null };
    expect(meRes.status).toBe(200);
    expect(meBody.schoolName).toBe(schoolAName);
  });

  it('progression endpoint returns real topicCount, requiredTestCount, never exposes unreleased scorePercent, and blocks cross-school reads', async () => {
    interface ChapterRow {
      chapterId: string;
      topicCount: number;
      requiredTestCount: number;
      scorePercent: string | null;
    }

    // Unreleased assessment -> scorePercent MUST be null
    const beforeRelease = await request(app)
      .get(`/api/v1/assessment/progression/chapters?syllabusVersionId=${syllabusId}`)
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(beforeRelease.status).toBe(200);
    const beforeChapters = (beforeRelease.body as { chapters: ChapterRow[] }).chapters;
    const ch1Before = beforeChapters.find((c) => c.chapterId === ch1Id);
    const ch2Before = beforeChapters.find((c) => c.chapterId === ch2Id);
    expect(ch1Before?.topicCount).toBe(2);
    expect(ch1Before?.requiredTestCount).toBe(1);
    expect(ch1Before?.scorePercent).toBeNull();
    expect(ch2Before?.topicCount).toBe(1);
    expect(ch2Before?.requiredTestCount).toBe(0);

    // Cross-school admin cannot read School A student's progression
    const crossSchool = await request(app)
      .get(`/api/v1/assessment/progression/chapters?syllabusVersionId=${syllabusId}&studentUserId=${studentAUserId}`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect([403, 404]).toContain(crossSchool.status);

    // Release results -> scorePercent is now returned accurately
    await prisma.assessment.update({
      where: { id: unreleasedAssessmentId },
      data: { resultsReleased: true },
    });
    const afterRelease = await request(app)
      .get(`/api/v1/assessment/progression/chapters?syllabusVersionId=${syllabusId}`)
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(afterRelease.status).toBe(200);
    const afterChapters = (afterRelease.body as { chapters: ChapterRow[] }).chapters;
    const ch1After = afterChapters.find((c) => c.chapterId === ch1Id);
    expect(Number(ch1After?.scorePercent)).toBe(80);
    expect(unreleasedAttemptId.length).toBeGreaterThan(0);
  });
});
