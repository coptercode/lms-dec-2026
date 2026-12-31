import 'dotenv/config';
import crypto from 'node:crypto';
import {
  BoardCode,
  ContentStatus,
  Medium,
  RoleCode,
  SyllabusStatus,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { createPrismaClient } from '../src/shared/db/prisma.js';

/**
 * Local-only script that creates clearly labelled [SAMPLE] data and demo accounts
 * for frontend development and Playwright testing.
 * - HARD REFUSES to run when NODE_ENV === 'production'.
 * - Takes ALL demo passwords from environment variables (NO default passwords).
 */
async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('REFUSED: seed-sample-frontend.ts cannot run in production.');
  }

  const adminPass = process.env.SAMPLE_ADMIN_PASSWORD;
  const coordPass = process.env.SAMPLE_COORDINATOR_PASSWORD;
  const teacherPass = process.env.SAMPLE_TEACHER_PASSWORD;
  const studentPass = process.env.SAMPLE_STUDENT_PASSWORD;
  if (!adminPass || !coordPass || !teacherPass || !studentPass) {
    throw new Error(
      'Missing required env vars: SAMPLE_ADMIN_PASSWORD, SAMPLE_COORDINATOR_PASSWORD, SAMPLE_TEACHER_PASSWORD, SAMPLE_STUDENT_PASSWORD',
    );
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error('DATABASE_URL is required');
  const prisma = createPrismaClient(dbUrl);

  const school = await prisma.school.upsert({
    where: { code: 'SAMPLE-SCH' },
    create: { code: 'SAMPLE-SCH', name: '[SAMPLE] Demo Higher Secondary School' },
    update: {},
  });

  const year = await prisma.academicYear.upsert({
    where: { schoolId_label: { schoolId: school.id, label: '2026-27' } },
    create: {
      schoolId: school.id,
      label: '2026-27',
      startDate: new Date('2026-06-01'),
      endDate: new Date('2027-04-30'),
      isCurrent: true,
    },
    update: {},
  });

  const ensureUser = async (email: string, fullName: string, roleCode: RoleCode, password: string) => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return existing;
    const user = await prisma.user.create({
      data: {
        email,
        fullName,
        passwordHash: await hashPassword(password),
        schoolId: school.id,
        status: UserStatus.ACTIVE,
      },
    });
    await prisma.userRole.create({
      data: { userId: user.id, roleId: role.id, schoolId: school.id },
    });
    return user;
  };

  const admin = await ensureUser('sample.admin@example.local', '[SAMPLE] School Admin', RoleCode.SCHOOL_ADMIN, adminPass);
  const coord = await ensureUser('sample.coordinator@example.local', '[SAMPLE] Coordinator', RoleCode.COORDINATOR, coordPass);
  const teacher = await ensureUser('sample.teacher@example.local', '[SAMPLE] Teacher', RoleCode.TEACHER, teacherPass);
  const student = await ensureUser('sample.student@example.local', '[SAMPLE] Student', RoleCode.STUDENT, studentPass);

  const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
  const cls = await prisma.class.findFirstOrThrow({ where: { level: 10 } });

  const subject = await prisma.subject.upsert({
    where: { boardId_code: { boardId: board.id, code: 'SAMPLE-MATH-10' } },
    create: {
      boardId: board.id,
      code: 'SAMPLE-MATH-10',
      name: '[SAMPLE] Mathematics Class 10',
      subjectType: 'COMPULSORY',
    },
    update: {},
  });

  const section = await prisma.section.upsert({
    where: { schoolId_academicYearId_code: { schoolId: school.id, academicYearId: year.id, code: 'SAMPLE-10A' } },
    create: {
      schoolId: school.id,
      academicYearId: year.id,
      boardId: board.id,
      classId: cls.id,
      medium: Medium.ENGLISH,
      code: 'SAMPLE-10A',
      name: '[SAMPLE] Class 10 Section A',
    },
    update: {},
  });

  const existingAlloc = await prisma.teacherAllocation.findFirst({
    where: { schoolId: school.id, sectionId: section.id, subjectId: subject.id, teacherUserId: teacher.id },
  });
  if (!existingAlloc) {
    await prisma.teacherAllocation.create({
      data: {
        schoolId: school.id,
        academicYearId: year.id,
        sectionId: section.id,
        subjectId: subject.id,
        teacherUserId: teacher.id,
      },
    });
  }

  let enrolment = await prisma.enrolment.findFirst({
    where: { schoolId: school.id, academicYearId: year.id, studentUserId: student.id },
  });
  if (!enrolment) {
    enrolment = await prisma.enrolment.create({
      data: {
        schoolId: school.id,
        academicYearId: year.id,
        sectionId: section.id,
        studentUserId: student.id,
      },
    });
    await prisma.studentSubjectSelection.create({
      data: { schoolId: school.id, enrolmentId: enrolment.id, subjectId: subject.id },
    });
  }

  let syllabus = await prisma.syllabusVersion.findFirst({
    where: { boardId: board.id, classId: cls.id, subjectId: subject.id, status: SyllabusStatus.PUBLISHED },
  });
  if (!syllabus) {
    syllabus = await prisma.syllabusVersion.create({
      data: {
        boardId: board.id,
        classId: cls.id,
        subjectId: subject.id,
        medium: Medium.ENGLISH,
        academicYearLabel: '2026-27',
        title: '[SAMPLE] CBSE Class 10 Mathematics Syllabus',
        versionNumber: 1,
        status: SyllabusStatus.PUBLISHED,
        isSample: true,
        createdById: admin.id,
      },
    });
    const unit = await prisma.unit.create({
      data: { syllabusVersionId: syllabus.id, code: 'U1', title: '[SAMPLE] Algebra Basics', sequenceOrder: 1 },
    });
    const ch1 = await prisma.chapter.create({
      data: { syllabusVersionId: syllabus.id, unitId: unit.id, code: 'CH1', title: '[SAMPLE] Linear Equations', sequenceOrder: 1 },
    });
    await prisma.chapter.create({
      data: { syllabusVersionId: syllabus.id, unitId: unit.id, code: 'CH2', title: '[SAMPLE] Quadratic Equations', sequenceOrder: 2 },
    });
    const t1 = await prisma.topic.create({
      data: {
        syllabusVersionId: syllabus.id,
        chapterId: ch1.id,
        code: 'T1',
        title: '[SAMPLE] Solving One-Variable Equations',
        sequenceOrder: 1,
        topicKey: crypto.randomUUID(),
      },
    });
    await prisma.lesson.create({
      data: {
        schoolId: school.id,
        boardId: board.id,
        topicKey: t1.topicKey,
        title: '[SAMPLE] Introduction to Linear Equations',
        body: '# [SAMPLE] Linear Equations\n\nClearly labelled sample lesson content for local development only.',
        status: ContentStatus.PUBLISHED,
        createdById: teacher.id,
        approvedById: coord.id,
        publishedById: coord.id,
        publishedAt: new Date(),
      },
    });
  }

  console.log('[SAMPLE] Seed complete:', {
    school: school.code,
    section: section.code,
    admin: admin.email,
    coordinator: coord.email,
    teacher: teacher.email,
    student: student.email,
    syllabusVersionId: syllabus.id,
  });

  await prisma.$disconnect();
}

void main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
