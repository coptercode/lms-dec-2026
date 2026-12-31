-- Phase 4B-3: Calendar Scoping, Holiday Uniqueness, Invitation FKs, AI Cost Observability & StudentEnrollmentHistory

-- AlterTable CalendarEvent
ALTER TABLE "CalendarEvent"
  ADD COLUMN "sectionId" TEXT,
  ADD COLUMN "subjectId" TEXT,
  ADD COLUMN "targetRole" "Role",
  ADD COLUMN "createdById" TEXT;

-- AlterTable AiUsageLog
ALTER TABLE "AiUsageLog"
  ADD COLUMN "provider" TEXT,
  ADD COLUMN "model" TEXT,
  ADD COLUMN "promptTokens" INTEGER,
  ADD COLUMN "completionTokens" INTEGER,
  ADD COLUMN "estimatedCostUsd" DOUBLE PRECISION,
  ADD COLUMN "referenceId" TEXT;

-- CreateTable StudentEnrollmentHistory
CREATE TABLE "StudentEnrollmentHistory" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "sectionId" TEXT NOT NULL,
  "rollNumber" TEXT,
  "promotedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notes" TEXT,
  CONSTRAINT "StudentEnrollmentHistory_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX "Holiday_academicYearId_date_key" ON "Holiday"("academicYearId", "date");
CREATE INDEX "CalendarEvent_schoolId_sectionId_startDate_idx" ON "CalendarEvent"("schoolId", "sectionId", "startDate");
CREATE UNIQUE INDEX "StudentEnrollmentHistory_studentId_academicYearId_key" ON "StudentEnrollmentHistory"("studentId", "academicYearId");
CREATE INDEX "StudentEnrollmentHistory_schoolId_academicYearId_sectionId_idx" ON "StudentEnrollmentHistory"("schoolId", "academicYearId", "sectionId");

-- Foreign Keys
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "UserInvitation" ADD CONSTRAINT "UserInvitation_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "UserInvitation" ADD CONSTRAINT "UserInvitation_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "StudentEnrollmentHistory" ADD CONSTRAINT "StudentEnrollmentHistory_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentEnrollmentHistory" ADD CONSTRAINT "StudentEnrollmentHistory_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentEnrollmentHistory" ADD CONSTRAINT "StudentEnrollmentHistory_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentEnrollmentHistory" ADD CONSTRAINT "StudentEnrollmentHistory_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;
