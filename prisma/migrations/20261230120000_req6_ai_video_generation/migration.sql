-- CreateEnum
CREATE TYPE "AiVideoJobStatus" AS ENUM ('idle', 'queued', 'generating', 'completed', 'failed');

-- AlterEnum
ALTER TYPE "AiVideoStatus" ADD VALUE 'rejected';

-- AlterTable
ALTER TABLE "AiVideo"
  ALTER COLUMN "videoUrl" DROP NOT NULL,
  ADD COLUMN "script" TEXT,
  ADD COLUMN "storyboard" JSONB,
  ADD COLUMN "scriptApproved" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "scriptApprovedById" TEXT,
  ADD COLUMN "scriptApprovedAt" TIMESTAMP(3),
  ADD COLUMN "reviewNotes" TEXT,
  ADD COLUMN "rejectedById" TEXT,
  ADD COLUMN "rejectedAt" TIMESTAMP(3),
  ADD COLUMN "jobStatus" "AiVideoJobStatus" NOT NULL DEFAULT 'idle',
  ADD COLUMN "provider" TEXT,
  ADD COLUMN "externalJobId" TEXT,
  ADD COLUMN "errorMessage" TEXT,
  ADD COLUMN "retryCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastAttemptAt" TIMESTAMP(3),
  ADD COLUMN "durationSeconds" INTEGER,
  ADD COLUMN "format" TEXT,
  ADD COLUMN "thumbnailUrl" TEXT,
  ADD COLUMN "streamingManifestUrl" TEXT,
  ADD COLUMN "storedFileId" TEXT,
  ADD COLUMN "studyMaterialId" TEXT;

-- CreateIndex
CREATE INDEX "AiVideo_schoolId_jobStatus_idx" ON "AiVideo"("schoolId", "jobStatus");
CREATE INDEX "AiVideo_storedFileId_idx" ON "AiVideo"("storedFileId");
CREATE INDEX "AiVideo_studyMaterialId_idx" ON "AiVideo"("studyMaterialId");

-- AddForeignKey
ALTER TABLE "AiVideo" ADD CONSTRAINT "AiVideo_scriptApprovedById_fkey" FOREIGN KEY ("scriptApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AiVideo" ADD CONSTRAINT "AiVideo_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AiVideo" ADD CONSTRAINT "AiVideo_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AiVideo" ADD CONSTRAINT "AiVideo_studyMaterialId_fkey" FOREIGN KEY ("studyMaterialId") REFERENCES "StudyMaterial"("id") ON DELETE SET NULL ON UPDATE CASCADE;
