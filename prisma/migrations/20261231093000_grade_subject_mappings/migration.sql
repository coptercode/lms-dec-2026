-- Class-wise Subject Management System (Grades 9–12)

CREATE TABLE IF NOT EXISTS "GradeSubjectMapping" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "gradeLevel" INTEGER NOT NULL,
  "subjectCode" TEXT NOT NULL,
  "subjectName" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "isCore" BOOLEAN NOT NULL DEFAULT true,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "displayOrder" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GradeSubjectMapping_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GradeSubjectMapping_schoolId_gradeLevel_subjectCode_key" UNIQUE ("schoolId", "gradeLevel", "subjectCode"),
  CONSTRAINT "GradeSubjectMapping_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "GradeSubjectMapping_schoolId_gradeLevel_isActive_idx"
  ON "GradeSubjectMapping"("schoolId", "gradeLevel", "isActive");
