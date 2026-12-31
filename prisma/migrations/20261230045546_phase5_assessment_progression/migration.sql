-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE', 'NUMERIC', 'SHORT_ANSWER', 'LONG_ANSWER');

-- CreateEnum
CREATE TYPE "AttemptPolicy" AS ENUM ('LATEST', 'HIGHEST', 'TEACHER_SELECTED');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'PENDING_GRADING', 'FINALIZED', 'INVALID');

-- CreateEnum
CREATE TYPE "RegradeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ProgressionState" AS ENUM ('LOCKED', 'ELIGIBLE', 'OVERRIDE_PENDING', 'UNLOCKED', 'REVOKED');

-- CreateEnum
CREATE TYPE "UnlockSource" AS ENUM ('FIRST_CHAPTER', 'AUTO_SCORE', 'FACULTY_OVERRIDE', 'BULK_UNLOCK');

-- CreateEnum
CREATE TYPE "EvaluationResultCode" AS ENUM ('PASSED', 'BELOW_THRESHOLD', 'MAX_ZERO', 'INVALID_ATTEMPT', 'PENDING_GRADING', 'NO_REQUIRED_TESTS', 'NO_TEACHER_SELECTED_ATTEMPT');

-- CreateEnum
CREATE TYPE "OverrideStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "Rubric" (
    "id" UUID NOT NULL,
    "schoolId" UUID,
    "title" TEXT NOT NULL,
    "criteriaJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rubric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" UUID NOT NULL,
    "schoolId" UUID,
    "boardId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionVersion" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "questionType" "QuestionType" NOT NULL,
    "prompt" TEXT NOT NULL,
    "optionsJson" JSONB,
    "correctAnswerJson" JSONB NOT NULL,
    "maxMarks" DECIMAL(12,4) NOT NULL,
    "rubricId" UUID,
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestionVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "lineageId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "previousVersionId" UUID,
    "schoolId" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "syllabusVersionId" UUID NOT NULL,
    "chapterId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "isRequiredForProgression" BOOLEAN NOT NULL DEFAULT false,
    "attemptPolicyOverride" "AttemptPolicy",
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "durationMinutes" INTEGER NOT NULL DEFAULT 30,
    "availableFrom" TIMESTAMP(3),
    "availableUntil" TIMESTAMP(3),
    "resultsReleased" BOOLEAN NOT NULL DEFAULT false,
    "resultsReleasedAt" TIMESTAMP(3),
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" UUID NOT NULL,
    "publishedById" UUID,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentItem" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "sequenceOrder" INTEGER NOT NULL,
    "marks" DECIMAL(12,4) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attempt" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "policyId" UUID NOT NULL,
    "policyVersionNumber" INTEGER NOT NULL,
    "thresholdPercent" DECIMAL(7,4) NOT NULL,
    "attemptPolicy" "AttemptPolicy" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "finalizedAt" TIMESTAMP(3),
    "submitIdempotencyKey" TEXT,
    "selectedByTeacher" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Attempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Response" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "assessmentItemId" UUID NOT NULL,
    "answerJson" JSONB NOT NULL,
    "autosavedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isCorrect" BOOLEAN,
    "awardedMarks" DECIMAL(12,4),
    "rubricScoresJson" JSONB,
    "gradedById" UUID,
    "gradedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Response_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Score" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "earnedMarks" DECIMAL(12,4) NOT NULL,
    "maxMarks" DECIMAL(12,4) NOT NULL,
    "hasUngradedSubjective" BOOLEAN NOT NULL DEFAULT false,
    "isFinal" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Score_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegradeRequest" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RegradeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "resolutionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegradeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgressionPolicy" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "thresholdPercent" DECIMAL(7,4) NOT NULL DEFAULT 70.0000,
    "operator" TEXT NOT NULL DEFAULT 'GT',
    "attemptPolicy" "AttemptPolicy" NOT NULL DEFAULT 'LATEST',
    "firstChapterStartsUnlocked" BOOLEAN NOT NULL DEFAULT true,
    "requireAllRequiredTopics" BOOLEAN NOT NULL DEFAULT true,
    "zeroRequiredTestsBlocksAutoUnlock" BOOLEAN NOT NULL DEFAULT true,
    "keepUnlockOnLowerRetake" BOOLEAN NOT NULL DEFAULT true,
    "requireCoordinatorApprovalForOverride" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressionPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evaluation" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "attemptId" UUID,
    "targetChapterId" UUID,
    "policyId" UUID NOT NULL,
    "policyVersionNumber" INTEGER NOT NULL,
    "thresholdPercent" DECIMAL(7,4) NOT NULL,
    "operator" TEXT NOT NULL DEFAULT 'GT',
    "attemptPolicy" "AttemptPolicy" NOT NULL,
    "earnedMarks" DECIMAL(12,4) NOT NULL,
    "maxMarks" DECIMAL(12,4) NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "resultCode" "EvaluationResultCode" NOT NULL,
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChapterUnlock" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "syllabusVersionId" UUID NOT NULL,
    "chapterId" UUID NOT NULL,
    "state" "ProgressionState" NOT NULL DEFAULT 'LOCKED',
    "unlockSource" "UnlockSource",
    "evaluationId" UUID,
    "overrideId" UUID,
    "reviewRequired" BOOLEAN NOT NULL DEFAULT false,
    "reviewReason" TEXT,
    "reviewResolvedById" UUID,
    "reviewResolvedAt" TIMESTAMP(3),
    "reviewResolution" TEXT,
    "unlockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChapterUnlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacultyOverride" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "sourceChapterId" UUID NOT NULL,
    "targetChapterId" UUID NOT NULL,
    "assessmentId" UUID,
    "attemptId" UUID,
    "originalEarnedMarks" DECIMAL(12,4),
    "originalMaxMarks" DECIMAL(12,4),
    "requestedById" UUID NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "writtenEvidence" TEXT NOT NULL,
    "status" "OverrideStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FacultyOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OverrideApproval" (
    "id" UUID NOT NULL,
    "overrideId" UUID NOT NULL,
    "approverUserId" UUID NOT NULL,
    "decision" "OverrideStatus" NOT NULL,
    "note" TEXT,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OverrideApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Rubric_schoolId_idx" ON "Rubric"("schoolId");

-- CreateIndex
CREATE INDEX "Question_schoolId_topicKey_idx" ON "Question"("schoolId", "topicKey");

-- CreateIndex
CREATE INDEX "QuestionVersion_questionId_idx" ON "QuestionVersion"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionVersion_questionId_versionNumber_key" ON "QuestionVersion"("questionId", "versionNumber");

-- CreateIndex
CREATE INDEX "Assessment_schoolId_chapterId_status_idx" ON "Assessment"("schoolId", "chapterId", "status");

-- CreateIndex
CREATE INDEX "Assessment_lineageId_idx" ON "Assessment"("lineageId");

-- CreateIndex
CREATE INDEX "Assessment_topicKey_idx" ON "Assessment"("topicKey");

-- CreateIndex
CREATE INDEX "AssessmentItem_assessmentId_sequenceOrder_idx" ON "AssessmentItem"("assessmentId", "sequenceOrder");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentItem_assessmentId_questionVersionId_key" ON "AssessmentItem"("assessmentId", "questionVersionId");

-- CreateIndex
CREATE INDEX "Attempt_studentUserId_assessmentId_status_idx" ON "Attempt"("studentUserId", "assessmentId", "status");

-- CreateIndex
CREATE INDEX "Attempt_status_expiresAt_idx" ON "Attempt"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_schoolId_studentUserId_assessmentId_attemptNumber_key" ON "Attempt"("schoolId", "studentUserId", "assessmentId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_schoolId_studentUserId_submitIdempotencyKey_key" ON "Attempt"("schoolId", "studentUserId", "submitIdempotencyKey");

-- CreateIndex
CREATE INDEX "Response_attemptId_idx" ON "Response"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "Response_attemptId_assessmentItemId_key" ON "Response"("attemptId", "assessmentItemId");

-- CreateIndex
CREATE INDEX "Score_attemptId_versionNumber_idx" ON "Score"("attemptId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Score_attemptId_versionNumber_key" ON "Score"("attemptId", "versionNumber");

-- CreateIndex
CREATE INDEX "RegradeRequest_schoolId_status_idx" ON "RegradeRequest"("schoolId", "status");

-- CreateIndex
CREATE INDEX "RegradeRequest_attemptId_idx" ON "RegradeRequest"("attemptId");

-- CreateIndex
CREATE INDEX "ProgressionPolicy_schoolId_isActive_idx" ON "ProgressionPolicy"("schoolId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ProgressionPolicy_schoolId_versionNumber_key" ON "ProgressionPolicy"("schoolId", "versionNumber");

-- CreateIndex
CREATE INDEX "Evaluation_schoolId_studentUserId_assessmentId_idx" ON "Evaluation"("schoolId", "studentUserId", "assessmentId");

-- CreateIndex
CREATE INDEX "Evaluation_studentUserId_evaluatedAt_idx" ON "Evaluation"("studentUserId", "evaluatedAt");

-- CreateIndex
CREATE INDEX "ChapterUnlock_schoolId_studentUserId_syllabusVersionId_idx" ON "ChapterUnlock"("schoolId", "studentUserId", "syllabusVersionId");

-- CreateIndex
CREATE INDEX "ChapterUnlock_schoolId_reviewRequired_idx" ON "ChapterUnlock"("schoolId", "reviewRequired");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterUnlock_studentUserId_chapterId_key" ON "ChapterUnlock"("studentUserId", "chapterId");

-- CreateIndex
CREATE INDEX "FacultyOverride_schoolId_status_idx" ON "FacultyOverride"("schoolId", "status");

-- CreateIndex
CREATE INDEX "FacultyOverride_studentUserId_targetChapterId_idx" ON "FacultyOverride"("studentUserId", "targetChapterId");

-- CreateIndex
CREATE INDEX "OverrideApproval_overrideId_idx" ON "OverrideApproval"("overrideId");

-- AddForeignKey
ALTER TABLE "Rubric" ADD CONSTRAINT "Rubric_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionVersion" ADD CONSTRAINT "QuestionVersion_rubricId_fkey" FOREIGN KEY ("rubricId") REFERENCES "Rubric"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "Assessment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentItem" ADD CONSTRAINT "AssessmentItem_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentItem" ADD CONSTRAINT "AssessmentItem_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "ProgressionPolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Response" ADD CONSTRAINT "Response_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Response" ADD CONSTRAINT "Response_assessmentItemId_fkey" FOREIGN KEY ("assessmentItemId") REFERENCES "AssessmentItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Response" ADD CONSTRAINT "Response_gradedById_fkey" FOREIGN KEY ("gradedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Score" ADD CONSTRAINT "Score_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegradeRequest" ADD CONSTRAINT "RegradeRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegradeRequest" ADD CONSTRAINT "RegradeRequest_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegradeRequest" ADD CONSTRAINT "RegradeRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegradeRequest" ADD CONSTRAINT "RegradeRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressionPolicy" ADD CONSTRAINT "ProgressionPolicy_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressionPolicy" ADD CONSTRAINT "ProgressionPolicy_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "ProgressionPolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_overrideId_fkey" FOREIGN KEY ("overrideId") REFERENCES "FacultyOverride"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_reviewResolvedById_fkey" FOREIGN KEY ("reviewResolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OverrideApproval" ADD CONSTRAINT "OverrideApproval_overrideId_fkey" FOREIGN KEY ("overrideId") REFERENCES "FacultyOverride"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OverrideApproval" ADD CONSTRAINT "OverrideApproval_approverUserId_fkey" FOREIGN KEY ("approverUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
