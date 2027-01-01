-- Phase 2: Additive schema completeness
-- - Extend FilePurpose enum for videos, thumbnails, and assignment attachments
-- - Add VideoProcessingStatus enum and video metadata columns on StudyMaterial
-- - Add AssignmentTargetType enum and AssignmentTarget table for individual/group assignment targeting
-- - Add resubmission request metadata columns on AssignmentSubmission
-- - Add School.aiDailyMessageLimit for Admin-configurable per-student daily AI limits
-- - Add AiTutorMessage.mode to preserve tutoring mode in conversation history
-- Strictly additive: no DROP, TRUNCATE, DELETE, or destructive ALTER statements.

-- CreateEnum
CREATE TYPE "VideoProcessingStatus" AS ENUM ('not_applicable', 'uploading', 'processing', 'ready', 'failed');
CREATE TYPE "AssignmentTargetType" AS ENUM ('section', 'student');

-- AlterEnum (additive only)
ALTER TYPE "FilePurpose" ADD VALUE IF NOT EXISTS 'video';
ALTER TYPE "FilePurpose" ADD VALUE IF NOT EXISTS 'thumbnail';
ALTER TYPE "FilePurpose" ADD VALUE IF NOT EXISTS 'assignment_attachment';

-- AlterTable School
ALTER TABLE "School"
  ADD COLUMN "aiDailyMessageLimit" INTEGER,
  ADD CONSTRAINT "School_aiDailyMessageLimit_check" CHECK ("aiDailyMessageLimit" IS NULL OR "aiDailyMessageLimit" > 0);

-- AlterTable StudyMaterial
ALTER TABLE "StudyMaterial"
  ADD COLUMN "durationSeconds" INTEGER,
  ADD COLUMN "format" TEXT,
  ADD COLUMN "thumbnailUrl" TEXT,
  ADD COLUMN "thumbnailFileId" TEXT,
  ADD COLUMN "processingStatus" "VideoProcessingStatus" NOT NULL DEFAULT 'not_applicable',
  ADD COLUMN "processingError" TEXT,
  ADD COLUMN "uploadProgressPercent" INTEGER,
  ADD CONSTRAINT "StudyMaterial_durationSeconds_check" CHECK ("durationSeconds" IS NULL OR "durationSeconds" >= 0),
  ADD CONSTRAINT "StudyMaterial_uploadProgressPercent_check" CHECK ("uploadProgressPercent" IS NULL OR ("uploadProgressPercent" >= 0 AND "uploadProgressPercent" <= 100));

-- AlterTable AiTutorMessage
ALTER TABLE "AiTutorMessage"
  ADD COLUMN "mode" TEXT;

-- AlterTable AssignmentSubmission
ALTER TABLE "AssignmentSubmission"
  ADD COLUMN "resubmissionRequestedAt" TIMESTAMP(3),
  ADD COLUMN "resubmissionDueDate" TIMESTAMP(3);

-- CreateTable AssignmentTarget
CREATE TABLE "AssignmentTarget" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "assignmentId" TEXT NOT NULL,
  "targetType" "AssignmentTargetType" NOT NULL,
  "sectionId" TEXT,
  "studentId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AssignmentTarget_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssignmentTarget_target_check" CHECK (
    ("targetType" = 'section' AND "sectionId" IS NOT NULL AND "studentId" IS NULL)
    OR ("targetType" = 'student' AND "studentId" IS NOT NULL AND "sectionId" IS NULL)
  )
);

-- CreateIndex
CREATE INDEX "StudyMaterial_schoolId_processingStatus_idx" ON "StudyMaterial"("schoolId", "processingStatus");
CREATE INDEX "StudyMaterial_thumbnailFileId_idx" ON "StudyMaterial"("thumbnailFileId");
CREATE INDEX "AssignmentTarget_schoolId_assignmentId_idx" ON "AssignmentTarget"("schoolId", "assignmentId");
CREATE INDEX "AssignmentTarget_sectionId_idx" ON "AssignmentTarget"("sectionId");
CREATE INDEX "AssignmentTarget_studentId_idx" ON "AssignmentTarget"("studentId");
CREATE UNIQUE INDEX "AssignmentTarget_assignmentId_sectionId_uniq" ON "AssignmentTarget"("assignmentId", "sectionId") WHERE "sectionId" IS NOT NULL;
CREATE UNIQUE INDEX "AssignmentTarget_assignmentId_studentId_uniq" ON "AssignmentTarget"("assignmentId", "studentId") WHERE "studentId" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "StudyMaterial"
  ADD CONSTRAINT "StudyMaterial_thumbnailFileId_fkey"
  FOREIGN KEY ("thumbnailFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AssignmentTarget"
  ADD CONSTRAINT "AssignmentTarget_schoolId_fkey"
  FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AssignmentTarget"
  ADD CONSTRAINT "AssignmentTarget_assignmentId_fkey"
  FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AssignmentTarget"
  ADD CONSTRAINT "AssignmentTarget_sectionId_fkey"
  FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AssignmentTarget"
  ADD CONSTRAINT "AssignmentTarget_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
