const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  getTeacherAssignedScopes,
  getStudentScope,
  getParentLinkedScopes,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { computeAvailabilityStatus } = require('../content-assignments/contentAssignments.service');

const PROGRESS_INCLUDE = {
  student: {
    select: {
      id: true,
      admissionNo: true,
      sectionId: true,
      user: { select: { id: true, fullName: true } },
    },
  },
  studyMaterial: {
    select: {
      id: true,
      title: true,
      type: true,
      topic: {
        select: {
          id: true,
          title: true,
          chapter: { select: { id: true, title: true, subjectId: true } },
        },
      },
    },
  },
  aiVideo: {
    select: {
      id: true,
      title: true,
      durationSeconds: true,
      thumbnailUrl: true,
      topic: {
        select: {
          id: true,
          title: true,
          chapter: { select: { id: true, title: true, subjectId: true } },
        },
      },
    },
  },
};

function computeProgressState({
  watchedSeconds,
  durationSeconds,
  lastPositionSeconds,
  markCompleted,
  existingPercentage = 0,
  existingStatus = 'not_started',
  existingCompletedAt = null,
  now = new Date(),
}) {
  let completionPercentage = existingPercentage;
  if (markCompleted) {
    completionPercentage = 100;
  } else if (durationSeconds && durationSeconds > 0) {
    completionPercentage = Math.min(100, Math.round((watchedSeconds / durationSeconds) * 10000) / 100);
  }

  // Never regress completed status once completed
  if (existingStatus === 'completed') {
    return {
      completionPercentage: Math.max(completionPercentage, existingPercentage),
      status: 'completed',
      completedAt: existingCompletedAt || now,
    };
  }

  if (markCompleted || completionPercentage >= 95) {
    return {
      completionPercentage: markCompleted ? 100 : completionPercentage,
      status: 'completed',
      completedAt: existingCompletedAt || now,
    };
  }

  if (watchedSeconds > 0 || lastPositionSeconds > 0 || completionPercentage > 0) {
    return {
      completionPercentage,
      status: 'in_progress',
      completedAt: null,
    };
  }

  return {
    completionPercentage: 0,
    status: 'not_started',
    completedAt: null,
  };
}

async function assertStudentCanAccessContent(schoolId, actor, data) {
  const studentScope = await getStudentScope(actor.studentProfile, schoolId);
  if (!studentScope.sectionId || !studentScope.gradeLevelId) {
    throw new AppError(403, 'Student is not enrolled in an active section');
  }

  let content = null;
  let subject = null;
  let defaultDurationSeconds = null;

  if (data.contentKind === 'study_material') {
    content = await prisma.studyMaterial.findFirst({
      where: { id: data.studyMaterialId, schoolId },
      include: {
        topic: { include: { chapter: { include: { subject: { select: { id: true, gradeLevelId: true, isArchived: true } } } } } },
      },
    });
    if (!content) throw new AppError(404, 'Study material not found in this school');
    if (content.status !== 'published') throw new AppError(403, 'Study material is not published');
    subject = content.topic.chapter.subject;
  } else {
    content = await prisma.aiVideo.findFirst({
      where: { id: data.aiVideoId, schoolId },
      include: {
        topic: { include: { chapter: { include: { subject: { select: { id: true, gradeLevelId: true, isArchived: true } } } } } },
      },
    });
    if (!content) throw new AppError(404, 'AI video not found in this school');
    if (content.status !== 'published') throw new AppError(403, 'AI video is not published');
    subject = content.topic.chapter.subject;
    defaultDurationSeconds = content.durationSeconds ?? null;
  }

  if (subject.gradeLevelId !== studentScope.gradeLevelId) {
    throw new AppError(403, 'Access denied: content is outside your grade level');
  }

  // If explicit assignments exist for this content, verify student/section is assigned and within availability window
  const assignmentWhere = {
    schoolId,
    contentKind: data.contentKind,
    ...(data.contentKind === 'study_material'
      ? { studyMaterialId: data.studyMaterialId }
      : { aiVideoId: data.aiVideoId }),
  };
  const allAssignments = await prisma.contentAssignment.findMany({ where: assignmentWhere });
  if (allAssignments.length > 0) {
    const matching = allAssignments.filter(
      (a) => a.studentId === actor.studentProfile.id || a.sectionId === studentScope.sectionId
    );
    if (matching.length === 0) {
      throw new AppError(403, 'Access denied: content is not assigned to you');
    }
    const now = new Date();
    const anyActive = matching.some((a) => computeAvailabilityStatus(a, now) === 'active');
    if (!anyActive) {
      throw new AppError(403, 'Access denied: assigned content is outside its availability window');
    }
  }

  return { defaultDurationSeconds };
}

async function upsertContentProgress(schoolId, data, actor) {
  if (actor.role !== 'student' || !actor.studentProfile?.id) {
    throw new AppError(403, 'Only students can record their own content progress');
  }
  const studentId = actor.studentProfile.id;
  const { defaultDurationSeconds } = await assertStudentCanAccessContent(schoolId, actor, data);

  const uniqueWhere = {
    schoolId,
    studentId,
    contentKind: data.contentKind,
    ...(data.contentKind === 'study_material'
      ? { studyMaterialId: data.studyMaterialId }
      : { aiVideoId: data.aiVideoId }),
  };

  const now = new Date();

  const applyUpdate = async (tx, existing) => {
    const durationSeconds =
      data.durationSeconds ?? existing?.durationSeconds ?? defaultDurationSeconds ?? null;
    const incomingWatched = data.watchedSeconds ?? 0;
    const watchedSeconds = Math.max(existing?.watchedSeconds ?? 0, incomingWatched);

    let lastPositionSeconds =
      data.lastPositionSeconds !== undefined
        ? data.lastPositionSeconds
        : existing?.lastPositionSeconds ?? 0;
    if (durationSeconds && lastPositionSeconds > durationSeconds) {
      lastPositionSeconds = durationSeconds;
    }

    const computed = computeProgressState({
      watchedSeconds,
      durationSeconds,
      lastPositionSeconds,
      markCompleted: Boolean(data.markCompleted),
      existingPercentage: existing?.completionPercentage ?? 0,
      existingStatus: existing?.status ?? 'not_started',
      existingCompletedAt: existing?.completedAt ?? null,
      now,
    });

    if (existing) {
      return tx.contentProgress.update({
        where: { id: existing.id },
        data: {
          watchedSeconds,
          durationSeconds,
          lastPositionSeconds,
          completionPercentage: computed.completionPercentage,
          status: computed.status,
          completedAt: computed.completedAt,
          lastViewedAt: now,
        },
        include: PROGRESS_INCLUDE,
      });
    }

    return tx.contentProgress.create({
      data: {
        schoolId,
        studentId,
        contentKind: data.contentKind,
        studyMaterialId: data.contentKind === 'study_material' ? data.studyMaterialId : null,
        aiVideoId: data.contentKind === 'ai_video' ? data.aiVideoId : null,
        watchedSeconds,
        durationSeconds,
        lastPositionSeconds,
        completionPercentage: computed.completionPercentage,
        status: computed.status,
        completedAt: computed.completedAt,
        lastViewedAt: now,
      },
      include: PROGRESS_INCLUDE,
    });
  };

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.contentProgress.findFirst({ where: uniqueWhere });
      return applyUpdate(tx, existing);
    });
  } catch (err) {
    // Handle concurrent first-write conflict on PostgreSQL partial unique index
    if (err && err.code === 'P2002') {
      return prisma.$transaction(async (tx) => {
        const existing = await tx.contentProgress.findFirst({ where: uniqueWhere });
        return applyUpdate(tx, existing);
      });
    }
    throw err;
  }
}

async function buildProgressScopeWhere(schoolId, query, actor) {
  const andClauses = [];
  if (query.contentKind) andClauses.push({ contentKind: query.contentKind });
  if (query.studyMaterialId) andClauses.push({ studyMaterialId: query.studyMaterialId });
  if (query.aiVideoId) andClauses.push({ aiVideoId: query.aiVideoId });
  if (query.status) andClauses.push({ status: query.status });

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) return null;
    if (query.studentId && query.studentId !== actor.studentProfile.id) {
      throw new AppError(403, 'Students can only view their own progress');
    }
    andClauses.push({ studentId: actor.studentProfile.id });
  } else if (actor.role === 'parent') {
    const { studentIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      andClauses.push({ studentId: query.studentId });
    } else if (studentIds.length === 0) {
      return null;
    } else {
      andClauses.push({ studentId: { in: studentIds } });
    }
  } else if (actor.role === 'teacher') {
    const { sectionIds, subjectIds } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    if (sectionIds.length === 0 || subjectIds.length === 0) return null;
    andClauses.push({ student: { sectionId: { in: sectionIds } } });
    andClauses.push({
      OR: [
        { studyMaterial: { topic: { chapter: { subjectId: { in: subjectIds } } } } },
        { aiVideo: { topic: { chapter: { subjectId: { in: subjectIds } } } } },
      ],
    });
    if (query.studentId) andClauses.push({ studentId: query.studentId });
  } else if (query.studentId) {
    andClauses.push({ studentId: query.studentId });
  }

  return { schoolId, ...(andClauses.length > 0 ? { AND: andClauses } : {}) };
}

async function listContentProgress(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = await buildProgressScopeWhere(schoolId, query, actor);
  if (!where) return paginatedResponse([], 0, { page, limit });

  const [items, total] = await Promise.all([
    prisma.contentProgress.findMany({
      where,
      skip,
      take: limit,
      orderBy: { lastViewedAt: 'desc' },
      include: PROGRESS_INCLUDE,
    }),
    prisma.contentProgress.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function getContentProgressSummary(schoolId, query, actor) {
  const where = await buildProgressScopeWhere(schoolId, query, actor);
  if (!where) {
    return {
      totalItems: 0,
      notStarted: 0,
      inProgress: 0,
      completed: 0,
      totalWatchedSeconds: 0,
      averageCompletionPercentage: 0,
    };
  }

  const [statusGroups, agg] = await Promise.all([
    prisma.contentProgress.groupBy({
      by: ['status'],
      where,
      _count: { _all: true },
    }),
    prisma.contentProgress.aggregate({
      where,
      _count: { _all: true },
      _sum: { watchedSeconds: true },
      _avg: { completionPercentage: true },
    }),
  ]);

  const counts = { not_started: 0, in_progress: 0, completed: 0 };
  for (const g of statusGroups) {
    counts[g.status] = g._count._all;
  }

  return {
    totalItems: agg._count._all,
    notStarted: counts.not_started,
    inProgress: counts.in_progress,
    completed: counts.completed,
    totalWatchedSeconds: agg._sum.watchedSeconds || 0,
    averageCompletionPercentage: Math.round((agg._avg.completionPercentage || 0) * 100) / 100,
  };
}

module.exports = {
  computeProgressState,
  upsertContentProgress,
  listContentProgress,
  getContentProgressSummary,
};
