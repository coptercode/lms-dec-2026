-- Online Examination, Mock Test & Question Bank System

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamCategory') THEN
    CREATE TYPE "ExamCategory" AS ENUM (
      'UNIT_TEST', 'MONTHLY_TEST', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL',
      'CHAPTER_TEST', 'SUBJECT_TEST', 'MOCK_EXAM', 'CUSTOM_MOCK', 'PREVIOUS_PAPER', 'FINAL_ASSESSMENT'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamMode') THEN
    CREATE TYPE "ExamMode" AS ENUM ('PRACTICE', 'EXAM', 'CHALLENGE');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamQuestionType') THEN
    CREATE TYPE "ExamQuestionType" AS ENUM (
      'SINGLE_MCQ', 'MULTIPLE_MCQ', 'TRUE_FALSE', 'FILL_BLANK', 'NUMERICAL',
      'SHORT_ANSWER', 'LONG_ANSWER', 'ASSERTION_REASON'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamDifficulty') THEN
    CREATE TYPE "ExamDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD', 'ADVANCED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExamSessionStatus') THEN
    CREATE TYPE "ExamSessionStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'EVALUATED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ExamQuestionItem" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "gradeLevel" INTEGER NOT NULL,
  "subjectName" TEXT NOT NULL,
  "chapterTitle" TEXT NOT NULL DEFAULT 'Chapter 1',
  "topicTitle" TEXT NOT NULL DEFAULT '',
  "questionType" "ExamQuestionType" NOT NULL DEFAULT 'SINGLE_MCQ',
  "difficulty" "ExamDifficulty" NOT NULL DEFAULT 'MEDIUM',
  "questionText" TEXT NOT NULL,
  "optionsJson" JSONB,
  "correctAnswerJson" JSONB,
  "explanation" TEXT NOT NULL DEFAULT '',
  "marks" DOUBLE PRECISION NOT NULL DEFAULT 1,
  "negativeMarks" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "imageUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ExamQuestionItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExamQuestionItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExamQuestionItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ExamQuestionItem_schoolId_gradeLevel_subjectName_difficulty_idx" ON "ExamQuestionItem"("schoolId", "gradeLevel", "subjectName", "difficulty");
CREATE INDEX IF NOT EXISTS "ExamQuestionItem_schoolId_chapterTitle_idx" ON "ExamQuestionItem"("schoolId", "chapterTitle");

CREATE TABLE IF NOT EXISTS "Examination" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "instructions" TEXT NOT NULL DEFAULT '',
  "category" "ExamCategory" NOT NULL DEFAULT 'MOCK_EXAM',
  "mode" "ExamMode" NOT NULL DEFAULT 'EXAM',
  "gradeLevel" INTEGER NOT NULL,
  "subjectName" TEXT NOT NULL,
  "chapterTitle" TEXT,
  "durationMinutes" INTEGER NOT NULL DEFAULT 60,
  "totalMarks" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "passingPercent" INTEGER NOT NULL DEFAULT 40,
  "negativeMarking" BOOLEAN NOT NULL DEFAULT false,
  "maxAttempts" INTEGER NOT NULL DEFAULT 1,
  "shuffleQuestions" BOOLEAN NOT NULL DEFAULT false,
  "showResultsImmediately" BOOLEAN NOT NULL DEFAULT true,
  "resultReleaseAt" TIMESTAMP(3),
  "scheduledStartAt" TIMESTAMP(3),
  "scheduledEndAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
  "questionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Examination_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Examination_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Examination_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Examination_schoolId_status_gradeLevel_subjectName_idx" ON "Examination"("schoolId", "status", "gradeLevel", "subjectName");
CREATE INDEX IF NOT EXISTS "Examination_schoolId_category_idx" ON "Examination"("schoolId", "category");

CREATE TABLE IF NOT EXISTS "ExamSession" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "examinationId" UUID NOT NULL,
  "studentUserId" UUID NOT NULL,
  "status" "ExamSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deadlineAt" TIMESTAMP(3) NOT NULL,
  "submittedAt" TIMESTAMP(3),
  "answersJson" JSONB,
  "reviewFlagsJson" JSONB,
  "tabSwitchCount" INTEGER NOT NULL DEFAULT 0,
  "objectiveScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "subjectiveScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "totalScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "maxScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "percentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "isPassed" BOOLEAN NOT NULL DEFAULT false,
  "correctCount" INTEGER NOT NULL DEFAULT 0,
  "incorrectCount" INTEGER NOT NULL DEFAULT 0,
  "unansweredCount" INTEGER NOT NULL DEFAULT 0,
  "weakTopics" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "feedback" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ExamSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExamSession_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExamSession_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "Examination"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExamSession_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ExamSession_schoolId_examinationId_studentUserId_idx" ON "ExamSession"("schoolId", "examinationId", "studentUserId");
CREATE INDEX IF NOT EXISTS "ExamSession_schoolId_studentUserId_status_idx" ON "ExamSession"("schoolId", "studentUserId", "status");
