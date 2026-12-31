-- Phase 4B-1: Content Assignment, Content/Video Progress, Live Class Lifecycle & Attendance, Reminders

-- CreateEnum
CREATE TYPE "ContentTargetType" AS ENUM ('section', 'student');
CREATE TYPE "ContentKind" AS ENUM ('study_material', 'ai_video');
CREATE TYPE "ContentProgressStatus" AS ENUM ('not_started', 'in_progress', 'completed');
CREATE TYPE "LiveClassStatus" AS ENUM ('scheduled', 'live', 'completed', 'cancelled');
CREATE TYPE "LiveAttendanceStatus" AS ENUM ('present', 'absent', 'late', 'excused');
CREATE TYPE "ReminderEntityType" AS ENUM ('live_class', 'assignment', 'assessment', 'calendar_event', 'custom');

-- AlterTable StudyMaterial: allow file-only uploads with null external URL
ALTER TABLE "StudyMaterial" ALTER COLUMN "url" DROP NOT NULL;

-- AlterTable LiveClass: lifecycle, provider metadata, recording URL, cancellation reason, updatedAt
ALTER TABLE "LiveClass"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "provider" TEXT,
  ADD COLUMN "externalMeetingId" TEXT,
  ADD COLUMN "recordingUrl" TEXT,
  ADD COLUMN "status" "LiveClassStatus" NOT NULL DEFAULT 'scheduled',
  ADD COLUMN "cancelledReason" TEXT,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable ContentAssignment
CREATE TABLE "ContentAssignment" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "contentKind" "ContentKind" NOT NULL,
  "studyMaterialId" TEXT,
  "aiVideoId" TEXT,
  "targetType" "ContentTargetType" NOT NULL,
  "sectionId" TEXT,
  "studentId" TEXT,
  "assignedById" TEXT NOT NULL,
  "isRequired" BOOLEAN NOT NULL DEFAULT true,
  "availableFrom" TIMESTAMP(3),
  "availableUntil" TIMESTAMP(3),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContentAssignment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ContentAssignment_content_check" CHECK (
    ("contentKind" = 'study_material' AND "studyMaterialId" IS NOT NULL AND "aiVideoId" IS NULL)
    OR ("contentKind" = 'ai_video' AND "aiVideoId" IS NOT NULL AND "studyMaterialId" IS NULL)
  ),
  CONSTRAINT "ContentAssignment_target_check" CHECK (
    ("targetType" = 'section' AND "sectionId" IS NOT NULL AND "studentId" IS NULL)
    OR ("targetType" = 'student' AND "studentId" IS NOT NULL AND "sectionId" IS NULL)
  )
);

-- CreateTable ContentProgress
CREATE TABLE "ContentProgress" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "contentKind" "ContentKind" NOT NULL,
  "studyMaterialId" TEXT,
  "aiVideoId" TEXT,
  "status" "ContentProgressStatus" NOT NULL DEFAULT 'not_started',
  "watchedSeconds" INTEGER NOT NULL DEFAULT 0,
  "durationSeconds" INTEGER,
  "lastPositionSeconds" INTEGER NOT NULL DEFAULT 0,
  "completionPercentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "completedAt" TIMESTAMP(3),
  "lastViewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContentProgress_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ContentProgress_content_check" CHECK (
    ("contentKind" = 'study_material' AND "studyMaterialId" IS NOT NULL AND "aiVideoId" IS NULL)
    OR ("contentKind" = 'ai_video' AND "aiVideoId" IS NOT NULL AND "studyMaterialId" IS NULL)
  ),
  CONSTRAINT "ContentProgress_pct_check" CHECK ("completionPercentage" >= 0 AND "completionPercentage" <= 100)
);

-- CreateTable LiveClassAttendance
CREATE TABLE "LiveClassAttendance" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "liveClassId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "status" "LiveAttendanceStatus" NOT NULL,
  "joinedAt" TIMESTAMP(3),
  "leftAt" TIMESTAMP(3),
  "durationMinutes" INTEGER,
  "markedById" TEXT,
  "remarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LiveClassAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable Reminder
CREATE TABLE "Reminder" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT,
  "userId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT,
  "remindAt" TIMESTAMP(3) NOT NULL,
  "entityType" "ReminderEntityType" NOT NULL DEFAULT 'custom',
  "entityId" TEXT,
  "isSent" BOOLEAN NOT NULL DEFAULT false,
  "sentAt" TIMESTAMP(3),
  "isDismissed" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE INDEX "LiveClass_schoolId_status_scheduledStart_idx" ON "LiveClass"("schoolId", "status", "scheduledStart");
CREATE INDEX "ContentAssignment_schoolId_sectionId_availableFrom_idx" ON "ContentAssignment"("schoolId", "sectionId", "availableFrom");
CREATE INDEX "ContentAssignment_schoolId_studentId_idx" ON "ContentAssignment"("schoolId", "studentId");
CREATE INDEX "ContentAssignment_studyMaterialId_idx" ON "ContentAssignment"("studyMaterialId");
CREATE INDEX "ContentAssignment_aiVideoId_idx" ON "ContentAssignment"("aiVideoId");
CREATE UNIQUE INDEX "ContentProgress_studentId_studyMaterialId_uniq" ON "ContentProgress"("studentId", "studyMaterialId") WHERE "studyMaterialId" IS NOT NULL;
CREATE UNIQUE INDEX "ContentProgress_studentId_aiVideoId_uniq" ON "ContentProgress"("studentId", "aiVideoId") WHERE "aiVideoId" IS NOT NULL;
CREATE INDEX "ContentProgress_schoolId_studentId_status_idx" ON "ContentProgress"("schoolId", "studentId", "status");
CREATE INDEX "ContentProgress_studyMaterialId_status_idx" ON "ContentProgress"("studyMaterialId", "status");
CREATE INDEX "ContentProgress_aiVideoId_status_idx" ON "ContentProgress"("aiVideoId", "status");
CREATE UNIQUE INDEX "LiveClassAttendance_liveClassId_studentId_key" ON "LiveClassAttendance"("liveClassId", "studentId");
CREATE INDEX "LiveClassAttendance_schoolId_studentId_idx" ON "LiveClassAttendance"("schoolId", "studentId");
CREATE INDEX "LiveClassAttendance_liveClassId_status_idx" ON "LiveClassAttendance"("liveClassId", "status");
CREATE INDEX "Reminder_userId_isDismissed_remindAt_idx" ON "Reminder"("userId", "isDismissed", "remindAt");
CREATE INDEX "Reminder_isSent_remindAt_idx" ON "Reminder"("isSent", "remindAt");
CREATE INDEX "Reminder_schoolId_remindAt_idx" ON "Reminder"("schoolId", "remindAt");

-- Foreign Keys
ALTER TABLE "ContentAssignment" ADD CONSTRAINT "ContentAssignment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentAssignment" ADD CONSTRAINT "ContentAssignment_studyMaterialId_fkey" FOREIGN KEY ("studyMaterialId") REFERENCES "StudyMaterial"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentAssignment" ADD CONSTRAINT "ContentAssignment_aiVideoId_fkey" FOREIGN KEY ("aiVideoId") REFERENCES "AiVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentAssignment" ADD CONSTRAINT "ContentAssignment_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentAssignment" ADD CONSTRAINT "ContentAssignment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentAssignment" ADD CONSTRAINT "ContentAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ContentProgress" ADD CONSTRAINT "ContentProgress_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentProgress" ADD CONSTRAINT "ContentProgress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentProgress" ADD CONSTRAINT "ContentProgress_studyMaterialId_fkey" FOREIGN KEY ("studyMaterialId") REFERENCES "StudyMaterial"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentProgress" ADD CONSTRAINT "ContentProgress_aiVideoId_fkey" FOREIGN KEY ("aiVideoId") REFERENCES "AiVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LiveClassAttendance" ADD CONSTRAINT "LiveClassAttendance_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveClassAttendance" ADD CONSTRAINT "LiveClassAttendance_liveClassId_fkey" FOREIGN KEY ("liveClassId") REFERENCES "LiveClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveClassAttendance" ADD CONSTRAINT "LiveClassAttendance_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveClassAttendance" ADD CONSTRAINT "LiveClassAttendance_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
