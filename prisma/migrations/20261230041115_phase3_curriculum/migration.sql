-- CreateEnum
CREATE TYPE "ConsentMethod" AS ENUM ('SIGNED_PAPER', 'IN_PERSON', 'VERIFIED_EMAIL', 'PHONE_RECORDED');

-- CreateEnum
CREATE TYPE "Medium" AS ENUM ('ENGLISH', 'TAMIL', 'HINDI', 'OTHER');

-- CreateEnum
CREATE TYPE "SubjectType" AS ENUM ('COMPULSORY', 'ELECTIVE', 'OPTIONAL', 'LANGUAGE', 'PRACTICAL');

-- CreateEnum
CREATE TYPE "SyllabusStatus" AS ENUM ('DRAFT', 'APPROVED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PaperComponentType" AS ENUM ('THEORY', 'PRACTICAL', 'PROJECT', 'INTERNAL');

-- CreateEnum
CREATE TYPE "CurriculumImportStatus" AS ENUM ('PREVIEWED', 'APPROVED', 'APPLIED', 'REJECTED', 'ROLLED_BACK');

-- CreateEnum
CREATE TYPE "EnrolmentStatus" AS ENUM ('ACTIVE', 'WITHDRAWN', 'TRANSFERRED');

-- CreateEnum
CREATE TYPE "SelectionStatus" AS ENUM ('ACTIVE', 'DROPPED');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('ACTIVE', 'ENDED');

-- AlterTable
ALTER TABLE "ConsentRecord" ADD COLUMN     "evidenceRef" TEXT,
ADD COLUMN     "method" "ConsentMethod";

-- CreateTable
CREATE TABLE "ReviewerBoardAssignment" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "assignedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewerBoardAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Stream" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Stream_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subject" (
    "id" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subjectType" "SubjectType" NOT NULL DEFAULT 'COMPULSORY',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyllabusVersion" (
    "id" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "streamId" UUID,
    "subjectId" UUID NOT NULL,
    "medium" "Medium" NOT NULL DEFAULT 'ENGLISH',
    "academicYearLabel" TEXT NOT NULL,
    "paperCode" TEXT,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "status" "SyllabusStatus" NOT NULL DEFAULT 'DRAFT',
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "editedAfterImport" BOOLEAN NOT NULL DEFAULT false,
    "previousVersionId" UUID,
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "publishedById" UUID,
    "publishedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SyllabusVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperComponent" (
    "id" UUID NOT NULL,
    "syllabusVersionId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "componentType" "PaperComponentType" NOT NULL DEFAULT 'THEORY',
    "sequenceOrder" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaperComponent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Unit" (
    "id" UUID NOT NULL,
    "syllabusVersionId" UUID NOT NULL,
    "paperComponentId" UUID,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sequenceOrder" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Chapter" (
    "id" UUID NOT NULL,
    "syllabusVersionId" UUID NOT NULL,
    "unitId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sequenceOrder" INTEGER NOT NULL,
    "estimatedHours" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Chapter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Topic" (
    "id" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "syllabusVersionId" UUID NOT NULL,
    "chapterId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sequenceOrder" INTEGER NOT NULL,
    "objectives" TEXT,
    "prerequisites" TEXT,
    "difficulty" TEXT,
    "estimatedMinutes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Topic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningOutcome" (
    "id" UUID NOT NULL,
    "syllabusVersionId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "bloomLevel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningOutcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CurriculumImport" (
    "id" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "streamId" UUID,
    "subjectId" UUID NOT NULL,
    "medium" "Medium" NOT NULL DEFAULT 'ENGLISH',
    "academicYearLabel" TEXT NOT NULL,
    "paperCode" TEXT,
    "title" TEXT NOT NULL,
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "status" "CurriculumImportStatus" NOT NULL DEFAULT 'PREVIEWED',
    "payloadJson" JSONB NOT NULL,
    "validationReportJson" JSONB NOT NULL,
    "appliedSyllabusVersionId" UUID,
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "rolledBackById" UUID,
    "rolledBackAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CurriculumImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Section" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "campusId" UUID,
    "academicYearId" UUID NOT NULL,
    "boardId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "streamId" UUID,
    "medium" "Medium" NOT NULL DEFAULT 'ENGLISH',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Section_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enrolment" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "academicYearId" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "status" "EnrolmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Enrolment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentSubjectSelection" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "enrolmentId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "status" "SelectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentSubjectSelection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherAllocation" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "academicYearId" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "status" "AllocationStatus" NOT NULL DEFAULT 'ACTIVE',
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeacherAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReviewerBoardAssignment_userId_idx" ON "ReviewerBoardAssignment"("userId");

-- CreateIndex
CREATE INDEX "ReviewerBoardAssignment_boardId_idx" ON "ReviewerBoardAssignment"("boardId");

-- CreateIndex
CREATE UNIQUE INDEX "ReviewerBoardAssignment_userId_boardId_key" ON "ReviewerBoardAssignment"("userId", "boardId");

-- CreateIndex
CREATE UNIQUE INDEX "Stream_code_key" ON "Stream"("code");

-- CreateIndex
CREATE INDEX "Subject_boardId_isActive_idx" ON "Subject"("boardId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_boardId_code_key" ON "Subject"("boardId", "code");

-- CreateIndex
CREATE INDEX "SyllabusVersion_boardId_classId_subjectId_medium_academicYe_idx" ON "SyllabusVersion"("boardId", "classId", "subjectId", "medium", "academicYearLabel");

-- CreateIndex
CREATE INDEX "SyllabusVersion_status_idx" ON "SyllabusVersion"("status");

-- CreateIndex
CREATE INDEX "SyllabusVersion_previousVersionId_idx" ON "SyllabusVersion"("previousVersionId");

-- CreateIndex
CREATE INDEX "PaperComponent_syllabusVersionId_sequenceOrder_idx" ON "PaperComponent"("syllabusVersionId", "sequenceOrder");

-- CreateIndex
CREATE UNIQUE INDEX "PaperComponent_syllabusVersionId_code_key" ON "PaperComponent"("syllabusVersionId", "code");

-- CreateIndex
CREATE INDEX "Unit_syllabusVersionId_sequenceOrder_idx" ON "Unit"("syllabusVersionId", "sequenceOrder");

-- CreateIndex
CREATE INDEX "Unit_paperComponentId_idx" ON "Unit"("paperComponentId");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_syllabusVersionId_code_key" ON "Unit"("syllabusVersionId", "code");

-- CreateIndex
CREATE INDEX "Chapter_syllabusVersionId_unitId_sequenceOrder_idx" ON "Chapter"("syllabusVersionId", "unitId", "sequenceOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Chapter_syllabusVersionId_code_key" ON "Chapter"("syllabusVersionId", "code");

-- CreateIndex
CREATE INDEX "Topic_topicKey_idx" ON "Topic"("topicKey");

-- CreateIndex
CREATE INDEX "Topic_syllabusVersionId_chapterId_sequenceOrder_idx" ON "Topic"("syllabusVersionId", "chapterId", "sequenceOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Topic_syllabusVersionId_code_key" ON "Topic"("syllabusVersionId", "code");

-- CreateIndex
CREATE INDEX "LearningOutcome_syllabusVersionId_topicId_idx" ON "LearningOutcome"("syllabusVersionId", "topicId");

-- CreateIndex
CREATE UNIQUE INDEX "LearningOutcome_syllabusVersionId_code_key" ON "LearningOutcome"("syllabusVersionId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "CurriculumImport_appliedSyllabusVersionId_key" ON "CurriculumImport"("appliedSyllabusVersionId");

-- CreateIndex
CREATE INDEX "CurriculumImport_boardId_classId_status_idx" ON "CurriculumImport"("boardId", "classId", "status");

-- CreateIndex
CREATE INDEX "CurriculumImport_createdById_idx" ON "CurriculumImport"("createdById");

-- CreateIndex
CREATE INDEX "Section_schoolId_academicYearId_idx" ON "Section"("schoolId", "academicYearId");

-- CreateIndex
CREATE INDEX "Section_boardId_classId_idx" ON "Section"("boardId", "classId");

-- CreateIndex
CREATE UNIQUE INDEX "Section_schoolId_academicYearId_code_key" ON "Section"("schoolId", "academicYearId", "code");

-- CreateIndex
CREATE INDEX "Enrolment_schoolId_sectionId_status_idx" ON "Enrolment"("schoolId", "sectionId", "status");

-- CreateIndex
CREATE INDEX "Enrolment_studentUserId_status_idx" ON "Enrolment"("studentUserId", "status");

-- CreateIndex
CREATE INDEX "StudentSubjectSelection_schoolId_subjectId_status_idx" ON "StudentSubjectSelection"("schoolId", "subjectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "StudentSubjectSelection_enrolmentId_subjectId_key" ON "StudentSubjectSelection"("enrolmentId", "subjectId");

-- CreateIndex
CREATE INDEX "TeacherAllocation_teacherUserId_status_idx" ON "TeacherAllocation"("teacherUserId", "status");

-- CreateIndex
CREATE INDEX "TeacherAllocation_schoolId_sectionId_subjectId_status_idx" ON "TeacherAllocation"("schoolId", "sectionId", "subjectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherAllocation_schoolId_academicYearId_sectionId_subject_key" ON "TeacherAllocation"("schoolId", "academicYearId", "sectionId", "subjectId", "teacherUserId");

-- AddForeignKey
ALTER TABLE "ReviewerBoardAssignment" ADD CONSTRAINT "ReviewerBoardAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewerBoardAssignment" ADD CONSTRAINT "ReviewerBoardAssignment_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewerBoardAssignment" ADD CONSTRAINT "ReviewerBoardAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusVersion" ADD CONSTRAINT "SyllabusVersion_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusVersion" ADD CONSTRAINT "SyllabusVersion_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusVersion" ADD CONSTRAINT "SyllabusVersion_streamId_fkey" FOREIGN KEY ("streamId") REFERENCES "Stream"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusVersion" ADD CONSTRAINT "SyllabusVersion_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusVersion" ADD CONSTRAINT "SyllabusVersion_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "SyllabusVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusVersion" ADD CONSTRAINT "SyllabusVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusVersion" ADD CONSTRAINT "SyllabusVersion_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusVersion" ADD CONSTRAINT "SyllabusVersion_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperComponent" ADD CONSTRAINT "PaperComponent_syllabusVersionId_fkey" FOREIGN KEY ("syllabusVersionId") REFERENCES "SyllabusVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_syllabusVersionId_fkey" FOREIGN KEY ("syllabusVersionId") REFERENCES "SyllabusVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_paperComponentId_fkey" FOREIGN KEY ("paperComponentId") REFERENCES "PaperComponent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_syllabusVersionId_fkey" FOREIGN KEY ("syllabusVersionId") REFERENCES "SyllabusVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Topic" ADD CONSTRAINT "Topic_syllabusVersionId_fkey" FOREIGN KEY ("syllabusVersionId") REFERENCES "SyllabusVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Topic" ADD CONSTRAINT "Topic_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningOutcome" ADD CONSTRAINT "LearningOutcome_syllabusVersionId_fkey" FOREIGN KEY ("syllabusVersionId") REFERENCES "SyllabusVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningOutcome" ADD CONSTRAINT "LearningOutcome_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumImport" ADD CONSTRAINT "CurriculumImport_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumImport" ADD CONSTRAINT "CurriculumImport_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumImport" ADD CONSTRAINT "CurriculumImport_streamId_fkey" FOREIGN KEY ("streamId") REFERENCES "Stream"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumImport" ADD CONSTRAINT "CurriculumImport_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumImport" ADD CONSTRAINT "CurriculumImport_appliedSyllabusVersionId_fkey" FOREIGN KEY ("appliedSyllabusVersionId") REFERENCES "SyllabusVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumImport" ADD CONSTRAINT "CurriculumImport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumImport" ADD CONSTRAINT "CurriculumImport_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumImport" ADD CONSTRAINT "CurriculumImport_rolledBackById_fkey" FOREIGN KEY ("rolledBackById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_streamId_fkey" FOREIGN KEY ("streamId") REFERENCES "Stream"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrolment" ADD CONSTRAINT "Enrolment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrolment" ADD CONSTRAINT "Enrolment_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrolment" ADD CONSTRAINT "Enrolment_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrolment" ADD CONSTRAINT "Enrolment_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectSelection" ADD CONSTRAINT "StudentSubjectSelection_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectSelection" ADD CONSTRAINT "StudentSubjectSelection_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "Enrolment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectSelection" ADD CONSTRAINT "StudentSubjectSelection_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherAllocation" ADD CONSTRAINT "TeacherAllocation_teacherUserId_fkey" FOREIGN KEY ("teacherUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ensure at most one PUBLISHED syllabus per (board, class, stream, subject, medium, academicYearLabel, paperCode),
-- including when streamId or paperCode is NULL.
CREATE UNIQUE INDEX "SyllabusVersion_single_published_key"
ON "SyllabusVersion" (
  "boardId",
  "classId",
  COALESCE("streamId", '00000000-0000-0000-0000-000000000000'::uuid),
  "subjectId",
  "medium",
  "academicYearLabel",
  COALESCE("paperCode", '')
)
WHERE "status" = 'PUBLISHED';

-- Ensure a student has at most one ACTIVE enrolment per school and academic year.
CREATE UNIQUE INDEX "Enrolment_single_active_per_year_key"
ON "Enrolment" ("schoolId", "academicYearId", "studentUserId")
WHERE "status" = 'ACTIVE';
