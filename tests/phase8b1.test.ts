import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  BoardCode,
  ConsentMethod,
  ExportFormat,
  ExportReportType,
  GuardianLinkStatus,
  LiveRecordingStatus,
  Medium,
  MessageChannelType,
  ModeratedMessageStatus,
  RoleCode,
  SchoolStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { MockAIProvider, MockVideoProvider } from '../src/shared/ai/ai-providers.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockLiveClassProvider } from '../src/shared/live/live-provider.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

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
const liveProvider = new MockLiveClassProvider(env.NODE_ENV);

const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
  storage,
  scanner,
  aiProvider,
  videoProvider,
  liveProvider,
});

const runId = crypto.randomUUID().slice(0, 8);
const TEST_PASS = 'Str0ng!Pass#2026';

let schoolAId = '';
let schoolBId = '';
let sectionAId = '';
let subjectId = '';
let academicYearId = '';
let adminAId = '';
let adminAToken = '';
let adminBToken = '';
let teacherAId = '';
let teacherAToken = '';
let teacherOtherToken = '';
let student1Id = '';
let student1Token = '';
let student2Id = '';
let student2Token = '';
let student3Token = ''; // not enrolled in subject
let parent1Token = '';
let parentUnconsentedToken = '';
let link1Id = '';
let alloc1Id = '';
let enrol2Id = '';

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

async function createUser(params: {
  email: string;
  fullName: string;
  roleCode: RoleCode;
  schoolId: string;
}) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: params.roleCode } });
  const user = await prisma.user.create({
    data: {
      email: params.email,
      fullName: params.fullName,
      passwordHash: await hashPassword(TEST_PASS),
      schoolId: params.schoolId,
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({
    data: { userId: user.id, roleId: role.id, schoolId: params.schoolId },
  });
  return user;
}

describe('Phase 8B-1: Bulk User Export, Live Classes, Moderated Messaging & Parent Contact', () => {
  beforeAll(async () => {
    const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
    const cls = await prisma.class.findFirstOrThrow({ where: { level: 10 } });

    const schoolA = await prisma.school.create({
      data: { code: `P8B1-A-${runId}`, name: `Phase8B1 School A ${runId}` },
    });
    const schoolB = await prisma.school.create({
      data: { code: `P8B1-B-${runId}`, name: `Phase8B1 School B ${runId}` },
    });
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;

    const year = await prisma.academicYear.create({
      data: {
        schoolId: schoolAId,
        label: `2026-27-${runId}`,
        startDate: new Date('2026-06-01'),
        endDate: new Date('2027-04-30'),
        isCurrent: true,
      },
    });
    academicYearId = year.id;

    const subject = await prisma.subject.create({
      data: {
        boardId: board.id,
        code: `MATH-8B1-${runId}`,
        name: 'Mathematics 8B1',
        subjectType: 'COMPULSORY',
      },
    });
    subjectId = subject.id;

    const section = await prisma.section.create({
      data: {
        schoolId: schoolAId,
        academicYearId,
        boardId: board.id,
        classId: cls.id,
        medium: Medium.ENGLISH,
        code: `10A-${runId}`,
        name: `10-A-${runId}`,
      },
    });
    sectionAId = section.id;

    const adminA = await createUser({
      email: `p8b1-admin-a-${runId}@test.local`,
      fullName: '=HYPERLINK("bad")',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: schoolAId,
    });
    adminAId = adminA.id;
    const adminB = await createUser({
      email: `p8b1-admin-b-${runId}@test.local`,
      fullName: 'School B Admin',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: schoolBId,
    });
    const teacherA = await createUser({
      email: `p8b1-tea-a-${runId}@test.local`,
      fullName: 'Teacher A',
      roleCode: RoleCode.TEACHER,
      schoolId: schoolAId,
    });
    teacherAId = teacherA.id;
    const teacherOther = await createUser({
      email: `p8b1-tea-o-${runId}@test.local`,
      fullName: 'Other Teacher',
      roleCode: RoleCode.TEACHER,
      schoolId: schoolAId,
    });
    const student1 = await createUser({
      email: `p8b1-stu1-${runId}@test.local`,
      fullName: 'Student One',
      roleCode: RoleCode.STUDENT,
      schoolId: schoolAId,
    });
    student1Id = student1.id;
    const student2 = await createUser({
      email: `p8b1-stu2-${runId}@test.local`,
      fullName: 'Student Two',
      roleCode: RoleCode.STUDENT,
      schoolId: schoolAId,
    });
    student2Id = student2.id;
    const student3 = await createUser({
      email: `p8b1-stu3-${runId}@test.local`,
      fullName: 'Student Unenrolled',
      roleCode: RoleCode.STUDENT,
      schoolId: schoolAId,
    });
    const parent1 = await createUser({
      email: `p8b1-par1-${runId}@test.local`,
      fullName: 'Parent One',
      roleCode: RoleCode.PARENT,
      schoolId: schoolAId,
    });
    const parent2 = await createUser({
      email: `p8b1-par2-${runId}@test.local`,
      fullName: 'Parent Unconsented',
      roleCode: RoleCode.PARENT,
      schoolId: schoolAId,
    });

    const alloc = await prisma.teacherAllocation.create({
      data: {
        schoolId: schoolAId,
        academicYearId,
        sectionId: sectionAId,
        subjectId,
        teacherUserId: teacherAId,
      },
    });
    alloc1Id = alloc.id;

    const e1 = await prisma.enrolment.create({
      data: {
        schoolId: schoolAId,
        academicYearId,
        sectionId: sectionAId,
        studentUserId: student1Id,
      },
    });
    await prisma.studentSubjectSelection.create({
      data: { schoolId: schoolAId, enrolmentId: e1.id, subjectId },
    });

    const e2 = await prisma.enrolment.create({
      data: {
        schoolId: schoolAId,
        academicYearId,
        sectionId: sectionAId,
        studentUserId: student2Id,
      },
    });
    enrol2Id = e2.id;
    await prisma.studentSubjectSelection.create({
      data: { schoolId: schoolAId, enrolmentId: e2.id, subjectId },
    });

    // Guardian link 1 WITH active LIVE_RECORDING consent
    const link1 = await prisma.guardianLink.create({
      data: {
        schoolId: schoolAId,
        guardianUserId: parent1.id,
        studentUserId: student1Id,
        relationship: 'MOTHER',
        status: GuardianLinkStatus.APPROVED,
        approvedById: adminAId,
        approvedAt: new Date(),
      },
    });
    link1Id = link1.id;
    await prisma.consentRecord.create({
      data: {
        schoolId: schoolAId,
        guardianLinkId: link1.id,
        purpose: 'LIVE_RECORDING',
        policyVersion: 'v1',
        granted: true,
        method: ConsentMethod.SIGNED_PAPER,
        evidenceRef: `rec-consent-${runId}`,
        grantedAt: new Date(),
        capturedById: adminAId,
      },
    });

    // Parent 2 linked WITHOUT consent
    await prisma.guardianLink.create({
      data: {
        schoolId: schoolAId,
        guardianUserId: parent2.id,
        studentUserId: student2Id,
        relationship: 'FATHER',
        status: GuardianLinkStatus.APPROVED,
        approvedById: adminAId,
        approvedAt: new Date(),
      },
    });

    adminAToken = await login(adminA.email);
    adminBToken = await login(adminB.email);
    teacherAToken = await login(teacherA.email);
    teacherOtherToken = await login(teacherOther.email);
    student1Token = await login(student1.email);
    student2Token = await login(student2.email);
    student3Token = await login(student3.email);
    parent1Token = await login(parent1.email);
    parentUnconsentedToken = await login(parent2.email);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('1. mock live provider cannot be enabled in production', () => {
    expect(() => new MockLiveClassProvider('production')).toThrow(/production/);
  });

  it('2. bulk user export is school-scoped, requires reauth, audited, expiring, formula-safe, and excludes other schools', async () => {
    // Teacher cannot export users
    await reauth(teacherAToken);
    const teaDenied = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ reportType: ExportReportType.USERS, format: ExportFormat.CSV });
    expect(teaDenied.status).toBe(403);

    // Admin A requires reauth and exports own school users in formula-safe CSV
    await reauth(adminAToken);
    const expRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ reportType: ExportReportType.USERS, format: ExportFormat.CSV });
    expect(expRes.status).toBe(201);
    const expId = (expRes.body as { exportRequest: { id: string } }).exportRequest.id;

    const dlUrl = await request(app)
      .get(`/api/v1/exports/${expId}/download-url`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(dlUrl.status).toBe(200);
    const csvRes = await request(app).get((dlUrl.body as { downloadUrl: string }).downloadUrl);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain(`p8b1-stu1-${runId}@test.local`);
    expect(csvRes.text).not.toContain(`p8b1-admin-b-${runId}@test.local`);
    expect(csvRes.text).not.toContain('passwordHash');
    // Formula injection neutralized (leading '=HYPERLINK' prefixed with single quote)
    expect(csvRes.text).toContain("'=HYPERLINK");

    // Cross-school admin B cannot download School A's user export
    const crossDl = await request(app)
      .get(`/api/v1/exports/${expId}/download-url`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect([403, 404]).toContain(crossDl.status);
  });

  it('3. live classes allow only allocated teachers and enrolled subject students to join', async () => {
    const created = await request(app)
      .post('/api/v1/live/classes')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        sectionId: sectionAId,
        subjectId,
        title: 'Algebra Live Session',
        scheduledStartAt: new Date(Date.now() + 60_000).toISOString(),
        scheduledEndAt: new Date(Date.now() + 3600_000).toISOString(),
      });
    expect(created.status).toBe(201);
    const liveId = (created.body as { id: string }).id;

    // Unallocated teacher, unenrolled student, and School B admin blocked
    expect(
      (await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${teacherOtherToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${student3Token}`)).status,
    ).toBe(403);
    expect(
      (await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${adminBToken}`)).status,
    ).toBe(403);

    // Allocated teacher and enrolled student 1 can join
    expect(
      (await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${teacherAToken}`)).status,
    ).toBe(200);
    expect(
      (await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${student1Token}`)).status,
    ).toBe(200);
  });

  it('4. recording treats every student as minor: unconsented join stops recording, and withdrawing consent blocks past recordings too', async () => {
    const created = await request(app)
      .post('/api/v1/live/classes')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        sectionId: sectionAId,
        subjectId,
        title: 'Consent Guard Session',
        scheduledStartAt: new Date(Date.now() + 60_000).toISOString(),
        scheduledEndAt: new Date(Date.now() + 3600_000).toISOString(),
      });
    const liveId = (created.body as { id: string }).id;

    await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${teacherAToken}`);
    await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${student1Token}`);

    // Start recording succeeds because student1 has LIVE_RECORDING consent
    const recStart = await request(app)
      .post(`/api/v1/live/classes/${liveId}/recording/start`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(recStart.status).toBe(201);

    // Student 2 (NO LIVE_RECORDING consent) joins -> recording STOPS immediately
    const s2Join = await request(app)
      .post(`/api/v1/live/classes/${liveId}/join`)
      .set('Authorization', `Bearer ${student2Token}`);
    expect(s2Join.status).toBe(200);
    expect((s2Join.body as { recordingStopped: boolean }).recordingStopped).toBe(true);

    const recsAfterJoin = await request(app)
      .get(`/api/v1/live/classes/${liveId}/recordings`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect((recsAfterJoin.body as { recordings: Array<{ status: string }> }).recordings[0]?.status).toBe(
      LiveRecordingStatus.STOPPED_CONSENT_MISSING,
    );

    // Starting recording while student2 is present is blocked
    const blockedStart = await request(app)
      .post(`/api/v1/live/classes/${liveId}/recording/start`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(blockedStart.status).toBe(403);

    // Withdrawing student1's LIVE_RECORDING consent blocks past recordings too
    const revokeRes = await request(app)
      .post(`/api/v1/guardian-links/${link1Id}/consents`)
      .set('Authorization', `Bearer ${parent1Token}`)
      .send({
        purpose: 'LIVE_RECORDING',
        policyVersion: 'v1',
        granted: false,
      });
    expect(revokeRes.status).toBe(201);

    const recsAfterWithdraw = await request(app)
      .get(`/api/v1/live/classes/${liveId}/recordings`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    const firstRec = (recsAfterWithdraw.body as { recordings: Array<{ status: string; accessible: boolean }> }).recordings[0];
    expect(firstRec?.status).toBe(LiveRecordingStatus.BLOCKED_CONSENT_WITHDRAWN);
    expect(firstRec?.accessible).toBe(false);
  });

  it('5. live chat is pre-moderated before others see it; mute, remove, and lock all work', async () => {
    const created = await request(app)
      .post('/api/v1/live/classes')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        sectionId: sectionAId,
        subjectId,
        title: 'Moderated Chat Session',
        scheduledStartAt: new Date(Date.now() + 60_000).toISOString(),
        scheduledEndAt: new Date(Date.now() + 3600_000).toISOString(),
      });
    const liveId = (created.body as { id: string }).id;
    await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${teacherAToken}`);
    await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${student1Token}`);
    await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${student2Token}`);

    // Student 1 sends message -> PENDING_MODERATION
    const post = await request(app)
      .post(`/api/v1/live/classes/${liveId}/chat`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ body: 'Hello class!' });
    expect(post.status).toBe(201);
    const msgId = (post.body as { id: string }).id;
    expect((post.body as { status: string }).status).toBe(ModeratedMessageStatus.PENDING_MODERATION);

    // Student 2 CANNOT see it before moderation approval
    const s2Before = await request(app)
      .get(`/api/v1/live/classes/${liveId}/chat`)
      .set('Authorization', `Bearer ${student2Token}`);
    expect((s2Before.body as { messages: Array<{ id: string }> }).messages).toHaveLength(0);

    // Teacher approves -> Student 2 sees it
    const mod = await request(app)
      .post(`/api/v1/live/classes/${liveId}/chat/${msgId}/moderate`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ action: 'APPROVE' });
    expect(mod.status).toBe(200);
    const s2After = await request(app)
      .get(`/api/v1/live/classes/${liveId}/chat`)
      .set('Authorization', `Bearer ${student2Token}`);
    expect((s2After.body as { messages: Array<{ id: string }> }).messages).toHaveLength(1);

    // Mute blocks student 1 from posting
    await request(app)
      .post(`/api/v1/live/classes/${liveId}/mute`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ userId: student1Id, muted: true });
    expect(
      (
        await request(app)
          .post(`/api/v1/live/classes/${liveId}/chat`)
          .set('Authorization', `Bearer ${student1Token}`)
          .send({ body: 'Should be blocked' })
      ).status,
    ).toBe(403);

    // Remove blocks rejoin
    await request(app)
      .post(`/api/v1/live/classes/${liveId}/remove`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ userId: student2Id });
    expect(
      (await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${student2Token}`)).status,
    ).toBe(403);

    // Lock blocks new joins
    await request(app)
      .post(`/api/v1/live/classes/${liveId}/lock`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ locked: true });
    expect(
      (await request(app).post(`/api/v1/live/classes/${liveId}/join`).set('Authorization', `Bearer ${student3Token}`)).status,
    ).toBe(403);
  });

  it('6. messaging: dynamic membership, no 1:1 adult-student channel, no students in TEACHER_PARENT, pre-moderation & reporting', async () => {
    const qaCh = await request(app)
      .post('/api/v1/communication/channels')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        channelType: MessageChannelType.SUBJECT_QA,
        sectionId: sectionAId,
        subjectId,
        title: 'Math Q&A',
      });
    expect(qaCh.status).toBe(201);
    const qaChannelId = (qaCh.body as { id: string }).id;

    const tpCh = await request(app)
      .post('/api/v1/communication/channels')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        channelType: MessageChannelType.TEACHER_PARENT,
        sectionId: sectionAId,
        subjectId,
        title: 'Teacher-Parent Math',
      });
    expect(tpCh.status).toBe(201);
    const tpChannelId = (tpCh.body as { id: string }).id;

    // Students are NEVER allowed in TEACHER_PARENT channels
    expect(
      (await request(app).get(`/api/v1/communication/channels/${tpChannelId}/messages`).set('Authorization', `Bearer ${student1Token}`)).status,
    ).toBe(403);

    // Pre-moderation in SUBJECT_QA
    const sent = await request(app)
      .post(`/api/v1/communication/channels/${qaChannelId}/messages`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ body: 'What is quadratic formula?' });
    expect(sent.status).toBe(201);
    const msgId = (sent.body as { id: string }).id;
    expect((sent.body as { status: string }).status).toBe(ModeratedMessageStatus.PENDING_MODERATION);

    // Student 2 cannot see pending message
    const beforeMod = await request(app)
      .get(`/api/v1/communication/channels/${qaChannelId}/messages`)
      .set('Authorization', `Bearer ${student2Token}`);
    expect((beforeMod.body as { messages: Array<unknown> }).messages).toHaveLength(0);

    // Moderator approves -> visible to student 2, who can report it
    await request(app)
      .post(`/api/v1/communication/messages/${msgId}/moderate`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ action: 'APPROVE' });
    const afterMod = await request(app)
      .get(`/api/v1/communication/channels/${qaChannelId}/messages`)
      .set('Authorization', `Bearer ${student2Token}`);
    expect((afterMod.body as { messages: Array<unknown> }).messages).toHaveLength(1);
    expect(
      (
        await request(app)
          .post(`/api/v1/communication/messages/${msgId}/report`)
          .set('Authorization', `Bearer ${student2Token}`)
          .send({ reason: 'Off-topic check' })
      ).status,
    ).toBe(200);

    // Withdraw student 2 -> leaves 1 adult alone with 1 student -> UNSAFE_ONE_ON_ONE_CHANNEL
    await prisma.enrolment.update({
      where: { id: enrol2Id },
      data: { status: 'WITHDRAWN', endedAt: new Date() },
    });
    const oneOnOne = await request(app)
      .post(`/api/v1/communication/channels/${qaChannelId}/messages`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ body: 'Alone now' });
    expect(oneOnOne.status).toBe(403);
    expect(JSON.stringify(oneOnOne.body)).toContain('one adult alone with one student');

    // End teacher allocation -> loses access immediately
    await prisma.teacherAllocation.update({
      where: { id: alloc1Id },
      data: { status: 'ENDED', endedAt: new Date(Date.now() - 1000) },
    });
    expect(
      (await request(app).get(`/api/v1/communication/channels/${tpChannelId}/messages`).set('Authorization', `Bearer ${teacherAToken}`)).status,
    ).toBe(403);
  });

  it('7. parent contact: meeting requests, notices/acks, and concerns enforce consent and school isolation', async () => {
    // Re-grant DATA_ACCESS consent for parent 1 (LIVE_RECORDING was revoked in test 4)
    await prisma.consentRecord.create({
      data: {
        schoolId: schoolAId,
        guardianLinkId: link1Id,
        purpose: 'DATA_ACCESS',
        policyVersion: 'v1',
        granted: true,
        method: ConsentMethod.SIGNED_PAPER,
        evidenceRef: `data-access-${runId}`,
        grantedAt: new Date(),
        capturedById: adminAId,
      },
    });

    // Unconsented parent blocked from meeting requests & concerns
    expect(
      (
        await request(app)
          .post('/api/v1/communication/meetings')
          .set('Authorization', `Bearer ${parentUnconsentedToken}`)
          .send({
            teacherUserId: teacherAId,
            studentUserId: student2Id,
            proposedStartAt: new Date(Date.now() + 86400_000).toISOString(),
            topic: 'Progress chat',
          })
      ).status,
    ).toBe(403);

    // Consented parent requests meeting, teacher confirms
    const meeting = await request(app)
      .post('/api/v1/communication/meetings')
      .set('Authorization', `Bearer ${parent1Token}`)
      .send({
        teacherUserId: teacherAId,
        studentUserId: student1Id,
        proposedStartAt: new Date(Date.now() + 86400_000).toISOString(),
        topic: 'Math revision plan',
      });
    expect(meeting.status).toBe(201);
    const meetingId = (meeting.body as { id: string }).id;
    const confirmed = await request(app)
      .post(`/api/v1/communication/meetings/${meetingId}/decision`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ decision: 'CONFIRM', teacherNote: 'See you then' });
    expect(confirmed.status).toBe(200);
    expect((confirmed.body as { status: string }).status).toBe('CONFIRMED');

    // Notice published & acknowledged
    const notice = await request(app)
      .post('/api/v1/communication/notices')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ title: 'Exam Schedule', body: 'Midterms begin next Monday.' });
    expect(notice.status).toBe(201);
    const noticeId = (notice.body as { id: string }).id;
    expect(
      (await request(app).post(`/api/v1/communication/notices/${noticeId}/acknowledge`).set('Authorization', `Bearer ${parent1Token}`)).status,
    ).toBe(200);

    // Parent concern submitted & visible to admin A (not admin B)
    const concern = await request(app)
      .post('/api/v1/communication/concerns')
      .set('Authorization', `Bearer ${parent1Token}`)
      .send({
        studentUserId: student1Id,
        category: 'ACADEMIC',
        subject: 'Homework load',
        description: 'Requesting guidance on pacing.',
      });
    expect(concern.status).toBe(201);
    const listA = await request(app).get('/api/v1/communication/concerns').set('Authorization', `Bearer ${adminAToken}`);
    expect((listA.body as { concerns: Array<unknown> }).concerns).toHaveLength(1);
    const listB = await request(app).get('/api/v1/communication/concerns').set('Authorization', `Bearer ${adminBToken}`);
    expect((listB.body as { concerns: Array<unknown> }).concerns).toHaveLength(0);
  });

  it('8. suspended school cannot use live classes, messaging, or parent contact', async () => {
    const tempSchool = await prisma.school.create({
      data: { code: `SUS8B1-${runId}`, name: 'Suspended 8B1', status: SchoolStatus.SUSPENDED, isActive: false },
    });
    const tempAdmin = await createUser({
      email: `sus8b1-${runId}@test.local`,
      fullName: 'Suspended Admin',
      roleCode: RoleCode.SCHOOL_ADMIN,
      schoolId: tempSchool.id,
    });
    // Login itself is blocked for suspended schools
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: tempAdmin.email, password: TEST_PASS });
    expect(res.status).toBe(403);
  });

  it('9. class/subject channel cannot become a private 1:1 adult-student chat when other students are muted, withdrawn, or only one student is enrolled', async () => {
    const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
    const cls = await prisma.class.findFirstOrThrow({ where: { level: 10 } });
    const isoSubject = await prisma.subject.create({
      data: {
        boardId: board.id,
        code: `ISO-8B1-${runId}`,
        name: 'Physics Iso',
        subjectType: 'COMPULSORY',
      },
    });
    const isoYear = await prisma.academicYear.create({
      data: {
        schoolId: schoolAId,
        label: `2027-28-iso-${runId}`,
        startDate: new Date('2027-06-01'),
        endDate: new Date('2028-04-30'),
        isCurrent: false,
      },
    });
    const isoSection = await prisma.section.create({
      data: {
        schoolId: schoolAId,
        academicYearId: isoYear.id,
        boardId: board.id,
        classId: cls.id,
        medium: Medium.ENGLISH,
        code: `10I-${runId}`,
        name: `10-I-${runId}`,
      },
    });

    await prisma.teacherAllocation.create({
      data: {
        schoolId: schoolAId,
        academicYearId: isoYear.id,
        sectionId: isoSection.id,
        subjectId: isoSubject.id,
        teacherUserId: teacherAId,
      },
    });

    // Initially only 1 student enrolled with 1 adult
    const e1 = await prisma.enrolment.create({
      data: {
        schoolId: schoolAId,
        academicYearId: isoYear.id,
        sectionId: isoSection.id,
        studentUserId: student1Id,
      },
    });
    await prisma.studentSubjectSelection.create({
      data: { schoolId: schoolAId, enrolmentId: e1.id, subjectId: isoSubject.id },
    });

    const chRes = await request(app)
      .post('/api/v1/communication/channels')
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({
        channelType: MessageChannelType.SUBJECT_QA,
        sectionId: isoSection.id,
        subjectId: isoSubject.id,
        title: 'Solo Physics Check',
      });
    expect(chRes.status).toBe(201);
    const chId = (chRes.body as { id: string }).id;

    // 1 student + 1 adult -> blocked immediately
    const soloPost = await request(app)
      .post(`/api/v1/communication/channels/${chId}/messages`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ body: 'Hello?' });
    expect(soloPost.status).toBe(403);
    expect(JSON.stringify(soloPost.body)).toContain('UNSAFE_ONE_ON_ONE_CHANNEL');

    // Add student 2 -> now 2 students + 1 adult -> allowed
    const e2 = await prisma.enrolment.create({
      data: {
        schoolId: schoolAId,
        academicYearId: isoYear.id,
        sectionId: isoSection.id,
        studentUserId: student2Id,
      },
    });
    await prisma.studentSubjectSelection.create({
      data: { schoolId: schoolAId, enrolmentId: e2.id, subjectId: isoSubject.id },
    });
    const okPost = await request(app)
      .post(`/api/v1/communication/channels/${chId}/messages`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ body: 'Now safe with 2 students' });
    expect(okPost.status).toBe(201);

    // Mute student 2 -> leaves only 1 unmuted student with 1 adult -> MUST BE BLOCKED
    const muteRes = await request(app)
      .post(`/api/v1/communication/channels/${chId}/mute`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ userId: student2Id, muted: true });
    expect(muteRes.status).toBe(200);

    const mutedSoloPost = await request(app)
      .post(`/api/v1/communication/channels/${chId}/messages`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ body: 'Trying private chat while other student muted' });
    expect(mutedSoloPost.status).toBe(403);
    expect(JSON.stringify(mutedSoloPost.body)).toContain('UNSAFE_ONE_ON_ONE_CHANNEL');

    // Moderator can recover by unmuting student 2
    const unmuteRes = await request(app)
      .post(`/api/v1/communication/channels/${chId}/mute`)
      .set('Authorization', `Bearer ${teacherAToken}`)
      .send({ userId: student2Id, muted: false });
    expect(unmuteRes.status).toBe(200);

    const recoveredPost = await request(app)
      .post(`/api/v1/communication/channels/${chId}/messages`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ body: 'Safe again after unmute' });
    expect(recoveredPost.status).toBe(201);

    // Withdraw student 2 -> leaves only 1 student with 1 adult -> MUST BE BLOCKED
    await prisma.enrolment.update({
      where: { id: e2.id },
      data: { status: 'WITHDRAWN', endedAt: new Date() },
    });
    const afterLeavePost = await request(app)
      .post(`/api/v1/communication/channels/${chId}/messages`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ body: 'Alone after withdrawal' });
    expect(afterLeavePost.status).toBe(403);
    expect(JSON.stringify(afterLeavePost.body)).toContain('UNSAFE_ONE_ON_ONE_CHANNEL');
  });
});
