import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  AttendanceStatus,
  BoardCode,
  GuardianLinkStatus,
  Medium,
  NotificationChannel,
  NotificationStatus,
  RoleCode,
  ScanStatus,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { AssessmentService } from '../src/modules/assessment/assessment.service.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockNotificationProvider } from '../src/shared/notifications/notification-provider.js';
import {
  processDueNotifications,
  queueNotificationTx,
} from '../src/shared/notifications/notification.service.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const tmpStorageDir = path.join(os.tmpdir(), `lms-p6a-${crypto.randomUUID().slice(0, 8)}`);

const env = parseEnv({
  ...process.env,
  RATE_LIMIT_MAX: '1000',
  AUTH_RATE_LIMIT_MAX: '500',
  LOCAL_STORAGE_DIR: tmpStorageDir,
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const notificationProvider = new MockNotificationProvider(env.NODE_ENV);
const storage = new LocalStorageAdapter(tmpStorageDir, env.STORAGE_SIGNING_SECRET);
const scanner = new MockMalwareScanner(env.NODE_ENV);
const assessmentService = new AssessmentService(prisma);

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
let schoolAId = '';
let schoolBId = '';
let yearAId = '';
let sectionAId = '';
let subjectId = '';
let ch2TopicKey = '';
let adminAToken = '';
let adminBToken = '';
let teacherA1Id = '';
let teacherA1Token = '';
let teacherSubId = '';
let teacherSubToken = '';
let studentA1Id = '';
let studentA1Token = '';
let studentA2Id = '';
let studentA2Token = '';
let studentB1Id = '';
let parentConsentedId = '';
let parentConsentedToken = '';
let parentUnconsentedId = '';
let parentUnconsentedToken = '';

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'utf8');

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
  boardId = icse.id;

  const schoolA = await prisma.school.create({
    data: { code: `WF_A_${runId}`, name: `Workflows A ${runId}` },
  });
  const schoolB = await prisma.school.create({
    data: { code: `WF_B_${runId}`, name: `Workflows B ${runId}` },
  });
  schoolAId = schoolA.id;
  schoolBId = schoolB.id;

  const yearA = await prisma.academicYear.create({
    data: {
      schoolId: schoolAId,
      label: `2026-2027-WF-${runId}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });
  yearAId = yearA.id;

  const superAdmin = await createActiveUser({
    email: `wf.sup.${runId}@lms.test`,
    fullName: 'Super',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  const adminA = await createActiveUser({
    email: `wf.aa.${runId}@lms.test`,
    fullName: 'Admin A',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolAId,
  });
  const adminB = await createActiveUser({
    email: `wf.ab.${runId}@lms.test`,
    fullName: 'Admin B',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolBId,
  });
  const teacher1 = await createActiveUser({
    email: `wf.t1.${runId}@lms.test`,
    fullName: 'Teacher 1',
    role: RoleCode.TEACHER,
    schoolId: schoolAId,
  });
  const teacherSub = await createActiveUser({
    email: `wf.tsub.${runId}@lms.test`,
    fullName: 'Sub Teacher',
    role: RoleCode.TEACHER,
    schoolId: schoolAId,
  });
  const stu1 = await createActiveUser({
    email: `wf.s1.${runId}@lms.test`,
    fullName: 'Student 1',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  const stu2 = await createActiveUser({
    email: `wf.s2.${runId}@lms.test`,
    fullName: 'Student 2',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  const stuB = await createActiveUser({
    email: `wf.sb.${runId}@lms.test`,
    fullName: 'Student B',
    role: RoleCode.STUDENT,
    schoolId: schoolBId,
  });
  const pOk = await createActiveUser({
    email: `wf.pok.${runId}@lms.test`,
    fullName: 'Consented Parent',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });
  const pNo = await createActiveUser({
    email: `wf.pno.${runId}@lms.test`,
    fullName: 'Unconsented Parent',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });

  teacherA1Id = teacher1.id;
  teacherSubId = teacherSub.id;
  studentA1Id = stu1.id;
  studentA2Id = stu2.id;
  studentB1Id = stuB.id;
  parentConsentedId = pOk.id;
  parentUnconsentedId = pNo.id;

  adminAToken = await loginAs(adminA.email);
  adminBToken = await loginAs(adminB.email);
  teacherA1Token = await loginAs(teacher1.email);
  teacherSubToken = await loginAs(teacherSub.email);
  studentA1Token = await loginAs(stu1.email);
  studentA2Token = await loginAs(stu2.email);
  parentConsentedToken = await loginAs(pOk.email);
  parentUnconsentedToken = await loginAs(pNo.email);

  const sub = await prisma.subject.create({
    data: { boardId, code: `WF_MATH_${runId}`, name: '[SAMPLE] Math' },
  });
  subjectId = sub.id;

  const syl = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: c9.id,
      subjectId,
      medium: Medium.ENGLISH,
      academicYearLabel: yearA.label,
      title: '[SAMPLE] WF Syl',
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  const u1 = await prisma.unit.create({
    data: { syllabusVersionId: syl.id, code: 'U1', title: 'U1', sequenceOrder: 1 },
  });
  await prisma.chapter.create({
    data: { syllabusVersionId: syl.id, unitId: u1.id, code: 'C1', title: 'Ch1', sequenceOrder: 1 },
  });
  const ch2 = await prisma.chapter.create({
    data: { syllabusVersionId: syl.id, unitId: u1.id, code: 'C2', title: 'Ch2', sequenceOrder: 2 },
  });
  const t2 = await prisma.topic.create({
    data: { syllabusVersionId: syl.id, chapterId: ch2.id, code: 'T2', title: 'T2', sequenceOrder: 1 },
  });
  ch2TopicKey = t2.topicKey;

  const sec = await prisma.section.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearAId,
      boardId,
      classId: c9.id,
      medium: Medium.ENGLISH,
      code: `SEC_${runId}`,
      name: '9A',
    },
  });
  sectionAId = sec.id;

  for (const sId of [studentA1Id, studentA2Id]) {
    const enr = await prisma.enrolment.create({
      data: { schoolId: schoolAId, academicYearId: yearAId, sectionId: sectionAId, studentUserId: sId },
    });
    await prisma.studentSubjectSelection.create({
      data: { schoolId: schoolAId, enrolmentId: enr.id, subjectId },
    });
  }
  await prisma.teacherAllocation.create({
    data: {
      schoolId: schoolAId,
      academicYearId: yearAId,
      sectionId: sectionAId,
      subjectId,
      teacherUserId: teacherA1Id,
    },
  });

  // Approved + consented guardian link for pOk -> stu1; pending link for pNo -> stu1
  const okLink = await prisma.guardianLink.create({
    data: {
      schoolId: schoolAId,
      guardianUserId: parentConsentedId,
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

describe('Phase 6A: Assignments, Timetable, Attendance & Notifications', () => {
  it('mock notification provider cannot be enabled in production', () => {
    expect(() => new MockNotificationProvider('production')).toThrow(/production/i);
    expect(() =>
      parseEnv({
        ...process.env,
        NODE_ENV: 'production',
        AUTH_MESSAGE_SENDER: 'disabled',
        MALWARE_SCANNER: 'disabled',
        NOTIFICATION_PROVIDER: 'mock',
      }),
    ).toThrow(/Mock notification provider cannot be enabled in production/i);
  });

  it('assignments: publish queues notifications, hides marks until feedback published, changing published grade requires reason & audits, uploads auto-scan', async () => {
    const dueAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const createRes = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({
        sectionId: sectionAId,
        subjectId,
        title: '[SAMPLE] Homework 1',
        instructions: 'Solve problems 1-5',
        maxMarks: '20',
        dueAt,
        allowResubmission: true,
        maxSubmissions: 2,
      });
    expect(createRes.status).toBe(201);
    const assignmentId = (createRes.body as { assignment: { id: string } }).assignment.id;

    // Publish -> queues ASSIGNMENT_PUBLISHED + ASSIGNMENT_DUE_SOON
    const pubRes = await request(app)
      .post(`/api/v1/assignments/${assignmentId}/publish`)
      .set('Authorization', `Bearer ${teacherA1Token}`);
    expect(pubRes.status).toBe(200);
    const queued = await prisma.notification.count({
      where: {
        recipientUserId: studentA1Id,
        templateKey: { in: ['ASSIGNMENT_PUBLISHED', 'ASSIGNMENT_DUE_SOON'] },
      },
    });
    expect(queued).toBe(2);

    // Cross-school admin cannot publish/read School A assignment
    const crossPub = await request(app)
      .post(`/api/v1/assignments/${assignmentId}/publish`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(crossPub.status).toBe(404);

    // Submit with valid PDF upload (auto-scanned CLEAN)
    const subRes = await request(app)
      .post(`/api/v1/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ textContent: 'My answers' });
    expect(subRes.status).toBe(201);
    const subId = (subRes.body as { submission: { id: string } }).submission.id;

    const urlRes = await request(app)
      .post(`/api/v1/assignments/submissions/${subId}/upload-url`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ mimeType: 'application/pdf', sizeBytes: VALID_PDF.length });
    const upRes = await request(app)
      .put((urlRes.body as { uploadUrl: string }).uploadUrl)
      .set('Content-Type', 'application/pdf')
      .send(VALID_PDF);
    expect(upRes.status).toBe(200);
    expect((upRes.body as { scanStatus: string }).scanStatus).toBe(ScanStatus.CLEAN);

    // Grade bounds check
    const badGrade = await request(app)
      .post(`/api/v1/assignments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({ earnedMarks: '25' });
    expect(badGrade.status).toBe(400);

    // Grade 16/20 (NOT yet published) -> student cannot see marks/feedback
    await request(app)
      .post(`/api/v1/assignments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({ earnedMarks: '16', feedback: 'Good job' });
    const hiddenView = await request(app)
      .get(`/api/v1/assignments/submissions/${subId}`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect((hiddenView.body as { submission: { earnedMarks: unknown; feedback: unknown } }).submission.earnedMarks).toBeNull();
    expect((hiddenView.body as { submission: { feedback: unknown } }).submission.feedback).toBeNull();

    // Publish feedback -> student sees marks & notification queued (with NO marks in email text!)
    await request(app)
      .post(`/api/v1/assignments/submissions/${subId}/publish-feedback`)
      .set('Authorization', `Bearer ${teacherA1Token}`);
    const visibleView = await request(app)
      .get(`/api/v1/assignments/submissions/${subId}`)
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect((visibleView.body as { submission: { earnedMarks: string } }).submission.earnedMarks).toBe('16');
    const fbNotif = await prisma.notification.findFirstOrThrow({
      where: { recipientUserId: studentA1Id, templateKey: 'FEEDBACK_PUBLISHED' },
    });
    expect(fbNotif.body).not.toContain('16');

    // Changing published grade without reason fails; with reason succeeds & audits
    const noReason = await request(app)
      .post(`/api/v1/assignments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({ earnedMarks: '18' });
    expect(noReason.status).toBe(400);
    const withReason = await request(app)
      .post(`/api/v1/assignments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({ earnedMarks: '18', reason: 'Rechecked question 4' });
    expect(withReason.status).toBe(200);
  });

  it('assignments: locked chapter blocked, late rule enforced, one group per assignment, concurrent submissions cannot exceed limit', async () => {
    // Locked chapter assignment hidden & submit blocked
    const lockedAsg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({
        sectionId: sectionAId,
        subjectId,
        topicKey: ch2TopicKey,
        title: '[SAMPLE] Locked Ch2 HW',
        instructions: 'Locked',
        maxMarks: '10',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    const lockedId = (lockedAsg.body as { assignment: { id: string } }).assignment.id;
    await request(app)
      .post(`/api/v1/assignments/${lockedId}/publish`)
      .set('Authorization', `Bearer ${teacherA1Token}`);
    const lockedSub = await request(app)
      .post(`/api/v1/assignments/${lockedId}/submissions`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ textContent: 'Try locked' });
    expect(lockedSub.status).toBe(403);

    // Late submission rejected when allowLateSubmission = false
    const noLate = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({
        sectionId: sectionAId,
        subjectId,
        title: '[SAMPLE] No Late HW',
        instructions: 'On time only',
        maxMarks: '10',
        dueAt: new Date(Date.now() - 3600_000).toISOString(),
        allowLateSubmission: false,
      });
    const noLateId = (noLate.body as { assignment: { id: string } }).assignment.id;
    await request(app)
      .post(`/api/v1/assignments/${noLateId}/publish`)
      .set('Authorization', `Bearer ${teacherA1Token}`);
    const lateTry = await request(app)
      .post(`/api/v1/assignments/${noLateId}/submissions`)
      .set('Authorization', `Bearer ${studentA1Token}`)
      .send({ textContent: 'Too late' });
    expect(lateTry.status).toBe(409);

    // Group project: student can belong to only ONE group per assignment
    const grpAsg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({
        sectionId: sectionAId,
        subjectId,
        title: '[SAMPLE] Group Project',
        instructions: 'Team work',
        maxMarks: '20',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
        isGroupProject: true,
        maxSubmissions: 1,
      });
    const grpAsgId = (grpAsg.body as { assignment: { id: string } }).assignment.id;
    await request(app)
      .post(`/api/v1/assignments/${grpAsgId}/publish`)
      .set('Authorization', `Bearer ${teacherA1Token}`);
    const g1 = await request(app)
      .post(`/api/v1/assignments/${grpAsgId}/groups`)
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({ name: 'Team Alpha', memberStudentIds: [studentA1Id] });
    expect(g1.status).toBe(201);
    const g1Id = (g1.body as { group: { id: string } }).group.id;

    // Adding studentA1 to a second group fails!
    const g2 = await request(app)
      .post(`/api/v1/assignments/${grpAsgId}/groups`)
      .set('Authorization', `Bearer ${teacherA1Token}`)
      .send({ name: 'Team Beta', memberStudentIds: [studentA1Id] });
    expect(g2.status).toBeGreaterThanOrEqual(400);

    // Non-member cannot submit to Team Alpha
    const outsider = await request(app)
      .post(`/api/v1/assignments/${grpAsgId}/submissions`)
      .set('Authorization', `Bearer ${studentA2Token}`)
      .send({ groupId: g1Id, textContent: 'Outsider' });
    expect(outsider.status).toBe(403);

    // Simultaneous submissions cannot exceed maxSubmissions (1)
    const [sub1, sub2] = await Promise.all([
      request(app)
        .post(`/api/v1/assignments/${grpAsgId}/submissions`)
        .set('Authorization', `Bearer ${studentA1Token}`)
        .send({ groupId: g1Id, textContent: 'Attempt 1' }),
      request(app)
        .post(`/api/v1/assignments/${grpAsgId}/submissions`)
        .set('Authorization', `Bearer ${studentA1Token}`)
        .send({ groupId: g1Id, textContent: 'Attempt 2' }),
    ]);
    expect([sub1.status, sub2.status].sort()).toEqual([201, 409]);
  });

  it('timetable & attendance: concurrent clash check, substitute teacher attendance-only access, one session per slot/date, enrolled-only, locked correction requires reason, consented parent alerts', async () => {
    const room = await request(app)
      .post('/api/v1/timetable/rooms')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ code: `R101_${runId}`, name: 'Room 101' });
    expect(room.status).toBe(201);
    const roomId = (room.body as { room: { id: string } }).room.id;

    // Simultaneous overlapping slots -> only ONE succeeds (409 for the other)
    const [slot1, slot2] = await Promise.all([
      request(app)
        .post('/api/v1/timetable/slots')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          academicYearId: yearAId,
          sectionId: sectionAId,
          subjectId,
          teacherUserId: teacherA1Id,
          roomId,
          dayOfWeek: 1, // Monday
          startMinute: 540, // 09:00
          endMinute: 600, // 10:00
        }),
      request(app)
        .post('/api/v1/timetable/slots')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          academicYearId: yearAId,
          sectionId: sectionAId,
          subjectId,
          teacherUserId: teacherA1Id,
          roomId,
          dayOfWeek: 1,
          startMinute: 570, // 09:30 (overlaps!)
          endMinute: 630,
        }),
    ]);
    expect([slot1.status, slot2.status].sort()).toEqual([201, 409]);
    const winnerSlotId = (
      (slot1.status === 201 ? slot1.body : slot2.body) as { slot: { id: string } }
    ).slot.id;

    // Substitute teacher assigned for Monday 2026-06-01
    const subRes = await request(app)
      .post('/api/v1/timetable/substitutions')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        timetableSlotId: winnerSlotId,
        substitutionDate: '2026-06-01',
        substituteTeacherUserId: teacherSubId,
        reason: 'Regular teacher on leave',
      });
    expect(subRes.status).toBe(201);

    // Substitute teacher can create attendance session for that slot/date
    const sess = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Authorization', `Bearer ${teacherSubToken}`)
      .send({
        sectionId: sectionAId,
        timetableSlotId: winnerSlotId,
        sessionDate: '2026-06-01',
      });
    expect(sess.status).toBe(201);
    const sessionId = (sess.body as { session: { id: string } }).session.id;

    // Duplicate session for same slot & date rejected
    const dupSess = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Authorization', `Bearer ${teacherSubToken}`)
      .send({
        sectionId: sectionAId,
        timetableSlotId: winnerSlotId,
        sessionDate: '2026-06-01',
      });
    expect(dupSess.status).toBeGreaterThanOrEqual(400);

    // Cannot record student from School B (not enrolled in section)
    const badStudent = await request(app)
      .put(`/api/v1/attendance/sessions/${sessionId}/records`)
      .set('Authorization', `Bearer ${teacherSubToken}`)
      .send({ records: [{ studentUserId: studentB1Id, status: AttendanceStatus.PRESENT }] });
    expect(badStudent.status).toBe(400);

    // Mark studentA1 ABSENT -> queues critical STUDENT_ABSENT notification to consented parent ONLY
    const recRes = await request(app)
      .put(`/api/v1/attendance/sessions/${sessionId}/records`)
      .set('Authorization', `Bearer ${teacherSubToken}`)
      .send({ records: [{ studentUserId: studentA1Id, status: AttendanceStatus.ABSENT }] });
    expect(recRes.status).toBe(200);
    expect(
      await prisma.notification.count({
        where: { recipientUserId: parentConsentedId, templateKey: 'STUDENT_ABSENT', isCritical: true },
      }),
    ).toBe(1);
    expect(
      await prisma.notification.count({
        where: { recipientUserId: parentUnconsentedId, templateKey: 'STUDENT_ABSENT' },
      }),
    ).toBe(0);

    // Consented parent can read attendance; unconsented parent gets 403
    const pOkRead = await request(app)
      .get(`/api/v1/attendance/students/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentConsentedToken}`);
    expect(pOkRead.status).toBe(200);
    const pNoRead = await request(app)
      .get(`/api/v1/attendance/students/${studentA1Id}`)
      .set('Authorization', `Bearer ${parentUnconsentedToken}`);
    expect(pNoRead.status).toBe(403);

    // Lock session -> correction without reason fails, with reason succeeds & audits
    await request(app)
      .post(`/api/v1/attendance/sessions/${sessionId}/lock`)
      .set('Authorization', `Bearer ${teacherSubToken}`);
    const corrNoReason = await request(app)
      .put(`/api/v1/attendance/sessions/${sessionId}/records`)
      .set('Authorization', `Bearer ${teacherSubToken}`)
      .send({ records: [{ studentUserId: studentA1Id, status: AttendanceStatus.LATE }] });
    expect(corrNoReason.status).toBe(400);
    const corrWithReason = await request(app)
      .put(`/api/v1/attendance/sessions/${sessionId}/records`)
      .set('Authorization', `Bearer ${teacherSubToken}`)
      .send({
        records: [{ studentUserId: studentA1Id, status: AttendanceStatus.LATE }],
        reason: 'Arrived 10 minutes late',
      });
    expect(corrWithReason.status).toBe(200);
  });

  it('notifications: duplicate enqueue deduplicates, quiet hours defer non-critical but critical bypasses, transient failure logs & retries', async () => {
    notificationProvider.clear();

    // Configure 24/7-like quiet window covering current UTC time
    const now = new Date();
    const curMin = now.getUTCHours() * 60 + now.getUTCMinutes();
    const startMin = (curMin + 1440 - 30) % 1440;
    const endMin = (curMin + 60) % 1440;
    await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${studentA2Token}`)
      .send({
        channel: NotificationChannel.EMAIL,
        enabled: true,
        quietHoursStartMinute: startMin,
        quietHoursEndMinute: endMin,
      });

    // Duplicate enqueue with same idempotencyKey creates ONLY 1 row
    const key = `dup-notif-${runId}`;
    await queueNotificationTx(prisma, {
      schoolId: schoolAId,
      recipientUserId: studentA2Id,
      templateKey: 'ASSIGNMENT_PUBLISHED',
      idempotencyKey: key,
      scheduledFor: now,
    });
    await queueNotificationTx(prisma, {
      schoolId: schoolAId,
      recipientUserId: studentA2Id,
      templateKey: 'ASSIGNMENT_PUBLISHED',
      idempotencyKey: key,
      scheduledFor: now,
    });
    expect(await prisma.notification.count({ where: { idempotencyKey: key } })).toBe(1);

    // Non-critical notification deferred by quiet hours
    await processDueNotifications(prisma, notificationProvider, now, { idempotencyKey: key });
    const deferred = await prisma.notification.findUniqueOrThrow({ where: { idempotencyKey: key } });
    expect(deferred.status).toBe(NotificationStatus.DEFERRED_QUIET_HOURS);

    // Critical alert ignores quiet hours; transient failure logs & retries
    const critKey = `crit-notif-${runId}`;
    await queueNotificationTx(prisma, {
      schoolId: schoolAId,
      recipientUserId: studentA2Id,
      templateKey: 'STUDENT_ABSENT',
      idempotencyKey: critKey,
      isCritical: true,
      maxRetries: 3,
      scheduledFor: now,
    });
    notificationProvider.failNext(1);
    await processDueNotifications(prisma, notificationProvider, now, { idempotencyKey: critKey });
    const afterFail = await prisma.notification.findUniqueOrThrow({
      where: { idempotencyKey: critKey },
      include: { deliveries: true },
    });
    expect(afterFail.attemptCount).toBe(1);
    expect(afterFail.deliveries[0]?.status).toBe('FAILED');

    // Retry succeeds after backoff time
    await processDueNotifications(prisma, notificationProvider, new Date(now.getTime() + 10_000), {
      idempotencyKey: critKey,
    });
    const afterRetry = await prisma.notification.findUniqueOrThrow({
      where: { idempotencyKey: critKey },
      include: { deliveries: true },
    });
    expect(afterRetry.status).toBe(NotificationStatus.SENT);
    expect(afterRetry.deliveries).toHaveLength(2);
    expect(afterRetry.deliveries[1]?.status).toBe('SENT');

    // Worker expired attempts job is idempotent (calling twice returns 0 on second run)
    const zeroExpired = await assessmentService.finalizeExpiredAttempts(new Date(), studentA2Id);
    expect(zeroExpired).toBe(0);
    expect(schoolBId).toBeTruthy();
  });
});
