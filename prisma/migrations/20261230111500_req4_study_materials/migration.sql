-- CreateEnum
CREATE TYPE "MaterialStatus" AS ENUM ('draft', 'published', 'archived');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MaterialType" ADD VALUE 'video';
ALTER TYPE "MaterialType" ADD VALUE 'presentation';
ALTER TYPE "MaterialType" ADD VALUE 'diagram';
ALTER TYPE "MaterialType" ADD VALUE 'example';
ALTER TYPE "MaterialType" ADD VALUE 'practice_question';
ALTER TYPE "MaterialType" ADD VALUE 'resource';

-- AlterTable
ALTER TABLE "StudyMaterial" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "status" "MaterialStatus" NOT NULL DEFAULT 'published',
ADD COLUMN     "storedFileId" TEXT;

-- CreateIndex
CREATE INDEX "StudyMaterial_schoolId_status_idx" ON "StudyMaterial"("schoolId", "status");

-- CreateIndex
CREATE INDEX "StudyMaterial_storedFileId_idx" ON "StudyMaterial"("storedFileId");

-- AddForeignKey
ALTER TABLE "StudyMaterial" ADD CONSTRAINT "StudyMaterial_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
