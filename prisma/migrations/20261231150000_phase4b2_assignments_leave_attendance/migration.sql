-- Phase 4B-2: Assignments/Projects, Milestones, Submission Revisions, Leave Requests, Attendance Corrections

-- CreateEnum
CREATE TYPE "AssignmentType" AS ENUM ('homework', 'mini_assignment', 'project');
CREATE TYPE "AssignmentStatus" AS ENUM ('draft', 'published', 'closed');
CREATE TYPE "SubmissionStatus" AS ENUM ('submitted', 'late', 'graded', 'returned');
CREATE TYPE "LeaveStatus" AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

-- AlterTable Assignment
ALTER TABLE "Assignment"
  ADD COLUMN "chapterId" TEXT,
  ADD COLUMN "topicId" TEXT,
  ADD COLUMN "storedFileId" TEXT,
  ADD COLUMN "assignmentType" "AssignmentType" NOT NULL DEFAULT 'homework',
  ADD COLUMN "status" "AssignmentStatus" NOT NULL DEFAULT 'published',
  ADD COLUMN "allowLate" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "maxResubmissions" INTEGER,
  ADD COLUMN "rubric" JSONB;

-- AlterTable AssignmentSubmission
ALTER TABLE "AssignmentSubmission"
  ADD COLUMN "storedFileId" TEXT,
  ADD COLUMN "status" "SubmissionStatus" NOT NULL DEFAULT 'submitted',
  ADD COLUMN "isLate" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "attemptNumber" INTEGER NOT NULL DEFAULT 1;

-- AlterTable StudentAttendance
ALTER TABLE "StudentAttendance"
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable AssessmentAttempt
ALTER TABLE "AssessmentAttempt"
  ADD COLUMN "teacherFeedback" TEXT;

-- CreateTable ProjectMilestone
CREATE TABLE "ProjectMilestone" (
  "id" TEXT NOT NULL,
  "assignmentId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "orderIndex" INTEGER NOT NULL,
  "dueDate" TIMESTAMP(3) NOT NULL,
  "maxMarks" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProjectMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable SubmissionRevision
CREATE TABLE "SubmissionRevision" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "submissionText" TEXT,
  "submissionUrl" TEXT,
  "storedFileId" TEXT,
  "isLate" BOOLEAN NOT NULL DEFAULT false,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SubmissionRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable LeaveRequest
CREATE TABLE "LeaveRequest" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "requestedById" TEXT NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "LeaveStatus" NOT NULL DEFAULT 'pending',
  "reviewedById" TEXT,
  "reviewNotes" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LeaveRequest_date_check" CHECK ("endDate" >= "startDate")
);

-- CreateTable AttendanceCorrectionLog
CREATE TABLE "AttendanceCorrectionLog" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "attendanceId" TEXT NOT NULL,
  "previousStatus" "StudentAttendanceStatus" NOT NULL,
  "newStatus" "StudentAttendanceStatus" NOT NULL,
  "reason" TEXT NOT NULL,
  "correctedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AttendanceCorrectionLog_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE INDEX "Assignment_schoolId_assignmentType_status_idx" ON "Assignment"("schoolId", "assignmentType", "status");
CREATE UNIQUE INDEX "ProjectMilestone_assignmentId_orderIndex_key" ON "ProjectMilestone"("assignmentId", "orderIndex");
CREATE INDEX "ProjectMilestone_assignmentId_dueDate_idx" ON "ProjectMilestone"("assignmentId", "dueDate");
CREATE UNIQUE INDEX "SubmissionRevision_submissionId_revisionNumber_key" ON "SubmissionRevision"("submissionId", "revisionNumber");
CREATE INDEX "SubmissionRevision_submissionId_submittedAt_idx" ON "SubmissionRevision"("submissionId", "submittedAt");
CREATE INDEX "LeaveRequest_schoolId_status_startDate_idx" ON "LeaveRequest"("schoolId", "status", "startDate");
CREATE INDEX "LeaveRequest_studentId_startDate_idx" ON "LeaveRequest"("studentId", "startDate");
CREATE INDEX "AttendanceCorrectionLog_schoolId_attendanceId_createdAt_idx" ON "AttendanceCorrectionLog"("schoolId", "attendanceId", "createdAt");
CREATE INDEX "AttendanceCorrectionLog_correctedById_createdAt_idx" ON "AttendanceCorrectionLog"("correctedById", "createdAt");

-- Foreign Keys
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AssignmentSubmission" ADD CONSTRAINT "AssignmentSubmission_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ProjectMilestone" ADD CONSTRAINT "ProjectMilestone_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SubmissionRevision" ADD CONSTRAINT "SubmissionRevision_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "AssignmentSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubmissionRevision" ADD CONSTRAINT "SubmissionRevision_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AttendanceCorrectionLog" ADD CONSTRAINT "AttendanceCorrectionLog_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttendanceCorrectionLog" ADD CONSTRAINT "AttendanceCorrectionLog_attendanceId_fkey" FOREIGN KEY ("attendanceId") REFERENCES "StudentAttendance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttendanceCorrectionLog" ADD CONSTRAINT "AttendanceCorrectionLog_correctedById_fkey" FOREIGN KEY ("correctedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
