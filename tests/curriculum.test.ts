import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  BoardCode,
  ConsentMethod,
  Medium,
  PaperComponentType,
  RoleCode,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';

const env = parseEnv({
  ...process.env,
  AUTH_RATE_LIMIT_MAX: '100',
});
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = new MockAuthMessageSender(env.NODE_ENV);
const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
});

const runId = crypto.randomUUID().slice(0, 8);
const TEST_PASS = 'Str0ng!Pass#2026';

let icseBoardId = '';
let iscBoardId = '';
let cbseBoardId = '';
let class9Id = '';
let class10Id = '';
let class11Id = '';
let schoolAId = '';
let yearAId = '';
let superAdminToken = '';
let reviewerIcseToken = '';
let schoolAAdminToken = '';
let schoolAAdminId = '';
let teacherAToken = '';
let teacherAId = '';
let studentA1Token = '';
let studentA1Id = '';
let studentA2Id = '';
let parentAId = '';
let icseSubjectId = '';
let icseAltSubjectId = '';
let cbseSubjectId = '';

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
  // Ensure global roles, boards, classes and BoardClass mappings exist in lms_test
  const roleCodes: RoleCode[] = [
    RoleCode.STUDENT,
    RoleCode.PARENT,
    RoleCode.TEACHER,
    RoleCode.COORDINATOR,
    RoleCode.SCHOOL_ADMIN,
    RoleCode.CONTENT_REVIEWER,
    RoleCode.SUPER_ADMIN,
    RoleCode.SUPPORT,
  ];
  for (const code of roleCodes) {
    await prisma.role.upsert({
      where: { code },
      update: {},
      create: { code, name: code, description: code },
    });
  }

  const c9 = await prisma.class.upsert({
    where: { level: 9 },
    update: {},
    create: { level: 9, code: 'CLASS_9', name: 'Class 9', displayOrder: 9 },
  });
  const c10 = await prisma.class.upsert({
    where: { level: 10 },
    update: {},
    create: { level: 10, code: 'CLASS_10', name: 'Class 10', displayOrder: 10 },
  });
  const c11 = await prisma.class.upsert({
    where: { level: 11 },
    update: {},
    create: { level: 11, code: 'CLASS_11', name: 'Class 11', displayOrder: 11 },
  });
  await prisma.class.upsert({
    where: { level: 12 },
    update: {},
    create: { level: 12, code: 'CLASS_12', name: 'Class 12', displayOrder: 12 },
  });
  class9Id = c9.id;
  class10Id = c10.id;
  class11Id = c11.id;

  const icse = await prisma.board.upsert({
    where: { code: BoardCode.ICSE },
    update: {},
    create: { code: BoardCode.ICSE, name: 'ICSE', jurisdiction: 'CISCE' },
  });
  const isc = await prisma.board.upsert({
    where: { code: BoardCode.ISC },
    update: {},
    create: { code: BoardCode.ISC, name: 'ISC', jurisdiction: 'CISCE' },
  });
  const cbse = await prisma.board.upsert({
    where: { code: BoardCode.CBSE },
    update: {},
    create: { code: BoardCode.CBSE, name: 'CBSE', jurisdiction: 'India' },
  });
  icseBoardId = icse.id;
  iscBoardId = isc.id;
  cbseBoardId = cbse.id;

  // Explicit BoardClass mappings: ICSE 9-10, ISC 11-12, CBSE 9-12
  for (const [bId, cId] of [
    [icse.id, c9.id],
    [icse.id, c10.id],
    [isc.id, c11.id],
    [cbse.id, c9.id],
    [cbse.id, c10.id],
    [cbse.id, c11.id],
  ] as const) {
    await prisma.boardClass.upsert({
      where: { boardId_classId: { boardId: bId, classId: cId } },
      update: {},
      create: { boardId: bId, classId: cId },
    });
  }

  const schoolA = await prisma.school.create({
    data: { code: `CUR_A_${runId}`, name: `Curriculum School A ${runId}` },
  });
  schoolAId = schoolA.id;
  const yearA = await prisma.academicYear.create({
    data: {
      schoolId: schoolAId,
      label: '2026-2027',
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
  });
  yearAId = yearA.id;

  const superAdmin = await createActiveUser({
    email: `cur.super.${runId}@lms.test`,
    fullName: 'Cur Super Admin',
    role: RoleCode.SUPER_ADMIN,
    schoolId: null,
  });
  superAdminToken = await loginAs(superAdmin.email);

  const reviewerIcse = await createActiveUser({
    email: `cur.rev.${runId}@lms.test`,
    fullName: 'ICSE Reviewer',
    role: RoleCode.CONTENT_REVIEWER,
    schoolId: null,
  });
  reviewerIcseToken = await loginAs(reviewerIcse.email);

  // Assign reviewer to ICSE only
  await request(app)
    .post('/api/v1/curriculum/reviewer-boards')
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({ userId: reviewerIcse.id, boardId: icseBoardId });

  const adminA = await createActiveUser({
    email: `cur.admin.a.${runId}@lms.test`,
    fullName: 'Cur Admin A',
    role: RoleCode.SCHOOL_ADMIN,
    schoolId: schoolAId,
  });
  schoolAAdminId = adminA.id;
  schoolAAdminToken = await loginAs(adminA.email);

  const teacherA = await createActiveUser({
    email: `cur.teacher.a.${runId}@lms.test`,
    fullName: 'Cur Teacher A',
    role: RoleCode.TEACHER,
    schoolId: schoolAId,
  });
  teacherAId = teacherA.id;
  teacherAToken = await loginAs(teacherA.email);

  const stu1 = await createActiveUser({
    email: `cur.stu1.${runId}@lms.test`,
    fullName: 'Student 1',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  studentA1Id = stu1.id;
  studentA1Token = await loginAs(stu1.email);

  const stu2 = await createActiveUser({
    email: `cur.stu2.${runId}@lms.test`,
    fullName: 'Student 2',
    role: RoleCode.STUDENT,
    schoolId: schoolAId,
  });
  studentA2Id = stu2.id;

  const parentA = await createActiveUser({
    email: `cur.par.${runId}@lms.test`,
    fullName: 'Parent A',
    role: RoleCode.PARENT,
    schoolId: schoolAId,
  });
  parentAId = parentA.id;

  // Create sample subjects
  const sub1 = await prisma.subject.create({
    data: { boardId: icseBoardId, code: `MATH_${runId}`, name: '[SAMPLE] ICSE Math' },
  });
  const sub2 = await prisma.subject.create({
    data: { boardId: icseBoardId, code: `ART_${runId}`, name: '[SAMPLE] ICSE Art' },
  });
  const subCbse = await prisma.subject.create({
    data: { boardId: cbseBoardId, code: `SCI_${runId}`, name: '[SAMPLE] CBSE Science' },
  });
  icseSubjectId = sub1.id;
  icseAltSubjectId = sub2.id;
  cbseSubjectId = subCbse.id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Phase 3: Curriculum & Consent Fix', () => {
  it('item 0: SCHOOL_ADMIN recording consent on behalf of parent requires method and evidenceRef and audits both', async () => {
    const linkRes = await request(app)
      .post('/api/v1/guardian-links')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ guardianUserId: parentAId, studentUserId: studentA1Id, relationship: 'Guardian' });
    expect(linkRes.status).toBe(201);
    const linkId = (linkRes.body as { guardianLink: { id: string } }).guardianLink.id;

    // Missing method & evidenceRef fails
    const failRes = await request(app)
      .post(`/api/v1/guardian-links/${linkId}/consents`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ purpose: 'ACADEMIC_PROGRESS', policyVersion: '1.0', granted: true });
    expect(failRes.status).toBe(400);

    // Providing both succeeds and persists + audits
    const okRes = await request(app)
      .post(`/api/v1/guardian-links/${linkId}/consents`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        purpose: 'ACADEMIC_PROGRESS',
        policyVersion: '1.0',
        granted: true,
        method: ConsentMethod.SIGNED_PAPER,
        evidenceRef: `FORM-2026-${runId}`,
      });
    expect(okRes.status).toBe(201);
    const consent = (okRes.body as { consent: { id: string; method: string; evidenceRef: string } })
      .consent;
    expect(consent.method).toBe(ConsentMethod.SIGNED_PAPER);
    expect(consent.evidenceRef).toBe(`FORM-2026-${runId}`);

    const audit = await prisma.auditEvent.findFirst({
      where: { entityType: 'ConsentRecord', entityId: consent.id },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorId).toBe(schoolAAdminId);
    expect(audit?.metadata).toMatchObject({
      onBehalfOfParent: true,
      method: ConsentMethod.SIGNED_PAPER,
      evidenceRef: `FORM-2026-${runId}`,
    });
  });

  it('item 1: only platform SUPER_ADMIN or board-assigned CONTENT_REVIEWER may edit global curriculum; SCHOOL_ADMIN cannot assign CONTENT_REVIEWER', async () => {
    // School admin cannot create global subject or syllabus
    const schoolEdit = await request(app)
      .post('/api/v1/curriculum/subjects')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ boardId: icseBoardId, code: `NOPE_${runId}`, name: 'Nope' });
    expect(schoolEdit.status).toBe(403);

    // School admin cannot assign CONTENT_REVIEWER role
    await request(app)
      .post('/api/v1/auth/reauth')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ password: TEST_PASS });
    const schoolAssignReviewer = await request(app)
      .post(`/api/v1/users/${studentA2Id}/roles`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ role: RoleCode.CONTENT_REVIEWER });
    expect(schoolAssignReviewer.status).toBe(403);

    // ICSE reviewer cannot edit CBSE (unassigned board)
    const unassignedBoard = await request(app)
      .post('/api/v1/curriculum/subjects')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ boardId: cbseBoardId, code: `NOPE2_${runId}`, name: 'Nope' });
    expect(unassignedBoard.status).toBe(403);

    // ICSE reviewer CAN edit ICSE
    const assignedBoard = await request(app)
      .post('/api/v1/curriculum/subjects')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ boardId: icseBoardId, code: `OK_${runId}`, name: '[SAMPLE] ICSE Ok' });
    expect(assignedBoard.status).toBe(201);
  });

  it('items 2, 3, 4, 6 & 7: ICSE/ISC separation, medium, paperComponent, creator cannot approve, single PUBLISHED archives old, clone preserves topicKey', async () => {
    // ICSE rejects Class 11; ISC rejects Class 9; cross-board subject rejected
    const icse11 = await request(app)
      .post('/api/v1/curriculum/syllabi')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({
        boardId: icseBoardId,
        classId: class11Id,
        subjectId: icseSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Invalid ICSE 11',
        isSample: true,
      });
    expect(icse11.status).toBe(400);

    const crossBoard = await request(app)
      .post('/api/v1/curriculum/syllabi')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({
        boardId: icseBoardId,
        classId: class9Id,
        subjectId: cbseSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Cross board',
        isSample: true,
      });
    expect(crossBoard.status).toBe(400);

    const isc9 = await request(app)
      .post('/api/v1/curriculum/syllabi')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        boardId: iscBoardId,
        classId: class9Id,
        subjectId: icseSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Invalid ISC 9',
        isSample: true,
      });
    expect(isc9.status).toBe(400);

    // Create valid ICSE Class 9 English DRAFT as reviewer
    const v1Res = await request(app)
      .post('/api/v1/curriculum/syllabi')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({
        boardId: icseBoardId,
        classId: class9Id,
        subjectId: icseSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] ICSE Math v1',
        isSample: true,
      });
    expect(v1Res.status).toBe(201);
    const v1Id = (v1Res.body as { syllabus: { id: string } }).syllabus.id;

    // Add PaperComponent -> Unit -> Chapter -> Topic -> Outcome
    const pcRes = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/paper-components`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({
        code: 'PAPER1',
        title: '[SAMPLE] Theory Paper 1',
        componentType: PaperComponentType.THEORY,
        sequenceOrder: 1,
      });
    expect(pcRes.status).toBe(201);
    const pcId = (pcRes.body as { paperComponent: { id: string } }).paperComponent.id;

    const uRes = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/units`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ paperComponentId: pcId, code: 'U1', title: '[SAMPLE] Unit 1', sequenceOrder: 1 });
    const uId = (uRes.body as { unit: { id: string } }).unit.id;
    const chRes = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/chapters`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ unitId: uId, code: 'CH1', title: '[SAMPLE] Chapter 1', sequenceOrder: 1 });
    const chId = (chRes.body as { chapter: { id: string } }).chapter.id;
    const tRes = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/topics`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ chapterId: chId, code: 'T1', title: '[SAMPLE] Topic 1', sequenceOrder: 1 });
    const origTopic = (tRes.body as { topic: { id: string; topicKey: string } }).topic;

    // Item 2: creator cannot approve own syllabus
    const selfApprove = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/approve`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`);
    expect(selfApprove.status).toBe(403);

    // Super admin approves & publishes v1
    const appV1 = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(appV1.status).toBe(200);
    const pubV1 = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/publish`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(pubV1.status).toBe(200);

    // Published syllabus cannot be edited
    const editPub = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/units`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ code: 'U2', title: 'Should fail', sequenceOrder: 2 });
    expect(editPub.status).toBe(409);

    // Item 7: clone v1 -> v2 preserves stable topicKey
    const cloneRes = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v1Id}/clone`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`);
    expect(cloneRes.status).toBe(201);
    const v2Id = (cloneRes.body as { syllabus: { id: string } }).syllabus.id;
    const clonedTopics = await prisma.topic.findMany({ where: { syllabusVersionId: v2Id } });
    expect(clonedTopics).toHaveLength(1);
    expect(clonedTopics[0]?.topicKey).toBe(origTopic.topicKey);
    expect(clonedTopics[0]?.id).not.toBe(origTopic.id);

    // Item 6: publishing v2 archives v1 (never deletes it); only one PUBLISHED exists
    await request(app)
      .post(`/api/v1/curriculum/syllabi/${v2Id}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    const pubV2 = await request(app)
      .post(`/api/v1/curriculum/syllabi/${v2Id}/publish`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(pubV2.status).toBe(200);

    const v1After = await prisma.syllabusVersion.findUniqueOrThrow({ where: { id: v1Id } });
    expect(v1After.status).toBe(SyllabusStatus.ARCHIVED);
  });

  it('items 5, 8 & 9: student sees only PUBLISHED syllabus matching enrolment; teacher sees only students taking allocated subject; access ends immediately', async () => {
    // Create ICSE Class 9 English section in School A
    const secRes = await request(app)
      .post('/api/v1/curriculum/sections')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        academicYearId: yearAId,
        boardId: icseBoardId,
        classId: class9Id,
        medium: Medium.ENGLISH,
        code: `IX_A_${runId}`,
        name: 'Class 9 A',
      });
    expect(secRes.status).toBe(201);
    const sectionId = (secRes.body as { section: { id: string } }).section.id;

    // Enrol student1 with Math, student2 with Art only (same section!)
    const e1 = await request(app)
      .post('/api/v1/curriculum/enrolments')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        academicYearId: yearAId,
        sectionId,
        studentUserId: studentA1Id,
        subjectIds: [icseSubjectId],
      });
    expect(e1.status).toBe(201);
    const e1Id = (e1.body as { enrolment: { id: string } }).enrolment.id;

    const e2 = await request(app)
      .post('/api/v1/curriculum/enrolments')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        academicYearId: yearAId,
        sectionId,
        studentUserId: studentA2Id,
        subjectIds: [icseAltSubjectId],
      });
    expect(e2.status).toBe(201);

    // Item 8: student1 sees ONLY published syllabus for ICSE Class 9 Math English 2026-2027
    const stuList = await request(app)
      .get('/api/v1/curriculum/syllabi')
      .set('Authorization', `Bearer ${studentA1Token}`);
    expect(stuList.status).toBe(200);
    const items = (stuList.body as { items: Array<{ status: string; subjectId: string }> }).items;
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items.every((i) => i.status === SyllabusStatus.PUBLISHED && i.subjectId === icseSubjectId)).toBe(true);

    // Allocate teacherA to Math in sectionId
    const allocRes = await request(app)
      .post('/api/v1/curriculum/teacher-allocations')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        academicYearId: yearAId,
        sectionId,
        subjectId: icseSubjectId,
        teacherUserId: teacherAId,
      });
    expect(allocRes.status).toBe(201);
    const allocId = (allocRes.body as { allocation: { id: string } }).allocation.id;

    // Verify active allocation filtering and teacher scope.
    const activeAllocations = await request(app)
      .get('/api/v1/curriculum/teacher-allocations?status=ACTIVE')
      .set('Authorization', `Bearer ${teacherAToken}`);

    expect(activeAllocations.status).toBe(200);

    const activeItems = (activeAllocations.body as {
      items: Array<{ id: string; status: string; teacherUserId: string }>;
    }).items;

    expect(activeItems.map((a) => a.id)).toContain(allocId);
    expect(activeItems.every((a) => a.status === 'ACTIVE' && a.teacherUserId === teacherAId)).toBe(true);

    const invalidStatus = await request(app)
      .get('/api/v1/curriculum/teacher-allocations?status=INVALID')
      .set('Authorization', `Bearer ${teacherAToken}`);

    expect(invalidStatus.status).toBe(400);

    const studentDenied = await request(app)
      .get('/api/v1/curriculum/teacher-allocations?status=ACTIVE')
      .set('Authorization', `Bearer ${studentA1Token}`);

    expect(studentDenied.status).toBe(403);

    // Item 5: teacher sees student1 (taking Math), NOT student2 (taking Art in same section)
    const myStudents = await request(app)
      .get('/api/v1/curriculum/my-students')
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(myStudents.status).toBe(200);
    const stuIds = (myStudents.body as { items: Array<{ student: { id: string } }> }).items.map(
      (x) => x.student.id,
    );
    expect(stuIds).toContain(studentA1Id);
    expect(stuIds).not.toContain(studentA2Id);

    const readS1 = await request(app)
      .get(`/api/v1/users/${studentA1Id}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(readS1.status).toBe(200);
    const readS2 = await request(app)
      .get(`/api/v1/users/${studentA2Id}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(readS2.status).toBe(403);

    // Item 9: withdrawing student immediately revokes teacher access
    await request(app)
      .post(`/api/v1/curriculum/enrolments/${e1Id}/withdraw`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    const afterWithdraw = await request(app)
      .get(`/api/v1/users/${studentA1Id}`)
      .set('Authorization', `Bearer ${teacherAToken}`);
    expect(afterWithdraw.status).toBe(403);

    // Ending allocation succeeds and keeps teacher access revoked
    const endAlloc = await request(app)
      .post(`/api/v1/curriculum/teacher-allocations/${allocId}/end`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    expect(endAlloc.status).toBe(200);
    // Ended allocations must disappear from the active list.
    const afterEnd = await request(app)
      .get('/api/v1/curriculum/teacher-allocations?status=ACTIVE')
      .set('Authorization', `Bearer ${teacherAToken}`);

    expect(afterEnd.status).toBe(200);
    expect(
      (afterEnd.body as { items: Array<{ id: string }> }).items.map((a) => a.id),
    ).not.toContain(allocId);

    const endedAllocations = await request(app)
      .get('/api/v1/curriculum/teacher-allocations?status=ENDED')
      .set('Authorization', `Bearer ${teacherAToken}`);

    expect(endedAllocations.status).toBe(200);

    const endedItems = (endedAllocations.body as {
      items: Array<{ id: string; status: string }>;
    }).items;

    expect(endedItems.map((a) => a.id)).toContain(allocId);
    expect(endedItems.every((a) => a.status === 'ENDED')).toBe(true);
  });

  it('item 10: import enforces size limits, creator cannot approve, rollback rejected if draft edited or cloned', async () => {
    // Size limit (> 20 units rejected by Zod)
    const tooManyUnits = Array.from({ length: 21 }, (_, idx) => ({
      code: `U${String(idx + 1)}`,
      title: `Unit ${String(idx + 1)}`,
      sequenceOrder: idx + 1,
      chapters: [],
    }));
    const overLimit = await request(app)
      .post('/api/v1/curriculum/import/preview')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({
        boardId: icseBoardId,
        classId: class10Id,
        subjectId: icseSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Too Big',
        isSample: true,
        units: tooManyUnits,
      });
    expect(overLimit.status).toBe(422);

    // Valid import preview
    const preview = await request(app)
      .post('/api/v1/curriculum/import/preview')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({
        boardId: icseBoardId,
        classId: class10Id,
        subjectId: icseSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Import Test',
        isSample: true,
        units: [
          {
            code: 'U1',
            title: '[SAMPLE] Unit 1',
            sequenceOrder: 1,
            chapters: [],
          },
        ],
      });
    expect(preview.status).toBe(201);
    const importId = (preview.body as { importRecord: { id: string } }).importRecord.id;

    // Creator cannot approve own import
    const selfImpApprove = await request(app)
      .post(`/api/v1/curriculum/import/${importId}/approve`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`);
    expect(selfImpApprove.status).toBe(403);

    // Super admin approves import -> creates DRAFT syllabus
    const appImp = await request(app)
      .post(`/api/v1/curriculum/import/${importId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(appImp.status).toBe(200);
    const draftId = (appImp.body as { syllabusVersion: { id: string } }).syllabusVersion.id;

    // Edit draft after import -> rollback MUST be rejected
    await request(app)
      .post(`/api/v1/curriculum/syllabi/${draftId}/units`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ code: 'U_EDIT', title: '[SAMPLE] Added Unit', sequenceOrder: 2 });

    const blockedRollback = await request(app)
      .post(`/api/v1/curriculum/import/${importId}/rollback`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(blockedRollback.status).toBe(409);

    // Second unedited import -> clone it -> rollback MUST also be rejected
    const preview2 = await request(app)
      .post('/api/v1/curriculum/import/preview')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({
        boardId: icseBoardId,
        classId: class10Id,
        subjectId: icseSubjectId,
        medium: Medium.TAMIL,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Import Clone Guard',
        isSample: true,
        units: [{ code: 'U1', title: '[SAMPLE] Unit 1', sequenceOrder: 1, chapters: [] }],
      });
    const import2Id = (preview2.body as { importRecord: { id: string } }).importRecord.id;
    const appImp2 = await request(app)
      .post(`/api/v1/curriculum/import/${import2Id}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    const draft2Id = (appImp2.body as { syllabusVersion: { id: string } }).syllabusVersion.id;

    await request(app)
      .post(`/api/v1/curriculum/syllabi/${draft2Id}/clone`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`);

    const blockedCloneRollback = await request(app)
      .post(`/api/v1/curriculum/import/${import2Id}/rollback`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(blockedCloneRollback.status).toBe(409);
  });

  it('cross-school isolation: School A cannot read or create School B sections, enrolments, subject selections or teacher allocations', async () => {
    const schoolB = await prisma.school.create({
      data: { code: `CUR_B_${runId}`, name: `Curriculum School B ${runId}` },
    });
    const yearB = await prisma.academicYear.create({
      data: {
        schoolId: schoolB.id,
        label: '2026-2027',
        startDate: new Date('2026-06-01'),
        endDate: new Date('2027-04-30'),
        isCurrent: true,
      },
    });
    const adminB = await createActiveUser({
      email: `cur.admin.b.${runId}@lms.test`,
      fullName: 'Cur Admin B',
      role: RoleCode.SCHOOL_ADMIN,
      schoolId: schoolB.id,
    });
    const adminBToken = await loginAs(adminB.email);
    const stuB = await createActiveUser({
      email: `cur.stu.b.${runId}@lms.test`,
      fullName: 'Student B',
      role: RoleCode.STUDENT,
      schoolId: schoolB.id,
    });
    const teacherB = await createActiveUser({
      email: `cur.teach.b.${runId}@lms.test`,
      fullName: 'Teacher B',
      role: RoleCode.TEACHER,
      schoolId: schoolB.id,
    });

    const secBRes = await request(app)
      .post('/api/v1/curriculum/sections')
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({
        academicYearId: yearB.id,
        boardId: icseBoardId,
        classId: class9Id,
        medium: Medium.ENGLISH,
        code: `IX_B_${runId}`,
        name: 'School B Class 9',
      });
    expect(secBRes.status).toBe(201);
    const sectionBId = (secBRes.body as { section: { id: string } }).section.id;

    const enrBRes = await request(app)
      .post('/api/v1/curriculum/enrolments')
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({
        academicYearId: yearB.id,
        sectionId: sectionBId,
        studentUserId: stuB.id,
        subjectIds: [icseSubjectId],
      });
    expect(enrBRes.status).toBe(201);
    const enrBId = (enrBRes.body as { enrolment: { id: string } }).enrolment.id;

    // School A listing sections must NOT contain School B's section
    const listA = await request(app)
      .get('/api/v1/curriculum/sections')
      .set('Authorization', `Bearer ${schoolAAdminToken}`);
    expect(listA.status).toBe(200);
    const secAIds = (listA.body as { items: Array<{ id: string }> }).items.map((s) => s.id);
    expect(secAIds).not.toContain(sectionBId);

    // School A cannot create section with School B academic year
    const crossSec = await request(app)
      .post('/api/v1/curriculum/sections')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        academicYearId: yearB.id,
        boardId: icseBoardId,
        classId: class9Id,
        medium: Medium.ENGLISH,
        code: `CROSS_${runId}`,
        name: 'Cross Section',
      });
    expect(crossSec.status).toBe(400);

    // School A cannot enrol into School B section
    const crossEnr = await request(app)
      .post('/api/v1/curriculum/enrolments')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        academicYearId: yearB.id,
        sectionId: sectionBId,
        studentUserId: stuB.id,
        subjectIds: [icseSubjectId],
      });
    expect(crossEnr.status).toBe(403);

    // School A cannot update subject selections on School B enrolment
    const crossSel = await request(app)
      .put(`/api/v1/curriculum/enrolments/${enrBId}/subjects`)
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({ subjectIds: [icseAltSubjectId] });
    expect(crossSel.status).toBe(403);

    // School A cannot allocate School B teacher into School B section
    const crossAlloc = await request(app)
      .post('/api/v1/curriculum/teacher-allocations')
      .set('Authorization', `Bearer ${schoolAAdminToken}`)
      .send({
        academicYearId: yearB.id,
        sectionId: sectionBId,
        subjectId: icseSubjectId,
        teacherUserId: teacherB.id,
      });
    expect(crossAlloc.status).toBe(403);
  });

  it('PUBLISHED syllabus is immutable at every level and ICSE rejects 12 / ISC rejects 10', async () => {
    const c12 = await prisma.class.findUniqueOrThrow({ where: { level: 12 } });
    const icse12 = await request(app)
      .post('/api/v1/curriculum/syllabi')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        boardId: icseBoardId,
        classId: c12.id,
        subjectId: icseSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Invalid ICSE 12',
        isSample: true,
      });
    expect(icse12.status).toBe(400);

    const isc10 = await request(app)
      .post('/api/v1/curriculum/syllabi')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        boardId: iscBoardId,
        classId: class10Id,
        subjectId: icseSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Invalid ISC 10',
        isSample: true,
      });
    expect(isc10.status).toBe(400);

    const draft = await request(app)
      .post('/api/v1/curriculum/syllabi')
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({
        boardId: icseBoardId,
        classId: class10Id,
        subjectId: icseAltSubjectId,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-2027',
        title: '[SAMPLE] Immutability Full Check',
        isSample: true,
      });
    const vId = (draft.body as { syllabus: { id: string } }).syllabus.id;
    const u = await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/units`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ code: 'U1', title: '[SAMPLE] Unit', sequenceOrder: 1 });
    const uId = (u.body as { unit: { id: string } }).unit.id;
    const ch = await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/chapters`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ unitId: uId, code: 'C1', title: '[SAMPLE] Chapter', sequenceOrder: 1 });
    const chId = (ch.body as { chapter: { id: string } }).chapter.id;
    const t = await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/topics`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ chapterId: chId, code: 'T1', title: '[SAMPLE] Topic', sequenceOrder: 1 });
    const tId = (t.body as { topic: { id: string } }).topic.id;

    await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/publish`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    const rPaper = await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/paper-components`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ code: 'P2', title: 'Blocked', componentType: PaperComponentType.THEORY, sequenceOrder: 2 });
    const rUnit = await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/units`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ code: 'U2', title: 'Blocked', sequenceOrder: 2 });
    const rCh = await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/chapters`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ unitId: uId, code: 'C2', title: 'Blocked', sequenceOrder: 2 });
    const rTopic = await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/topics`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ chapterId: chId, code: 'T2', title: 'Blocked', sequenceOrder: 2 });
    const rOutcome = await request(app)
      .post(`/api/v1/curriculum/syllabi/${vId}/outcomes`)
      .set('Authorization', `Bearer ${reviewerIcseToken}`)
      .send({ topicId: tId, code: 'LO2', statement: 'Blocked' });

    expect(rPaper.status).toBe(409);
    expect(rUnit.status).toBe(409);
    expect(rCh.status).toBe(409);
    expect(rTopic.status).toBe(409);
    expect(rOutcome.status).toBe(409);
  });
});
