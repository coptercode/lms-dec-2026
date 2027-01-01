const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertSchoolRecord } = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { assertTopicAccessible } = require('../study-materials/studyMaterials.service');
const { TUTOR_MODES } = require('./aiTutor.schema');
const { getAiTutorProvider, getProviderStatus } = require('./providers');
const { getRagCapabilities, retrieveCurriculumContext } = require('./rag.service');
const { buildSystemPrompt } = require('./promptBuilder');

const HISTORY_WINDOW = 10;

function getTutorStatus() {
  return {
    ...getProviderStatus(),
    rag: getRagCapabilities(),
    modes: TUTOR_MODES,
  };
}

async function getSchoolMonthlyAiUsage(schoolId) {
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [school, agg] = await Promise.all([
    prisma.school.findUnique({ where: { id: schoolId }, select: { aiTokenLimit: true, aiDailyMessageLimit: true } }),
    prisma.aiUsageLog.aggregate({
      where: { schoolId, createdAt: { gte: startOfMonth } },
      _sum: { tokensUsed: true },
    }),
  ]);

  if (!school) throw new AppError(404, 'School not found');
  const tokensUsed = agg._sum.tokensUsed || 0;
  return {
    aiTokenLimit: school.aiTokenLimit,
    aiDailyMessageLimit: school.aiDailyMessageLimit,
    tokensUsedThisMonth: tokensUsed,
    remainingTokens: Math.max(0, school.aiTokenLimit - tokensUsed),
  };
}

async function getUsageBreakdown(schoolId) {
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [summary, byFeatureRaw, byUserRaw] = await Promise.all([
    getSchoolMonthlyAiUsage(schoolId),
    prisma.aiUsageLog.groupBy({
      by: ['feature'],
      where: { schoolId, createdAt: { gte: startOfMonth } },
      _sum: { tokensUsed: true },
      _count: { id: true },
    }),
    prisma.aiUsageLog.groupBy({
      by: ['userId'],
      where: { schoolId, createdAt: { gte: startOfMonth }, userId: { not: null } },
      _sum: { tokensUsed: true },
      _count: { id: true },
      orderBy: { _sum: { tokensUsed: 'desc' } },
      take: 50,
    }),
  ]);

  const userIds = byUserRaw.map((r) => r.userId).filter(Boolean);
  const users =
    userIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, email: true, role: true },
        })
      : [];
  const userMap = new Map(users.map((u) => [u.id, u]));

  return {
    ...summary,
    byFeature: byFeatureRaw.map((r) => ({
      feature: r.feature,
      requestsCount: r._count.id,
      tokensUsed: r._sum.tokensUsed || 0,
    })),
    byUser: byUserRaw.map((r) => ({
      user: userMap.get(r.userId) || { id: r.userId, fullName: 'Unknown', role: 'student' },
      requestsCount: r._count.id,
      tokensUsed: r._sum.tokensUsed || 0,
    })),
  };
}

async function updateAiLimits(schoolId, data, actor, ipAddress) {
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } });
  if (!school) throw new AppError(404, 'School not found');

  const updated = await prisma.school.update({
    where: { id: schoolId },
    data: {
      ...(data.aiTokenLimit !== undefined ? { aiTokenLimit: data.aiTokenLimit } : {}),
      ...(data.aiDailyMessageLimit !== undefined ? { aiDailyMessageLimit: data.aiDailyMessageLimit } : {}),
    },
    select: { id: true, name: true, aiTokenLimit: true, aiDailyMessageLimit: true },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'AI_LIMITS_UPDATED',
    entityType: 'School',
    entityId: schoolId,
    metadata: {
      aiTokenLimit: updated.aiTokenLimit,
      aiDailyMessageLimit: updated.aiDailyMessageLimit,
    },
    ipAddress,
  });

  return updated;
}

async function getStudentAcademicContext(schoolId, actor) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { boardId: true, board: { select: { id: true, name: true, code: true } } },
  });

  let gradeLevel = null;
  if (actor?.studentProfile?.sectionId) {
    const section = await prisma.section.findUnique({
      where: { id: actor.studentProfile.sectionId },
      select: {
        id: true,
        classRoom: {
          select: {
            gradeLevelId: true,
            gradeLevel: { select: { id: true, gradeNumber: true, name: true, boardId: true } },
          },
        },
      },
    });
    gradeLevel = section?.classRoom?.gradeLevel || null;
  }

  return {
    boardId: school?.boardId || null,
    boardName: school?.board?.name || null,
    boardCode: school?.board?.code || null,
    gradeLevelId: gradeLevel?.id || null,
    gradeLevelName: gradeLevel?.name || null,
    gradeNumber: gradeLevel?.gradeNumber || null,
  };
}

async function getStudentPerformanceSnapshot(studentId, subjectId) {
  if (!studentId) return null;

  const [progressions, attempts] = await Promise.all([
    prisma.chapterProgression.findMany({
      where: {
        studentId,
        status: 'locked',
        ...(subjectId ? { chapter: { subjectId } } : {}),
      },
      take: 5,
      orderBy: { updatedAt: 'desc' },
      select: { chapter: { select: { title: true, subject: { select: { name: true } } } } },
    }),
    prisma.assessmentAttempt.findMany({
      where: {
        studentId,
        status: 'graded',
        ...(subjectId ? { assessment: { subjectId } } : {}),
      },
      take: 10,
      orderBy: { submittedAt: 'desc' },
      select: {
        percentage: true,
        assessment: { select: { subject: { select: { name: true } } } },
      },
    }),
  ]);

  if (progressions.length === 0 && attempts.length === 0) {
    return null;
  }

  const gradedAttemptsCount = attempts.length;
  const recentAveragePercentage =
    gradedAttemptsCount > 0
      ? Number((attempts.reduce((sum, a) => sum + Number(a.percentage || 0), 0) / gradedAttemptsCount).toFixed(2))
      : null;

  const subjectScores = new Map();
  for (const a of attempts) {
    const name = a.assessment?.subject?.name;
    if (!name) continue;
    const entry = subjectScores.get(name) || { sum: 0, count: 0 };
    entry.sum += Number(a.percentage || 0);
    entry.count += 1;
    subjectScores.set(name, entry);
  }
  const weakSubjects = [];
  for (const [name, entry] of subjectScores.entries()) {
    if (entry.count > 0 && entry.sum / entry.count <= 70) {
      weakSubjects.push(name);
    }
  }

  return {
    recentAveragePercentage,
    gradedAttemptsCount,
    lockedChapters: progressions.map((p) => `${p.chapter.subject.name}: ${p.chapter.title}`),
    weakSubjects,
  };
}

async function listSessions(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    schoolId,
    ...(actor.role === 'student'
      ? { studentId: actor.studentProfile?.id || '__none__' }
      : query.studentId
        ? { studentId: query.studentId }
        : {}),
    ...(query.topicId ? { topicId: query.topicId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.aiTutorSession.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: 'desc' },
      include: {
        topic: {
          select: {
            id: true,
            title: true,
            chapter: { select: { id: true, title: true, subject: { select: { id: true, name: true, code: true } } } },
          },
        },
        _count: { select: { messages: true } },
      },
    }),
    prisma.aiTutorSession.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function getSessionById(sessionId, schoolId, actor) {
  const session = await assertSchoolRecord('aiTutorSession', sessionId, schoolId, 'AiTutorSession');
  if (actor.role === 'student' && session.studentId !== actor.studentProfile?.id) {
    throw new AppError(403, 'Access denied to this AI tutor session');
  }

  return prisma.aiTutorSession.findUnique({
    where: { id: session.id },
    include: {
      topic: {
        select: {
          id: true,
          title: true,
          contentSummary: true,
          chapter: { select: { id: true, title: true, subject: { select: { id: true, name: true, code: true } } } },
        },
      },
      _count: { select: { messages: true } },
    },
  });
}

async function createSession(schoolId, data, actor, ipAddress) {
  if (!actor.studentProfile?.id) {
    throw new AppError(403, 'Only students with a student profile can start AI tutor sessions');
  }

  if (data.topicId) {
    const topic = await assertTopicAccessible(data.topicId, schoolId);
    const studentCtx = await getStudentAcademicContext(schoolId, actor);
    if (!studentCtx.gradeLevelId || topic.chapter.subject.gradeLevelId !== studentCtx.gradeLevelId) {
      throw new AppError(403, 'Students can only start AI tutor sessions for topics in their assigned grade level');
    }
  }

  const session = await prisma.aiTutorSession.create({
    data: {
      schoolId,
      studentId: actor.studentProfile.id,
      topicId: data.topicId || null,
      title: data.title,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_TUTOR_SESSION_CREATED',
    entityType: 'AiTutorSession',
    entityId: session.id,
    metadata: { hasTopic: Boolean(session.topicId) },
    ipAddress,
  });

  return session;
}

async function deleteSession(sessionId, schoolId, actor, ipAddress) {
  const session = await assertSchoolRecord('aiTutorSession', sessionId, schoolId, 'AiTutorSession');
  if (actor.role === 'student' && session.studentId !== actor.studentProfile?.id) {
    throw new AppError(403, 'Access denied to this AI tutor session');
  }

  await prisma.aiTutorSession.delete({ where: { id: sessionId } });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_TUTOR_SESSION_DELETED',
    entityType: 'AiTutorSession',
    entityId: sessionId,
    ipAddress,
  });
}

async function listMessages(sessionId, schoolId, actor) {
  const session = await assertSchoolRecord('aiTutorSession', sessionId, schoolId, 'AiTutorSession');
  if (actor.role === 'student' && session.studentId !== actor.studentProfile?.id) {
    throw new AppError(403, 'Access denied to this AI tutor session');
  }

  return prisma.aiTutorMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: 'asc' },
  });
}

function estimateFallbackTokens(text) {
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

async function sendMessage(sessionId, schoolId, payload, actor, ipAddress) {
  const content = typeof payload === 'string' ? payload : payload.content;
  const mode = typeof payload === 'object' && payload.mode ? payload.mode : 'doubt';

  const session = await assertSchoolRecord('aiTutorSession', sessionId, schoolId, 'AiTutorSession');
  if (actor.role === 'student' && session.studentId !== actor.studentProfile?.id) {
    throw new AppError(403, 'Access denied to this AI tutor session');
  }

  const quota = await getSchoolMonthlyAiUsage(schoolId);
  if (quota.remainingTokens <= 0) {
    throw new AppError(429, 'School monthly AI token quota exceeded');
  }

  if (quota.aiDailyMessageLimit && quota.aiDailyMessageLimit > 0) {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const todayCount = await prisma.aiTutorMessage.count({
      where: {
        sender: 'student',
        createdAt: { gte: startOfDay },
        session: { schoolId, studentId: session.studentId },
      },
    });
    if (todayCount >= quota.aiDailyMessageLimit) {
      throw new AppError(
        429,
        `Daily AI Tutor message limit (${quota.aiDailyMessageLimit}) reached for today. Please try again tomorrow.`
      );
    }
  }

  // Require a genuinely configured LLM provider; never fake an AI response.
  let provider;
  try {
    provider = getAiTutorProvider();
  } catch (err) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'AI_TUTOR_PROVIDER_UNAVAILABLE',
      entityType: 'AiTutorSession',
      entityId: sessionId,
      metadata: { mode, statusCode: err.statusCode || 503 },
      ipAddress,
    });
    throw err;
  }

  const [studentContext, topicRecord, recentHistory] = await Promise.all([
    getStudentAcademicContext(schoolId, actor),
    session.topicId
      ? prisma.topic.findUnique({
          where: { id: session.topicId },
          select: {
            id: true,
            title: true,
            contentSummary: true,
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
                    schoolId: true,
                    gradeLevelId: true,
                    gradeLevel: { select: { boardId: true } },
                  },
                },
              },
            },
          },
        })
      : Promise.resolve(null),
    prisma.aiTutorMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_WINDOW,
      select: { sender: true, content: true },
    }),
  ]);

  let topicContext = null;
  if (topicRecord) {
    const validSchool = !topicRecord.chapter.subject.schoolId || topicRecord.chapter.subject.schoolId === schoolId;
    const validBoard = !studentContext.boardId || topicRecord.chapter.subject.gradeLevel.boardId === studentContext.boardId;
    const validGrade = !studentContext.gradeLevelId || topicRecord.chapter.subject.gradeLevelId === studentContext.gradeLevelId;
    if (validSchool && validBoard && validGrade) {
      topicContext = {
        topicId: topicRecord.id,
        topicTitle: topicRecord.title,
        contentSummary: topicRecord.contentSummary,
        chapterId: topicRecord.chapter.id,
        chapterTitle: topicRecord.chapter.title,
        subjectId: topicRecord.chapter.subject.id,
        subjectName: topicRecord.chapter.subject.name,
        subjectCode: topicRecord.chapter.subject.code,
      };
    }
  }

  const [ragResult, performanceSummary] = await Promise.all([
    retrieveCurriculumContext({
      schoolId,
      boardId: studentContext.boardId,
      gradeLevelId: studentContext.gradeLevelId,
      topicId: topicContext?.topicId || null,
      chapterId: topicContext?.chapterId || null,
      subjectId: topicContext?.subjectId || null,
      query: `${topicContext?.topicTitle || ''} ${content}`.trim(),
    }),
    getStudentPerformanceSnapshot(session.studentId, topicContext?.subjectId || null),
  ]);

  const systemPrompt = buildSystemPrompt({
    mode,
    studentContext,
    topicContext,
    performanceSummary,
    ragChunks: ragResult.chunks,
  });

  const conversationMessages = recentHistory
    .slice()
    .reverse()
    .map((m) => ({
      role: m.sender === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));
  conversationMessages.push({ role: 'user', content });

  let llmResult;
  try {
    llmResult = await provider.generateResponse({
      systemPrompt,
      messages: conversationMessages,
    });
  } catch (err) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'AI_TUTOR_PROVIDER_ERROR',
      entityType: 'AiTutorSession',
      entityId: sessionId,
      metadata: {
        provider: provider.name,
        mode,
        statusCode: err.statusCode || 502,
      },
      ipAddress,
    });
    throw err;
  }

  const studentTokens = Number(llmResult.promptTokens) || estimateFallbackTokens(content);
  const assistantTokens = Number(llmResult.completionTokens) || estimateFallbackTokens(llmResult.content);
  const totalTokens = Number(llmResult.totalTokens) || studentTokens + assistantTokens;

  const saved = await prisma.$transaction(async (tx) => {
    const studentMsg = await tx.aiTutorMessage.create({
      data: { sessionId, sender: 'student', content, mode, tokenCount: studentTokens },
    });
    const assistantMsg = await tx.aiTutorMessage.create({
      data: { sessionId, sender: 'assistant', content: llmResult.content, mode, tokenCount: assistantTokens },
    });
    await tx.aiUsageLog.create({
      data: { schoolId, userId: actor.id, feature: 'tutor', tokensUsed: totalTokens },
    });
    await tx.aiTutorSession.update({
      where: { id: sessionId },
      data: { updatedAt: new Date() },
    });

    return { studentMessage: studentMsg, assistantMessage: assistantMsg };
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'AI_TUTOR_MESSAGE_SENT',
    entityType: 'AiTutorSession',
    entityId: sessionId,
    metadata: {
      mode,
      provider: llmResult.provider || provider.name,
      model: llmResult.model || provider.model,
      tokensUsed: totalTokens,
      sourceCount: ragResult.sources.length,
      retrievalMode: ragResult.retrievalMode,
    },
    ipAddress,
  });

  return {
    studentMessage: saved.studentMessage,
    assistantMessage: saved.assistantMessage,
    tokensUsed: totalTokens,
    provider: llmResult.provider || provider.name,
    model: llmResult.model || provider.model,
    usage: {
      promptTokens: studentTokens,
      completionTokens: assistantTokens,
      totalTokens,
    },
    mode,
    sources: ragResult.sources,
    rag: {
      retrievalMode: ragResult.retrievalMode,
      totalMaterialsConsidered: ragResult.totalMaterialsConsidered,
      vectorSearchConfigured: ragResult.vectorSearchConfigured,
    },
  };
}

module.exports = {
  getTutorStatus,
  getSchoolMonthlyAiUsage,
  getUsageBreakdown,
  updateAiLimits,
  listSessions,
  getSessionById,
  createSession,
  deleteSession,
  listMessages,
  sendMessage,
};
