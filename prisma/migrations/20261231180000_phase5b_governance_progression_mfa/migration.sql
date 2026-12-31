-- Phase 5B: Governance, Consent, Privacy, Enrolment, Progression Policy,
--           Evaluations, Score History, Regrade Requests, Faculty Overrides & Opt-in TOTP MFA

-- CreateEnum
CREATE TYPE "GuardianLinkStatus" AS ENUM ('pending', 'approved', 'revoked');
CREATE TYPE "ConsentMethod" AS ENUM ('signed_paper', 'in_person', 'verified_email', 'phone_recorded');
CREATE TYPE "DataRequestType" AS ENUM ('export', 'correction', 'deletion');
CREATE TYPE "DataRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'completed');
CREATE TYPE "EnrollmentStatus" AS ENUM ('active', 'withdrawn', 'transferred');
CREATE TYPE "EnrollmentApprovalStatus" AS ENUM ('approved', 'pending_approval', 'rejected');
CREATE TYPE "SubjectSelectionStatus" AS ENUM ('active', 'dropped');
CREATE TYPE "PolicyOperator" AS ENUM ('GT', 'GTE');
CREATE TYPE "PolicyAttemptMode" AS ENUM ('latest', 'highest');
CREATE TYPE "RegradeRequestStatus" AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE "OverrideStatus" AS ENUM ('pending_approval', 'approved', 'rejected');

-- AlterTable User (opt-in TOTP MFA fields)
ALTER TABLE "User"
  ADD COLUMN "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "mfaSecretEncrypted" TEXT,
  ADD COLUMN "mfaEnrolledAt" TIMESTAMP(3),
  ADD COLUMN "mfaRecoveryCodesHash" JSONB,
  ADD COLUMN "lastTotpStep" INTEGER;

-- AlterTable StudentProfile (enrolment lifecycle)
ALTER TABLE "StudentProfile"
  ADD COLUMN "enrollmentStatus" "EnrollmentStatus" NOT NULL DEFAULT 'active',
  ADD COLUMN "approvalStatus" "EnrollmentApprovalStatus" NOT NULL DEFAULT 'approved',
  ADD COLUMN "profileCompletedAt" TIMESTAMP(3);

-- AlterTable ParentStudent (guardian approval lifecycle, defaults to approved for backward compatibility)
ALTER TABLE "ParentStudent"
  ADD COLUMN "status" "GuardianLinkStatus" NOT NULL DEFAULT 'approved',
  ADD COLUMN "approvedById" TEXT,
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "revokedAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable AssessmentAttempt (idempotency + integrity flags)
ALTER TABLE "AssessmentAttempt"
  ADD COLUMN "submitIdempotencyKey" TEXT,
  ADD COLUMN "tabSwitchCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "reviewFlagsJson" JSONB;

-- CreateTable ConsentRecord
CREATE TABLE "ConsentRecord" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "guardianLinkId" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "policyVersion" TEXT NOT NULL,
  "granted" BOOLEAN NOT NULL,
  "grantedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "method" "ConsentMethod",
  "evidenceRef" TEXT,
  "capturedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable DataRequest
CREATE TABLE "DataRequest" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT,
  "requesterId" TEXT NOT NULL,
  "targetUserId" TEXT NOT NULL,
  "type" "DataRequestType" NOT NULL,
  "status" "DataRequestStatus" NOT NULL DEFAULT 'pending',
  "reason" TEXT NOT NULL,
  "correctionPayloadJson" JSONB,
  "reviewNote" TEXT,
  "approvedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DataRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable StudentSubjectSelection
CREATE TABLE "StudentSubjectSelection" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "status" "SubjectSelectionStatus" NOT NULL DEFAULT 'active',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentSubjectSelection_pkey" PRIMARY KEY ("id")
);

-- CreateTable ProgressionPolicy
CREATE TABLE "ProgressionPolicy" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "thresholdPercent" DOUBLE PRECISION NOT NULL DEFAULT 70,
  "operator" "PolicyOperator" NOT NULL DEFAULT 'GT',
  "attemptPolicy" "PolicyAttemptMode" NOT NULL DEFAULT 'latest',
  "keepUnlockOnLowerRetake" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProgressionPolicy_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProgressionPolicy_threshold_check" CHECK ("thresholdPercent" >= 0 AND "thresholdPercent" <= 100)
);

-- CreateTable Evaluation
CREATE TABLE "Evaluation" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "assessmentId" TEXT NOT NULL,
  "attemptId" TEXT NOT NULL,
  "targetChapterId" TEXT,
  "policyId" TEXT,
  "policyVersionNumber" INTEGER NOT NULL DEFAULT 0,
  "thresholdPercent" DOUBLE PRECISION NOT NULL DEFAULT 70,
  "operator" "PolicyOperator" NOT NULL DEFAULT 'GT',
  "earnedMarks" DOUBLE PRECISION NOT NULL,
  "maxMarks" DOUBLE PRECISION NOT NULL,
  "percentage" DOUBLE PRECISION NOT NULL,
  "passed" BOOLEAN NOT NULL,
  "resultCode" TEXT NOT NULL,
  "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable Score
CREATE TABLE "Score" (
  "id" TEXT NOT NULL,
  "attemptId" TEXT NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "earnedMarks" DOUBLE PRECISION NOT NULL,
  "maxMarks" DOUBLE PRECISION NOT NULL,
  "hasUngradedSubjective" BOOLEAN NOT NULL DEFAULT false,
  "isFinal" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Score_pkey" PRIMARY KEY ("id")
);

-- CreateTable RegradeRequest
CREATE TABLE "RegradeRequest" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "attemptId" TEXT NOT NULL,
  "requestedById" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "RegradeRequestStatus" NOT NULL DEFAULT 'pending',
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "resolutionNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RegradeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable FacultyOverride
CREATE TABLE "FacultyOverride" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "chapterId" TEXT NOT NULL,
  "assessmentId" TEXT,
  "attemptId" TEXT,
  "requestedById" TEXT NOT NULL,
  "reasonCode" TEXT NOT NULL,
  "writtenEvidence" TEXT NOT NULL,
  "status" "OverrideStatus" NOT NULL DEFAULT 'pending_approval',
  "decidedById" TEXT,
  "decidedAt" TIMESTAMP(3),
  "decisionNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FacultyOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable MfaChallenge
CREATE TABLE "MfaChallenge" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "purpose" TEXT NOT NULL DEFAULT 'login',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MfaChallenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MfaChallenge_attempts_check" CHECK ("attempts" >= 0 AND "attempts" <= "maxAttempts")
);

-- Indexes & Unique Constraints
CREATE INDEX "ParentStudent_status_idx" ON "ParentStudent"("status");
CREATE UNIQUE INDEX "AssessmentAttempt_submitIdempotencyKey_key" ON "AssessmentAttempt"("submitIdempotencyKey");
CREATE INDEX "ConsentRecord_schoolId_guardianLinkId_purpose_idx" ON "ConsentRecord"("schoolId", "guardianLinkId", "purpose");
CREATE INDEX "DataRequest_schoolId_status_createdAt_idx" ON "DataRequest"("schoolId", "status", "createdAt");
CREATE INDEX "DataRequest_targetUserId_status_idx" ON "DataRequest"("targetUserId", "status");
CREATE UNIQUE INDEX "StudentSubjectSelection_studentId_academicYearId_subjectId_key" ON "StudentSubjectSelection"("studentId", "academicYearId", "subjectId");
CREATE INDEX "StudentSubjectSelection_schoolId_academicYearId_subjectId_idx" ON "StudentSubjectSelection"("schoolId", "academicYearId", "subjectId");
CREATE UNIQUE INDEX "ProgressionPolicy_schoolId_versionNumber_key" ON "ProgressionPolicy"("schoolId", "versionNumber");
CREATE UNIQUE INDEX "ProgressionPolicy_schoolId_active_uniq" ON "ProgressionPolicy"("schoolId") WHERE "isActive" = true;
CREATE INDEX "ProgressionPolicy_schoolId_isActive_idx" ON "ProgressionPolicy"("schoolId", "isActive");
CREATE INDEX "Evaluation_schoolId_studentId_evaluatedAt_idx" ON "Evaluation"("schoolId", "studentId", "evaluatedAt");
CREATE INDEX "Evaluation_attemptId_idx" ON "Evaluation"("attemptId");
CREATE UNIQUE INDEX "Score_attemptId_versionNumber_key" ON "Score"("attemptId", "versionNumber");
CREATE INDEX "Score_attemptId_isFinal_idx" ON "Score"("attemptId", "isFinal");
CREATE INDEX "RegradeRequest_schoolId_status_createdAt_idx" ON "RegradeRequest"("schoolId", "status", "createdAt");
CREATE INDEX "RegradeRequest_attemptId_idx" ON "RegradeRequest"("attemptId");
CREATE INDEX "FacultyOverride_schoolId_status_createdAt_idx" ON "FacultyOverride"("schoolId", "status", "createdAt");
CREATE INDEX "FacultyOverride_studentId_chapterId_idx" ON "FacultyOverride"("studentId", "chapterId");
CREATE UNIQUE INDEX "MfaChallenge_tokenHash_key" ON "MfaChallenge"("tokenHash");
CREATE INDEX "MfaChallenge_userId_expiresAt_idx" ON "MfaChallenge"("userId", "expiresAt");

-- Foreign Keys
ALTER TABLE "ParentStudent" ADD CONSTRAINT "ParentStudent_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_guardianLinkId_fkey" FOREIGN KEY ("guardianLinkId") REFERENCES "ParentStudent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_capturedById_fkey" FOREIGN KEY ("capturedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "StudentSubjectSelection" ADD CONSTRAINT "StudentSubjectSelection_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentSubjectSelection" ADD CONSTRAINT "StudentSubjectSelection_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentSubjectSelection" ADD CONSTRAINT "StudentSubjectSelection_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentSubjectSelection" ADD CONSTRAINT "StudentSubjectSelection_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProgressionPolicy" ADD CONSTRAINT "ProgressionPolicy_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProgressionPolicy" ADD CONSTRAINT "ProgressionPolicy_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "AssessmentAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_targetChapterId_fkey" FOREIGN KEY ("targetChapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "ProgressionPolicy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Score" ADD CONSTRAINT "Score_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "AssessmentAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Score" ADD CONSTRAINT "Score_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "RegradeRequest" ADD CONSTRAINT "RegradeRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RegradeRequest" ADD CONSTRAINT "RegradeRequest_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "AssessmentAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RegradeRequest" ADD CONSTRAINT "RegradeRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RegradeRequest" ADD CONSTRAINT "RegradeRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "AssessmentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyOverride" ADD CONSTRAINT "FacultyOverride_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MfaChallenge" ADD CONSTRAINT "MfaChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
