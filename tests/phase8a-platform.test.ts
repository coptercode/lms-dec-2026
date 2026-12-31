import crypto from 'node:crypto';
import zlib from 'node:zlib';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  AIJobState,
  AIJobType,
  BoardCode,
  ConsentMethod,
  DataRequestStatus,
  ExportFormat,
  ExportReportType,
  ExportStatus,
  GuardianLinkStatus,
  NotificationChannel,
  NotificationStatus,
  ResourceType,
  RoleCode,
  ScanStatus,
  SchoolStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { PlatformService } from '../src/modules/platform/platform.service.js';
import { MockAIProvider, MockVideoProvider } from '../src/shared/ai/ai-providers.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { hashOpaqueToken } from '../src/shared/auth/tokens.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import {
  DOCX_MIME,
  LocalStorageAdapter,
  PPTX_MIME,
  type StorageAdapter,
  validateOoxmlZip,
} from '../src/shared/storage/storage.js';

/** Minimal pure-Node ZIP builder for deterministic DOCX/PPTX/macro/zip-bomb tests. */
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = zlib.deflateRawSync(entry.content);
    const crc = crc32(entry.content);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.content.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localParts.push(local, compressed);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.content.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centralParts.push(central);

    offset += local.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

const env = parseEnv({
  ...process.env,
  RATE_LIMIT_MAX: '1000',
  AUTH_RATE_LIMIT_MAX: '500',
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
const scanner = new MockMalwareScanner(env.NODE_ENV);
const aiProvider = new MockAIProvider(env.NODE_ENV);
const videoProvider = new MockVideoProvider(env.NODE_ENV);

const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
  storage,
  scanner,
  aiProvider,
  videoProvider,
});

const runId = crypto.randomUUID().slice(0, 8);
const TEST_PASS = 'Str0ng!Pass#2026';

let superAdminToken = '';
let superAdminId = '';
let supportAgentToken = '';
let supportAgentId = '';
let schoolAId = '';
let schoolBId = '';
let adminAToken = '';
let adminA2Token = '';
let adminAId = '';
let adminBToken = '';
let studentAId = '';
let studentAToken = '';
let studentA2Id = '';
let parentAToken = '';
let boardId = '';

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: TEST_PASS });
  expect(res.status).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

async function reauth(token: string): Promise<void> {
  const res = await request(app)
    .post('/api/v1/auth/reauth')
    .set('Authorization', `Bearer ${token}`)
    .send({ password: TEST_PASS });
  expect(res.status).toBe(200);
}

async function createUserWithRole(params: {
  email: string;
  fullName: string;
  roleCode: RoleCode;
  schoolId: string | null;
  phone?: string;
}) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: params.roleCode } });
  const hash = await hashPassword(TEST_PASS);
  const user = await prisma.user.create({
    data: {
      email: params.email,
      fullName: params.fullName,
      phone: params.phone ?? null,
      passwordHash: hash,
      schoolId: params.schoolId,
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({
    data: {
      userId: user.id,
      roleId: role.id,
      schoolId: params.schoolId,
    },
  });
  return user;
}

describe('Phase 8A: Platform governance, onboarding, bulk import, DOCX/PPTX, DSR & support', () => {
  beforeAll(async () => {
    const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
    boardId = board.id;

    const schoolA = await prisma.school.create({
      data: { code: `P8A-A-${runId}`, name: `Phase8A School A ${runId}` },
    });
    const schoolB = await prisma.school.create({
      data: { code: `P8A-B-${runId}`, name: `Phase8A School B ${runId}` },
    });
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const sa = await createUserWithRole({
      email: `p8a-sa-${runId}@test.local`,
      fullName: 'Super Admin',
      roleCode: RoleCode.SUPER_ADMIN,
      schoolId: null,
    });
    superAdminId = sa.id;

    const sup = await createUserWithRole({
      email: `p8a-sup-${runId}@test.local`,
      fullName: 'Support Agent',
      roleCode: RoleCode.SUPPORT,
      schoolId: null,
    });
    supportAgentId = sup.id;

    const adminA = await createUserWithRole({
      email: `p8a-admin-a-${runId}@test.local`,
      fullName: 'Admin A1',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: schoolAId,
    });
    adminAId = adminA.id;

    const adminA2 = await createUserWithRole({
      email: `p8a-admin-a2-${runId}@test.local`,
      fullName: 'Admin A2',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: schoolAId,
    });

    const adminB = await createUserWithRole({
      email: `p8a-admin-b-${runId}@test.local`,
      fullName: 'Admin B',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: schoolBId,
    });

    const studentA = await createUserWithRole({
      email: `p8a-stu-a-${runId}@test.local`,
      fullName: 'Ananya Sharma',
      phone: '9876543210',
      roleCode: RoleCode.STUDENT,
      schoolId: schoolAId,
    });
    studentAId = studentA.id;

    const studentA2 = await createUserWithRole({
      email: `p8a-stu-a2-${runId}@test.local`,
      fullName: 'Rohan Unlinked',
      phone: '9123456789',
      roleCode: RoleCode.STUDENT,
      schoolId: schoolAId,
    });
    studentA2Id = studentA2.id;

    const parentA = await createUserWithRole({
      email: `p8a-par-a-${runId}@test.local`,
      fullName: 'Parent A',
      roleCode: RoleCode.PARENT,
      schoolId: schoolAId,
    });

    const link = await prisma.guardianLink.create({
      data: {
        schoolId: schoolAId,
        guardianUserId: parentA.id,
        studentUserId: studentAId,
        relationship: 'MOTHER',
        status: GuardianLinkStatus.APPROVED,
        approvedById: adminAId,
        approvedAt: new Date(),
      },
    });
    await prisma.consentRecord.create({
      data: {
        schoolId: schoolAId,
        guardianLinkId: link.id,
        purpose: 'DATA_ACCESS',
        policyVersion: 'v1',
        granted: true,
        method: ConsentMethod.SIGNED_PAPER,
        evidenceRef: `form-${runId}`,
        capturedById: adminAId,
      },
    });

    superAdminToken = await login(sa.email);
    supportAgentToken = await login(sup.email);
    adminAToken = await login(adminA.email);
    adminA2Token = await login(adminA2.email);
    adminBToken = await login(adminB.email);
    studentAToken = await login(studentA.email);
    parentAToken = await login(parentA.email);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('1. school onboarding, feature flags, audit search and platform health are SUPER_ADMIN only', async () => {
    const denied = await request(app)
      .post('/api/v1/platform/schools')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        code: `DENY-${runId}`,
        name: 'Denied School',
        academicYearLabel: '2026-27',
        academicYearStartsAt: '2026-06-01T00:00:00.000Z',
        academicYearEndsAt: '2027-04-30T00:00:00.000Z',
        adminEmail: `deny-${runId}@test.local`,
        adminFullName: 'Denied Admin',
      });
    expect(denied.status).toBe(403);

    const onboard = await request(app)
      .post('/api/v1/platform/schools')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        code: `ONB-${runId}`,
        name: `Onboarded School ${runId}`,
        campusCode: 'NORTH',
        campusName: 'North Campus',
        academicYearLabel: '2026-27',
        academicYearStartsAt: '2026-06-01T00:00:00.000Z',
        academicYearEndsAt: '2027-04-30T00:00:00.000Z',
        adminEmail: `onb-admin-${runId}@test.local`,
        adminFullName: 'Onboarded Admin',
      });
    expect(onboard.status).toBe(201);
    const onboardedSchoolId = (onboard.body as { school: { id: string } }).school.id;

    const flag = await request(app)
      .put(`/api/v1/platform/schools/${onboardedSchoolId}/flags/ai_tutor`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ enabled: true });
    expect(flag.status).toBe(200);
    expect((flag.body as { enabled: boolean }).enabled).toBe(true);

    const health = await request(app)
      .get('/api/v1/platform/health')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(health.status).toBe(200);
    expect((health.body as { schools: number }).schools).toBeGreaterThanOrEqual(3);

    const audit = await request(app)
      .get(`/api/v1/platform/audit-events?schoolId=${onboardedSchoolId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(audit.status).toBe(200);
    expect((audit.body as { total: number }).total).toBeGreaterThanOrEqual(2);
  });

  it('2. suspending a school revokes sessions, pauses jobs, blocks old upload/download URLs, and reactivation resumes jobs safely', async () => {
    const tempSchool = await prisma.school.create({
      data: { code: `SUS-${runId}`, name: `Suspend Test ${runId}` },
    });
    const tempUser = await createUserWithRole({
      email: `sus-user-${runId}@test.local`,
      fullName: 'Suspend User',
      roleCode: RoleCode.STUDENT,
      schoolId: tempSchool.id,
    });
    const tempToken = await login(tempUser.email);

    // Queue notification, AIJob, and ExportRequest for tempSchool
    const notif = await prisma.notification.create({
      data: {
        schoolId: tempSchool.id,
        recipientUserId: tempUser.id,
        channel: NotificationChannel.EMAIL,
        templateKey: 'TEST',
        subject: 'Sub',
        body: 'Body',
        status: NotificationStatus.QUEUED,
        idempotencyKey: `sus-notif-${runId}`,
      },
    });
    const aiJob = await prisma.aIJob.create({
      data: {
        schoolId: tempSchool.id,
        boardId,
        topicKey: crypto.randomUUID(),
        jobType: AIJobType.QUESTION_DRAFT,
        state: AIJobState.QUEUED,
        inputJson: {},
        idempotencyKey: `sus-ai-${runId}`,
        createdById: tempUser.id,
      },
    });
    const exportKey = `exports/${tempSchool.id}/${crypto.randomUUID()}.csv`;
    await storage.writeObject(exportKey, Buffer.from('a,b\n1,2\n', 'utf8'));
    const exp = await prisma.exportRequest.create({
      data: {
        schoolId: tempSchool.id,
        requestedById: tempUser.id,
        reportType: ExportReportType.ATTENDANCE,
        format: ExportFormat.CSV,
        filtersJson: {},
        status: ExportStatus.READY,
        storageKey: exportKey,
        expiresAt: new Date(Date.now() + 3600 * 1000),
      },
    });
    const expDownloadToken = storage.signDownloadToken(exportKey, 3600);

    // Create a pending resource upload URL and a CLEAN resource download URL
    const rawUploadToken = `tok-${runId}`;
    await prisma.resource.create({
      data: {
        schoolId: tempSchool.id,
        boardId,
        topicKey: crypto.randomUUID(),
        title: 'Pending Upload',
        resourceType: ResourceType.PDF,
        copyrightOwner: 'School',
        license: 'INTERNAL',
        storageKey: `school/${tempSchool.id}/pending-${runId}.pdf`,
        declaredMimeType: 'application/pdf',
        uploadTokenHash: hashOpaqueToken(rawUploadToken),
        uploadTokenExpiresAt: new Date(Date.now() + 3600 * 1000),
        scanStatus: ScanStatus.PENDING_SCAN,
        createdById: tempUser.id,
      },
    });
    const cleanKey = `school/${tempSchool.id}/clean-${runId}.pdf`;
    await storage.writeObject(cleanKey, Buffer.from('%PDF-1.4\nhello', 'utf8'));
    await prisma.resource.create({
      data: {
        schoolId: tempSchool.id,
        boardId,
        topicKey: crypto.randomUUID(),
        title: 'Clean File',
        resourceType: ResourceType.PDF,
        copyrightOwner: 'School',
        license: 'INTERNAL',
        storageKey: cleanKey,
        mimeType: 'application/pdf',
        scanStatus: ScanStatus.CLEAN,
        createdById: tempUser.id,
      },
    });
    const resDownloadToken = storage.signDownloadToken(cleanKey, 3600);

    await reauth(superAdminToken);
    const suspendRes = await request(app)
      .post(`/api/v1/platform/schools/${tempSchool.id}/suspend`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Compliance investigation' });
    expect(suspendRes.status).toBe(200);
    expect((suspendRes.body as { school: { status: string } }).school.status).toBe(SchoolStatus.SUSPENDED);
    expect((suspendRes.body as { revokedSessions: number }).revokedSessions).toBeGreaterThanOrEqual(1);
    expect((suspendRes.body as { pausedNotifications: number }).pausedNotifications).toBe(1);
    expect((suspendRes.body as { pausedAIJobs: number }).pausedAIJobs).toBe(1);
    expect((suspendRes.body as { pausedExports: number }).pausedExports).toBe(1);

    // Existing session, new login, old upload URL, and old download URLs are all blocked
    const meRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${tempToken}`);
    expect(meRes.status).toBe(401);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: tempUser.email, password: TEST_PASS });
    expect(loginRes.status).toBe(403);

    const upRes = await request(app)
      .put(`/api/v1/learning/uploads/${rawUploadToken}`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('%PDF-1.4\ntest', 'utf8'));
    expect(upRes.status).toBe(403);

    const dlRes = await request(app).get(`/api/v1/learning/downloads/${resDownloadToken}`);
    expect(dlRes.status).toBe(403);

    const expDlRes = await request(app).get(`/api/v1/exports/downloads/${expDownloadToken}`);
    expect(expDlRes.status).toBe(403);

    // Jobs are PAUSED (not deleted)
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: notif.id } })).status).toBe(
      NotificationStatus.PAUSED,
    );
    expect((await prisma.aIJob.findUniqueOrThrow({ where: { id: aiJob.id } })).state).toBe(
      AIJobState.PAUSED,
    );
    expect((await prisma.exportRequest.findUniqueOrThrow({ where: { id: exp.id } })).status).toBe(
      ExportStatus.PAUSED,
    );

    // Reactivate resumes paused jobs safely
    const actRes = await request(app)
      .post(`/api/v1/platform/schools/${tempSchool.id}/activate`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(actRes.status).toBe(200);
    expect((actRes.body as { resumedNotifications: number }).resumedNotifications).toBe(1);
    expect((actRes.body as { resumedAIJobs: number }).resumedAIJobs).toBe(1);
    expect((actRes.body as { resumedExports: number }).resumedExports).toBe(1);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: notif.id } })).status).toBe(
      NotificationStatus.QUEUED,
    );
    expect((await prisma.aIJob.findUniqueOrThrow({ where: { id: aiJob.id } })).state).toBe(
      AIJobState.QUEUED,
    );
    expect((await prisma.exportRequest.findUniqueOrThrow({ where: { id: exp.id } })).status).toBe(
      ExportStatus.READY,
    );
  });

  it('3. bulk user import blocks SUPER_ADMIN/SUPPORT/CONTENT_REVIEWER, blocks self-approve, rolls back, and purges expired import payloads', async () => {
    for (const forbiddenRole of ['SUPER_ADMIN', 'SUPPORT', 'CONTENT_REVIEWER']) {
      const blocked = await request(app)
        .post('/api/v1/platform/imports/users/preview')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          rows: [
            {
              email: `bad-${forbiddenRole.toLowerCase()}-${runId}@test.local`,
              fullName: 'Forbidden Role',
              role: forbiddenRole,
            },
          ],
        });
      expect(blocked.status).toBe(403);
    }

    const preview = await request(app)
      .post('/api/v1/platform/imports/users/preview')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        rows: [
          {
            email: `imp1-${runId}@test.local`,
            fullName: 'Imported Student One',
            role: 'STUDENT',
          },
        ],
        retentionDays: 1,
      });
    expect(preview.status).toBe(201);
    const importId = (preview.body as { importId: string }).importId;

    // Creator cannot approve own import
    const selfApprove = await request(app)
      .post(`/api/v1/platform/imports/users/${importId}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(selfApprove.status).toBe(403);

    // Other school admin cannot approve
    const crossApprove = await request(app)
      .post(`/api/v1/platform/imports/users/${importId}/approve`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(crossApprove.status).toBe(403);

    // Second admin in same school approves
    const approve = await request(app)
      .post(`/api/v1/platform/imports/users/${importId}/approve`)
      .set('Authorization', `Bearer ${adminA2Token}`);
    expect(approve.status).toBe(200);
    expect((approve.body as { createdUserIds: string[] }).createdUserIds).toHaveLength(1);

    // Rollback unmodified INVITED imported users
    const rollback = await request(app)
      .post(`/api/v1/platform/imports/users/${importId}/rollback`)
      .set('Authorization', `Bearer ${adminA2Token}`);
    expect(rollback.status).toBe(200);
    expect((rollback.body as { revertedCount: number }).revertedCount).toBe(1);

    // Expire import payload and verify purge deletes stored data
    await prisma.userImportJob.update({
      where: { id: importId },
      data: { dataExpiresAt: new Date(Date.now() - 1000) },
    });
    const svc = new PlatformService(prisma, env, storage);
    const purged = await svc.purgeExpiredImportData(new Date());
    expect(purged.userImportsPurged).toBeGreaterThanOrEqual(1);

    const afterPurge = await prisma.userImportJob.findUniqueOrThrow({ where: { id: importId } });
    expect(afterPurge.payloadJson).toBeNull();
    expect(afterPurge.errorsJson).toBeNull();
    expect(afterPurge.dataDeletedAt).not.toBeNull();
  });

  it('4. DOCX/PPTX validation accepts clean archives and rejects macros, fake files, and zip bombs while unpacking', async () => {
    const validDocx = buildZip([
      {
        name: '[Content_Types].xml',
        content: Buffer.from(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
          'utf8',
        ),
      },
      { name: 'word/document.xml', content: Buffer.from('<w:document/>', 'utf8') },
    ]);
    await expect(validateOoxmlZip(validDocx, DOCX_MIME)).resolves.toMatchObject({ entryCount: 2 });

    const validPptx = buildZip([
      {
        name: '[Content_Types].xml',
        content: Buffer.from(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
          'utf8',
        ),
      },
      { name: 'ppt/presentation.xml', content: Buffer.from('<p:presentation/>', 'utf8') },
    ]);
    await expect(validateOoxmlZip(validPptx, PPTX_MIME)).resolves.toMatchObject({ entryCount: 2 });

    // Fake renamed file
    const fakeDocx = Buffer.from('this is definitely not a zip file', 'utf8');
    await expect(validateOoxmlZip(fakeDocx, DOCX_MIME)).rejects.toThrow(/not a valid ZIP/);

    // Valid ZIP missing word/document.xml
    const wrongStructure = buildZip([
      { name: '[Content_Types].xml', content: Buffer.from('<Types/>', 'utf8') },
      { name: 'hello.txt', content: Buffer.from('not a docx', 'utf8') },
    ]);
    await expect(validateOoxmlZip(wrongStructure, DOCX_MIME)).rejects.toThrow(/missing required OOXML/);

    // Macro-enabled DOCX containing vbaProject.bin
    const macroDocx = buildZip([
      { name: '[Content_Types].xml', content: Buffer.from('<Types/>', 'utf8') },
      { name: 'word/document.xml', content: Buffer.from('<w:document/>', 'utf8') },
      { name: 'word/vbaProject.bin', content: Buffer.from('macro payload', 'utf8') },
    ]);
    await expect(validateOoxmlZip(macroDocx, DOCX_MIME)).rejects.toThrow(/Macro-enabled/);

    // Compressible zip bomb: tiny compressed bytes expanding past unpacked limit
    const hugeZeros = Buffer.alloc(128 * 1024, 0x41); // 128 KB of 'A' compresses to < 1 KB
    const bombDocx = buildZip([
      { name: '[Content_Types].xml', content: Buffer.from('<Types/>', 'utf8') },
      { name: 'word/document.xml', content: hugeZeros },
    ]);
    await expect(
      validateOoxmlZip(bombDocx, DOCX_MIME, {
        maxEntries: 50,
        maxEntryBytes: 64 * 1024,
        maxTotalBytes: 256 * 1024,
        maxCompressionRatio: 100,
      }),
    ).rejects.toThrow(/ZIP bomb rejected/);

    // Also confirm ratio check triggers on streaming unpack
    await expect(
      validateOoxmlZip(bombDocx, DOCX_MIME, {
        maxEntries: 50,
        maxEntryBytes: 10 * 1024 * 1024,
        maxTotalBytes: 10 * 1024 * 1024,
        maxCompressionRatio: 10,
      }),
    ).rejects.toThrow(/compression ratio/);
  });

  it('5. data requests: parent export has only child data (no internalNotes/others), deletion lists every store with "needs legal approval", and retries failed file deletion', async () => {
    // Seed a note, tutor message, intervention (with internalNotes), and portfolio file
    const topicKey = crypto.randomUUID();
    await prisma.learnerNote.create({
      data: {
        schoolId: schoolAId,
        studentUserId: studentAId,
        topicKey,
        content: 'My private study note',
      },
    });
    await prisma.intervention.create({
      data: {
        schoolId: schoolAId,
        studentUserId: studentAId,
        ownerUserId: adminAId,
        createdById: adminAId,
        reason: 'Low quiz score',
        evidence: 'Attempt 1',
        internalNotes: 'SECRET_STAFF_ONLY_NOTE',
        dueAt: new Date(Date.now() + 86400 * 1000),
      },
    });

    // Consented parent requests EXPORT for child
    await reauth(parentAToken);
    const expReq = await request(app)
      .post('/api/v1/data-requests')
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({
        targetUserId: studentAId,
        type: 'EXPORT',
        reason: 'Guardian data portability request',
      });
    expect(expReq.status).toBe(201);
    const expReqId = (expReq.body as { id: string }).id;

    // Unconsented parent cannot request for unrelated studentA2
    const unlinkedReq = await request(app)
      .post('/api/v1/data-requests')
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({
        targetUserId: studentA2Id,
        type: 'EXPORT',
        reason: 'Should fail',
      });
    expect(unlinkedReq.status).toBe(403);

    await reauth(adminAToken);
    const expApproved = await request(app)
      .post(`/api/v1/data-requests/${expReqId}/review`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ decision: 'APPROVE' });
    expect(expApproved.status).toBe(200);
    const payloadStr = JSON.stringify((expApproved.body as { exportPayloadJson: unknown }).exportPayloadJson);
    expect(payloadStr).toContain('My private study note');
    expect(payloadStr).not.toContain('SECRET_STAFF_ONLY_NOTE');
    expect(payloadStr).not.toContain('Rohan Unlinked');

    // Deletion on a dedicated user with a failing-then-succeeding storage adapter
    const delUser = await createUserWithRole({
      email: `del-user-${runId}@test.local`,
      fullName: 'Delete Me',
      phone: '9000000001',
      roleCode: RoleCode.STUDENT,
      schoolId: schoolAId,
    });
    const delFileKey = `portfolios/${schoolAId}/del-${runId}.pdf`;
    await prisma.portfolioItem.create({
      data: {
        schoolId: schoolAId,
        studentUserId: delUser.id,
        createdById: delUser.id,
        title: 'My Project',
        description: 'Sensitive',
        itemType: 'PROJECT',
        storageKey: delFileKey,
        scanStatus: ScanStatus.CLEAN,
      },
    });
    await prisma.learnerNote.create({
      data: { schoolId: schoolAId, studentUserId: delUser.id, topicKey, content: 'Delete note' },
    });

    const delToken = await login(delUser.email);
    await reauth(delToken);
    const delReq = await request(app)
      .post('/api/v1/data-requests')
      .set('Authorization', `Bearer ${delToken}`)
      .send({ type: 'DELETION', reason: 'Please delete my personal data' });
    expect(delReq.status).toBe(201);
    const delReqId = (delReq.body as { id: string }).id;

    // Cross-school admin B cannot review School A's deletion request
    await reauth(adminBToken);
    const crossReview = await request(app)
      .post(`/api/v1/data-requests/${delReqId}/review`)
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({ decision: 'APPROVE' });
    expect(crossReview.status).toBe(403);

    // Simulate transient storage failure on deleteObject first, then succeed on retry
    let failOnce = true;
    const flakyStorage: StorageAdapter = {
      generateStorageKey: storage.generateStorageKey.bind(storage),
      writeObject: storage.writeObject.bind(storage),
      readObject: storage.readObject.bind(storage),
      signDownloadToken: storage.signDownloadToken.bind(storage),
      verifyDownloadToken: storage.verifyDownloadToken.bind(storage),
      async deleteObject(key: string) {
        if (failOnce) {
          failOnce = false;
          throw new Error('Transient storage outage');
        }
        await storage.deleteObject(key);
      },
    };

    const flakySvc = new PlatformService(prisma, env, flakyStorage);
    const firstPass = await flakySvc.reviewDataRequest(
      {
        userId: adminAId,
        sessionId: crypto.randomUUID(),
        email: `p8a-admin-a-${runId}@test.local`,
        schoolId: schoolAId,
        campusId: null,
        roles: [{ id: '1', code: RoleCode.SCHOOL_ADMIN, schoolId: schoolAId, campusId: null, expiresAt: null }],
        lastReauthAt: new Date(),
      },
      delReqId,
      'APPROVE',
      'Approved by admin',
      {},
    );

    const summary = (firstPass as { retentionSummary: { locations: Array<{ store: string; retentionPeriod: string }> } })
      .retentionSummary;
    const stores = summary.locations.map((l) => l.store);
    for (const required of [
      'profile',
      'notes',
      'tutorMessages',
      'portfolios',
      'files',
      'notifications',
      'imports',
      'exports',
      'auditMetadata',
    ]) {
      expect(stores).toContain(required);
    }
    expect(summary.locations.every((l) => l.retentionPeriod === 'needs legal approval')).toBe(true);

    // File deletion failed once so request stays APPROVED with pending key
    const mid = await prisma.dataRequest.findUniqueOrThrow({ where: { id: delReqId } });
    expect(mid.status).toBe(DataRequestStatus.APPROVED);
    expect((mid.pendingFileDeletesJson as string[])).toEqual([delFileKey]);

    // Retry succeeds and marks request COMPLETED
    const retry = await flakySvc.retryPendingFileDeletions();
    expect(retry.processed).toBeGreaterThanOrEqual(1);
    const done = await prisma.dataRequest.findUniqueOrThrow({ where: { id: delReqId } });
    expect(done.status).toBe(DataRequestStatus.COMPLETED);
    expect((done.pendingFileDeletesJson as string[])).toEqual([]);

    // User profile is anonymized and immutable audit event still exists
    const anonUser = await prisma.user.findUniqueOrThrow({ where: { id: delUser.id } });
    expect(anonUser.isAnonymized).toBe(true);
    expect(anonUser.phone).toBeNull();
    expect(anonUser.fullName).toBe('Deleted User');
    const audits = await prisma.auditEvent.count({ where: { entityId: delReqId } });
    expect(audits).toBeGreaterThanOrEqual(2);
  });

  it('6. support tickets: only SUPER_ADMIN assigns, school approves expiring read-only masked access to linked records only, audited on every read', async () => {
    const ticketRes = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        subject: 'Student login issue',
        description: 'Cannot view profile',
        linkedRecords: [{ type: 'USER', id: studentAId }],
      });
    expect(ticketRes.status).toBe(201);
    const ticketId = (ticketRes.body as { id: string }).id;

    // SCHOOL_ADMIN cannot assign support agents (only SUPER_ADMIN)
    const badAssign = await request(app)
      .post(`/api/v1/support/tickets/${ticketId}/assign`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ supportUserId: supportAgentId });
    expect(badAssign.status).toBe(403);

    // SUPER_ADMIN assigns SUPPORT agent
    const assign = await request(app)
      .post(`/api/v1/support/tickets/${ticketId}/assign`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ supportUserId: supportAgentId });
    expect(assign.status).toBe(200);

    // Blocked before school approves access
    const beforeApprove = await request(app)
      .get(`/api/v1/support/tickets/${ticketId}/linked-records`)
      .set('Authorization', `Bearer ${supportAgentToken}`);
    expect(beforeApprove.status).toBe(403);

    // School B admin cannot approve School A's ticket
    const crossApprove = await request(app)
      .post(`/api/v1/support/tickets/${ticketId}/approve-access`)
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({ durationMinutes: 30 });
    expect(crossApprove.status).toBe(403);

    // School A approves access
    const approve = await request(app)
      .post(`/api/v1/support/tickets/${ticketId}/approve-access`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ durationMinutes: 30 });
    expect(approve.status).toBe(200);

    // SUPPORT reads linked records only (masked, readOnly, NO unlinked studentA2)
    const readRes = await request(app)
      .get(`/api/v1/support/tickets/${ticketId}/linked-records`)
      .set('Authorization', `Bearer ${supportAgentToken}`);
    expect(readRes.status).toBe(200);
    const body = readRes.body as {
      readOnly: boolean;
      masked: boolean;
      records: Array<{ type: string; id: string; data: { email: string; phone: string; fullName: string } }>;
    };
    expect(body.readOnly).toBe(true);
    expect(body.masked).toBe(true);
    expect(body.records).toHaveLength(1);
    expect(body.records[0]?.id).toBe(studentAId);
    expect(body.records[0]?.data.email).not.toContain(`p8a-stu-a-${runId}`);
    expect(body.records[0]?.data.phone).not.toBe('9876543210');
    expect(body.records[0]?.data.fullName).not.toBe('Ananya Sharma');
    expect(JSON.stringify(body)).not.toContain(studentA2Id);

    // Read was audited
    const readAuditCount = await prisma.auditEvent.count({
      where: {
        entityType: 'SupportTicket',
        entityId: ticketId,
        action: 'SUPPORT_TICKET_RECORDS_READ',
        actorId: supportAgentId,
      },
    });
    expect(readAuditCount).toBe(1);

    // Revoking access blocks further reads immediately
    const revoke = await request(app)
      .post(`/api/v1/support/tickets/${ticketId}/revoke-access`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(revoke.status).toBe(200);

    const afterRevoke = await request(app)
      .get(`/api/v1/support/tickets/${ticketId}/linked-records`)
      .set('Authorization', `Bearer ${supportAgentToken}`);
    expect(afterRevoke.status).toBe(403);
  });

  it('7. cross-school isolation blocks School A/B access across imports, tickets and data requests', async () => {
    const ticketB = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({
        subject: 'School B issue',
        description: 'Isolated',
        linkedRecords: [{ type: 'USER', id: adminAId }],
      });
    expect(ticketB.status).toBe(201);
    const ticketBId = (ticketB.body as { id: string }).id;

    // School A cannot approve or revoke School B's ticket
    const approveCross = await request(app)
      .post(`/api/v1/support/tickets/${ticketBId}/approve-access`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ durationMinutes: 30 });
    expect(approveCross.status).toBe(403);

    const revokeCross = await request(app)
      .post(`/api/v1/support/tickets/${ticketBId}/revoke-access`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(revokeCross.status).toBe(403);

    // Verify superAdminId is referenced cleanly (lint cleanliness)
    expect(superAdminId.length).toBeGreaterThan(0);
    expect(studentAToken.length).toBeGreaterThan(0);
  });
});
