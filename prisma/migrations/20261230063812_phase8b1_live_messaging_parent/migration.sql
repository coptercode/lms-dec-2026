-- CreateEnum
CREATE TYPE "LiveClassStatus" AS ENUM ('SCHEDULED', 'LIVE', 'ENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LiveRecordingStatus" AS ENUM ('RECORDING', 'AVAILABLE', 'STOPPED_CONSENT_MISSING', 'BLOCKED_CONSENT_WITHDRAWN', 'DELETED');

-- CreateEnum
CREATE TYPE "MessageChannelType" AS ENUM ('CLASS_ANNOUNCEMENT', 'SUBJECT_QA', 'TEACHER_PARENT');

-- CreateEnum
CREATE TYPE "ModeratedMessageStatus" AS ENUM ('PENDING_MODERATION', 'VISIBLE', 'HIDDEN', 'REMOVED');

-- CreateEnum
CREATE TYPE "ModerationActionType" AS ENUM ('APPROVE', 'REPORT', 'HIDE', 'REMOVE', 'MUTE', 'UNMUTE', 'LOCK', 'UNLOCK');

-- CreateEnum
CREATE TYPE "MeetingRequestStatus" AS ENUM ('PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ParentConcernStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED');

-- AlterEnum
ALTER TYPE "ExportReportType" ADD VALUE 'USERS';

-- CreateTable
CREATE TABLE "LiveClass" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "agenda" TEXT,
    "scheduledStartAt" TIMESTAMP(3) NOT NULL,
    "scheduledEndAt" TIMESTAMP(3) NOT NULL,
    "status" "LiveClassStatus" NOT NULL DEFAULT 'SCHEDULED',
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "recordingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "recordingConsentCheckedAt" TIMESTAMP(3),
    "providerRoomId" TEXT,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiveClass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LiveClassParticipant" (
    "id" UUID NOT NULL,
    "liveClassId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "RoleCode" NOT NULL,
    "isMuted" BOOLEAN NOT NULL DEFAULT false,
    "removedAt" TIMESTAMP(3),
    "recordingConsentSnapshot" BOOLEAN NOT NULL DEFAULT false,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "LiveClassParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LiveClassRecording" (
    "id" UUID NOT NULL,
    "liveClassId" UUID NOT NULL,
    "storageKey" TEXT,
    "status" "LiveRecordingStatus" NOT NULL DEFAULT 'RECORDING',
    "stoppedReason" TEXT,
    "stoppedAt" TIMESTAMP(3),
    "retentionPeriod" TEXT NOT NULL DEFAULT 'needs legal approval',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiveClassRecording_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LiveClassChatMessage" (
    "id" UUID NOT NULL,
    "liveClassId" UUID NOT NULL,
    "senderUserId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "status" "ModeratedMessageStatus" NOT NULL DEFAULT 'PENDING_MODERATION',
    "moderatedById" UUID,
    "moderatedAt" TIMESTAMP(3),
    "moderationNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LiveClassChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageChannel" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "sectionId" UUID,
    "subjectId" UUID,
    "channelType" "MessageChannelType" NOT NULL,
    "title" TEXT NOT NULL,
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "retentionPeriod" TEXT NOT NULL DEFAULT 'needs legal approval',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageChannelMute" (
    "id" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "mutedById" UUID NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageChannelMute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "senderUserId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "status" "ModeratedMessageStatus" NOT NULL DEFAULT 'PENDING_MODERATION',
    "reportedCount" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModerationAction" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" "ModerationActionType" NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModerationAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingRequest" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "parentUserId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "proposedStartAt" TIMESTAMP(3) NOT NULL,
    "topic" TEXT NOT NULL,
    "status" "MeetingRequestStatus" NOT NULL DEFAULT 'PENDING',
    "teacherNote" TEXT,
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetingRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolNotice" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "targetSectionId" UUID,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "publishedById" UUID NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoticeAcknowledgment" (
    "id" UUID NOT NULL,
    "noticeId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoticeAcknowledgment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParentConcern" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "parentUserId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ParentConcernStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNote" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParentConcern_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LiveClass_schoolId_sectionId_subjectId_idx" ON "LiveClass"("schoolId", "sectionId", "subjectId");

-- CreateIndex
CREATE INDEX "LiveClass_teacherUserId_status_idx" ON "LiveClass"("teacherUserId", "status");

-- CreateIndex
CREATE INDEX "LiveClassParticipant_userId_idx" ON "LiveClassParticipant"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "LiveClassParticipant_liveClassId_userId_key" ON "LiveClassParticipant"("liveClassId", "userId");

-- CreateIndex
CREATE INDEX "LiveClassRecording_liveClassId_status_idx" ON "LiveClassRecording"("liveClassId", "status");

-- CreateIndex
CREATE INDEX "LiveClassChatMessage_liveClassId_status_createdAt_idx" ON "LiveClassChatMessage"("liveClassId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "LiveClassChatMessage_senderUserId_idx" ON "LiveClassChatMessage"("senderUserId");

-- CreateIndex
CREATE INDEX "MessageChannel_schoolId_sectionId_subjectId_idx" ON "MessageChannel"("schoolId", "sectionId", "subjectId");

-- CreateIndex
CREATE INDEX "MessageChannel_schoolId_channelType_idx" ON "MessageChannel"("schoolId", "channelType");

-- CreateIndex
CREATE UNIQUE INDEX "MessageChannelMute_channelId_userId_key" ON "MessageChannelMute"("channelId", "userId");

-- CreateIndex
CREATE INDEX "Message_channelId_status_createdAt_idx" ON "Message"("channelId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Message_senderUserId_idx" ON "Message"("senderUserId");

-- CreateIndex
CREATE INDEX "ModerationAction_schoolId_createdAt_idx" ON "ModerationAction"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "ModerationAction_messageId_idx" ON "ModerationAction"("messageId");

-- CreateIndex
CREATE INDEX "MeetingRequest_schoolId_status_idx" ON "MeetingRequest"("schoolId", "status");

-- CreateIndex
CREATE INDEX "MeetingRequest_parentUserId_idx" ON "MeetingRequest"("parentUserId");

-- CreateIndex
CREATE INDEX "MeetingRequest_teacherUserId_idx" ON "MeetingRequest"("teacherUserId");

-- CreateIndex
CREATE INDEX "SchoolNotice_schoolId_publishedAt_idx" ON "SchoolNotice"("schoolId", "publishedAt");

-- CreateIndex
CREATE INDEX "NoticeAcknowledgment_userId_idx" ON "NoticeAcknowledgment"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "NoticeAcknowledgment_noticeId_userId_key" ON "NoticeAcknowledgment"("noticeId", "userId");

-- CreateIndex
CREATE INDEX "ParentConcern_schoolId_status_idx" ON "ParentConcern"("schoolId", "status");

-- CreateIndex
CREATE INDEX "ParentConcern_parentUserId_idx" ON "ParentConcern"("parentUserId");

-- AddForeignKey
ALTER TABLE "LiveClass" ADD CONSTRAINT "LiveClass_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveClass" ADD CONSTRAINT "LiveClass_teacherUserId_fkey" FOREIGN KEY ("teacherUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveClassParticipant" ADD CONSTRAINT "LiveClassParticipant_liveClassId_fkey" FOREIGN KEY ("liveClassId") REFERENCES "LiveClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveClassParticipant" ADD CONSTRAINT "LiveClassParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveClassRecording" ADD CONSTRAINT "LiveClassRecording_liveClassId_fkey" FOREIGN KEY ("liveClassId") REFERENCES "LiveClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveClassChatMessage" ADD CONSTRAINT "LiveClassChatMessage_liveClassId_fkey" FOREIGN KEY ("liveClassId") REFERENCES "LiveClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveClassChatMessage" ADD CONSTRAINT "LiveClassChatMessage_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageChannel" ADD CONSTRAINT "MessageChannel_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageChannel" ADD CONSTRAINT "MessageChannel_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageChannelMute" ADD CONSTRAINT "MessageChannelMute_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "MessageChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageChannelMute" ADD CONSTRAINT "MessageChannelMute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageChannelMute" ADD CONSTRAINT "MessageChannelMute_mutedById_fkey" FOREIGN KEY ("mutedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "MessageChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModerationAction" ADD CONSTRAINT "ModerationAction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModerationAction" ADD CONSTRAINT "ModerationAction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingRequest" ADD CONSTRAINT "MeetingRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingRequest" ADD CONSTRAINT "MeetingRequest_parentUserId_fkey" FOREIGN KEY ("parentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingRequest" ADD CONSTRAINT "MeetingRequest_teacherUserId_fkey" FOREIGN KEY ("teacherUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingRequest" ADD CONSTRAINT "MeetingRequest_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolNotice" ADD CONSTRAINT "SchoolNotice_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolNotice" ADD CONSTRAINT "SchoolNotice_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeAcknowledgment" ADD CONSTRAINT "NoticeAcknowledgment_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "SchoolNotice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeAcknowledgment" ADD CONSTRAINT "NoticeAcknowledgment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParentConcern" ADD CONSTRAINT "ParentConcern_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParentConcern" ADD CONSTRAINT "ParentConcern_parentUserId_fkey" FOREIGN KEY ("parentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParentConcern" ADD CONSTRAINT "ParentConcern_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
