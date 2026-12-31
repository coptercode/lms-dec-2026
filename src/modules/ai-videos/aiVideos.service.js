const prisma = require('../../config/prisma');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { assertSchoolRecord, getParentLinkedScopes } = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { assertTopicAccessible } = require('../study-materials/studyMaterials.service');
const { getSchoolMonthlyAiUsage } = require('../ai-tutor/aiTutor.service');
const { getProviderStatus } = require('../ai-tutor/providers');
const { getVideoProvider, getVideoProviderStatus } = require('./providers');
const { generateScriptAndStoryboard } = require('./scriptGenerator');
const { AI_VIDEO_STATUSES, AI_VIDEO_JOB_STATUSES } = require('./aiVideos.schema');

const AI_VIDEO_INCLUDE = {
  topic: {
    select: {
      id: true,
      title: true,
      chapterId: true,
      chapter: {
        select: {
          id: true,
          title: true,
          subjectId: true,
          subject: {
            select: {
              id: true,
              name: true,
              code: true,
              gradeLevelId: true,
              gradeLevel: {
                select: {
                  id: true,
                  gradeNumber: true,
                  name: true,
                  boardId: true,
                  board: { select: { id: true, name: true, code: true } },
                },
              },
            },
          },
        },
      },
    },
  },
  createdBy: { select: { id: true, fullName: true } },
  approvedBy: { select: { id: true, fullName: true } },
  scriptApprovedBy: { select: { id: true, fullName: true } },
  rejectedBy: { select: { id: true, fullName: true } },
  storedFile: {
    select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
  },
  studyMaterial: {
    select: { id: true, title: true, type: true, status: true },
  },
};

function formatAiVideo(video) {
  const { storedFile, ...rest } = video;
  const protocol = video.streamingManifestUrl
    ? 'manifest'
    : video.videoUrl || storedFile
      ? 'progressive_url'
      : 'none';

  return {
    ...rest,
    file: storedFile
      ? {
          id: storedFile.id,
          originalName: storedFile.originalName,
          mimeType: storedFile.mimeType,
          sizeBytes: storedFile.sizeBytes,
          downloadPath: `/api/v1/files/${storedFile.id}/download`,
        }
      : null,
    playback: {
      videoUrl: video.videoUrl || (storedFile ? `/api/v1/files/${storedFile.id}/download` : null),
      streamingManifestUrl: video.streamingManifestUrl || null,
      protocol,
      hlsDashConfigured: false,
      durationSeconds: video.durationSeconds || null,
      format: video.format || null,
      thumbnailUrl: video.thumbnailUrl || null,
    },
  };
}

function getCapabilities() {
  return {
    scriptProvider: getProviderStatus(),
    videoProvider: getVideoProviderStatus(),
    streaming: {
      progressiveUrlSupported: true,
      hlsDashConfigured: false,
      note: 'Manifest URL field (streamingManifestUrl) is reserved for future HLS/DASH streaming; adaptive transcoding and packaging are not yet configured.',
    },
    statuses: AI_VIDEO_STATUSES,
    jobStatuses: AI_VIDEO_JOB_STATUSES,
    maxRetries: env.aiVideoMaxRetries,
  };
}

async function getSchoolBoardId(schoolId) {
  if (!schoolId) return null;
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { boardId: true } });
  return school?.boardId || null;
}

async function getStudentGradeLevelId(actor) {
  if (!actor?.studentProfile?.sectionId) return null;
  const section = await prisma.section.findUnique({
    where: { id: actor.studentProfile.sectionId },
    select: { classRoom: { select: { gradeLevelId: true } } },
  });
  return section?.classRoom?.gradeLevelId || null;
}

async function assertStoredFileValidForVideo(storedFileId, schoolId) {
  if (!storedFileId) return null;
  const file = await prisma.storedFile.findFirst({ where: { id: storedFileId, schoolId } });
  if (!file) throw new AppError(404, 'Stored file not found in this school');
  if (file.purpose !== 'study_material') {
    throw new AppError(400, 'Stored file for an AI video must have purpose study_material');
  }
  return file;
}

async function assertTopicHierarchy(data, schoolId) {
  const topic = await assertTopicAccessible(data.topicId, schoolId);
  const actualBoardId = topic.chapter.subject.gradeLevel.boardId;
  const actualGradeId = topic.chapter.subject.gradeLevelId;
  const actualSubjectId = topic.chapter.subjectId;
  const actualChapterId = topic.chapterId;

  if (data.boardId && data.boardId !== actualBoardId) {
    throw new AppError(400, 'Provided boardId does not match the selected topic');
  }
  if (data.gradeLevelId && data.gradeLevelId !== actualGradeId) {
    throw new AppError(400, 'Provided gradeLevelId does not match the selected topic');
  }
  if (data.subjectId && data.subjectId !== actualSubjectId) {
    throw new AppError(400, 'Provided subjectId does not match the selected topic');
  }
  if (data.chapterId && data.chapterId !== actualChapterId) {
    throw new AppError(400, 'Provided chapterId does not match the selected topic');
  }
  return topic;
}

function extractTopicContext(video) {
  const t = video.topic;
  const c = t.chapter;
  const s = c.subject;
  const g = s.gradeLevel;
  const b = g.board;
  return {
    topicId: t.id,
    topicTitle: t.title,
    chapterId: c.id,
    chapterTitle: c.title,
    subjectId: s.id,
    subjectName: s.name,
    subjectCode: s.code,
    gradeLevelId: g.id,
    gradeLevelName: g.name,
    gradeNumber: g.gradeNumber,
    boardId: b.id,
    boardName: b.name,
    boardCode: b.code,
  };
}

async function assertCanViewVideo(video, schoolId, actor) {
  if (!video || video.schoolId !== schoolId) {
    throw new AppError(404, 'AiVideo not found');
  }
  const isLearnerOrParent = actor.role === 'student' || actor.role === 'parent';
  if (isLearnerOrParent && video.status !== 'published') {
    throw new AppError(404, 'AiVideo not found');
  }

  if (actor.role !== 'super_admin') {
    const schoolBoardId = await getSchoolBoardId(schoolId);
    const vidBoardId = video.topic.chapter.subject.gradeLevel.boardId;
    if (!schoolBoardId || vidBoardId !== schoolBoardId) {
      throw new AppError(403, 'Access denied to AI video from another board');
    }
    const vidGradeId = video.topic.chapter.subject.gradeLevelId;
    if (actor.role === 'student') {
      const studentGradeId = await getStudentGradeLevelId(actor);
      if (!studentGradeId || vidGradeId !== studentGradeId) {
        throw new AppError(403, 'Students can only access AI videos for their assigned grade level');
      }
    } else if (actor.role === 'parent') {
      const { gradeLevelIds } = await getParentLinkedScopes(actor.id, schoolId);
      if (!gradeLevelIds.includes(vidGradeId)) {
        throw new AppError(403, 'Access denied to AI video for an unrelated grade level');
      }
    }
  }
}

async function listAiVideos(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const isLearnerOrParent = actor.role === 'student' || actor.role === 'parent';

  let boardIdFilter = query.boardId || null;
  let gradeLevelFilter = query.gradeLevelId || null;

  if (actor.role !== 'super_admin') {
    const schoolBoardId = await getSchoolBoardId(schoolId);
    if (!schoolBoardId) return paginatedResponse([], 0, { page, limit });
    if (boardIdFilter && boardIdFilter !== schoolBoardId) {
      throw new AppError(403, 'Access denied to AI videos from another board');
    }
    boardIdFilter = schoolBoardId;

    if (actor.role === 'student') {
      const studentGradeId = await getStudentGradeLevelId(actor);
      if (!studentGradeId) return paginatedResponse([], 0, { page, limit });
      if (gradeLevelFilter && gradeLevelFilter !== studentGradeId) {
        throw new AppError(403, 'Students can only access AI videos for their assigned grade level');
      }
      gradeLevelFilter = studentGradeId;
    } else if (actor.role === 'parent') {
      const { gradeLevelIds } = await getParentLinkedScopes(actor.id, schoolId);
      if (gradeLevelIds.length === 0) return paginatedResponse([], 0, { page, limit });
      if (gradeLevelFilter) {
        if (!gradeLevelIds.includes(gradeLevelFilter)) {
          throw new AppError(403, 'Access denied to AI videos for an unrelated grade level');
        }
      } else {
        gradeLevelFilter = { in: gradeLevelIds };
      }
    }
  }

  const where = {
    schoolId,
    ...(query.topicId ? { topicId: query.topicId } : {}),
    ...(isLearnerOrParent
      ? { status: 'published' }
      : query.status
        ? { status: query.status }
        : {}),
    ...(!isLearnerOrParent && query.jobStatus ? { jobStatus: query.jobStatus } : {}),
    ...(query.chapterId || query.subjectId || gradeLevelFilter || boardIdFilter
      ? {
          topic: {
            ...(query.chapterId ? { chapterId: query.chapterId } : {}),
            ...(query.subjectId || gradeLevelFilter || boardIdFilter
              ? {
                  chapter: {
                    ...(query.subjectId ? { subjectId: query.subjectId } : {}),
                    ...(gradeLevelFilter || boardIdFilter
                      ? {
                          subject: {
                            ...(gradeLevelFilter ? { gradeLevelId: gradeLevelFilter } : {}),
                            ...(boardIdFilter ? { gradeLevel: { boardId: boardIdFilter } } : {}),
                          },
                        }
                      : {}),
                  },
                }
              : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.aiVideo.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: AI_VIDEO_INCLUDE,
    }),
    prisma.aiVideo.count({ where }),
  ]);

  return paginatedResponse(items.map(formatAiVideo), total, { page, limit });
}

async function getAiVideoById(id, schoolId, actor) {
  const video = await prisma.aiVideo.findFirst({
    where: { id, schoolId },
    include: AI_VIDEO_INCLUDE,
  });
  await assertCanViewVideo(video, schoolId, actor);
  return formatAiVideo(video);
}

async function createAiVideo(schoolId, data, actor, ipAddress) {
  await assertTopicHierarchy(data, schoolId);
  await assertStoredFileValidForVideo(data.storedFileId, schoolId);

  const video = await prisma.$transaction(async (tx) => {
    const created = await tx.aiVideo.create({
      data: {
        schoolId,
        topicId: data.topicId,
        createdById: actor.id,
        title: data.title,
        videoUrl: data.videoUrl ?? null,
        storedFileId: data.storedFileId ?? null,
        script: data.script ?? null,
        storyboard: data.storyboard ?? undefined,
        durationSeconds: data.durationSeconds ?? null,
        format: data.format ?? null,
        thumbnailUrl: data.thumbnailUrl ?? null,
        streamingManifestUrl: data.streamingManifestUrl ?? null,
        status: 'draft',
        jobStatus: 'idle',
      },
      include: AI_VIDEO_INCLUDE,
    });

    if (data.tokensUsed > 0) {
      await tx.aiUsageLog.create({
        data: {
          schoolId,
          userId: actor.id,
          feature: 'video',
          tokensUsed: data.tokensUsed,
        },
      });
    }
    return created;
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_CREATED',
    entityType: 'AiVideo',
    entityId: video.id,
    metadata: { hasVideoUrl: Boolean(video.videoUrl), hasScript: Boolean(video.script) },
    ipAddress,
  });

  return formatAiVideo(video);
}

async function generateScript(id, schoolId, data, actor, ipAddress) {
  const video = await prisma.aiVideo.findFirst({ where: { id, schoolId }, include: AI_VIDEO_INCLUDE });
  if (!video) throw new AppError(404, 'AiVideo not found');
  if (video.status !== 'draft') {
    throw new AppError(400, 'Scripts can only be generated for draft AI videos');
  }
  if (actor.role === 'teacher' && video.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only generate scripts for their own draft AI videos');
  }

  const quota = await getSchoolMonthlyAiUsage(schoolId);
  if (quota.remainingTokens <= 0) {
    throw new AppError(429, 'School monthly AI token quota exceeded');
  }

  const topicContext = extractTopicContext(video);
  let generated;
  try {
    generated = await generateScriptAndStoryboard({
      schoolId,
      topicContext,
      targetDurationSeconds: data.targetDurationSeconds,
      instructions: data.instructions,
    });
  } catch (err) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'AI_VIDEO_SCRIPT_FAILED',
      entityType: 'AiVideo',
      entityId: id,
      metadata: { statusCode: err.statusCode || 502 },
      ipAddress,
    });
    throw err;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.aiVideo.update({
      where: { id },
      data: {
        script: generated.script,
        storyboard: generated.storyboard,
        durationSeconds: generated.storyboard.estimatedDurationSeconds || video.durationSeconds,
        scriptApproved: false,
        scriptApprovedById: null,
        scriptApprovedAt: null,
      },
      include: AI_VIDEO_INCLUDE,
    });
    if (generated.tokensUsed > 0) {
      await tx.aiUsageLog.create({
        data: {
          schoolId,
          userId: actor.id,
          feature: 'video',
          tokensUsed: generated.tokensUsed,
        },
      });
    }
    return row;
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_SCRIPT_GENERATED',
    entityType: 'AiVideo',
    entityId: id,
    metadata: {
      provider: generated.provider,
      model: generated.model,
      tokensUsed: generated.tokensUsed,
      sceneCount: generated.storyboard.scenes.length,
      sourceCount: generated.sources.length,
    },
    ipAddress,
  });

  return {
    video: formatAiVideo(updated),
    sources: generated.sources,
    provider: generated.provider,
    model: generated.model,
    tokensUsed: generated.tokensUsed,
  };
}

async function approveScript(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('aiVideo', id, schoolId, 'AiVideo');
  if (existing.status !== 'draft') {
    throw new AppError(400, 'Scripts can only be approved on draft AI videos');
  }
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only approve scripts for their own AI videos');
  }
  if (!existing.script || !existing.script.trim()) {
    throw new AppError(400, 'Cannot approve script: no script has been created or generated yet');
  }

  const updated = await prisma.aiVideo.update({
    where: { id },
    data: {
      scriptApproved: true,
      scriptApprovedById: actor.id,
      scriptApprovedAt: new Date(),
    },
    include: AI_VIDEO_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_SCRIPT_APPROVED',
    entityType: 'AiVideo',
    entityId: id,
    ipAddress,
  });

  return formatAiVideo(updated);
}

async function executeRenderSubmission(video, schoolId, actor, ipAddress, isRetry = false) {
  if (!video.script || !video.script.trim()) {
    throw new AppError(400, 'A script is required before initiating video generation');
  }

  let provider;
  try {
    provider = getVideoProvider();
  } catch (err) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'AI_VIDEO_PROVIDER_UNAVAILABLE',
      entityType: 'AiVideo',
      entityId: video.id,
      metadata: { isRetry, statusCode: err.statusCode || 503 },
      ipAddress,
    });
    throw err;
  }

  const topicContext = extractTopicContext(video);
  const now = new Date();
  const nextRetryCount = isRetry ? video.retryCount + 1 : video.retryCount;

  let result;
  try {
    result = await provider.submitJob({
      title: video.title,
      script: video.script,
      storyboard: video.storyboard || null,
      topicContext,
      durationTargetSeconds: video.durationSeconds || 120,
    });
  } catch (err) {
    const safeMsg = String(err?.message || 'Video generation failed').slice(0, 500);
    await prisma.aiVideo.update({
      where: { id: video.id },
      data: {
        jobStatus: 'failed',
        provider: provider.name,
        errorMessage: safeMsg,
        retryCount: nextRetryCount,
        lastAttemptAt: now,
      },
    });
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'AI_VIDEO_JOB_FAILED',
      entityType: 'AiVideo',
      entityId: video.id,
      metadata: { provider: provider.name, isRetry, retryCount: nextRetryCount, statusCode: err.statusCode || 502 },
      ipAddress,
    });
    throw err;
  }

  const updated = await prisma.aiVideo.update({
    where: { id: video.id },
    data: {
      jobStatus: result.status || 'queued',
      provider: provider.name,
      externalJobId: result.externalJobId,
      errorMessage: result.errorMessage || null,
      retryCount: nextRetryCount,
      lastAttemptAt: now,
      ...(result.videoUrl ? { videoUrl: result.videoUrl } : {}),
      ...(result.thumbnailUrl ? { thumbnailUrl: result.thumbnailUrl } : {}),
      ...(result.streamingManifestUrl ? { streamingManifestUrl: result.streamingManifestUrl } : {}),
      ...(result.durationSeconds ? { durationSeconds: result.durationSeconds } : {}),
      ...(result.format ? { format: result.format } : {}),
    },
    include: AI_VIDEO_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: isRetry ? 'AI_VIDEO_JOB_RETRIED' : 'AI_VIDEO_JOB_SUBMITTED',
    entityType: 'AiVideo',
    entityId: video.id,
    metadata: { provider: provider.name, jobStatus: updated.jobStatus, retryCount: updated.retryCount },
    ipAddress,
  });

  return formatAiVideo(updated);
}

async function submitRenderJob(id, schoolId, actor, ipAddress) {
  const video = await prisma.aiVideo.findFirst({ where: { id, schoolId }, include: AI_VIDEO_INCLUDE });
  if (!video) throw new AppError(404, 'AiVideo not found');
  if (video.status !== 'draft') {
    throw new AppError(400, 'Video generation jobs can only be started for draft AI videos');
  }
  if (actor.role === 'teacher' && video.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only start video generation for their own draft AI videos');
  }
  if (video.jobStatus === 'queued' || video.jobStatus === 'generating') {
    throw new AppError(409, 'A video generation job is already in progress');
  }
  return executeRenderSubmission(video, schoolId, actor, ipAddress, false);
}

async function retryRenderJob(id, schoolId, actor, ipAddress) {
  const video = await prisma.aiVideo.findFirst({ where: { id, schoolId }, include: AI_VIDEO_INCLUDE });
  if (!video) throw new AppError(404, 'AiVideo not found');
  if (video.status !== 'draft') {
    throw new AppError(400, 'Only draft AI videos can retry generation');
  }
  if (actor.role === 'teacher' && video.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only retry generation for their own AI videos');
  }
  if (video.jobStatus !== 'failed') {
    throw new AppError(400, 'Only failed video generation jobs can be retried');
  }
  if (video.retryCount >= env.aiVideoMaxRetries) {
    throw new AppError(400, `Maximum retry limit (${env.aiVideoMaxRetries}) reached`);
  }
  return executeRenderSubmission(video, schoolId, actor, ipAddress, true);
}

async function refreshJobStatus(id, schoolId, actor, ipAddress) {
  const video = await prisma.aiVideo.findFirst({ where: { id, schoolId }, include: AI_VIDEO_INCLUDE });
  if (!video) throw new AppError(404, 'AiVideo not found');
  if (!video.externalJobId) {
    throw new AppError(400, 'No external video generation job is associated with this record');
  }
  const provider = getVideoProvider();
  const statusResult = await provider.getJobStatus(video.externalJobId);

  const updated = await prisma.aiVideo.update({
    where: { id },
    data: {
      jobStatus: statusResult.status,
      errorMessage: statusResult.status === 'failed' ? statusResult.errorMessage || 'Generation failed' : null,
      ...(statusResult.videoUrl ? { videoUrl: statusResult.videoUrl } : {}),
      ...(statusResult.thumbnailUrl ? { thumbnailUrl: statusResult.thumbnailUrl } : {}),
      ...(statusResult.streamingManifestUrl ? { streamingManifestUrl: statusResult.streamingManifestUrl } : {}),
      ...(statusResult.durationSeconds ? { durationSeconds: statusResult.durationSeconds } : {}),
      ...(statusResult.format ? { format: statusResult.format } : {}),
    },
    include: AI_VIDEO_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_JOB_POLLED',
    entityType: 'AiVideo',
    entityId: id,
    metadata: { provider: provider.name, jobStatus: updated.jobStatus },
    ipAddress,
  });

  return formatAiVideo(updated);
}

async function updateAiVideo(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('aiVideo', id, schoolId, 'AiVideo');
  if (existing.status !== 'draft') {
    throw new AppError(400, 'Only draft AI videos can be edited');
  }
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only edit their own draft AI videos');
  }
  if (data.storedFileId) {
    await assertStoredFileValidForVideo(data.storedFileId, schoolId);
  }

  const scriptEdited = data.script !== undefined && data.script !== existing.script;
  const updated = await prisma.aiVideo.update({
    where: { id },
    data: {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.videoUrl !== undefined ? { videoUrl: data.videoUrl } : {}),
      ...(data.storedFileId !== undefined ? { storedFileId: data.storedFileId } : {}),
      ...(data.script !== undefined ? { script: data.script } : {}),
      ...(data.storyboard !== undefined ? { storyboard: data.storyboard } : {}),
      ...(data.durationSeconds !== undefined ? { durationSeconds: data.durationSeconds } : {}),
      ...(data.format !== undefined ? { format: data.format } : {}),
      ...(data.thumbnailUrl !== undefined ? { thumbnailUrl: data.thumbnailUrl } : {}),
      ...(data.streamingManifestUrl !== undefined ? { streamingManifestUrl: data.streamingManifestUrl } : {}),
      ...(data.reviewNotes !== undefined ? { reviewNotes: data.reviewNotes } : {}),
      ...(scriptEdited ? { scriptApproved: false, scriptApprovedById: null, scriptApprovedAt: null } : {}),
    },
    include: AI_VIDEO_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_UPDATED',
    entityType: 'AiVideo',
    entityId: id,
    ipAddress,
  });
  return formatAiVideo(updated);
}

async function approveAiVideo(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('aiVideo', id, schoolId, 'AiVideo');
  if (existing.status !== 'draft') {
    throw new AppError(400, `Cannot approve AI video with status '${existing.status}'`);
  }
  if (!existing.videoUrl && !existing.storedFileId) {
    throw new AppError(400, 'AI video must have a rendered video URL or stored file before approval');
  }

  const updated = await prisma.aiVideo.update({
    where: { id },
    data: {
      status: 'approved',
      approvedById: actor.id,
      approvedAt: new Date(),
      rejectedById: null,
      rejectedAt: null,
    },
    include: AI_VIDEO_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_APPROVED',
    entityType: 'AiVideo',
    entityId: id,
    ipAddress,
  });
  return formatAiVideo(updated);
}

async function rejectAiVideo(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('aiVideo', id, schoolId, 'AiVideo');
  if (existing.status !== 'draft') {
    throw new AppError(400, `Cannot reject AI video with status '${existing.status}'`);
  }
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only reject their own draft AI videos');
  }

  const updated = await prisma.aiVideo.update({
    where: { id },
    data: {
      status: 'rejected',
      reviewNotes: data.reason,
      rejectedById: actor.id,
      rejectedAt: new Date(),
    },
    include: AI_VIDEO_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_REJECTED',
    entityType: 'AiVideo',
    entityId: id,
    metadata: { reasonLength: data.reason.length },
    ipAddress,
  });
  return formatAiVideo(updated);
}

async function reopenAiVideo(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('aiVideo', id, schoolId, 'AiVideo');
  if (existing.status !== 'rejected') {
    throw new AppError(400, 'Only rejected AI videos can be reopened as draft');
  }
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only reopen their own rejected AI videos');
  }

  const updated = await prisma.aiVideo.update({
    where: { id },
    data: { status: 'draft' },
    include: AI_VIDEO_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_REOPENED',
    entityType: 'AiVideo',
    entityId: id,
    ipAddress,
  });
  return formatAiVideo(updated);
}

async function createLinkedStudyMaterialTx(tx, video, actor, status = 'published') {
  const resolvedUrl = video.videoUrl || (video.storedFileId ? `/api/v1/files/${video.storedFileId}/download` : null);
  if (!resolvedUrl) {
    throw new AppError(400, 'AI video has no video URL or stored file to link to StudyMaterial');
  }
  const now = new Date();
  return tx.studyMaterial.create({
    data: {
      schoolId: video.schoolId,
      topicId: video.topicId,
      createdById: actor.id,
      storedFileId: video.storedFileId ?? null,
      title: video.title,
      type: 'video',
      url: resolvedUrl,
      description: video.script ? video.script.slice(0, 900) : null,
      status,
      publishedAt: status === 'published' ? now : null,
    },
  });
}

async function publishAiVideo(id, schoolId, options, actor, ipAddress) {
  const existing = await assertSchoolRecord('aiVideo', id, schoolId, 'AiVideo');
  if (existing.status !== 'approved') {
    throw new AppError(400, 'AI video must be approved before publishing');
  }
  if (!existing.videoUrl && !existing.storedFileId) {
    throw new AppError(400, 'AI video must have a rendered video URL or stored file before publishing');
  }

  const publishAsStudyMaterial = Boolean(options?.publishAsStudyMaterial);

  const updated = await prisma.$transaction(async (tx) => {
    let studyMaterialId = existing.studyMaterialId;
    if (publishAsStudyMaterial && !studyMaterialId) {
      const mat = await createLinkedStudyMaterialTx(tx, existing, actor, 'published');
      studyMaterialId = mat.id;
    }
    return tx.aiVideo.update({
      where: { id },
      data: {
        status: 'published',
        publishedAt: new Date(),
        studyMaterialId,
      },
      include: AI_VIDEO_INCLUDE,
    });
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_PUBLISHED',
    entityType: 'AiVideo',
    entityId: id,
    metadata: { linkedStudyMaterial: Boolean(updated.studyMaterialId) },
    ipAddress,
  });
  return formatAiVideo(updated);
}

async function linkToStudyMaterial(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('aiVideo', id, schoolId, 'AiVideo');
  if (!['approved', 'published'].includes(existing.status)) {
    throw new AppError(400, 'Only approved or published AI videos can be linked as study materials');
  }
  if (existing.studyMaterialId) {
    const hydrated = await prisma.aiVideo.findUnique({ where: { id }, include: AI_VIDEO_INCLUDE });
    return formatAiVideo(hydrated);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const matStatus = existing.status === 'published' ? 'published' : 'draft';
    const mat = await createLinkedStudyMaterialTx(tx, existing, actor, matStatus);
    return tx.aiVideo.update({
      where: { id },
      data: { studyMaterialId: mat.id },
      include: AI_VIDEO_INCLUDE,
    });
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_LINKED_STUDY_MATERIAL',
    entityType: 'AiVideo',
    entityId: id,
    metadata: { studyMaterialId: updated.studyMaterialId },
    ipAddress,
  });

  return formatAiVideo(updated);
}

async function deleteAiVideo(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('aiVideo', id, schoolId, 'AiVideo');
  if (actor.role === 'teacher' && (existing.createdById !== actor.id || !['draft', 'rejected'].includes(existing.status))) {
    throw new AppError(403, 'Teachers can only delete their own draft or rejected AI videos');
  }

  await prisma.aiVideo.delete({ where: { id } });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_VIDEO_DELETED',
    entityType: 'AiVideo',
    entityId: id,
    ipAddress,
  });
}

module.exports = {
  getCapabilities,
  listAiVideos,
  getAiVideoById,
  createAiVideo,
  generateScript,
  approveScript,
  submitRenderJob,
  retryRenderJob,
  refreshJobStatus,
  updateAiVideo,
  approveAiVideo,
  rejectAiVideo,
  reopenAiVideo,
  publishAiVideo,
  linkToStudyMaterial,
  deleteAiVideo,
};
