-- AlterTable
ALTER TABLE "Question"
  ADD COLUMN "negativeMarks" DOUBLE PRECISION,
  ADD COLUMN "partialCredit" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "numericTolerance" DOUBLE PRECISION,
  ADD COLUMN "numericUnit" TEXT,
  ADD COLUMN "maxWords" INTEGER,
  ADD COLUMN "maxChars" INTEGER;

-- AlterTable
ALTER TABLE "AssessmentAttempt"
  ADD COLUMN "gradedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "QuestionResponse"
  ADD COLUMN "gradedAt" TIMESTAMP(3);
