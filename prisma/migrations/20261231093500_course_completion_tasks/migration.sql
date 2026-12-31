-- Course Completion & Task Management System

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'LearningTaskType') THEN
    CREATE TYPE "LearningTaskType" AS ENUM (
      'VIDEO_LECTURE',
      'STUDY_MATERIAL',
      'PRACTICE_EXERCISE',
      'ASSIGNMENT',
      'CHAPTER_QUIZ',
      'REVISION'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TaskCompletionStatus') THEN
    CREATE TYPE "TaskCompletionStatus" AS ENUM (
      'NOT_STARTED',
      'IN_PROGRESS',
      'COMPLETED',
      'OVERDUE'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "CourseTask" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "courseId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "chapterOrder" INTEGER NOT NULL DEFAULT 1,
  "chapterTitle" TEXT NOT NULL DEFAULT 'Chapter 1',
  "taskOrder" INTEGER NOT NULL DEFAULT 1,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "taskType" "LearningTaskType" NOT NULL,
  "isMandatory" BOOLEAN NOT NULL DEFAULT true,
  "weightPercent" INTEGER NOT NULL DEFAULT 20,
  "estimatedMinutes" INTEGER NOT NULL DEFAULT 15,
  "passingPercent" INTEGER,
  "dueAt" TIMESTAMP(3),
  "videoLectureId" UUID,
  "resourceUrl" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
  "requireSequence" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CourseTask_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CourseTask_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CourseTask_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CourseTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "CourseTask_schoolId_courseId_chapterOrder_taskOrder_idx"
  ON "CourseTask"("schoolId", "courseId", "chapterOrder", "taskOrder");

CREATE TABLE IF NOT EXISTS "StudentTaskProgress" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "taskId" UUID NOT NULL,
  "studentUserId" UUID NOT NULL,
  "status" "TaskCompletionStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "progressPercent" INTEGER NOT NULL DEFAULT 0,
  "scorePercent" DOUBLE PRECISION,
  "submissionText" TEXT,
  "submissionUrl" TEXT,
  "feedback" TEXT,
  "gradedById" UUID,
  "gradedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentTaskProgress_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentTaskProgress_taskId_studentUserId_key" UNIQUE ("taskId", "studentUserId"),
  CONSTRAINT "StudentTaskProgress_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudentTaskProgress_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "CourseTask"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudentTaskProgress_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudentTaskProgress_gradedById_fkey" FOREIGN KEY ("gradedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "StudentTaskProgress_schoolId_studentUserId_status_idx"
  ON "StudentTaskProgress"("schoolId", "studentUserId", "status");

CREATE TABLE IF NOT EXISTS "CourseCompletionRecord" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "courseId" UUID NOT NULL,
  "studentUserId" UUID NOT NULL,
  "totalTasks" INTEGER NOT NULL DEFAULT 0,
  "completedTasks" INTEGER NOT NULL DEFAULT 0,
  "mandatoryTotal" INTEGER NOT NULL DEFAULT 0,
  "mandatoryCompleted" INTEGER NOT NULL DEFAULT 0,
  "weightedPercent" INTEGER NOT NULL DEFAULT 0,
  "isCompleted" BOOLEAN NOT NULL DEFAULT false,
  "completedAt" TIMESTAMP(3),
  "certificateNumber" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CourseCompletionRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CourseCompletionRecord_courseId_studentUserId_key" UNIQUE ("courseId", "studentUserId"),
  CONSTRAINT "CourseCompletionRecord_certificateNumber_key" UNIQUE ("certificateNumber"),
  CONSTRAINT "CourseCompletionRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CourseCompletionRecord_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CourseCompletionRecord_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "CourseCompletionRecord_schoolId_isCompleted_idx"
  ON "CourseCompletionRecord"("schoolId", "isCompleted");
