-- CreateEnum
CREATE TYPE "AIJobType" AS ENUM ('VIDEO_STORYBOARD', 'VIDEO_RENDER', 'QUESTION_DRAFT');

-- CreateEnum
CREATE TYPE "AIJobState" AS ENUM ('QUEUED', 'RUNNING', 'RETRYING', 'FAILED', 'REVIEW_REQUIRED', 'COMPLETED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "GeneratedAssetType" AS ENUM ('STORYBOARD', 'CONCEPT_VIDEO', 'QUESTION_DRAFT');

-- CreateEnum
CREATE TYPE "GeneratedAssetStatus" AS ENUM ('REVIEW_REQUIRED', 'APPROVED', 'REJECTED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ReviewDecisionType" AS ENUM ('APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "PromptVersion" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "systemPrompt" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromptVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIJob" (
    "id" UUID NOT NULL,
    "schoolId" UUID,
    "boardId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "jobType" "AIJobType" NOT NULL,
    "state" "AIJobState" NOT NULL DEFAULT 'QUEUED',
    "promptVersionId" UUID,
    "inputJson" JSONB NOT NULL,
    "outputJson" JSONB,
    "provider" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DECIMAL(10,6) NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "errorMessage" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeneratedAsset" (
    "id" UUID NOT NULL,
    "schoolId" UUID,
    "boardId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "aiJobId" UUID NOT NULL,
    "assetType" "GeneratedAssetType" NOT NULL,
    "contentJson" JSONB NOT NULL,
    "citationsJson" JSONB NOT NULL,
    "license" TEXT,
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "status" "GeneratedAssetStatus" NOT NULL DEFAULT 'REVIEW_REQUIRED',
    "createdById" UUID NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GeneratedAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewDecision" (
    "id" UUID NOT NULL,
    "generatedAssetId" UUID NOT NULL,
    "reviewerUserId" UUID NOT NULL,
    "decision" "ReviewDecisionType" NOT NULL,
    "note" TEXT,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TutorMessage" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "reply" TEXT NOT NULL,
    "uncertain" BOOLEAN NOT NULL DEFAULT false,
    "citationsJson" JSONB NOT NULL,
    "blockedReason" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DECIMAL(10,6) NOT NULL DEFAULT 0,
    "reportedAt" TIMESTAMP(3),
    "reportReason" TEXT,
    "escalatedAt" TIMESTAMP(3),
    "escalatedNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TutorMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PromptVersion_name_versionNumber_key" ON "PromptVersion"("name", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "AIJob_idempotencyKey_key" ON "AIJob"("idempotencyKey");

-- CreateIndex
CREATE INDEX "AIJob_state_createdAt_idx" ON "AIJob"("state", "createdAt");

-- CreateIndex
CREATE INDEX "AIJob_schoolId_createdAt_idx" ON "AIJob"("schoolId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GeneratedAsset_aiJobId_key" ON "GeneratedAsset"("aiJobId");

-- CreateIndex
CREATE INDEX "GeneratedAsset_schoolId_boardId_status_idx" ON "GeneratedAsset"("schoolId", "boardId", "status");

-- CreateIndex
CREATE INDEX "GeneratedAsset_topicKey_status_idx" ON "GeneratedAsset"("topicKey", "status");

-- CreateIndex
CREATE INDEX "ReviewDecision_generatedAssetId_idx" ON "ReviewDecision"("generatedAssetId");

-- CreateIndex
CREATE INDEX "TutorMessage_schoolId_createdAt_idx" ON "TutorMessage"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "TutorMessage_studentUserId_createdAt_idx" ON "TutorMessage"("studentUserId", "createdAt");

-- CreateIndex
CREATE INDEX "TutorMessage_studentUserId_topicKey_idx" ON "TutorMessage"("studentUserId", "topicKey");

-- AddForeignKey
ALTER TABLE "AIJob" ADD CONSTRAINT "AIJob_promptVersionId_fkey" FOREIGN KEY ("promptVersionId") REFERENCES "PromptVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedAsset" ADD CONSTRAINT "GeneratedAsset_aiJobId_fkey" FOREIGN KEY ("aiJobId") REFERENCES "AIJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewDecision" ADD CONSTRAINT "ReviewDecision_generatedAssetId_fkey" FOREIGN KEY ("generatedAssetId") REFERENCES "GeneratedAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
