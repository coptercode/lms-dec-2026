-- CreateEnum
CREATE TYPE "InterventionStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ExportReportType" AS ENUM ('ATTENDANCE', 'PROGRESSION', 'INTERVENTIONS', 'PRACTICAL_RECORDS');

-- CreateEnum
CREATE TYPE "ExportFormat" AS ENUM ('CSV', 'XLSX', 'PDF');

-- CreateEnum
CREATE TYPE "ExportStatus" AS ENUM ('READY', 'EXPIRED', 'FAILED');

-- CreateEnum
CREATE TYPE "PracticalStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'GRADED', 'VERIFIED');

-- CreateEnum
CREATE TYPE "PortfolioItemType" AS ENUM ('PROJECT', 'CERTIFICATE', 'LAB_REPORT', 'REFLECTION', 'ARTIFACT');

-- CreateEnum
CREATE TYPE "PortfolioVisibility" AS ENUM ('PRIVATE', 'TEACHER_VISIBLE', 'PARENT_VISIBLE');

-- CreateTable
CREATE TABLE "Intervention" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "sectionId" UUID,
    "subjectId" UUID,
    "topicKey" UUID,
    "ownerUserId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "internalNotes" TEXT,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" "InterventionStatus" NOT NULL DEFAULT 'OPEN',
    "outcome" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Intervention_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExportRequest" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,
    "reportType" "ExportReportType" NOT NULL,
    "format" "ExportFormat" NOT NULL,
    "filtersJson" JSONB NOT NULL,
    "status" "ExportStatus" NOT NULL DEFAULT 'READY',
    "storageKey" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "downloadedAt" TIMESTAMP(3),
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExportRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticalRecord" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "experimentDate" DATE NOT NULL,
    "objective" TEXT NOT NULL,
    "apparatus" TEXT NOT NULL,
    "procedure" TEXT NOT NULL,
    "observations" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "vivaMarks" DECIMAL(12,4),
    "vivaNotes" TEXT,
    "maxMarks" DECIMAL(12,4) NOT NULL,
    "earnedMarks" DECIMAL(12,4),
    "status" "PracticalStatus" NOT NULL DEFAULT 'SUBMITTED',
    "gradedById" UUID,
    "gradedAt" TIMESTAMP(3),
    "verifiedById" UUID,
    "verifiedAt" TIMESTAMP(3),
    "storageKey" TEXT,
    "mimeType" TEXT,
    "declaredMimeType" TEXT,
    "expectedSizeBytes" INTEGER,
    "sizeBytes" INTEGER,
    "uploadTokenHash" TEXT,
    "uploadTokenExpiresAt" TIMESTAMP(3),
    "uploadTokenConsumedAt" TIMESTAMP(3),
    "scanStatus" "ScanStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
    "scannedAt" TIMESTAMP(3),
    "scanReport" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticalRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortfolioItem" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "subjectId" UUID,
    "topicKey" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "itemType" "PortfolioItemType" NOT NULL,
    "milestonesJson" JSONB,
    "feedback" TEXT,
    "feedbackById" UUID,
    "feedbackAt" TIMESTAMP(3),
    "visibility" "PortfolioVisibility" NOT NULL DEFAULT 'PRIVATE',
    "createdById" UUID NOT NULL,
    "storageKey" TEXT,
    "mimeType" TEXT,
    "declaredMimeType" TEXT,
    "expectedSizeBytes" INTEGER,
    "sizeBytes" INTEGER,
    "uploadTokenHash" TEXT,
    "uploadTokenExpiresAt" TIMESTAMP(3),
    "uploadTokenConsumedAt" TIMESTAMP(3),
    "scanStatus" "ScanStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
    "scannedAt" TIMESTAMP(3),
    "scanReport" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortfolioItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Intervention_schoolId_studentUserId_status_idx" ON "Intervention"("schoolId", "studentUserId", "status");

-- CreateIndex
CREATE INDEX "Intervention_schoolId_ownerUserId_idx" ON "Intervention"("schoolId", "ownerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ExportRequest_storageKey_key" ON "ExportRequest"("storageKey");

-- CreateIndex
CREATE INDEX "ExportRequest_schoolId_requestedById_idx" ON "ExportRequest"("schoolId", "requestedById");

-- CreateIndex
CREATE INDEX "ExportRequest_status_expiresAt_idx" ON "ExportRequest"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalRecord_storageKey_key" ON "PracticalRecord"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalRecord_uploadTokenHash_key" ON "PracticalRecord"("uploadTokenHash");

-- CreateIndex
CREATE INDEX "PracticalRecord_schoolId_studentUserId_subjectId_idx" ON "PracticalRecord"("schoolId", "studentUserId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "PortfolioItem_storageKey_key" ON "PortfolioItem"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "PortfolioItem_uploadTokenHash_key" ON "PortfolioItem"("uploadTokenHash");

-- CreateIndex
CREATE INDEX "PortfolioItem_schoolId_studentUserId_visibility_idx" ON "PortfolioItem"("schoolId", "studentUserId", "visibility");

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExportRequest" ADD CONSTRAINT "ExportRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExportRequest" ADD CONSTRAINT "ExportRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalRecord" ADD CONSTRAINT "PracticalRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalRecord" ADD CONSTRAINT "PracticalRecord_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalRecord" ADD CONSTRAINT "PracticalRecord_gradedById_fkey" FOREIGN KEY ("gradedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalRecord" ADD CONSTRAINT "PracticalRecord_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortfolioItem" ADD CONSTRAINT "PortfolioItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortfolioItem" ADD CONSTRAINT "PortfolioItem_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortfolioItem" ADD CONSTRAINT "PortfolioItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortfolioItem" ADD CONSTRAINT "PortfolioItem_feedbackById_fkey" FOREIGN KEY ("feedbackById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
