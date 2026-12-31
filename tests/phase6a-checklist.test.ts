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
  QuestionType,
  RoleCode,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { AssessmentService } from '../src/modules/assessment/assessment.service.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { queueNotificationTx } from '../src/shared/notifications/notification.service.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const tmpStorageDir = path.join(os.tmpdir(), `lms-p6ac-${crypto.randomUUID().slice(0, 8)}`);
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
let class9Id = '';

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

async function createSchoolFixture(tag: string) {
  const suffix = `${tag}-${runId}-${crypto.randomUUID().slice(0, 4)}`;
  const school = await prisma.school.create({
    data: { code: `P6C_${suffix}`, name: `P6C ${suffix}` },
  });
  const year = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      label: `2026-2027-${suffix}`,
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });
  const superAdmin = await createActiveUser({
    email: `s.${suffix}@lms.test`,
    fullName: 'Super',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  const admin = await createActiveUser({
    email: `a.${suffix}@lms.test`,
    fullName: 'Admin',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: school.id,
  });
  const coord = await createActiveUser({
    email: `c.${suffix}@lms.test`,
    fullName: 'Coord',
    role: RoleCode.COORDINATOR,
    schoolId: school.id,
  });
  const teacher = await createActiveUser({
    email: `t.${suffix}@lms.test`,
    fullName: 'Teacher',
    role: RoleCode.TEACHER,
    schoolId: school.id,
  });
  const teacher2 = await createActiveUser({
    email: `t2.${suffix}@lms.test`,
    fullName: 'Teacher 2',
    role: RoleCode.TEACHER,
    schoolId: school.id,
  });
  const student = await createActiveUser({
    email: `st.${suffix}@lms.test`,
    fullName: 'Student',
    role: RoleCode.STUDENT,
    schoolId: school.id,
  });
  const sub = await prisma.subject.create({
    data: { boardId, code: `SUB_${suffix}`, name: '[SAMPLE] Subject' },
  });
  const sub2 = await prisma.subject.create({
    data: { boardId, code: `SUB2_${suffix}`, name: '[SAMPLE] Subject 2' },
  });
  const syl = await prisma.syllabusVersion.create({
    data: {
      boardId,
      classId: class9Id,
      subjectId: sub.id,
      medium: Medium.ENGLISH,
      academicYearLabel: year.label,
      title: `[SAMPLE] Syl ${suffix}`,
      status: SyllabusStatus.PUBLISHED,
      isSample: true,
      createdById: superAdmin.id,
    },
  });
  const unit = await prisma.unit.create({
    data: { syllabusVersionId: syl.id, code: 'U1', title: 'U1', sequenceOrder: 1 },
  });
  const ch1 = await prisma.chapter.create({
    data: { syllabusVersionId: syl.id, unitId: unit.id, code: 'C1', title: 'C1', sequenceOrder: 1 },
  });
  const ch2 = await prisma.chapter.create({
    data: { syllabusVersionId: syl.id, unitId: unit.id, code: 'C2', title: 'C2', sequenceOrder: 2 },
  });
  const t1 = await prisma.topic.create({
    data: { syllabusVersionId: syl.id, chapterId: ch1.id, code: 'T1', title: 'T1', sequenceOrder: 1 },
  });
  const sec = await prisma.section.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      boardId,
      classId: class9Id,
      medium: Medium.ENGLISH,
      code: `SEC_${suffix}`,
      name: '9A',
    },
  });
  const sec2 = await prisma.section.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      boardId,
      classId: class9Id,
      medium: Medium.ENGLISH,
      code: `SEC2_${suffix}`,
      name: '9B',
    },
  });
  const enr = await prisma.enrolment.create({
    data: { schoolId: school.id, academicYearId: year.id, sectionId: sec.id, studentUserId: student.id },
  });
  await prisma.studentSubjectSelection.create({
    data: { schoolId: school.id, enrolmentId: enr.id, subjectId: sub.id },
  });
  await prisma.teacherAllocation.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      sectionId: sec.id,
      subjectId: sub.id,
      teacherUserId: teacher.id,
    },
  });

  return {
    schoolId: school.id,
    yearId: year.id,
    sectionId: sec.id,
    section2Id: sec2.id,
    subjectId: sub.id,
    subject2Id: sub2.id,
    sylId: syl.id,
    ch1Id: ch1.id,
    ch2Id: ch2.id,
    t1Key: t1.topicKey,
    teacherId: teacher.id,
    teacher2Id: teacher2.id,
    studentId: student.id,
    adminToken: await loginAs(admin.email),
    coordToken: await loginAs(coord.email),
    teacherToken: await loginAs(teacher.email),
    teacher2Token: await loginAs(teacher2.email),
    studentToken: await loginAs(student.email),
  };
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
  class9Id = c9.id;
  boardId = icse.id;
});

afterAll(async () => {
  await prisma.$disconnect();
  await fs.rm(tmpStorageDir, { recursive: true, force: true });
});

describe('Phase 6A Final Verification Checklist', () => {
  it('item 1: due soon, result released, chapter unlocked, override approved and override rejected each queue one notification', async () => {
    const fx = await createSchoolFixture('n1');

    // Assignment published + due soon
    const asg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        sectionId: fx.sectionId,
        subjectId: fx.subjectId,
        title: 'Due Soon Test',
        instructions: 'Instructions',
        maxMarks: '10',
        dueAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
      });
    const asgId = (asg.body as { assignment: { id: string } }).assignment.id;
    await request(app)
      .post(`/api/v1/assignments/${asgId}/publish`)
      .set('Authorization', `Bearer ${fx.teacherToken}`);
    expect(
      await prisma.notification.count({
        where: { recipientUserId: fx.studentId, templateKey: 'ASSIGNMENT_DUE_SOON' },
      }),
    ).toBe(1);

    // Required assessment -> pass (chapter unlocked) + release results (result released)
    const q = await request(app)
      .post('/api/v1/assessment/questions')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        boardId,
        subjectId: fx.subjectId,
        topicKey: fx.t1Key,
        questionType: QuestionType.NUMERIC,
        prompt: 'Q1',
        correctAnswer: '10',
        maxMarks: '100',
      });
    const qvId = (q.body as { version: { id: string } }).version.id;
    const assess = await request(app)
      .post('/api/v1/assessment/assessments')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        boardId,
        syllabusVersionId: fx.sylId,
        chapterId: fx.ch1Id,
        subjectId: fx.subjectId,
        topicKey: fx.t1Key,
        title: 'Notif Test',
        isRequiredForProgression: true,
      });
    const aId = (assess.body as { assessment: { id: string } }).assessment.id;
    const item = await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/items`)
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({ questionVersionId: qvId, sequenceOrder: 1, marks: '100' });
    const itemId = (item.body as { item: { id: string } }).item.id;
    await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/publish`)
      .set('Authorization', `Bearer ${fx.coordToken}`);

    const attId = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${aId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .post(`/api/v1/assessment/attempts/${attId}/submit`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ idempotencyKey: `n1-sub-${runId}`, responses: [{ assessmentItemId: itemId, answer: '10' }] });

    await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/release-results`)
      .set('Authorization', `Bearer ${fx.coordToken}`);

    expect(
      await prisma.notification.count({
        where: { recipientUserId: fx.studentId, templateKey: 'CHAPTER_UNLOCKED' },
      }),
    ).toBe(1);
    expect(
      await prisma.notification.count({
        where: { recipientUserId: fx.studentId, templateKey: 'RESULT_RELEASED' },
      }),
    ).toBe(1);

    // Override approved and override rejected each queue one notification
    await reauth(fx.teacherToken);
    const ov1 = await request(app)
      .post('/api/v1/assessment/progression/overrides')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        studentUserId: fx.studentId,
        sourceChapterId: fx.ch1Id,
        targetChapterId: fx.ch2Id,
        assessmentId: aId,
        reasonCode: 'REVIEW',
        writtenEvidence: 'Evidence for approved override check.',
      });
    const ov1Id = (ov1.body as { override: { id: string } }).override.id;
    await request(app)
      .post(`/api/v1/assessment/progression/overrides/${ov1Id}/decision`)
      .set('Authorization', `Bearer ${fx.coordToken}`)
      .send({ decision: 'APPROVED', note: 'Approved' });

    const ov2 = await request(app)
      .post('/api/v1/assessment/progression/overrides')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        studentUserId: fx.studentId,
        sourceChapterId: fx.ch1Id,
        targetChapterId: fx.ch2Id,
        assessmentId: aId,
        reasonCode: 'REVIEW',
        writtenEvidence: 'Evidence for rejected override check.',
      });
    const ov2Id = (ov2.body as { override: { id: string } }).override.id;
    await request(app)
      .post(`/api/v1/assessment/progression/overrides/${ov2Id}/decision`)
      .set('Authorization', `Bearer ${fx.coordToken}`)
      .send({ decision: 'REJECTED', note: 'Rejected' });

    expect(
      await prisma.notification.count({
        where: { recipientUserId: fx.studentId, templateKey: 'OVERRIDE_APPROVED' },
      }),
    ).toBe(1);
    expect(
      await prisma.notification.count({
        where: { recipientUserId: fx.studentId, templateKey: 'OVERRIDE_REJECTED' },
      }),
    ).toBe(1);
  });

  it('item 2: a rolled-back change queues no notification', async () => {
    const fx = await createSchoolFixture('n2');
    const rbKey = `rollback-notif-${runId}`;

    await expect(
      prisma.$transaction(async (tx) => {
        await queueNotificationTx(tx, {
          schoolId: fx.schoolId,
          recipientUserId: fx.studentId,
          templateKey: 'ASSIGNMENT_PUBLISHED',
          idempotencyKey: rbKey,
        });
        throw new Error('Simulated transaction failure');
      }),
    ).rejects.toThrow('Simulated transaction failure');

    expect(await prisma.notification.count({ where: { idempotencyKey: rbKey } })).toBe(0);
  });

  it('item 3: students see only published assignments for their own section and selected subjects', async () => {
    const fx = await createSchoolFixture('n3');

    // Draft in student's section & subject (must be hidden)
    await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        sectionId: fx.sectionId,
        subjectId: fx.subjectId,
        title: 'Draft Hidden',
        instructions: 'Hidden',
        maxMarks: '10',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });

    // Published in student's section & unselected subject (must be hidden)
    const otherSub = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.adminToken}`)
      .send({
        sectionId: fx.sectionId,
        subjectId: fx.subject2Id,
        title: 'Unselected Subject HW',
        instructions: 'Hidden',
        maxMarks: '10',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    await request(app)
      .post(`/api/v1/assignments/${(otherSub.body as { assignment: { id: string } }).assignment.id}/publish`)
      .set('Authorization', `Bearer ${fx.adminToken}`);

    // Published in another section (must be hidden)
    const otherSec = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.adminToken}`)
      .send({
        sectionId: fx.section2Id,
        subjectId: fx.subjectId,
        title: 'Other Section HW',
        instructions: 'Hidden',
        maxMarks: '10',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    await request(app)
      .post(`/api/v1/assignments/${(otherSec.body as { assignment: { id: string } }).assignment.id}/publish`)
      .set('Authorization', `Bearer ${fx.adminToken}`);

    // Published in student's own section & selected subject (MUST be visible)
    const valid = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        sectionId: fx.sectionId,
        subjectId: fx.subjectId,
        title: 'Visible HW',
        instructions: 'Visible',
        maxMarks: '10',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    const validId = (valid.body as { assignment: { id: string } }).assignment.id;
    await request(app)
      .post(`/api/v1/assignments/${validId}/publish`)
      .set('Authorization', `Bearer ${fx.teacherToken}`);

    const list = await request(app)
      .get('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.studentToken}`);
    expect(list.status).toBe(200);
    const ids = (list.body as { items: Array<{ id: string }> }).items.map((x) => x.id);
    expect(ids).toEqual([validId]);

    // Audit fix proof: unallocated teacher sees NO assignments; parent & support get 403
    const unallocList = await request(app)
      .get('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.teacher2Token}`);
    expect(unallocList.status).toBe(200);
    expect((unallocList.body as { items: unknown[] }).items).toEqual([]);

    const parent = await createActiveUser({
      email: `p.asg.${runId}@lms.test`,
      fullName: 'Parent Asg',
      role: RoleCode.PARENT,
      schoolId: fx.schoolId,
    });
    const parentTok = await loginAs(parent.email);
    const parentList = await request(app)
      .get('/api/v1/assignments')
      .set('Authorization', `Bearer ${parentTok}`);
    expect(parentList.status).toBe(403);

    const support = await createActiveUser({
      email: `sup.asg.${runId}@lms.test`,
      fullName: 'Support Asg',
      role: RoleCode.SUPPORT,
      schoolId: null,
    });
    const supportTok = await loginAs(support.email);
    const supportList = await request(app)
      .get('/api/v1/assignments')
      .set('Authorization', `Bearer ${supportTok}`);
    expect(supportList.status).toBe(403);
  });

  it('item 4: two simultaneous teacher, room or section bookings cannot both succeed', async () => {
    const fx = await createSchoolFixture('n4');
    const r1 = (
      (
        await request(app)
          .post('/api/v1/timetable/rooms')
          .set('Authorization', `Bearer ${fx.adminToken}`)
          .send({ code: `R1_${runId}`, name: 'R1' })
      ).body as { room: { id: string } }
    ).room.id;
    const r2 = (
      (
        await request(app)
          .post('/api/v1/timetable/rooms')
          .set('Authorization', `Bearer ${fx.adminToken}`)
          .send({ code: `R2_${runId}`, name: 'R2' })
      ).body as { room: { id: string } }
    ).room.id;

    // Simultaneous teacher clash
    const [tA, tB] = await Promise.all([
      request(app).post('/api/v1/timetable/slots').set('Authorization', `Bearer ${fx.adminToken}`).send({
        academicYearId: fx.yearId, sectionId: fx.sectionId, subjectId: fx.subjectId,
        teacherUserId: fx.teacherId, roomId: r1, dayOfWeek: 2, startMinute: 540, endMinute: 600,
      }),
      request(app).post('/api/v1/timetable/slots').set('Authorization', `Bearer ${fx.adminToken}`).send({
        academicYearId: fx.yearId, sectionId: fx.section2Id, subjectId: fx.subjectId,
        teacherUserId: fx.teacherId, roomId: r2, dayOfWeek: 2, startMinute: 540, endMinute: 600,
      }),
    ]);
    expect([tA.status, tB.status].sort()).toEqual([201, 409]);

    // Simultaneous room clash
    const [rmA, rmB] = await Promise.all([
      request(app).post('/api/v1/timetable/slots').set('Authorization', `Bearer ${fx.adminToken}`).send({
        academicYearId: fx.yearId, sectionId: fx.sectionId, subjectId: fx.subjectId,
        teacherUserId: fx.teacherId, roomId: r1, dayOfWeek: 3, startMinute: 540, endMinute: 600,
      }),
      request(app).post('/api/v1/timetable/slots').set('Authorization', `Bearer ${fx.adminToken}`).send({
        academicYearId: fx.yearId, sectionId: fx.section2Id, subjectId: fx.subjectId,
        teacherUserId: fx.teacher2Id, roomId: r1, dayOfWeek: 3, startMinute: 540, endMinute: 600,
      }),
    ]);
    expect([rmA.status, rmB.status].sort()).toEqual([201, 409]);

    // Simultaneous section clash
    const [sA, sB] = await Promise.all([
      request(app).post('/api/v1/timetable/slots').set('Authorization', `Bearer ${fx.adminToken}`).send({
        academicYearId: fx.yearId, sectionId: fx.sectionId, subjectId: fx.subjectId,
        teacherUserId: fx.teacherId, roomId: r1, dayOfWeek: 4, startMinute: 540, endMinute: 600,
      }),
      request(app).post('/api/v1/timetable/slots').set('Authorization', `Bearer ${fx.adminToken}`).send({
        academicYearId: fx.yearId, sectionId: fx.sectionId, subjectId: fx.subject2Id,
        teacherUserId: fx.teacher2Id, roomId: r2, dayOfWeek: 4, startMinute: 540, endMinute: 600,
      }),
    ]);
    expect([sA.status, sB.status].sort()).toEqual([201, 409]);
  });

  it('item 5: a substitute can take attendance only, and loses access afterwards', async () => {
    const fx = await createSchoolFixture('n5');
    const roomId = (
      (
        await request(app)
          .post('/api/v1/timetable/rooms')
          .set('Authorization', `Bearer ${fx.adminToken}`)
          .send({ code: `RSUB_${runId}`, name: 'Room Sub' })
      ).body as { room: { id: string } }
    ).room.id;
    const slotId = (
      (
        await request(app)
          .post('/api/v1/timetable/slots')
          .set('Authorization', `Bearer ${fx.adminToken}`)
          .send({
            academicYearId: fx.yearId, sectionId: fx.sectionId, subjectId: fx.subjectId,
            teacherUserId: fx.teacherId, roomId, dayOfWeek: 1, startMinute: 600, endMinute: 660,
          })
      ).body as { slot: { id: string } }
    ).slot.id;

    // Assign teacher2 as substitute for 2026-06-01 only
    const subRes = await request(app)
      .post('/api/v1/timetable/substitutions')
      .set('Authorization', `Bearer ${fx.adminToken}`)
      .send({
        timetableSlotId: slotId,
        substitutionDate: '2026-06-01',
        substituteTeacherUserId: fx.teacher2Id,
        reason: 'Cover one class',
      });
    expect(subRes.status).toBe(201);

    // Allowed: take attendance on 2026-06-01
    const okSess = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Authorization', `Bearer ${fx.teacher2Token}`)
      .send({ sectionId: fx.sectionId, timetableSlotId: slotId, sessionDate: '2026-06-01' });
    expect(okSess.status).toBe(201);

    // Denied: take attendance on another date (loses access outside substitution date)
    const laterSess = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Authorization', `Bearer ${fx.teacher2Token}`)
      .send({ sectionId: fx.sectionId, timetableSlotId: slotId, sessionDate: '2026-06-08' });
    expect(laterSess.status).toBe(403);

    // Denied: substitute cannot create assignments or read student profile
    const badAsg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.teacher2Token}`)
      .send({
        sectionId: fx.sectionId,
        subjectId: fx.subjectId,
        title: 'Blocked',
        instructions: 'Blocked',
        maxMarks: '10',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    expect(badAsg.status).toBe(403);
    const badProfile = await request(app)
      .get(`/api/v1/users/${fx.studentId}`)
      .set('Authorization', `Bearer ${fx.teacher2Token}`);
    expect(badProfile.status).toBe(403);
  });

  it('item 6: parents without consent get no absence alert and cannot see attendance or marks', async () => {
    const fx = await createSchoolFixture('n6');
    const unconsentedParent = await createActiveUser({
      email: `p.noconsent.${runId}@lms.test`,
      fullName: 'No Consent Parent',
      role: RoleCode.PARENT,
      schoolId: fx.schoolId,
    });
    const pToken = await loginAs(unconsentedParent.email);
    await prisma.guardianLink.create({
      data: {
        schoolId: fx.schoolId,
        guardianUserId: unconsentedParent.id,
        studentUserId: fx.studentId,
        relationship: 'Father',
        status: GuardianLinkStatus.APPROVED,
        approvedAt: new Date(),
      },
    });

    // Attendance absence -> NO notification to unconsented parent
    const sess = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({ sectionId: fx.sectionId, sessionDate: '2026-06-02' });
    await request(app)
      .put(`/api/v1/attendance/sessions/${(sess.body as { session: { id: string } }).session.id}/records`)
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({ records: [{ studentUserId: fx.studentId, status: AttendanceStatus.ABSENT }] });

    expect(
      await prisma.notification.count({
        where: { recipientUserId: unconsentedParent.id, templateKey: 'STUDENT_ABSENT' },
      }),
    ).toBe(0);

    // Cannot read attendance
    const attRead = await request(app)
      .get(`/api/v1/attendance/students/${fx.studentId}`)
      .set('Authorization', `Bearer ${pToken}`);
    expect(attRead.status).toBe(403);

    // Cannot read assignment submission marks
    const asg = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        sectionId: fx.sectionId,
        subjectId: fx.subjectId,
        title: 'Marks Test',
        instructions: 'Test',
        maxMarks: '20',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    const asgId = (asg.body as { assignment: { id: string } }).assignment.id;
    await request(app)
      .post(`/api/v1/assignments/${asgId}/publish`)
      .set('Authorization', `Bearer ${fx.teacherToken}`);
    const sub = await request(app)
      .post(`/api/v1/assignments/${asgId}/submissions`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ textContent: 'Work' });
    const subId = (sub.body as { submission: { id: string } }).submission.id;
    await request(app)
      .post(`/api/v1/assignments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({ earnedMarks: '19' });
    await request(app)
      .post(`/api/v1/assignments/submissions/${subId}/publish-feedback`)
      .set('Authorization', `Bearer ${fx.teacherToken}`);

    const subRead = await request(app)
      .get(`/api/v1/assignments/submissions/${subId}`)
      .set('Authorization', `Bearer ${pToken}`);
    expect(subRead.status).toBe(403);
  });

  it('item 7: School A cannot access School B assignments, timetable or attendance', async () => {
    const fxA = await createSchoolFixture('n7a');
    const fxB = await createSchoolFixture('n7b');

    const asgB = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${fxB.adminToken}`)
      .send({
        sectionId: fxB.sectionId,
        subjectId: fxB.subjectId,
        title: 'School B HW',
        instructions: 'Private',
        maxMarks: '10',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    const asgBId = (asgB.body as { assignment: { id: string } }).assignment.id;

    const sessB = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Authorization', `Bearer ${fxB.adminToken}`)
      .send({ sectionId: fxB.sectionId, sessionDate: '2026-06-03' });
    const sessBId = (sessB.body as { session: { id: string } }).session.id;

    const crossPub = await request(app)
      .post(`/api/v1/assignments/${asgBId}/publish`)
      .set('Authorization', `Bearer ${fxA.adminToken}`);
    expect(crossPub.status).toBe(404);

    const crossAttLock = await request(app)
      .post(`/api/v1/attendance/sessions/${sessBId}/lock`)
      .set('Authorization', `Bearer ${fxA.adminToken}`);
    expect(crossAttLock.status).toBe(404);

    const crossRoom = await request(app)
      .post('/api/v1/timetable/rooms')
      .set('Authorization', `Bearer ${fxB.adminToken}`)
      .send({ code: `BR_${runId}`, name: 'B Room' });
    const bRoomId = (crossRoom.body as { room: { id: string } }).room.id;
    const bSlot = await request(app)
      .post('/api/v1/timetable/slots')
      .set('Authorization', `Bearer ${fxB.adminToken}`)
      .send({
        academicYearId: fxB.yearId, sectionId: fxB.sectionId, subjectId: fxB.subjectId,
        teacherUserId: fxB.teacherId, roomId: bRoomId, dayOfWeek: 1, startMinute: 540, endMinute: 600,
      });
    const bSlotId = (bSlot.body as { slot: { id: string } }).slot.id;
    const crossSub = await request(app)
      .post('/api/v1/timetable/substitutions')
      .set('Authorization', `Bearer ${fxA.adminToken}`)
      .send({
        timetableSlotId: bSlotId,
        substitutionDate: '2026-06-01',
        substituteTeacherUserId: fxA.teacherId,
        reason: 'Cross school attempt',
      });
    expect(crossSub.status).toBe(404);
  });

  it('item 8: the expired-attempt job can run twice without duplicate results', async () => {
    const fx = await createSchoolFixture('n8');
    const q = await request(app)
      .post('/api/v1/assessment/questions')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        boardId,
        subjectId: fx.subjectId,
        topicKey: fx.t1Key,
        questionType: QuestionType.NUMERIC,
        prompt: 'Exp Q1',
        correctAnswer: '5',
        maxMarks: '100',
      });
    const qvId = (q.body as { version: { id: string } }).version.id;
    const assess = await request(app)
      .post('/api/v1/assessment/assessments')
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({
        boardId,
        syllabusVersionId: fx.sylId,
        chapterId: fx.ch1Id,
        subjectId: fx.subjectId,
        topicKey: fx.t1Key,
        title: 'Expire Idempotent Test',
        isRequiredForProgression: true,
      });
    const aId = (assess.body as { assessment: { id: string } }).assessment.id;
    const item = await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/items`)
      .set('Authorization', `Bearer ${fx.teacherToken}`)
      .send({ questionVersionId: qvId, sequenceOrder: 1, marks: '100' });
    const itemId = (item.body as { item: { id: string } }).item.id;
    await request(app)
      .post(`/api/v1/assessment/assessments/${aId}/publish`)
      .set('Authorization', `Bearer ${fx.coordToken}`);

    const attId = (
      (
        await request(app)
          .post(`/api/v1/assessment/assessments/${aId}/attempts`)
          .set('Authorization', `Bearer ${fx.studentToken}`)
      ).body as { attempt: { id: string } }
    ).attempt.id;
    await request(app)
      .put(`/api/v1/assessment/attempts/${attId}/responses`)
      .set('Authorization', `Bearer ${fx.studentToken}`)
      .send({ responses: [{ assessmentItemId: itemId, answer: '5' }] });
    await prisma.attempt.update({
      where: { id: attId },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });

    const firstRun = await assessmentService.finalizeExpiredAttempts(new Date(), fx.studentId);
    const secondRun = await assessmentService.finalizeExpiredAttempts(new Date(), fx.studentId);
    expect(firstRun).toBe(1);
    expect(secondRun).toBe(0);

    expect(await prisma.score.count({ where: { attemptId: attId } })).toBe(1);
    expect(await prisma.evaluation.count({ where: { attemptId: attId } })).toBe(1);
  });
});
