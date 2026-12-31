-- CreateEnum
CREATE TYPE "QuestionDifficulty" AS ENUM ('easy', 'medium', 'hard');

-- AlterTable
ALTER TABLE "Assessment"
  ADD COLUMN "passPercentage" DOUBLE PRECISION NOT NULL DEFAULT 70,
  ADD COLUMN "maxAttempts" INTEGER,
  ADD COLUMN "endsAt" TIMESTAMP(3),
  ADD COLUMN "shuffleQuestions" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "shuffleOptions" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "isResultPublished" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "resultsReleasedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "AssessmentAttempt"
  ADD COLUMN "attemptNumber" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "isAutoSubmitted" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lastSavedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "QuestionBankItem" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "chapterId" TEXT,
  "topicId" TEXT,
  "createdById" TEXT NOT NULL,
  "questionType" "QuestionType" NOT NULL,
  "prompt" TEXT NOT NULL,
  "options" JSONB,
  "correctAnswer" JSONB,
  "marks" DOUBLE PRECISION NOT NULL,
  "negativeMarks" DOUBLE PRECISION,
  "partialCredit" BOOLEAN NOT NULL DEFAULT false,
  "numericTolerance" DOUBLE PRECISION,
  "numericUnit" TEXT,
  "maxWords" INTEGER,
  "maxChars" INTEGER,
  "difficulty" "QuestionDifficulty" NOT NULL DEFAULT 'medium',
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "explanation" TEXT,
  "isArchived" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "QuestionBankItem_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Question"
  ADD COLUMN "questionBankItemId" TEXT;

-- CreateIndex
CREATE INDEX "QuestionBankItem_schoolId_subjectId_chapterId_idx" ON "QuestionBankItem"("schoolId", "subjectId", "chapterId");
CREATE INDEX "QuestionBankItem_schoolId_questionType_difficulty_idx" ON "QuestionBankItem"("schoolId", "questionType", "difficulty");
CREATE INDEX "QuestionBankItem_schoolId_isArchived_idx" ON "QuestionBankItem"("schoolId", "isArchived");
CREATE INDEX "Question_questionBankItemId_idx" ON "Question"("questionBankItemId");
CREATE UNIQUE INDEX "Question_assessmentId_orderIndex_key" ON "Question"("assessmentId", "orderIndex");

-- AddForeignKey
ALTER TABLE "QuestionBankItem" ADD CONSTRAINT "QuestionBankItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionBankItem" ADD CONSTRAINT "QuestionBankItem_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionBankItem" ADD CONSTRAINT "QuestionBankItem_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuestionBankItem" ADD CONSTRAINT "QuestionBankItem_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuestionBankItem" ADD CONSTRAINT "QuestionBankItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Question" ADD CONSTRAINT "Question_questionBankItemId_fkey" FOREIGN KEY ("questionBankItemId") REFERENCES "QuestionBankItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
