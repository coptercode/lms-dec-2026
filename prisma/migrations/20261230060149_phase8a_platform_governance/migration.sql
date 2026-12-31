-- CreateEnum
CREATE TYPE "SchoolStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "UserImportStatus" AS ENUM ('PREVIEWED', 'APPROVED', 'ROLLED_BACK');

-- CreateEnum
CREATE TYPE "DataRequestType" AS ENUM ('EXPORT', 'CORRECTION', 'DELETION');

-- CreateEnum
CREATE TYPE "DataRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- AlterEnum
ALTER TYPE "AIJobState" ADD VALUE 'PAUSED';

-- AlterEnum
ALTER TYPE "ExportStatus" ADD VALUE 'PAUSED';

-- AlterEnum
ALTER TYPE "NotificationStatus" ADD VALUE 'PAUSED';

-- AlterTable
ALTER TABLE "CurriculumImport" ADD COLUMN     "dataDeletedAt" TIMESTAMP(3),
ADD COLUMN     "dataExpiresAt" TIMESTAMP(3),
ALTER COLUMN "payloadJson" DROP NOT NULL,
ALTER COLUMN "validationReportJson" DROP NOT NULL;

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "status" "SchoolStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "suspendReason" TEXT,
ADD COLUMN     "suspendedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isAnonymized" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TenantFeatureFlag" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantFeatureFlag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserImportJob" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "status" "UserImportStatus" NOT NULL DEFAULT 'PREVIEWED',
    "payloadJson" JSONB,
    "errorsJson" JSONB,
    "createdUserIdsJson" JSONB,
    "dataExpiresAt" TIMESTAMP(3) NOT NULL,
    "dataDeletedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "rolledBackById" UUID,
    "rolledBackAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataRequest" (
    "id" UUID NOT NULL,
    "schoolId" UUID,
    "requesterId" UUID NOT NULL,
    "targetUserId" UUID NOT NULL,
    "type" "DataRequestType" NOT NULL,
    "status" "DataRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "correctionPayloadJson" JSONB,
    "retentionSummaryJson" JSONB,
    "exportPayloadJson" JSONB,
    "pendingFileDeletesJson" JSONB,
    "fileDeleteAttempts" INTEGER NOT NULL DEFAULT 0,
    "fileDeleteLastError" TEXT,
    "approvedById" UUID,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "exportRequestId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "assignedSupportId" UUID,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "linkedRecordsJson" JSONB NOT NULL,
    "accessRequestedAt" TIMESTAMP(3),
    "accessApprovedById" UUID,
    "accessGrantedUntil" TIMESTAMP(3),
    "accessRevokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TenantFeatureFlag_schoolId_idx" ON "TenantFeatureFlag"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantFeatureFlag_schoolId_key_key" ON "TenantFeatureFlag"("schoolId", "key");

-- CreateIndex
CREATE INDEX "UserImportJob_schoolId_status_idx" ON "UserImportJob"("schoolId", "status");

-- CreateIndex
CREATE INDEX "UserImportJob_dataExpiresAt_dataDeletedAt_idx" ON "UserImportJob"("dataExpiresAt", "dataDeletedAt");

-- CreateIndex
CREATE INDEX "DataRequest_schoolId_status_idx" ON "DataRequest"("schoolId", "status");

-- CreateIndex
CREATE INDEX "DataRequest_targetUserId_type_idx" ON "DataRequest"("targetUserId", "type");

-- CreateIndex
CREATE INDEX "DataRequest_requesterId_idx" ON "DataRequest"("requesterId");

-- CreateIndex
CREATE INDEX "SupportTicket_schoolId_status_idx" ON "SupportTicket"("schoolId", "status");

-- CreateIndex
CREATE INDEX "SupportTicket_assignedSupportId_status_idx" ON "SupportTicket"("assignedSupportId", "status");

-- CreateIndex
CREATE INDEX "School_status_idx" ON "School"("status");

-- AddForeignKey
ALTER TABLE "TenantFeatureFlag" ADD CONSTRAINT "TenantFeatureFlag_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantFeatureFlag" ADD CONSTRAINT "TenantFeatureFlag_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserImportJob" ADD CONSTRAINT "UserImportJob_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserImportJob" ADD CONSTRAINT "UserImportJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserImportJob" ADD CONSTRAINT "UserImportJob_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserImportJob" ADD CONSTRAINT "UserImportJob_rolledBackById_fkey" FOREIGN KEY ("rolledBackById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_assignedSupportId_fkey" FOREIGN KEY ("assignedSupportId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_accessApprovedById_fkey" FOREIGN KEY ("accessApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
