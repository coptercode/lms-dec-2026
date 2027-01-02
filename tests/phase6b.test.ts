import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  AttemptPolicy,
  BoardCode,
  ExportFormat,
  ExportReportType,
  GuardianLinkStatus,
  Medium,
  PortfolioItemType,
  PortfolioVisibility,
  QuestionType,
  RoleCode,
  ScanStatus,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { AnalyticsService } from '../src/modules/analytics/analytics.service.js';
import { sanitizeSpreadsheetCell } from '../src/modules/analytics/export-formatters.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const tmpStorageDir = path.join(os.tmpdir(), `lms-p6b-${crypto.randomUUID().slice(0, 8)}`);
const env = parseEnv({
  ...process.env,
  RATE_LIMIT_MAX: '1000',
  AUTH_RATE_LIMIT_MAX: '500',
  LOCAL_STORAGE_DIR: tmpStorageDir,
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(tmpStorageDir, env.STORAGE_SIGNING_SECRET);
const scanner = new MockMalwareScanner(env.NODE_ENV);
const analyticsService = new AnalyticsService(prisma, env, storage, scanner);

const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
  storage,
  scanner,
});

const runId = crypto.randomUUID().slice(0, 8);
const TEST_PASS = 'Str0ng!Pass#2026';
const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'utf8');

let schoolAId = '';
let boardId = '';
let sectionAId = '';
let subjectId = '';
let sylId = '';
let ch1Id = '';
let t1Key = '';
let adminAToken = '';
let coordAToken = '';
let teacherAToken = '';
let teacherAId = '';
let allocId = '';
let studentA1Id = '';
let studentA1Token = '';
let parentOkToken = '';
let parentNoToken = '';

async function createActiveUser(opts: {
  email: string;
  fullName: string;
  role: RoleCode;
  schoolId: string | null;
}) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: opts.role } });
  const passwordHash = await hashPassword(TEST_PASS);
  const user = await prisma.user.create({
    data: {
      email: opts.email,
      fullName: opts.fullName,
      passwordHash,
      schoolId: opts.schoolId,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.userRole.create({
    data: { userId: user.id, roleId: role.id, schoolId: opts.schoolId },
  });
  return user;
}

async function loginAs(email: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: TEST_PASS });
  expect(res.status).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

async function reauth(token: string) {
  const res = await request(app)
    .post('/api/v1/auth/reauth')
    .set('Authorization', `Bearer ${token}`)
    .send({ password: TEST_PASS });
  expect(res.status).toBe(200);
}

beforeAll(async () => {
  const c9 = await prisma.class.upsert({
    where: { level: 9 },
    update: {},
    create: { level: 9, code: 'CLASS_9', name: 'Class 9', displayOrder: 9 },
  });
  const icse = await prisma.board.upsert({
    where: { code: BoardCode.ICSE },
    update: {},
    create: { code: BoardCode.ICSE, name: 'ICSE', jurisdiction: 'CISCE' },
  });
  boardId = icse.id;

  const school = await prisma.school.create({
    data: { code: `P6B_${runId}`, name: `P6B School ${runId}` },
  });
  schoolAId = school.id;
  const year = await prisma.academicYear.create({
    data: {
      schoolId: schoolAId,
      label: `2026-2027-P6B-${runId}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });

  const superAdmin = await createActiveUser({
    email: `p6b.s.${runId}@lms.test`,
    fullName: 'Super',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  const admin = await createActiveUser({
    email: `p6b.a.${runId}@lms.test`,
    fullName: 'Admin',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolAId,
  });
  const coord = await createActiveUser({
    email: `p6b.c.${runId}@lms.test`,
    fullName: 'Coord',
    role: RoleCode.COORDINATOR,
    schoolId: schoolAId,
  });
  const teacher = await createActiveUser({
    email: `p6b.t.${runId}@lms.test`,
    fullName: 'Teacher',
    role: RoleCode.TEACHER,
    schoolId: schoolAId,
  });
  const stu = await createActiveUser({
    email: `p6b.st.${runId}@lms.test`,
    fullName: 'Student',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  const pOk = await createActiveUser({
    email: `p6b.pok.${runId}@lms.test`,
    fullName: 'Parent OK',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });
  const pNo = await createActiveUser({
    email: `p6b.pno.${runId}@lms.test`,
    fullName: 'Parent NO',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });

  teacherAId = teacher.id;
  studentA1Id = stu.id;
  adminAToken = await loginAs(admin.email);
  coordAToken = await loginAs(coord.email);
  teacherAToken = await loginAs(teacher.email);
  studentA1Token = await loginAs(stu.email);
  parentOkToken = await loginAs(pOk.email);
  parentNoToken = await loginAs(pNo.email);

  const sub = await prisma.subject.create({
    data: { boardId, code: `P6B_SUB_${runId}`, name: '[SAMPLE] Science' },
  });
  subjectId = sub.id;

  const syl = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: c9.id,
      subjectId,
      medium: Medium.ENGLISH,
      academicYearLabel: year.label,
      title: '[SAMPLE] P6B Syl',
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  sylId = syl.id;
  const u1 = await prisma.unit.create({
    data: { syllabusVersionId: sylId, code: 'U1', title: 'U1', sequenceOrder: 1 },
  });
  const ch1 = await prisma.chapter.create({
    data: { syllabusVersionId: sylId, unitId: u1.id, code: 'C1', title: 'C1', sequenceOrder: 1 },
  });
  ch1Id = ch1.id;
  const t1 = await prisma.topic.create({
    data: { syllabusVersionId: sylId, chapterId: ch1Id, code: 'T1', title: 'T1', sequenceOrder: 1 },
  });
  t1Key = t1.topicKey;

  const sec = await prisma.section.create({
    data: {
      schoolId: schoolAId,
      academicYearId: year.id,
      boardId,
      classId: c9.id,
      medium: Medium.ENGLISH,
      code: `SEC_${runId}`,
      name: '9A',
    },
  });
  sectionAId = sec.id;
  const enr = await prisma.enrolment.create({
    data: {
      schoolId: schoolAId,
      academicYearId: year.id,
      sectionId: sectionAId,
      studentUserId: studentA1Id,
    },
  });
  await prisma.studentSubjectSelection.create({
    data: { schoolId: schoolAId, enrolmentId: enr.id, subjectId },
  });
  const alloc = await prisma.teacherAllocation.create({
    data: {
      schoolId: schoolAId,
      academicYearId: year.id,
      sectionId: sectionAId,
      subjectId,
      teacherUserId: teacherAId,
    },
  });
  allocId = alloc.id;

  const okLink = await prisma.guardianLink.create({
    data: {
      schoolId: schoolAId,
      guardianUserId: pOk.id,
      studentUserId: studentA1Id,
      relationship: 'Mother',
      status: GuardianLinkStatus.APPROVED,
      approvedAt: new Date(),
    },
  });
  await prisma.consentRecord.create({
    data: {
      schoolId: schoolAId,
      guardianLinkId: okLink.id,
      purpose: 'ACADEMIC_PROGRESS',
      policyVersion: '1.0',
      granted: true,
      grantedAt: new Date(),
    },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  await fs.rm(tmpStorageDir, { recursive: true, force: true });
});

describe('Phase 6B: Analytics, Exports, Interventions, Practicals & Portfolios', () => {
  it('formula injection sanitizer neutralizes CSV/XLSX dangerous prefixes', () => {
    expect(sanitizeSpreadsheetCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@cmd')).toBe("'@cmd");
    expect(sanitizeSpreadsheetCell('normal text')).toBe('normal text');
  });

  it('analytics follows school attempt policy (HIGHEST vs LATEST), excludes video completion from mastery, and makes no predictions', async () => {
    // Student watches video completely -> must NOT count as mastery
    await request(app)
      .put(`/api/v1/learning/progress/${t1Key}`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ videoPositionSeconds: 300, videoDurationSeconds: 300, videoCompleted: true });

    const beforeTest = await request(app)
      .get(`/api/v1/analytics/summary?syllabusVersionId=${sylId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(beforeTest.status).toBe(200);
    expect(
      (
        beforeTest.body as {
          masteryCounts: { passed: number; videoCompletionCountedAsMastery: boolean };
        }
      ).masteryCounts,
    ).toMatchObject({ passed: 0, videoCompletionCountedAsMastery: false });

    // Create test: attempt 1 passes (100), attempt 2 fails (0)
    const q = await request(app)
      .post('/api/v1/assessment/questions')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        subjectId,
        topicKey: t1Key,
        questionType: QuestionType.NUMERIC,
        prompt: 'Analytics Q',
        correctAnswer: '9',
        maxMarks: '100',
      });
    const qvId = (q.body as { version: { id: string } }).version.id;
    const assess = await request(app)
      .post('/api/v1/assessment/assessments')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        syllabusVersionId: sylId,
        chapterId: ch1Id,
        subjectId,
        topicKey: t1Key,
        title: 'Analytics Test',
        isRequiredForProgression: false,
        maxAttempts: 3,
      });
    const aId = (assess.body as { assessment: { id: string } }).assessment.id;
    const item = await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/items`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ questionVersionId: qvId, sequenceOrder: 1, marks: '100' });
    const itemId = (item.body as { item: { id: string } }).item.id;
    await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/publish`)
      .set('Authorization', `Bearer ${coordAToken}`);

    // Attempt 1: PASS (100)
    const a1 = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${aId}/attempts`)
          .set('Authorization', `Bearer ${studentA1Token}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${a1}/submit`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({
        idempotencyKey: `an1-${runId}`,
        responses: [{ assessmentItemId: itemId, answer: '9' }],
      });

    // Attempt 2: FAIL (0)
    const a2 = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${aId}/attempts`)
          .set('Authorization', `Bearer ${studentA1Token}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${a2}/submit`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({
        idempotencyKey: `an2-${runId}`,
        responses: [{ assessmentItemId: itemId, answer: '0' }],
      });

    // Under default LATEST -> belowThreshold = 1, passed = 0
    const latestSummary = await request(app)
      .get(`/api/v1/analytics/summary?syllabusVersionId=${sylId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(
      (latestSummary.body as { masteryCounts: { passed: number; belowThreshold: number } })
        .masteryCounts,
    ).toMatchObject({
      passed: 0,
      belowThreshold: 1,
    });

    // Switch school policy to HIGHEST -> passed = 1, belowThreshold = 0
    await request(app)
      .post('/api/v1/assessment/policies')
      .set('Authorization', `Bearer ${coordAToken}`)
      .send({ thresholdPercent: '70.0000', attemptPolicy: AttemptPolicy.HIGHEST });
    const highestSummary = await request(app)
      .get(`/api/v1/analytics/summary?syllabusVersionId=${sylId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(
      (highestSummary.body as { masteryCounts: { passed: number; belowThreshold: number } })
        .masteryCounts,
    ).toMatchObject({
      passed: 1,
      belowThreshold: 0,
    });

    // Parents must not see marks before results are released.
    const beforeRelease = await request(app)
      .get(`/api/v1/dashboards/parent/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentOkToken}`);

    expect(beforeRelease.status).toBe(200);
    type PublishedAssessmentResult = {
      assessmentId: string;
      title: string;
      subjectId: string;
      chapterId: string;
      attemptNumber: number;
      finalizedAt: string | null;
      earnedMarks: string;
      maxMarks: string;
      percentage: string;
      status: string;
    };

    type ParentDashboardResponse = {
      publishedAssessmentResults: PublishedAssessmentResult[];
    };

    expect((beforeRelease.body as ParentDashboardResponse).publishedAssessmentResults).toEqual([]);

    // Release results through the authorized coordinator.
    const release = await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/release-results`)
      .set('Authorization', `Bearer ${coordAToken}`);

    expect(release.status).toBe(200);

    // A consented parent can see both finalized attempts.
    const afterRelease = await request(app)
      .get(`/api/v1/dashboards/parent/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentOkToken}`);

    expect(afterRelease.status).toBe(200);

    const results = (afterRelease.body as ParentDashboardResponse).publishedAssessmentResults;
    expect(results).toHaveLength(2);

    expect(results[0]).toMatchObject({
      assessmentId: aId,
      title: 'Analytics Test',
      attemptNumber: 2,
      percentage: '0.00',
      status: 'RESULT_PUBLISHED',
    });

    expect(results[1]).toMatchObject({
      assessmentId: aId,
      title: 'Analytics Test',
      attemptNumber: 1,
      percentage: '100.00',
      status: 'RESULT_PUBLISHED',
    });

    expect(Number(results[0]?.earnedMarks)).toBe(0);
    expect(Number(results[1]?.earnedMarks)).toBe(100);
    expect(Number(results[1]?.maxMarks)).toBe(100);

    // Only explicitly permitted result fields may be returned.
    for (const result of results) {
      expect(Object.keys(result).sort()).toEqual(
        [
          'assessmentId',
          'attemptNumber',
          'chapterId',
          'earnedMarks',
          'finalizedAt',
          'maxMarks',
          'percentage',
          'status',
          'subjectId',
          'title',
        ].sort(),
      );
    }

    // Releasing marks must not bypass guardian consent.
    const denied = await request(app)
      .get(`/api/v1/dashboards/parent/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentNoToken}`);

    expect(denied.status).toBe(403);
  });

  it('parent and teacher dashboards enforce consent and allocation scope', async () => {
    const okDash = await request(app)
      .get(`/api/v1/dashboards/parent/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentOkToken}`);
    expect(okDash.status).toBe(200);

    const noDash = await request(app)
      .get(`/api/v1/dashboards/parent/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentNoToken}`);
    expect(noDash.status).toBe(403);

    const teachDash = await request(app)
      .get('/api/v1/dashboards/teacher')
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(teachDash.status).toBe(200);
    expect((teachDash.body as { enrolledStudentsCount: number }).enrolledStudentsCount).toBe(1);
  });

  it('exports: require step-up reauth, support CSV/XLSX/PDF, neutralize formulas, recheck permission on download, delete expired files', async () => {
    // Seed an intervention with a formula payload
    await request(app)
      .post('/api/v1/interventions')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        studentUserId: studentA1Id,
        sectionId: sectionAId,
        subjectId,
        ownerUserId: teacherAId,
        reason: '=cmd|"/C calc"!A0',
        evidence: 'Missed 2 labs',
        internalNotes: 'Confidential staff note',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });

    // Without reauth -> 403
    const noReauth = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ reportType: ExportReportType.INTERVENTIONS, format: ExportFormat.CSV });
    expect(noReauth.status).toBe(403);

    await reauth(adminAToken);

    // CSV export neutralizes formula
    const csvRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        reportType: ExportReportType.INTERVENTIONS,
        format: ExportFormat.CSV,
        expiresInMinutes: 5,
      });
    expect(csvRes.status).toBe(201);
    const csvExpId = (csvRes.body as { exportRequest: { id: string } }).exportRequest.id;

    // Another unauthorized user cannot download admin's export
    const wrongDl = await request(app)
      .get(`/api/v1/exports/${csvExpId}/download-url`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(wrongDl.status).toBe(403);

    const dlUrlRes = await request(app)
      .get(`/api/v1/exports/${csvExpId}/download-url`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(dlUrlRes.status).toBe(200);
    const dl = await request(app).get((dlUrlRes.body as { downloadUrl: string }).downloadUrl);
    expect(dl.status).toBe(200);
    expect(dl.text).toContain("'=cmd|");

    // XLSX & PDF exports succeed
    const xlsxRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ reportType: ExportReportType.ATTENDANCE, format: ExportFormat.XLSX });
    expect(xlsxRes.status).toBe(201);
    const pdfRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ reportType: ExportReportType.PROGRESSION, format: ExportFormat.PDF });
    expect(pdfRes.status).toBe(201);

    // Expired export cleanup deletes file and blocks download
    await prisma.exportRequest.update({
      where: { id: csvExpId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const cleaned = await analyticsService.deleteExpiredExports(new Date());
    expect(cleaned).toBeGreaterThanOrEqual(1);
    const expiredRow = await prisma.exportRequest.findUniqueOrThrow({ where: { id: csvExpId } });
    expect(expiredRow.status).toBe('EXPIRED');
    const afterCleanup = await request(app)
      .get(`/api/v1/exports/${csvExpId}/download-url`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(afterCleanup.status).toBe(409);

    expect(
      await prisma.auditEvent.count({
        where: { schoolId: schoolAId, action: { in: ['EXPORT_CREATED', 'EXPORT_DOWNLOADED'] } },
      }),
    ).toBeGreaterThanOrEqual(4);
  });

  it('practicals & portfolios: full lab fields, viva, verification, milestones, feedback, upload scanning, visibility rules', async () => {
    const lab = await request(app)
      .post('/api/v1/practicals')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        sectionId: sectionAId,
        subjectId,
        studentUserId: studentA1Id,
        title: 'Pendulum Lab',
        experimentDate: '2026-06-15',
        objective: 'Measure time period',
        apparatus: 'Bob, string, stopwatch',
        procedure: 'Swing 20 oscillations',
        observations: 'T = 2.0s',
        result: 'Verified g ~ 9.8',
        maxMarks: '20',
      });
    expect(lab.status).toBe(201);
    const labId = (lab.body as { practical: { id: string } }).practical.id;

    const graded = await request(app)
      .post(`/api/v1/practicals/${labId}/grade`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ earnedMarks: '18', vivaMarks: '5', vivaNotes: 'Clear answers', verify: true });
    expect(graded.status).toBe(200);
    expect(
      (graded.body as { practical: { status: string; verifiedById: string } }).practical.status,
    ).toBe('VERIFIED');

    // Portfolio: PRIVATE hidden from parent & teacher; PARENT_VISIBLE shown to consented parent
    const privItem = await request(app)
      .post('/api/v1/portfolios')
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({
        subjectId,
        title: 'Private Draft',
        itemType: PortfolioItemType.REFLECTION,
        visibility: PortfolioVisibility.PRIVATE,
      });
    expect(privItem.status).toBe(201);

    const pubItem = await request(app)
      .post('/api/v1/portfolios')
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({
        subjectId,
        title: 'Science Fair Poster',
        itemType: PortfolioItemType.PROJECT,
        milestones: [{ title: 'Research', completed: true }],
        visibility: PortfolioVisibility.PARENT_VISIBLE,
      });
    expect(pubItem.status).toBe(201);
    const pubItemId = (pubItem.body as { portfolioItem: { id: string } }).portfolioItem.id;

    // Upload & auto-scan on portfolio item
    const upUrl = await request(app)
      .post(`/api/v1/portfolios/${pubItemId}/upload-url`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ mimeType: 'application/pdf', sizeBytes: VALID_PDF.length });
    const up = await request(app)
      .put((upUrl.body as { uploadUrl: string }).uploadUrl)
      .set('Content-Type', 'application/pdf')
      .send(VALID_PDF);
    expect(up.status).toBe(200);
    expect((up.body as { scanStatus: string }).scanStatus).toBe(ScanStatus.CLEAN);

    // Teacher adds feedback
    const fb = await request(app)
      .post(`/api/v1/portfolios/${pubItemId}/feedback`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ feedback: 'Well structured poster' });
    expect(fb.status).toBe(200);

    // Consented parent sees ONLY PARENT_VISIBLE item
    const pPort = await request(app)
      .get(`/api/v1/portfolios/students/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentOkToken}`);
    expect(pPort.status).toBe(200);
    const pIds = (pPort.body as { items: Array<{ id: string }> }).items.map((x) => x.id);
    expect(pIds).toEqual([pubItemId]);
  });

  it('interventions: internalNotes hidden from parents, teacher loses access when allocation ends', async () => {
    const intRes = await request(app)
      .post('/api/v1/interventions')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        studentUserId: studentA1Id,
        sectionId: sectionAId,
        subjectId,
        ownerUserId: teacherAId,
        reason: 'Low quiz score',
        evidence: 'Scored 45/100',
        internalNotes: 'Top secret staff note',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    expect(intRes.status).toBe(201);
    const intId = (intRes.body as { intervention: { id: string } }).intervention.id;

    // Parent can read intervention, but internalNotes MUST be null
    const pView = await request(app)
      .get(`/api/v1/interventions/${intId}`)
      .set('Authorization', `Bearer ${parentOkToken}`);
    expect(pView.status).toBe(200);
    expect(
      (pView.body as { intervention: { internalNotes: unknown } }).intervention.internalNotes,
    ).toBeNull();

    // End teacher allocation -> teacher immediately loses access to intervention
    await request(app)
      .post(`/api/v1/curriculum/teacher-allocations/${allocId}/end`)
      .set('Authorization', `Bearer ${adminAToken}`);
    const tAfter = await request(app)
      .get(`/api/v1/interventions/${intId}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(tAfter.status).toBe(403);
  });
});
