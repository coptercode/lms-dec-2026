-- Purely additive migration for Hierarchical Faculty & Student Invitation System (Phase 1).
-- Intentionally preserves existing AuthTokenPurpose.EMAIL_CHANGE and AuthToken.pendingEmail.

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('DRAFT', 'PENDING', 'SENT', 'ACCEPTED', 'EXPIRED', 'REVOKED', 'REJECTED');

-- CreateEnum
CREATE TYPE "EmploymentStatus" AS ENUM ('FULL_TIME', 'PART_TIME', 'VISITING', 'CONTRACT', 'PROBATION', 'ON_LEAVE');

-- CreateEnum
CREATE TYPE "EnrolmentApprovalStatus" AS ENUM ('APPROVED', 'PENDING_APPROVAL', 'REJECTED');

-- AlterTable
ALTER TABLE "Enrolment"
ADD COLUMN "approvalStatus" "EnrolmentApprovalStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN "approvedAt" TIMESTAMP(3),
ADD COLUMN "approvedById" UUID,
ADD COLUMN "courseId" UUID,
ADD COLUMN "invitedByFacultyId" UUID;

-- AlterTable
ALTER TABLE "TeacherAllocation"
ADD COLUMN "assignedById" UUID,
ADD COLUMN "campusId" UUID,
ADD COLUMN "courseId" UUID,
ADD COLUMN "departmentId" UUID,
ADD COLUMN "endedReason" TEXT,
ADD COLUMN "responsibility" TEXT;

-- CreateTable
CREATE TABLE "Department" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Course" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "departmentId" UUID,
    "boardId" UUID,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacultyProfile" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "campusId" UUID,
    "departmentId" UUID,
    "employeeId" TEXT,
    "designation" TEXT,
    "qualification" TEXT,
    "specialization" TEXT,
    "experienceYears" INTEGER,
    "employmentStatus" "EmploymentStatus" NOT NULL DEFAULT 'FULL_TIME',
    "preferredCourseIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "termsAcceptedAt" TIMESTAMP(3),
    "profileCompletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FacultyProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacultyExpertise" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "facultyProfileId" UUID NOT NULL,
    "subjectId" UUID,
    "courseId" UUID,
    "proficiencyLevel" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacultyExpertise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentProfile" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "registrationId" TEXT,
    "invitedByFacultyId" UUID,
    "profileCompletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "inviterId" UUID NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "recipientPhone" TEXT,
    "roleCode" "RoleCode" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "academicYearId" UUID,
    "departmentId" UUID,
    "courseId" UUID,
    "boardId" UUID,
    "classId" UUID,
    "sectionId" UUID,
    "streamId" UUID,
    "campusId" UUID,
    "subjectIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "metadataJson" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "acceptedByUserId" UUID,
    "revokeReason" TEXT,
    "rejectReason" TEXT,
    "resendCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvitationEvent" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "actorId" UUID,
    "eventType" TEXT NOT NULL,
    "fromStatus" "InvitationStatus",
    "toStatus" "InvitationStatus",
    "note" TEXT,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvitationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Department_schoolId_isActive_idx" ON "Department"("schoolId", "isActive");
CREATE UNIQUE INDEX "Department_schoolId_code_key" ON "Department"("schoolId", "code");

CREATE INDEX "Course_schoolId_departmentId_isActive_idx" ON "Course"("schoolId", "departmentId", "isActive");
CREATE INDEX "Course_schoolId_boardId_idx" ON "Course"("schoolId", "boardId");
CREATE UNIQUE INDEX "Course_schoolId_code_key" ON "Course"("schoolId", "code");

CREATE UNIQUE INDEX "FacultyProfile_userId_key" ON "FacultyProfile"("userId");
CREATE INDEX "FacultyProfile_schoolId_departmentId_idx" ON "FacultyProfile"("schoolId", "departmentId");
CREATE INDEX "FacultyProfile_schoolId_campusId_idx" ON "FacultyProfile"("schoolId", "campusId");
CREATE UNIQUE INDEX "FacultyProfile_schoolId_employeeId_key" ON "FacultyProfile"("schoolId", "employeeId");

CREATE INDEX "FacultyExpertise_schoolId_facultyProfileId_idx" ON "FacultyExpertise"("schoolId", "facultyProfileId");
CREATE INDEX "FacultyExpertise_schoolId_subjectId_idx" ON "FacultyExpertise"("schoolId", "subjectId");
CREATE INDEX "FacultyExpertise_schoolId_courseId_idx" ON "FacultyExpertise"("schoolId", "courseId");

CREATE UNIQUE INDEX "StudentProfile_userId_key" ON "StudentProfile"("userId");
CREATE INDEX "StudentProfile_schoolId_invitedByFacultyId_idx" ON "StudentProfile"("schoolId", "invitedByFacultyId");
CREATE UNIQUE INDEX "StudentProfile_schoolId_registrationId_key" ON "StudentProfile"("schoolId", "registrationId");

CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");
CREATE INDEX "Invitation_schoolId_status_idx" ON "Invitation"("schoolId", "status");
CREATE INDEX "Invitation_schoolId_recipientEmail_roleCode_idx" ON "Invitation"("schoolId", "recipientEmail", "roleCode");
CREATE INDEX "Invitation_schoolId_inviterId_idx" ON "Invitation"("schoolId", "inviterId");
CREATE INDEX "Invitation_expiresAt_status_idx" ON "Invitation"("expiresAt", "status");

-- Partial unique index: prevent duplicate active (PENDING/SENT) invitations for the same recipient + role + academic allocation
CREATE UNIQUE INDEX "Invitation_active_unique_idx"
ON "Invitation" (
  "schoolId",
  LOWER("recipientEmail"),
  "roleCode",
  COALESCE("sectionId", '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE("courseId", '00000000-0000-0000-0000-000000000000'::uuid)
)
WHERE "status" IN ('PENDING', 'SENT');

CREATE INDEX "InvitationEvent_schoolId_invitationId_createdAt_idx" ON "InvitationEvent"("schoolId", "invitationId", "createdAt");
CREATE INDEX "Enrolment_schoolId_courseId_status_idx" ON "Enrolment"("schoolId", "courseId", "status");
CREATE INDEX "TeacherAllocation_schoolId_courseId_status_idx" ON "TeacherAllocation"("schoolId", "courseId", "status");
CREATE INDEX "TeacherAllocation_schoolId_departmentId_status_idx" ON "TeacherAllocation"("schoolId", "departmentId", "status");

-- AddForeignKey
ALTER TABLE "Enrolment" ADD CONSTRAINT "Enrolment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Enrolment" ADD CONSTRAINT "Enrolment_invitedByFacultyId_fkey" FOREIGN KEY ("invitedByFacultyId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Enrolment" ADD CONSTRAINT "Enrolment_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Department" ADD CONSTRAINT "Department_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Course" ADD CONSTRAINT "Course_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Course" ADD CONSTRAINT "Course_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "FacultyProfile" ADD CONSTRAINT "FacultyProfile_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyProfile" ADD CONSTRAINT "FacultyProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyProfile" ADD CONSTRAINT "FacultyProfile_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FacultyProfile" ADD CONSTRAINT "FacultyProfile_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "FacultyExpertise" ADD CONSTRAINT "FacultyExpertise_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyExpertise" ADD CONSTRAINT "FacultyExpertise_facultyProfileId_fkey" FOREIGN KEY ("facultyProfileId") REFERENCES "FacultyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyExpertise" ADD CONSTRAINT "FacultyExpertise_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_invitedByFacultyId_fkey" FOREIGN KEY ("invitedByFacultyId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_acceptedByUserId_fkey" FOREIGN KEY ("acceptedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "InvitationEvent" ADD CONSTRAINT "InvitationEvent_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvitationEvent" ADD CONSTRAINT "InvitationEvent_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvitationEvent" ADD CONSTRAINT "InvitationEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
