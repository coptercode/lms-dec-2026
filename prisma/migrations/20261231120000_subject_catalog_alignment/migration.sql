-- CreateTable
CREATE TABLE "SubjectCatalog" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isShared" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "SubjectCatalog_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Subject"
  ADD COLUMN "catalogId" TEXT,
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "SchoolSubjectConfig" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "SchoolSubjectConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubjectCatalog_code_key" ON "SubjectCatalog"("code");
CREATE INDEX "SubjectCatalog_isActive_idx" ON "SubjectCatalog"("isActive");
CREATE INDEX "Subject_gradeLevelId_schoolId_isActive_idx" ON "Subject"("gradeLevelId", "schoolId", "isActive");
CREATE INDEX "Subject_catalogId_idx" ON "Subject"("catalogId");
CREATE UNIQUE INDEX "SchoolSubjectConfig_schoolId_subjectId_key" ON "SchoolSubjectConfig"("schoolId", "subjectId");
CREATE INDEX "SchoolSubjectConfig_schoolId_isActive_idx" ON "SchoolSubjectConfig"("schoolId", "isActive");

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "SubjectCatalog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SchoolSubjectConfig" ADD CONSTRAINT "SchoolSubjectConfig_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SchoolSubjectConfig" ADD CONSTRAINT "SchoolSubjectConfig_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
