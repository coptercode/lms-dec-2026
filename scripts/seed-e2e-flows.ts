import 'dotenv/config';
import crypto from 'node:crypto';
import {
  AssessmentStatus,
  AttemptPolicy,
  AttemptStatus,
  BoardCode,
  QuestionType,
  RoleCode,
  SubjectType,
  UserStatus,
} from '../src/generated/prisma/client.js';
import { encryptMfaSecret, generateTotpSecret } from '../src/shared/auth/mfa.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { createPrismaClient } from '../src/shared/db/prisma.js';

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run E2E fixture script in production');
  }
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl || !dbUrl.includes('/lms_test')) {
    throw new Error('TEST_DATABASE_URL must target lms_test only');
  }
  const adminPass = process.env.SAMPLE_ADMIN_PASSWORD;
  const studentPass = process.env.SAMPLE_STUDENT_PASSWORD;
  const teacherPass = process.env.SAMPLE_TEACHER_PASSWORD;
  if (!adminPass || !studentPass || !teacherPass) {
    throw new Error('SAMPLE_ADMIN_PASSWORD, SAMPLE_STUDENT_PASSWORD and SAMPLE_TEACHER_PASSWORD are required');
  }

  const env = parseEnv({ ...process.env, DATABASE_URL: dbUrl });
  const mfaKey = env.MFA_ENCRYPTION_KEY ?? env.OTP_HMAC_SECRET;
  const prisma = createPrismaClient(dbUrl);
  const tag = crypto.randomUUID().slice(0, 6).toUpperCase();

  const school = await prisma.school.findUniqueOrThrow({ where: { code: 'SAMPLE-SCH' } });
  const year = await prisma.academicYear.findFirstOrThrow({ where: { schoolId: school.id, label: '2026-27' } });
  const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
  const section = await prisma.section.findFirstOrThrow({ where: { schoolId: school.id, code: 'SAMPLE-10A' } });
  const mathSubject = await prisma.subject.findUniqueOrThrow({
    where: { boardId_code: { boardId: board.id, code: 'SAMPLE-MATH-10' } },
  });
  const syllabus = await prisma.syllabusVersion.findFirstOrThrow({
    where: { boardId: board.id, subjectId: mathSubject.id, status: 'PUBLISHED' },
  });
  const ch1 = await prisma.chapter.findFirstOrThrow({ where: { syllabusVersionId: syllabus.id, code: 'CH1' } });
  const topic = await prisma.topic.findFirstOrThrow({ where: { chapterId: ch1.id } });

  const teacher = await prisma.user.findUniqueOrThrow({ where: { email: 'sample.teacher@example.local' } });
  const student = await prisma.user.findUniqueOrThrow({ where: { email: 'sample.student@example.local' } });
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.SCHOOL_ADMIN } });
  const studentRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.STUDENT } });
  const teacherRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.TEACHER } });

  // Ensure teacher is actively allocated to SAMPLE-10A + SAMPLE-MATH-10
  const existingTeacherAlloc = await prisma.teacherAllocation.findFirst({
    where: {
      schoolId: school.id,
      sectionId: section.id,
      subjectId: mathSubject.id,
      teacherUserId: teacher.id,
      status: 'ACTIVE',
    },
  });
  if (!existingTeacherAlloc) {
    await prisma.teacherAllocation.create({
      data: {
        schoolId: school.id,
        academicYearId: year.id,
        sectionId: section.id,
        subjectId: mathSubject.id,
        teacherUserId: teacher.id,
        status: 'ACTIVE',
      },
    });
  }

  // Ensure MFA-enabled SCHOOL_ADMIN with a fresh TOTP secret
  const mfaTotpSecret = generateTotpSecret();
  const mfaAdminEmail = 'e2e.mfa.admin@example.local';
  const existingMfaAdmin = await prisma.user.findUnique({ where: { email: mfaAdminEmail } });
  const mfaAdmin = existingMfaAdmin
    ? await prisma.user.update({
        where: { id: existingMfaAdmin.id },
        data: {
          passwordHash: await hashPassword(adminPass),
          mfaEnabled: true,
          mfaSecretEncrypted: encryptMfaSecret(mfaTotpSecret, mfaKey),
          lastTotpStep: null,
          status: UserStatus.ACTIVE,
        },
      })
    : await prisma.user.create({
        data: {
          email: mfaAdminEmail,
          fullName: '[SAMPLE] MFA Admin',
          passwordHash: await hashPassword(adminPass),
          schoolId: school.id,
          status: UserStatus.ACTIVE,
          mfaEnabled: true,
          mfaSecretEncrypted: encryptMfaSecret(mfaTotpSecret, mfaKey),
        },
      });
  const hasAdminRole = await prisma.userRole.findFirst({
    where: { userId: mfaAdmin.id, roleId: adminRole.id, schoolId: school.id },
  });
  if (!hasAdminRole) {
    await prisma.userRole.create({
      data: { userId: mfaAdmin.id, roleId: adminRole.id, schoolId: school.id },
    });
  }

  // Fresh un-enrolled student for Enrol Student + Choose Subjects flows
  const newStudentEmail = `e2e.newstudent.${tag.toLowerCase()}@example.local`;
  const newStudent = await prisma.user.create({
    data: {
      email: newStudentEmail,
      fullName: `[SAMPLE] New Student ${tag}`,
      passwordHash: await hashPassword(studentPass),
      schoolId: school.id,
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({
    data: { userId: newStudent.id, roleId: studentRole.id, schoolId: school.id },
  });

  // Fresh second teacher + second subject for Allocate/End Teacher flow
  const newTeacherEmail = `e2e.teacher2.${tag.toLowerCase()}@example.local`;
  const newTeacher = await prisma.user.create({
    data: {
      email: newTeacherEmail,
      fullName: `[SAMPLE] Teacher Two ${tag}`,
      passwordHash: await hashPassword(teacherPass),
      schoolId: school.id,
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({
    data: { userId: newTeacher.id, roleId: teacherRole.id, schoolId: school.id },
  });

  const allocSubject = await prisma.subject.upsert({
    where: { boardId_code: { boardId: board.id, code: 'E2E-SCI-10' } },
    create: {
      boardId: board.id,
      code: 'E2E-SCI-10',
      name: '[SAMPLE] Science 10',
      subjectType: SubjectType.COMPULSORY,
    },
    update: {},
  });

  // Ensure active progression policy
  const policy = await prisma.progressionPolicy.findFirstOrThrow({
    where: { schoolId: school.id, isActive: true },
  });

  // Seed a SUBMITTED subjective SHORT_ANSWER attempt for the teacher grading flow
  const subjTitle = `[SAMPLE] Subjective Quiz ${tag}`;
  const subjAssessment = await prisma.assessment.create({
    data: {
      schoolId: school.id,
      boardId: board.id,
      syllabusVersionId: syllabus.id,
      chapterId: ch1.id,
      subjectId: mathSubject.id,
      topicKey: topic.topicKey,
      title: subjTitle,
      isRequiredForProgression: false,
      maxAttempts: 3,
      durationMinutes: 30,
      resultsReleased: true,
      status: AssessmentStatus.PUBLISHED,
      createdById: teacher.id,
    },
  });
  const subjQ = await prisma.question.create({
    data: {
      schoolId: school.id,
      boardId: board.id,
      subjectId: mathSubject.id,
      topicKey: topic.topicKey,
      createdById: teacher.id,
    },
  });
  const subjQv = await prisma.questionVersion.create({
    data: {
      questionId: subjQ.id,
      versionNumber: 1,
      questionType: QuestionType.SHORT_ANSWER,
      prompt: `[SAMPLE] Explain how to isolate x in 2x + 4 = 10 (${tag})`,
      correctAnswerJson: 'Subtract 4 from both sides, then divide by 2 to get x = 3.',
      maxMarks: 5,
    },
  });
  const subjItem = await prisma.assessmentItem.create({
    data: {
      assessmentId: subjAssessment.id,
      questionVersionId: subjQv.id,
      sequenceOrder: 1,
      marks: 5,
    },
  });
  const subjAttempt = await prisma.attempt.create({
    data: {
      schoolId: school.id,
      assessmentId: subjAssessment.id,
      studentUserId: student.id,
      attemptNumber: 1,
      status: AttemptStatus.SUBMITTED,
      policyId: policy.id,
      policyVersionNumber: policy.versionNumber,
      thresholdPercent: policy.thresholdPercent,
      attemptPolicy: AttemptPolicy.LATEST,
      expiresAt: new Date(Date.now() + 30 * 60_000),
      submittedAt: new Date(),
    },
  });
  await prisma.response.create({
    data: {
      attemptId: subjAttempt.id,
      assessmentItemId: subjItem.id,
      answerJson: 'Subtract 4 from both sides to get 2x = 6, then divide by 2.',
    },
  });

  // Ensure student is actively enrolled in SAMPLE-10A with SAMPLE-MATH-10
  const stuEnrol = await prisma.enrolment.findFirst({
    where: { schoolId: school.id, sectionId: section.id, studentUserId: student.id, status: 'ACTIVE' },
  });
  if (stuEnrol) {
    const hasMath = await prisma.studentSubjectSelection.findFirst({
      where: { enrolmentId: stuEnrol.id, subjectId: mathSubject.id, status: 'ACTIVE' },
    });
    if (!hasMath) {
      await prisma.studentSubjectSelection.create({
        data: { schoolId: school.id, enrolmentId: stuEnrol.id, subjectId: mathSubject.id, status: 'ACTIVE' },
      });
    }
  }

  console.log(
    JSON.stringify({
      tag,
      mfaAdminEmail,
      mfaTotpSecret,
      newStudentId: newStudent.id,
      newStudentName: newStudent.fullName,
      newTeacherId: newTeacher.id,
      newTeacherName: newTeacher.fullName,
      allocSubjectId: allocSubject.id,
      allocSubjectName: allocSubject.name,
      mathSubjectId: mathSubject.id,
      mathSubjectName: mathSubject.name,
      syllabusId: syllabus.id,
      chapterId: ch1.id,
      topicKey: topic.topicKey,
      sectionId: section.id,
      sectionName: section.name,
      subjAttemptId: subjAttempt.id,
      subjTitle,
    }),
  );
  await prisma.$disconnect();
}

void main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
