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
  RoleCode,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const env = parseEnv({ ...process.env, RATE_LIMIT_MAX: '1000', AUTH_RATE_LIMIT_MAX: '500' });
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
const scanner = new MockMalwareScanner(env.NODE_ENV);

const app = createApp({ env, checkReady: () => checkDatabaseReady(prisma), prisma, messageSender, storage, scanner });

const runId = crypto.randomUUID().slice(0, 8);
const PASS = 'Str0ng!AsmtSum#2026';

let studentAToken = '';
let studentBToken = '';
let collegeBStudentToken = '';
let pubAsmtId = '';
let unreleasedAsmtId = '';
let subjectiveAsmtId = '';
let inProgressAsmtId = '';
let freshAsmtId = '';

interface SummaryAttempt {
  attemptNumber: number;
  status: string;
  score: { earnedMarks: string; maxMarks: string; percentage: string } | null;
  resultPublished: boolean;
}
interface SummaryRow {
  assessmentId: string;
  title: string;
  attemptsUsed: number;
  latestAttemptNumber: number | null;
  status: string;
  latestPublishedScore: { earnedMarks: string; maxMarks: string; percentage: string } | null;
  attempts: SummaryAttempt[];
}

describe('Grouped Student Assessments Summary, Status System & Attempt History (10 Scenarios)', () => {
  beforeAll(async () => {
    const schoolA = await prisma.school.create({ data: { code: `SUM-A-${runId}`, name: `Summary School A ${runId}` } });
    const schoolB = await prisma.school.create({ data: { code: `SUM-B-${runId}`, name: `Summary School B ${runId}` } });
    const stuRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.STUDENT } });
    const admRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.SCHOOL_ADMIN } });

    const makeUser = async (email: string, roleId: string, schoolId: string) => {
      const u = await prisma.user.create({
        data: { email, fullName: email, passwordHash: await hashPassword(PASS), schoolId, status: UserStatus.ACTIVE },
      });
      await prisma.userRole.create({ data: { userId: u.id, roleId, schoolId } });
      return u;
    };

    const admA = await makeUser(`sum-adm-${runId}@t.local`, admRole.id, schoolA.id);
    const sA = await makeUser(`sum-sa-${runId}@t.local`, stuRole.id, schoolA.id);
    const sB = await makeUser(`sum-sb-${runId}@t.local`, stuRole.id, schoolA.id);
    const sColB = await makeUser(`sum-colb-${runId}@t.local`, stuRole.id, schoolB.id);

    const login = async (email: string) => {
      const r = await request(app).post('/api/v1/auth/login').send({ email, password: PASS });
      return (r.body as { accessToken: string }).accessToken;
    };
    studentAToken = await login(sA.email);
    studentBToken = await login(sB.email);
    collegeBStudentToken = await login(sColB.email);

    const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
    const cls = await prisma.class.findFirstOrThrow({ where: { level: 10 } });
    const subj = await prisma.subject.create({
      data: { boardId: board.id, code: `SUM-${runId}`, name: 'Sum Math', subjectType: 'COMPULSORY' },
    });
    const syl = await prisma.syllabusVersion.create({
      data: {
        boardId: board.id,
        classId: cls.id,
        subjectId: subj.id,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-27',
        title: `Sum Syl ${runId}`,
        versionNumber: 1,
        status: SyllabusStatus.PUBLISHED,
        createdById: admA.id,
        approvedById: sA.id,
        publishedAt: new Date(),
      },
    });
    const unit = await prisma.unit.create({ data: { syllabusVersionId: syl.id, code: 'U1', title: 'Unit 1', sequenceOrder: 1 } });
    const ch = await prisma.chapter.create({ data: { syllabusVersionId: syl.id, unitId: unit.id, code: 'C1', title: 'Chapter 1', sequenceOrder: 1 } });
    const topic = await prisma.topic.create({
      data: { syllabusVersionId: syl.id, chapterId: ch.id, topicKey: crypto.randomUUID(), code: 'T1', title: 'Topic 1', sequenceOrder: 1 },
    });
    const policy = await prisma.progressionPolicy.create({
      data: { schoolId: schoolA.id, versionNumber: 1, thresholdPercent: 70, attemptPolicy: AttemptPolicy.LATEST, isActive: true, createdById: admA.id },
    });

    const makeAsmt = (title: string, resultsReleased: boolean) =>
      prisma.assessment.create({
        data: {
          schoolId: schoolA.id,
          boardId: board.id,
          syllabusVersionId: syl.id,
          chapterId: ch.id,
          subjectId: subj.id,
          topicKey: topic.topicKey,
          title,
          resultsReleased,
          status: AssessmentStatus.PUBLISHED,
          createdById: admA.id,
        },
      });

    const pubAsmt = await makeAsmt(`Published Gate ${runId}`, true);
    pubAsmtId = pubAsmt.id;
    const unrAsmt = await makeAsmt(`Unreleased Gate ${runId}`, false);
    unreleasedAsmtId = unrAsmt.id;
    const subjAsmt = await makeAsmt(`Subjective Quiz ${runId}`, true);
    subjectiveAsmtId = subjAsmt.id;
    const ipAsmt = await makeAsmt(`InProgress Quiz ${runId}`, true);
    inProgressAsmtId = ipAsmt.id;
    const freshAsmt = await makeAsmt(`Fresh Quiz ${runId}`, true);
    freshAsmtId = freshAsmt.id;
    await makeAsmt(`[SAMPLE] Hidden Prod Demo ${runId}`, true);

    // 2 attempts on pubAsmt (Attempt #1 = 7/10, Attempt #2 = 8/10)
    for (const [num, marks] of [[1, 7], [2, 8]] as const) {
      const att = await prisma.attempt.create({
        data: {
          schoolId: schoolA.id,
          assessmentId: pubAsmtId,
          studentUserId: sA.id,
          attemptNumber: num,
          status: AttemptStatus.FINALIZED,
          policyId: policy.id,
          policyVersionNumber: 1,
          thresholdPercent: 70,
          attemptPolicy: AttemptPolicy.LATEST,
          expiresAt: new Date(Date.now() + 60_000),
          submittedAt: new Date(),
          finalizedAt: new Date(),
        },
      });
      await prisma.score.create({
        data: { attemptId: att.id, versionNumber: 1, earnedMarks: marks, maxMarks: 10, isFinal: true, hasUngradedSubjective: false },
      });
    }

    // Finalized but unreleased attempt
    const unrAtt = await prisma.attempt.create({
      data: {
        schoolId: schoolA.id,
        assessmentId: unreleasedAsmtId,
        studentUserId: sA.id,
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
    await prisma.score.create({
      data: { attemptId: unrAtt.id, versionNumber: 1, earnedMarks: 9, maxMarks: 10, isFinal: true, hasUngradedSubjective: false },
    });

    // Submitted subjective attempt awaiting grading
    const subjAtt = await prisma.attempt.create({
      data: {
        schoolId: schoolA.id,
        assessmentId: subjectiveAsmtId,
        studentUserId: sA.id,
        attemptNumber: 1,
        status: AttemptStatus.SUBMITTED,
        policyId: policy.id,
        policyVersionNumber: 1,
        thresholdPercent: 70,
        attemptPolicy: AttemptPolicy.LATEST,
        expiresAt: new Date(Date.now() + 60_000),
        submittedAt: new Date(),
      },
    });
    await prisma.score.create({
      data: { attemptId: subjAtt.id, versionNumber: 1, earnedMarks: 0, maxMarks: 10, isFinal: false, hasUngradedSubjective: true },
    });

    // In-progress attempt
    await prisma.attempt.create({
      data: {
        schoolId: schoolA.id,
        assessmentId: inProgressAsmtId,
        studentUserId: sA.id,
        attemptNumber: 1,
        status: AttemptStatus.IN_PROGRESS,
        policyId: policy.id,
        policyVersionNumber: 1,
        thresholdPercent: 70,
        attemptPolicy: AttemptPolicy.LATEST,
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('groups assessments cleanly (1 row per assessment) with accurate statuses, history preservation, and isolation', async () => {
    const res = await request(app)
      .get('/api/v1/assessment/student/summary?limit=50')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(res.status).toBe(200);
    const rows = (res.body as { items: SummaryRow[] }).items;

    // 1. Fresh assessment appears once as NOT_STARTED
    const fresh = rows.find((r) => r.assessmentId === freshAsmtId);
    expect(fresh?.status).toBe('NOT_STARTED');
    expect(fresh?.attemptsUsed).toBe(0);

    // 2, 3, 7, 8. Published assessment with 2 attempts appears ONCE; both attempts preserved in history
    const pubMatches = rows.filter((r) => r.assessmentId === pubAsmtId);
    expect(pubMatches).toHaveLength(1);
    const pub = pubMatches[0];
    expect(pub).toBeDefined();
    if (!pub) return;
    expect(pub.attemptsUsed).toBe(2);
    expect(pub.latestAttemptNumber).toBe(2);
    expect(pub.status).toBe('RESULT_PUBLISHED');
    expect(pub.latestPublishedScore?.earnedMarks).toBe('8');
    expect(pub.attempts).toHaveLength(2);
    expect(pub.attempts.find((a) => a.attemptNumber === 1)?.score?.earnedMarks).toBe('7');
    expect(pub.attempts.find((a) => a.attemptNumber === 2)?.score?.earnedMarks).toBe('8');

    // 4. In-progress attempt is never finalized or scored
    const ip = rows.find((r) => r.assessmentId === inProgressAsmtId);
    expect(ip?.status).toBe('IN_PROGRESS');
    expect(ip?.latestPublishedScore).toBeNull();

    // 5. Subjective assessment stays PENDING_REVIEW until graded
    const subj = rows.find((r) => r.assessmentId === subjectiveAsmtId);
    expect(subj?.status).toBe('PENDING_REVIEW');
    expect(subj?.latestPublishedScore).toBeNull();

    // 6. Finalized but unreleased result hides score
    const unr = rows.find((r) => r.assessmentId === unreleasedAsmtId);
    expect(unr?.status).toBe('FINALIZED');
    expect(unr?.latestPublishedScore).toBeNull();

    // 9. Student B never sees Student A's attempts; College B sees zero College A assessments
    const resB = await request(app)
      .get('/api/v1/assessment/student/summary?limit=50')
      .set('Authorization', `Bearer ${studentBToken}`);
    const rowsB = (resB.body as { items: SummaryRow[] }).items;
    expect(rowsB.find((r) => r.assessmentId === pubAsmtId)?.attemptsUsed).toBe(0);

    const resColB = await request(app)
      .get('/api/v1/assessment/student/summary?limit=50')
      .set('Authorization', `Bearer ${collegeBStudentToken}`);
    expect((resColB.body as { items: SummaryRow[] }).items).toHaveLength(0);
  });
});
