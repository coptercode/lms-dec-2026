-- CreateEnum
CREATE TYPE "ManagedSubjectStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ManagedTargetType" AS ENUM ('SECTION', 'COURSE', 'STUDENT_GROUP', 'STUDENT');

-- CreateEnum
CREATE TYPE "ManagedItemType" AS ENUM ('LESSON', 'QUIZ', 'ASSIGNMENT', 'EXAMINATION');

-- CreateTable
CREATE TABLE "ManagedSubject" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "createdByTeacherId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "department" TEXT NOT NULL,
    "course" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "academicYearLabel" TEXT NOT NULL,
    "isVisible" BOOLEAN NOT NULL DEFAULT false,
    "status" "ManagedSubjectStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagedSubject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagedSubjectAssignment" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "targetType" "ManagedTargetType" NOT NULL,
    "sectionId" UUID,
    "course" TEXT,
    "semester" TEXT,
    "groupName" TEXT,
    "studentUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManagedSubjectAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagedChapter" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "chapterOrder" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagedChapter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagedChapterItem" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "chapterId" UUID NOT NULL,
    "itemType" "ManagedItemType" NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL DEFAULT '',
    "maxMarks" DECIMAL(10,2),
    "durationMinutes" INTEGER,
    "passPercent" DECIMAL(5,2),
    "dueAt" TIMESTAMP(3),
    "status" "ManagedSubjectStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagedChapterItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ManagedSubject_schoolId_status_isVisible_idx" ON "ManagedSubject"("schoolId", "status", "isVisible");

-- CreateIndex
CREATE INDEX "ManagedSubject_schoolId_department_course_semester_idx" ON "ManagedSubject"("schoolId", "department", "course", "semester");

-- CreateIndex
CREATE UNIQUE INDEX "ManagedSubject_schoolId_code_academicYearLabel_key" ON "ManagedSubject"("schoolId", "code", "academicYearLabel");

-- CreateIndex
CREATE INDEX "ManagedSubjectAssignment_schoolId_subjectId_idx" ON "ManagedSubjectAssignment"("schoolId", "subjectId");

-- CreateIndex
CREATE INDEX "ManagedSubjectAssignment_schoolId_sectionId_idx" ON "ManagedSubjectAssignment"("schoolId", "sectionId");

-- CreateIndex
CREATE INDEX "ManagedSubjectAssignment_schoolId_studentUserId_idx" ON "ManagedSubjectAssignment"("schoolId", "studentUserId");

-- CreateIndex
CREATE INDEX "ManagedSubjectAssignment_schoolId_course_semester_idx" ON "ManagedSubjectAssignment"("schoolId", "course", "semester");

-- CreateIndex
CREATE INDEX "ManagedChapter_schoolId_subjectId_chapterOrder_idx" ON "ManagedChapter"("schoolId", "subjectId", "chapterOrder");

-- CreateIndex
CREATE INDEX "ManagedChapterItem_schoolId_chapterId_itemType_status_idx" ON "ManagedChapterItem"("schoolId", "chapterId", "itemType", "status");

-- AddForeignKey
ALTER TABLE "ManagedSubject" ADD CONSTRAINT "ManagedSubject_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedSubject" ADD CONSTRAINT "ManagedSubject_createdByTeacherId_fkey" FOREIGN KEY ("createdByTeacherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedSubjectAssignment" ADD CONSTRAINT "ManagedSubjectAssignment_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "ManagedSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedSubjectAssignment" ADD CONSTRAINT "ManagedSubjectAssignment_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedChapter" ADD CONSTRAINT "ManagedChapter_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "ManagedSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedChapterItem" ADD CONSTRAINT "ManagedChapterItem_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "ManagedChapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagedChapterItem" ADD CONSTRAINT "ManagedChapterItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
