-- Parent/Guardian student-linked invitations & CANCELLED invitation status

ALTER TYPE "InvitationStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

ALTER TABLE "Invitation"
  ADD COLUMN IF NOT EXISTS "studentUserId" UUID,
  ADD COLUMN IF NOT EXISTS "relationship" TEXT;

CREATE INDEX IF NOT EXISTS "Invitation_schoolId_studentUserId_idx"
  ON "Invitation"("schoolId", "studentUserId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Invitation_studentUserId_fkey'
  ) THEN
    ALTER TABLE "Invitation"
      ADD CONSTRAINT "Invitation_studentUserId_fkey"
      FOREIGN KEY ("studentUserId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
