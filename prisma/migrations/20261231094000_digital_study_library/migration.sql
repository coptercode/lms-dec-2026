-- Digital Study Notes & E-Book Library

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StudyMaterialCategory') THEN
    CREATE TYPE "StudyMaterialCategory" AS ENUM (
      'STUDY_NOTES',
      'DIGITAL_TEXTBOOK',
      'REFERENCE_BOOK',
      'CHAPTER_NOTES',
      'REVISION_NOTES',
      'FORMULA_SHEET',
      'IMPORTANT_QUESTIONS',
      'PREVIOUS_PAPERS',
      'WORKSHEET',
      'DIAGRAM',
      'PRACTICAL_MANUAL',
      'SUPPLEMENTARY'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "StudyMaterial" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "courseId" UUID,
  "gradeLevel" INTEGER,
  "subjectName" TEXT NOT NULL DEFAULT 'General',
  "chapterOrder" INTEGER NOT NULL DEFAULT 1,
  "chapterTitle" TEXT NOT NULL DEFAULT 'Chapter 1',
  "topicTitle" TEXT NOT NULL DEFAULT '',
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "category" "StudyMaterialCategory" NOT NULL DEFAULT 'STUDY_NOTES',
  "author" TEXT,
  "publisher" TEXT,
  "edition" TEXT,
  "coverImageUrl" TEXT,
  "fileUrl" TEXT,
  "storageKey" TEXT,
  "mimeType" TEXT,
  "fileSizeBytes" INTEGER,
  "pageCount" INTEGER NOT NULL DEFAULT 1,
  "textContent" TEXT NOT NULL DEFAULT '',
  "allowDownload" BOOLEAN NOT NULL DEFAULT true,
  "completionThresholdPercent" INTEGER NOT NULL DEFAULT 85,
  "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudyMaterial_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudyMaterial_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudyMaterial_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "StudyMaterial_schoolId_status_gradeLevel_idx" ON "StudyMaterial"("schoolId", "status", "gradeLevel");
CREATE INDEX IF NOT EXISTS "StudyMaterial_schoolId_subjectName_idx" ON "StudyMaterial"("schoolId", "subjectName");
CREATE INDEX IF NOT EXISTS "StudyMaterial_schoolId_category_idx" ON "StudyMaterial"("schoolId", "category");

CREATE TABLE IF NOT EXISTS "MaterialReadingProgress" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "materialId" UUID NOT NULL,
  "studentUserId" UUID NOT NULL,
  "lastPage" INTEGER NOT NULL DEFAULT 1,
  "totalPages" INTEGER NOT NULL DEFAULT 1,
  "readingSeconds" INTEGER NOT NULL DEFAULT 0,
  "completionPercent" INTEGER NOT NULL DEFAULT 0,
  "isCompleted" BOOLEAN NOT NULL DEFAULT false,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MaterialReadingProgress_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MaterialReadingProgress_materialId_studentUserId_key" UNIQUE ("materialId", "studentUserId"),
  CONSTRAINT "MaterialReadingProgress_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MaterialReadingProgress_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "StudyMaterial"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MaterialReadingProgress_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "MaterialReadingProgress_schoolId_studentUserId_updatedAt_idx" ON "MaterialReadingProgress"("schoolId", "studentUserId", "updatedAt");

CREATE TABLE IF NOT EXISTS "MaterialBookmark" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "materialId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "pageNumber" INTEGER NOT NULL DEFAULT 1,
  "label" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MaterialBookmark_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MaterialBookmark_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MaterialBookmark_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "StudyMaterial"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MaterialBookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "MaterialBookmark_schoolId_materialId_userId_idx" ON "MaterialBookmark"("schoolId", "materialId", "userId");

CREATE TABLE IF NOT EXISTS "PersonalStudyNote" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "materialId" UUID,
  "subjectName" TEXT NOT NULL DEFAULT 'General',
  "chapterTitle" TEXT NOT NULL DEFAULT '',
  "heading" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PersonalStudyNote_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PersonalStudyNote_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PersonalStudyNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PersonalStudyNote_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "StudyMaterial"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "PersonalStudyNote_schoolId_userId_subjectName_idx" ON "PersonalStudyNote"("schoolId", "userId", "subjectName");
