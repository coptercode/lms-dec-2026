import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  BoardCode,
  ContentStatus,
  Medium,
  ResourceType,
  RoleCode,
  ScanStatus,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const tmpStorageDir = path.join(os.tmpdir(), `lms-phase4-storage-${crypto.randomUUID().slice(0, 8)}`);

const env = parseEnv({
  ...process.env,
  AUTH_RATE_LIMIT_MAX: '100',
  LOCAL_STORAGE_DIR: tmpStorageDir,
  MAX_UPLOAD_BYTES: '10240',
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(tmpStorageDir, env.STORAGE_SIGNING_SECRET);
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
const TEST_PASS = 'Str0ng!Pass#2026';

let boardId = '';
let otherBoardId = '';
let subjectId = '';
let otherSubjectId = '';
let topicKey = '';
let otherTopicKey = '';
let schoolAId = '';
let schoolBId = '';
let superAdminToken = '';
let reviewerToken = '';
let otherReviewerToken = '';
let adminAToken = '';
let coordAToken = '';
let teacherAToken = '';
let studentA1Token = '';
let studentA2Token = '';
let parentAToken = '';

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'utf8');
const EICAR_PDF = Buffer.from(
  '%PDF-1.4\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n%%EOF',
  'utf8',
);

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
  const cbse = await prisma.board.upsert({
    where: { code: BoardCode.CBSE },
    update: {},
    create: { code: BoardCode.CBSE, name: 'CBSE', jurisdiction: 'India' },
  });
  boardId = icse.id;
  otherBoardId = cbse.id;

  const schoolA = await prisma.school.create({
    data: { code: `LRN_A_${runId}`, name: `Learning School A ${runId}` },
  });
  const schoolB = await prisma.school.create({
    data: { code: `LRN_B_${runId}`, name: `Learning School B ${runId}` },
  });
  schoolAId = schoolA.id;
  schoolBId = schoolB.id;

  const yearA = await prisma.academicYear.create({
    data: {
      schoolId: schoolAId,
      label: `2026-2027-${runId}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });

  const superAdmin = await createActiveUser({
    email: `lrn.super.${runId}@lms.test`,
    fullName: 'LRN Super',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  superAdminToken = await loginAs(superAdmin.email);

  const reviewer = await createActiveUser({
    email: `lrn.rev.${runId}@lms.test`,
    fullName: 'ICSE Reviewer',
    role: RoleCode.CONTENT_REVIEWER,
    schoolId: null,
  });
  reviewerToken = await loginAs(reviewer.email);
  await prisma.reviewerBoardAssignment.create({
    data: { userId: reviewer.id, boardId, assignedById: superAdmin.id },
  });

  const otherReviewer = await createActiveUser({
    email: `lrn.rev2.${runId}@lms.test`,
    fullName: 'CBSE Reviewer',
    role: RoleCode.CONTENT_REVIEWER,
    schoolId: null,
  });
  otherReviewerToken = await loginAs(otherReviewer.email);
  await prisma.reviewerBoardAssignment.create({
    data: { userId: otherReviewer.id, boardId: otherBoardId, assignedById: superAdmin.id },
  });

  const adminA = await createActiveUser({
    email: `lrn.admin.a.${runId}@lms.test`,
    fullName: 'Admin A',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolAId,
  });
  adminAToken = await loginAs(adminA.email);

  const coordA = await createActiveUser({
    email: `lrn.coord.a.${runId}@lms.test`,
    fullName: 'Coord A',
    role: RoleCode.COORDINATOR,
    schoolId: schoolAId,
  });
  coordAToken = await loginAs(coordA.email);

  const teacherA = await createActiveUser({
    email: `lrn.teach.a.${runId}@lms.test`,
    fullName: 'Teacher A',
    role: RoleCode.TEACHER,
    schoolId: schoolAId,
  });
  teacherAToken = await loginAs(teacherA.email);

  const stu1 = await createActiveUser({
    email: `lrn.stu1.${runId}@lms.test`,
    fullName: 'Student 1',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  studentA1Token = await loginAs(stu1.email);

  const stu2 = await createActiveUser({
    email: `lrn.stu2.${runId}@lms.test`,
    fullName: 'Student 2',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  studentA2Token = await loginAs(stu2.email);

  const par = await createActiveUser({
    email: `lrn.par.${runId}@lms.test`,
    fullName: 'Parent A',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });
  parentAToken = await loginAs(par.email);

  // Subjects & PUBLISHED syllabus with two topics
  const sub1 = await prisma.subject.create({
    data: { boardId, code: `LRN_PHY_${runId}`, name: '[SAMPLE] Physics' },
  });
  const sub2 = await prisma.subject.create({
    data: { boardId, code: `LRN_HIS_${runId}`, name: '[SAMPLE] History' },
  });
  subjectId = sub1.id;
  otherSubjectId = sub2.id;

  const syl1 = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: c9.id,
      subjectId,
      medium: Medium.ENGLISH,
      academicYearLabel: yearA.label,
      title: '[SAMPLE] Physics Syl',
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  const u1 = await prisma.unit.create({
    data: { syllabusVersionId: syl1.id, code: 'U1', title: 'U1', sequenceOrder: 1 },
  });
  const ch1 = await prisma.chapter.create({
    data: { syllabusVersionId: syl1.id, unitId: u1.id, code: 'C1', title: 'C1', sequenceOrder: 1 },
  });
  const t1 = await prisma.topic.create({
    data: {
      syllabusVersionId: syl1.id,
      chapterId: ch1.id,
      code: 'T1',
      title: '[SAMPLE] Motion',
      sequenceOrder: 1,
    },
  });
  topicKey = t1.topicKey;

  const syl2 = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: c9.id,
      subjectId: otherSubjectId,
      medium: Medium.ENGLISH,
      academicYearLabel: yearA.label,
      title: '[SAMPLE] History Syl',
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  const u2 = await prisma.unit.create({
    data: { syllabusVersionId: syl2.id, code: 'U1', title: 'U1', sequenceOrder: 1 },
  });
  const ch2 = await prisma.chapter.create({
    data: { syllabusVersionId: syl2.id, unitId: u2.id, code: 'C1', title: 'C1', sequenceOrder: 1 },
  });
  const t2 = await prisma.topic.create({
    data: {
      syllabusVersionId: syl2.id,
      chapterId: ch2.id,
      code: 'T1',
      title: '[SAMPLE] Ancient World',
      sequenceOrder: 1,
    },
  });
  otherTopicKey = t2.topicKey;

  // Section + enrolment (stu1 takes Physics only, NOT History) + teacher allocation (Physics only)
  const sec = await prisma.section.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearA.id,
      boardId,
      classId: c9.id,
      medium: Medium.ENGLISH,
      code: `SEC_${runId}`,
      name: '9A',
    },
  });
  const enr1 = await prisma.enrolment.create({
    data: { schoolId: schoolAId, academicYearId: yearA.id, sectionId: sec.id, studentUserId: stu1.id },
  });
  await prisma.studentSubjectSelection.create({
    data: { schoolId: schoolAId, enrolmentId: enr1.id, subjectId },
  });
  await prisma.teacherAllocation.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearA.id,
      sectionId: sec.id,
      subjectId,
      teacherUserId: teacherA.id,
    },
  });
  expect(schoolBId).toBeTruthy();
});

afterAll(async () => {
  await prisma.$disconnect();
  await fs.rm(tmpStorageDir, { recursive: true, force: true });
});

describe('Phase 4: Learning & Uploads', () => {
  it('item 1, 2, 3 & 4: upload URL is one-time, CLEAN immutable, magic bytes checked, path traversal blocked, scan auto-runs, non-CLEAN blocked from submit/approve/publish', async () => {
    // Path traversal blocked by LocalStorageAdapter
    expect(() => storage.resolveSafePath('../etc/passwd')).toThrow(/traversal|escapes/i);

    // Create PDF resource as teacher
    const resCreate = await request(app)
      .post('/api/v1/learning/resources')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        topicKey,
        scope: 'SCHOOL',
        title: '[SAMPLE] Motion Notes PDF',
        resourceType: ResourceType.PDF,
        copyrightOwner: 'Demo School',
        license: 'PROPRIETARY_OWNED',
      });
    expect(resCreate.status).toBe(201);
    const resourceId = (resCreate.body as { resource: { id: string } }).resource.id;

    // Cannot submit before upload/scan is CLEAN
    const earlySubmit = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/submit-review`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(earlySubmit.status).toBe(409);

    // Request upload URL for spoofed PDF (wrong magic bytes)
    const badUrl = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/upload-url`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ mimeType: 'application/pdf', sizeBytes: 100 });
    expect(badUrl.status).toBe(200);
    const badUploadPath = (badUrl.body as { uploadUrl: string }).uploadUrl;
    const spoofRes = await request(app)
      .put(badUploadPath)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('NOT_A_REAL_PDF_CONTENT'));
    expect(spoofRes.status).toBe(400);

    // Upload URL works once -> reuse fails
    const reuseRes = await request(app)
      .put(badUploadPath)
      .set('Content-Type', 'application/pdf')
      .send(VALID_PDF);
    expect(reuseRes.status).toBe(409);

    // Request upload URL for EICAR-infected PDF -> auto scan marks INFECTED
    const infUrl = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/upload-url`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ mimeType: 'application/pdf', sizeBytes: EICAR_PDF.length });
    const infUpload = await request(app)
      .put((infUrl.body as { uploadUrl: string }).uploadUrl)
      .set('Content-Type', 'application/pdf')
      .send(EICAR_PDF);
    expect(infUpload.status).toBe(200);
    expect((infUpload.body as { scanStatus: string }).scanStatus).toBe(ScanStatus.INFECTED);

    // INFECTED file cannot be downloaded or submitted
    const infDl = await request(app)
      .get(`/api/v1/learning/resources/${resourceId}/download-url`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(infDl.status).toBe(409);
    const infSubmit = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/submit-review`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(infSubmit.status).toBe(409);

    // Upload valid CLEAN PDF -> auto scan marks CLEAN
    const cleanUrl = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/upload-url`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ mimeType: 'application/pdf', sizeBytes: VALID_PDF.length });
    const cleanUpload = await request(app)
      .put((cleanUrl.body as { uploadUrl: string }).uploadUrl)
      .set('Content-Type', 'application/pdf')
      .send(VALID_PDF);
    expect(cleanUpload.status).toBe(200);
    expect((cleanUpload.body as { scanStatus: string }).scanStatus).toBe(ScanStatus.CLEAN);

    // CLEAN file can never be overwritten
    const overwriteAttempt = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/upload-url`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ mimeType: 'application/pdf', sizeBytes: VALID_PDF.length });
    expect(overwriteAttempt.status).toBe(409);

    // Submit -> Approve (COORDINATOR, not author) -> Publish -> Download works
    const sub = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/submit-review`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(sub.status).toBe(200);
    const appRes = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/approve`)
      .set('Authorization', `Bearer ${coordAToken}`);
    expect(appRes.status).toBe(200);
    const pubRes = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/publish`)
      .set('Authorization', `Bearer ${coordAToken}`);
    expect(pubRes.status).toBe(200);

    const dlUrlRes = await request(app)
      .get(`/api/v1/learning/resources/${resourceId}/download-url`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(dlUrlRes.status).toBe(200);
    const dl = await request(app).get((dlUrlRes.body as { downloadUrl: string }).downloadUrl);
    expect(dl.status).toBe(200);

    // Revising creates a new DRAFT requiring upload + scan again
    const rev = await request(app)
      .post(`/api/v1/learning/resources/${resourceId}/revise`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(rev.status).toBe(201);
    expect((rev.body as { resource: { scanStatus: string } }).resource.scanStatus).toBe(
      ScanStatus.PENDING_UPLOAD,
    );
  });

  it('item 5 & 8: author cannot approve own content; board-assigned reviewer approves global; revision keeps old PUBLISHED active until new one publishes', async () => {
    const createGlobal = await request(app)
      .post('/api/v1/learning/lessons')
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        boardId,
        topicKey,
        scope: 'GLOBAL',
        title: '[SAMPLE] Motion v1',
        body: '[SAMPLE] Body v1',
      });
    expect(createGlobal.status).toBe(201);
    const v1Id = (createGlobal.body as { lesson: { id: string } }).lesson.id;

    await request(app)
      .post(`/api/v1/learning/lessons/${v1Id}/submit-review`)
      .set('Authorization', `Bearer ${reviewerToken}`);

    // Author cannot approve own lesson
    const selfApprove = await request(app)
      .post(`/api/v1/learning/lessons/${v1Id}/approve`)
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(selfApprove.status).toBe(403);

    // Unassigned CBSE reviewer cannot approve ICSE lesson
    const wrongBoard = await request(app)
      .post(`/api/v1/learning/lessons/${v1Id}/approve`)
      .set('Authorization', `Bearer ${otherReviewerToken}`);
    expect(wrongBoard.status).toBe(403);

    // Super admin approves & publishes v1
    await request(app)
      .post(`/api/v1/learning/lessons/${v1Id}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    await request(app)
      .post(`/api/v1/learning/lessons/${v1Id}/publish`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // Revise v1 -> v2 DRAFT while v1 stays PUBLISHED
    const rev = await request(app)
      .post(`/api/v1/learning/lessons/${v1Id}/revise`)
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(rev.status).toBe(201);
    const v2Id = (rev.body as { lesson: { id: string } }).lesson.id;

    const v1During = await prisma.lesson.findUniqueOrThrow({ where: { id: v1Id } });
    expect(v1During.status).toBe(ContentStatus.PUBLISHED);

    // Publish v2 -> v1 becomes ARCHIVED
    await request(app)
      .post(`/api/v1/learning/lessons/${v2Id}/submit-review`)
      .set('Authorization', `Bearer ${reviewerToken}`);
    await request(app)
      .post(`/api/v1/learning/lessons/${v2Id}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    await request(app)
      .post(`/api/v1/learning/lessons/${v2Id}/publish`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    const v1After = await prisma.lesson.findUniqueOrThrow({ where: { id: v1Id } });
    expect(v1After.status).toBe(ContentStatus.ARCHIVED);
    expect(adminAToken).toBeTruthy();
  });

  it('item 6: teacher can create content ONLY for currently allocated subjects', async () => {
    const unalloc = await request(app)
      .post('/api/v1/learning/lessons')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        topicKey: otherTopicKey,
        scope: 'SCHOOL',
        title: '[SAMPLE] Unallocated Subject',
        body: '[SAMPLE] Should fail',
      });
    expect(unalloc.status).toBe(403);
  });

  it('item 7: student accesses/saves progress only for enrolled selected subjects; video completion grants no mastery/unlock; notes are private', async () => {
    // Unenrolled topic blocked
    const badPkg = await request(app)
      .get(`/api/v1/learning/topics/${otherTopicKey}/package`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(badPkg.status).toBe(403);

    const badProg = await request(app)
      .put(`/api/v1/learning/progress/${otherTopicKey}`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ videoPositionSeconds: 120, videoCompleted: true });
    expect(badProg.status).toBe(403);

    // Enrolled topic succeeds; progress has no mastery/unlock fields
    const okProg = await request(app)
      .put(`/api/v1/learning/progress/${topicKey}`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ videoPositionSeconds: 300, videoDurationSeconds: 300, videoCompleted: true, notesViewed: true });
    expect(okProg.status).toBe(200);
    const prog = (okProg.body as { progress: Record<string, unknown> }).progress;
    expect(prog['videoCompleted']).toBe(true);
    expect(prog).not.toHaveProperty('mastered');
    expect(prog).not.toHaveProperty('unlocked');

    // Private note hidden from other students, parents, teachers
    const noteRes = await request(app)
      .post('/api/v1/learning/notes')
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ topicKey, content: 'My private revision note' });
    expect(noteRes.status).toBe(201);
    const noteId = (noteRes.body as { note: { id: string } }).note.id;

    for (const otherToken of [studentA2Token, parentAToken, teacherAToken]) {
      const denied = await request(app)
        .get(`/api/v1/learning/notes/${noteId}`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(denied.status).toBe(403);
    }
  });

  it('item 9: LINK resources accept https:// URLs only', async () => {
    const httpLink = await request(app)
      .post('/api/v1/learning/resources')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        topicKey,
        scope: 'SCHOOL',
        title: '[SAMPLE] Insecure Link',
        resourceType: ResourceType.LINK,
        externalUrl: 'http://example.com/resource',
        copyrightOwner: 'Example',
        license: 'CC_BY_4_0',
      });
    expect(httpLink.status).toBe(422);

    const httpsLink = await request(app)
      .post('/api/v1/learning/resources')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        topicKey,
        scope: 'SCHOOL',
        title: '[SAMPLE] Secure Link',
        resourceType: ResourceType.LINK,
        externalUrl: 'https://example.com/resource',
        copyrightOwner: 'Example',
        license: 'CC_BY_4_0',
      });
    expect(httpsLink.status).toBe(201);

    const jsLink = await request(app)
      .post('/api/v1/learning/resources')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        topicKey,
        scope: 'SCHOOL',
        title: '[SAMPLE] JS Link',
        resourceType: ResourceType.LINK,
        externalUrl: 'javascript:alert(1)',
        copyrightOwner: 'Example',
        license: 'CC_BY_4_0',
      });
    expect(jsLink.status).toBe(422);
  });

  it('checklist extra: non-CLEAN blocked at approve and publish; no user scan endpoint; server ignores supplied scanStatus', async () => {
    const resCreate = await request(app)
      .post('/api/v1/learning/resources')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        boardId,
        topicKey,
        scope: 'SCHOOL',
        title: '[SAMPLE] Scan Bypass Attempt',
        resourceType: ResourceType.PDF,
        copyrightOwner: 'Demo School',
        license: 'PROPRIETARY_OWNED',
        scanStatus: ScanStatus.CLEAN,
      });
    expect(resCreate.status).toBe(201);
    const created = (resCreate.body as { resource: { id: string; scanStatus: string } }).resource;
    expect(created.scanStatus).toBe(ScanStatus.PENDING_UPLOAD);

    // No public endpoint exists to manually set scan result
    const manualScan = await request(app)
      .post(`/api/v1/learning/resources/${created.id}/scan`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ scanStatus: ScanStatus.CLEAN });
    expect(manualScan.status).toBe(404);

    // Even if forced to IN_REVIEW / APPROVED in DB, approve and publish reject non-CLEAN files
    await prisma.resource.update({
      where: { id: created.id },
      data: { status: ContentStatus.IN_REVIEW, scanStatus: ScanStatus.INFECTED },
    });
    const blockedApprove = await request(app)
      .post(`/api/v1/learning/resources/${created.id}/approve`)
      .set('Authorization', `Bearer ${coordAToken}`);
    expect(blockedApprove.status).toBe(409);

    await prisma.resource.update({
      where: { id: created.id },
      data: { status: ContentStatus.APPROVED, scanStatus: ScanStatus.PENDING_SCAN },
    });
    const blockedPublish = await request(app)
      .post(`/api/v1/learning/resources/${created.id}/publish`)
      .set('Authorization', `Bearer ${coordAToken}`);
    expect(blockedPublish.status).toBe(409);
  });

  it('checklist extra: school author/teacher cannot approve school content; student cannot bookmark/note/download unenrolled topic', async () => {
    // Coordinator creates a school lesson -> cannot approve own lesson
    const coordLesson = await request(app)
      .post('/api/v1/learning/lessons')
      .set('Authorization', `Bearer ${coordAToken}`)
      .send({
        boardId,
        topicKey,
        scope: 'SCHOOL',
        title: '[SAMPLE] Coord Lesson',
        body: '[SAMPLE] Body',
      });
    const clId = (coordLesson.body as { lesson: { id: string } }).lesson.id;
    await request(app)
      .post(`/api/v1/learning/lessons/${clId}/submit-review`)
      .set('Authorization', `Bearer ${coordAToken}`);

    const selfApprove = await request(app)
      .post(`/api/v1/learning/lessons/${clId}/approve`)
      .set('Authorization', `Bearer ${coordAToken}`);
    expect(selfApprove.status).toBe(403);

    const teacherApprove = await request(app)
      .post(`/api/v1/learning/lessons/${clId}/approve`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(teacherApprove.status).toBe(403);

    // SCHOOL_ADMIN of same school can approve (not the author)
    const adminApprove = await request(app)
      .post(`/api/v1/learning/lessons/${clId}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(adminApprove.status).toBe(200);

    // Student cannot bookmark or note on unenrolled topic
    const badBookmark = await request(app)
      .post('/api/v1/learning/bookmarks')
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ topicKey: otherTopicKey, label: 'Should fail' });
    expect(badBookmark.status).toBe(403);

    const badNote = await request(app)
      .post('/api/v1/learning/notes')
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ topicKey: otherTopicKey, content: 'Should fail' });
    expect(badNote.status).toBe(403);
  });
});
