import 'dotenv/config';
import crypto from 'node:crypto';
import {
  AssessmentStatus,
  AttemptPolicy,
  BoardCode,
  QuestionType,
} from '../src/generated/prisma/client.js';
import { createPrismaClient } from '../src/shared/db/prisma.js';

async function main() {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl || !dbUrl.includes('/lms_test')) {
    throw new Error('Must target lms_test only');
  }
  const prisma = createPrismaClient(dbUrl);
  const school = await prisma.school.findUniqueOrThrow({ where: { code: 'SAMPLE-SCH' } });
  const teacher = await prisma.user.findUniqueOrThrow({ where: { email: 'sample.teacher@example.local' } });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'sample.admin@example.local' } });
  const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
  const subject = await prisma.subject.findUniqueOrThrow({ where: { boardId_code: { boardId: board.id, code: 'SAMPLE-MATH-10' } } });
  const syllabus = await prisma.syllabusVersion.findFirstOrThrow({
    where: { boardId: board.id, subjectId: subject.id, status: 'PUBLISHED' },
  });
  const ch1 = await prisma.chapter.findFirstOrThrow({
    where: { syllabusVersionId: syllabus.id, code: 'CH1' },
  });
  const topic = await prisma.topic.findFirstOrThrow({
    where: { chapterId: ch1.id },
  });

  // Ensure progression policy exists (> 70% strict)
  const existingPolicy = await prisma.progressionPolicy.findFirst({
    where: { schoolId: school.id, isActive: true },
  });
  if (!existingPolicy) {
    await prisma.progressionPolicy.create({
      data: {
        schoolId: school.id,
        versionNumber: 1,
        thresholdPercent: 70,
        attemptPolicy: AttemptPolicy.LATEST,
        requireCoordinatorApprovalForOverride: false,
        isActive: true,
        createdById: admin.id,
      },
    });
  }

  const runTag = crypto.randomUUID().slice(0, 6).toUpperCase();
  const title = `[SAMPLE] Linear Equations Gate ${runTag}`;
  const assessment = await prisma.assessment.create({
    data: {
      schoolId: school.id,
      boardId: board.id,
      syllabusVersionId: syllabus.id,
      chapterId: ch1.id,
      subjectId: subject.id,
      topicKey: topic.topicKey,
      title,
      isRequiredForProgression: true,
      maxAttempts: 3,
      durationMinutes: 30,
      resultsReleased: true,
      status: AssessmentStatus.DRAFT,
      createdById: teacher.id,
    },
  });

  for (let i = 1; i <= 10; i += 1) {
    const q = await prisma.question.create({
      data: {
        schoolId: school.id,
        boardId: board.id,
        subjectId: subject.id,
        topicKey: topic.topicKey,
        createdById: teacher.id,
      },
    });
    const qv = await prisma.questionVersion.create({
      data: {
        questionId: q.id,
        versionNumber: 1,
        questionType: QuestionType.MCQ_SINGLE,
        prompt: `[SAMPLE] Question ${String(i)}: Select option A to pass`,
        optionsJson: ['A', 'B', 'C', 'D'],
        correctAnswerJson: 'A',
        maxMarks: 1,
      },
    });
    await prisma.assessmentItem.create({
      data: {
        assessmentId: assessment.id,
        questionVersionId: qv.id,
        sequenceOrder: i,
        marks: 1,
      },
    });
  }

  console.log(JSON.stringify({ assessmentId: assessment.id, title, syllabusTitle: syllabus.title }));
  await prisma.$disconnect();
}

void main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
