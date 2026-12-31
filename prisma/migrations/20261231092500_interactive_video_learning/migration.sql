-- Interactive Video Learning System

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'VideoLectureStatus') THEN
    CREATE TYPE "VideoLectureStatus" AS ENUM ('DRAFT', 'PROCESSING', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "VideoLecture" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "courseId" UUID,
  "subjectId" UUID,
  "unitTitle" TEXT NOT NULL DEFAULT 'Unit 1',
  "chapterOrder" INTEGER NOT NULL DEFAULT 1,
  "chapterTitle" TEXT NOT NULL DEFAULT 'Chapter 1',
  "topicTitle" TEXT NOT NULL DEFAULT 'Core Concept',
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "thumbnailUrl" TEXT,
  "videoUrl" TEXT,
  "storageKey" TEXT,
  "mimeType" TEXT,
  "subtitleUrl" TEXT,
  "durationSeconds" INTEGER NOT NULL DEFAULT 0,
  "completionThresholdPercent" INTEGER NOT NULL DEFAULT 85,
  "displayOrder" INTEGER NOT NULL DEFAULT 1,
  "status" "VideoLectureStatus" NOT NULL DEFAULT 'DRAFT',
  "scheduledAt" TIMESTAMP(3),
  "publishedAt" TIMESTAMP(3),
  "keyConcepts" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "formulas" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "summary" TEXT NOT NULL DEFAULT '',
  "markersJson" JSONB,
  "resourcesJson" JSONB,
  "sectionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VideoLecture_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VideoLecture_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VideoLecture_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VideoLecture_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "VideoLecture_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "VideoLecture_schoolId_status_displayOrder_idx" ON "VideoLecture"("schoolId", "status", "displayOrder");
CREATE INDEX IF NOT EXISTS "VideoLecture_schoolId_courseId_idx" ON "VideoLecture"("schoolId", "courseId");
CREATE INDEX IF NOT EXISTS "VideoLecture_schoolId_subjectId_idx" ON "VideoLecture"("schoolId", "subjectId");
CREATE INDEX IF NOT EXISTS "VideoLecture_schoolId_createdById_idx" ON "VideoLecture"("schoolId", "createdById");

CREATE TABLE IF NOT EXISTS "InteractiveQuestion" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "lectureId" UUID NOT NULL,
  "timestampSeconds" INTEGER NOT NULL,
  "questionText" TEXT NOT NULL,
  "optionsJson" JSONB NOT NULL,
  "correctOptionIndex" INTEGER NOT NULL,
  "explanation" TEXT NOT NULL DEFAULT '',
  "points" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InteractiveQuestion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InteractiveQuestion_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "InteractiveQuestion_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "VideoLecture"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "InteractiveQuestion_schoolId_lectureId_timestampSeconds_idx" ON "InteractiveQuestion"("schoolId", "lectureId", "timestampSeconds");

CREATE TABLE IF NOT EXISTS "VideoProgress" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "lectureId" UUID NOT NULL,
  "studentUserId" UUID NOT NULL,
  "lastPositionSeconds" INTEGER NOT NULL DEFAULT 0,
  "watchedSeconds" INTEGER NOT NULL DEFAULT 0,
  "totalDurationSeconds" INTEGER NOT NULL DEFAULT 0,
  "completionPercent" INTEGER NOT NULL DEFAULT 0,
  "replayCount" INTEGER NOT NULL DEFAULT 0,
  "isCompleted" BOOLEAN NOT NULL DEFAULT false,
  "completedAt" TIMESTAMP(3),
  "answeredQuestionsJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VideoProgress_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VideoProgress_lectureId_studentUserId_key" UNIQUE ("lectureId", "studentUserId"),
  CONSTRAINT "VideoProgress_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VideoProgress_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "VideoLecture"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VideoProgress_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "VideoProgress_schoolId_studentUserId_updatedAt_idx" ON "VideoProgress"("schoolId", "studentUserId", "updatedAt");
CREATE INDEX IF NOT EXISTS "VideoProgress_schoolId_isCompleted_idx" ON "VideoProgress"("schoolId", "isCompleted");

CREATE TABLE IF NOT EXISTS "LectureBookmark" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "lectureId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "timestampSeconds" INTEGER NOT NULL,
  "label" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LectureBookmark_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LectureBookmark_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LectureBookmark_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "VideoLecture"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LectureBookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "LectureBookmark_schoolId_lectureId_userId_idx" ON "LectureBookmark"("schoolId", "lectureId", "userId");

CREATE TABLE IF NOT EXISTS "LectureNote" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "lectureId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "timestampSeconds" INTEGER NOT NULL DEFAULT 0,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LectureNote_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LectureNote_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LectureNote_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "VideoLecture"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LectureNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "LectureNote_schoolId_lectureId_userId_idx" ON "LectureNote"("schoolId", "lectureId", "userId");

CREATE TABLE IF NOT EXISTS "LectureDoubt" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "lectureId" UUID NOT NULL,
  "studentUserId" UUID NOT NULL,
  "timestampSeconds" INTEGER NOT NULL DEFAULT 0,
  "question" TEXT NOT NULL,
  "answer" TEXT,
  "answeredById" UUID,
  "answeredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LectureDoubt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LectureDoubt_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LectureDoubt_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "VideoLecture"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LectureDoubt_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LectureDoubt_answeredById_fkey" FOREIGN KEY ("answeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "LectureDoubt_schoolId_lectureId_createdAt_idx" ON "LectureDoubt"("schoolId", "lectureId", "createdAt");
CREATE INDEX IF NOT EXISTS "LectureDoubt_schoolId_answeredAt_idx" ON "LectureDoubt"("schoolId", "answeredAt");
