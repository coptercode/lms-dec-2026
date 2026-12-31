-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ResourceType" AS ENUM ('PDF', 'VIDEO', 'IMAGE', 'AUDIO', 'DOCUMENT', 'LINK');

-- CreateEnum
CREATE TYPE "ScanStatus" AS ENUM ('NOT_APPLICABLE', 'PENDING_UPLOAD', 'PENDING_SCAN', 'CLEAN', 'INFECTED', 'SCAN_FAILED');

-- CreateTable
CREATE TABLE "Lesson" (
    "id" UUID NOT NULL,
    "lineageId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "previousVersionId" UUID,
    "schoolId" UUID,
    "boardId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "body" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "publishedById" UUID,
    "publishedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Resource" (
    "id" UUID NOT NULL,
    "lineageId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "previousVersionId" UUID,
    "schoolId" UUID,
    "boardId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "lessonId" UUID,
    "title" TEXT NOT NULL,
    "resourceType" "ResourceType" NOT NULL,
    "externalUrl" TEXT,
    "copyrightOwner" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "licenseRef" TEXT,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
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
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "publishedById" UUID,
    "publishedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Resource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TopicProgress" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "videoPositionSeconds" INTEGER NOT NULL DEFAULT 0,
    "videoDurationSeconds" INTEGER,
    "videoCompleted" BOOLEAN NOT NULL DEFAULT false,
    "notesViewed" BOOLEAN NOT NULL DEFAULT false,
    "lastAccessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TopicProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bookmark" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "lessonId" UUID,
    "resourceId" UUID,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearnerNote" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "topicKey" UUID NOT NULL,
    "lessonId" UUID,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearnerNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lesson_topicKey_status_idx" ON "Lesson"("topicKey", "status");

-- CreateIndex
CREATE INDEX "Lesson_schoolId_status_idx" ON "Lesson"("schoolId", "status");

-- CreateIndex
CREATE INDEX "Lesson_lineageId_idx" ON "Lesson"("lineageId");

-- CreateIndex
CREATE UNIQUE INDEX "Resource_storageKey_key" ON "Resource"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "Resource_uploadTokenHash_key" ON "Resource"("uploadTokenHash");

-- CreateIndex
CREATE INDEX "Resource_topicKey_status_idx" ON "Resource"("topicKey", "status");

-- CreateIndex
CREATE INDEX "Resource_schoolId_status_idx" ON "Resource"("schoolId", "status");

-- CreateIndex
CREATE INDEX "Resource_lineageId_idx" ON "Resource"("lineageId");

-- CreateIndex
CREATE INDEX "Resource_scanStatus_idx" ON "Resource"("scanStatus");

-- CreateIndex
CREATE INDEX "TopicProgress_studentUserId_topicKey_idx" ON "TopicProgress"("studentUserId", "topicKey");

-- CreateIndex
CREATE UNIQUE INDEX "TopicProgress_schoolId_studentUserId_topicKey_key" ON "TopicProgress"("schoolId", "studentUserId", "topicKey");

-- CreateIndex
CREATE INDEX "Bookmark_studentUserId_topicKey_idx" ON "Bookmark"("studentUserId", "topicKey");

-- CreateIndex
CREATE INDEX "LearnerNote_studentUserId_topicKey_idx" ON "LearnerNote"("studentUserId", "topicKey");

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "Resource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicProgress" ADD CONSTRAINT "TopicProgress_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicProgress" ADD CONSTRAINT "TopicProgress_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerNote" ADD CONSTRAINT "LearnerNote_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerNote" ADD CONSTRAINT "LearnerNote_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerNote" ADD CONSTRAINT "LearnerNote_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;
