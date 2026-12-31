const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const { assertSchoolRecord, assertTeacherAssignedToSectionSubject, getTeacherAssignedScopes, getParentLinkedScopes } = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');

const DEFAULT_POLICY = {
  id: null,
  versionNumber: 0,
  thresholdPercent: 70,
  operator: 'GT',
  attemptPolicy: 'latest',
  keepUnlockOnLowerRetake: true,
};

function evaluatePolicyThreshold(percentage, policy = DEFAULT_POLICY) {
  const threshold = typeof policy?.thresholdPercent === 'number' ? policy.thresholdPercent : 70;
  const operator = policy?.operator === 'GTE' ? 'GTE' : 'GT';
  return operator === 'GTE' ? percentage >= threshold : percentage > threshold;
}

async function resolveActiveProgressionPolicy(tx, schoolId) {
  const client = tx || prisma;
  const active = await client.progressionPolicy.findFirst({
    where: { schoolId, isActive: true },
    orderBy: { versionNumber: 'desc' },
  });
  return active || DEFAULT_POLICY;
}

async function recordScoreVersion(tx, { attemptId, earnedMarks, maxMarks, hasUngradedSubjective = false, isFinal = true, createdById = null, reason = null }) {
  const latest = await tx.score.findFirst({
    where: { attemptId },
    orderBy: { versionNumber: 'desc' },
    select: { versionNumber: true },
  });
  const nextVersion = (latest?.versionNumber || 0) + 1;
  if (isFinal) {
    await tx.score.updateMany({ where: { attemptId, isFinal: true }, data: { isFinal: false } });
  }
  return tx.score.create({
    data: {
      attemptId,
      versionNumber: nextVersion,
      earnedMarks,
      maxMarks,
      hasUngradedSubjective,
      isFinal,
      createdById,
      reason,
    },
  });
}

async function recordEvaluation(tx, { schoolId, studentId, assessmentId, attemptId, targetChapterId = null, policy, earnedMarks, maxMarks, percentage, passed, resultCode }) {
  return tx.evaluation.create({
    data: {
      schoolId,
      studentId,
      assessmentId,
      attemptId,
      targetChapterId,
      policyId: policy?.id || null,
      policyVersionNumber: policy?.versionNumber ?? 0,
      thresholdPercent: policy?.thresholdPercent ?? 70,
      operator: policy?.operator === 'GTE' ? 'GTE' : 'GT',
      earnedMarks,
      maxMarks,
      percentage,
      passed,
      resultCode,
    },
  });
}

/**
 * Updates chapter progression after an assessment attempt is graded.
 * If passed, marks current chapter completed and unlocks the next chapter in order.
 */
async function updateProgressionOnAttempt(tx, studentId, chapterId, percentage, isPassed) {
  if (!chapterId) return;

  const existing = await tx.chapterProgression.findUnique({
    where: { studentId_chapterId: { studentId, chapterId } },
  });

  const bestPercentage = Math.max(existing?.bestPercentage || 0, percentage);
  const nextStatus = isPassed
    ? 'completed'
    : existing?.status === 'completed'
      ? 'completed'
      : 'unlocked';

  await tx.chapterProgression.upsert({
    where: { studentId_chapterId: { studentId, chapterId } },
    update: {
      bestPercentage,
      status: nextStatus,
      unlockedAt: existing?.unlockedAt || new Date(),
    },
    create: {
      studentId,
      chapterId,
      bestPercentage,
      status: nextStatus,
      unlockedAt: new Date(),
    },
  });

  if (isPassed) {
    const currentChapter = await tx.chapter.findUnique({
      where: { id: chapterId },
      select: { subjectId: true, orderIndex: true },
    });
    if (currentChapter) {
      const nextChapter = await tx.chapter.findFirst({
        where: {
          subjectId: currentChapter.subjectId,
          orderIndex: { gt: currentChapter.orderIndex },
        },
        orderBy: { orderIndex: 'asc' },
      });

      if (nextChapter) {
        const nextExisting = await tx.chapterProgression.findUnique({
          where: { studentId_chapterId: { studentId, chapterId: nextChapter.id } },
        });
        if (!nextExisting) {
          await tx.chapterProgression.create({
            data: {
              studentId,
              chapterId: nextChapter.id,
              status: 'unlocked',
              unlockedAt: new Date(),
            },
          });
        } else if (nextExisting.status === 'locked') {
          await tx.chapterProgression.update({
            where: { id: nextExisting.id },
            data: { status: 'unlocked', unlockedAt: new Date() },
          });
        }
      }
    }
  }
}

async function listProgression(schoolId, query, actor) {
  let targetStudentId = query.studentId;

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) throw new AppError(403, 'Student profile not found');
    targetStudentId = actor.studentProfile.id;
  } else if (actor.role === 'parent') {
    if (!targetStudentId) throw new AppError(400, 'studentId query parameter is required for parents');
    await assertParentOwnsStudent(actor.id, targetStudentId);
  } else if (targetStudentId) {
    await assertSchoolRecord('studentProfile', targetStudentId, schoolId, 'StudentProfile');
  }

  return prisma.chapterProgression.findMany({
    where: {
      student: { schoolId },
      ...(targetStudentId ? { studentId: targetStudentId } : {}),
      ...(query.subjectId ? { chapter: { subjectId: query.subjectId } } : {}),
    },
    include: {
      chapter: {
        select: {
          id: true,
          title: true,
          orderIndex: true,
          subject: { select: { id: true, name: true, code: true } },
        },
      },
      overriddenBy: { select: { id: true, fullName: true, role: true } },
    },
    orderBy: [{ chapter: { orderIndex: 'asc' } }],
  });
}

async function overrideProgression(schoolId, data, actor, ipAddress) {
  const student = await assertSchoolRecord('studentProfile', data.studentId, schoolId, 'StudentProfile');
  const chapter = await prisma.chapter.findUnique({
    where: { id: data.chapterId },
    include: { subject: { select: { schoolId: true } } },
  });
  if (!chapter || (chapter.subject.schoolId && chapter.subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Chapter not found for this school');
  }

  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: student.sectionId, subjectId: chapter.subjectId },
    'You are not assigned to teach this subject for this student section'
  );

  const reason = data.overrideReason.trim();
  if (!reason) {
    throw new AppError(400, 'overrideReason is required');
  }

  const record = await prisma.chapterProgression.upsert({
    where: { studentId_chapterId: { studentId: data.studentId, chapterId: data.chapterId } },
    update: {
      status: data.status,
      unlockedAt: new Date(),
      overriddenById: actor.id,
      overrideReason: reason,
      overriddenAt: new Date(),
    },
    create: {
      studentId: data.studentId,
      chapterId: data.chapterId,
      status: data.status,
      unlockedAt: new Date(),
      overriddenById: actor.id,
      overrideReason: reason,
      overriddenAt: new Date(),
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'CHAPTER_PROGRESSION_OVERRIDDEN',
    entityType: 'ChapterProgression',
    entityId: record.id,
    metadata: {
      studentId: data.studentId,
      chapterId: data.chapterId,
      status: data.status,
      overrideReason: reason,
    },
    ipAddress,
  });

  return record;
}

async function listPolicies(schoolId) {
  const items = await prisma.progressionPolicy.findMany({
    where: { schoolId },
    orderBy: { versionNumber: 'desc' },
    include: { createdBy: { select: { id: true, fullName: true } } },
  });
  return {
    activePolicy: items.find((p) => p.isActive) || DEFAULT_POLICY,
    versions: items,
  };
}

async function createPolicy(schoolId, data, actor, ipAddress, requestId) {
  const created = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`prog_policy:${schoolId}`}, 0))`;
    const latest = await tx.progressionPolicy.findFirst({
      where: { schoolId },
      orderBy: { versionNumber: 'desc' },
      select: { versionNumber: true },
    });
    const nextVersion = (latest?.versionNumber || 0) + 1;
    await tx.progressionPolicy.updateMany({
      where: { schoolId, isActive: true },
      data: { isActive: false },
    });
    return tx.progressionPolicy.create({
      data: {
        schoolId,
        versionNumber: nextVersion,
        isActive: true,
        thresholdPercent: data.thresholdPercent,
        operator: data.operator,
        attemptPolicy: data.attemptPolicy,
        keepUnlockOnLowerRetake: data.keepUnlockOnLowerRetake,
        createdById: actor.id,
      },
    });
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'PROGRESSION_POLICY_CREATED',
    entityType: 'ProgressionPolicy',
    entityId: created.id,
    metadata: {
      versionNumber: created.versionNumber,
      thresholdPercent: created.thresholdPercent,
      operator: created.operator,
      attemptPolicy: created.attemptPolicy,
    },
    requestId,
    ipAddress,
  });

  return created;
}

async function listEvaluations(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const andClauses = [];
  if (query.assessmentId) andClauses.push({ assessmentId: query.assessmentId });
  if (query.attemptId) andClauses.push({ attemptId: query.attemptId });

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) return paginatedResponse([], 0, { page, limit });
    andClauses.push({ studentId: actor.studentProfile.id });
  } else if (actor.role === 'parent') {
    const { studentIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      andClauses.push({ studentId: query.studentId });
    } else if (studentIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    } else {
      andClauses.push({ studentId: { in: studentIds } });
    }
  } else if (actor.role === 'teacher') {
    const { pairs } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    if (pairs.length === 0) return paginatedResponse([], 0, { page, limit });
    andClauses.push({
      OR: pairs.map((p) => ({
        assessment: { subjectId: p.subjectId },
        student: { sectionId: p.sectionId },
      })),
    });
    if (query.studentId) andClauses.push({ studentId: query.studentId });
  } else if (query.studentId) {
    andClauses.push({ studentId: query.studentId });
  }

  const where = { schoolId, ...(andClauses.length > 0 ? { AND: andClauses } : {}) };
  const [items, total] = await Promise.all([
    prisma.evaluation.findMany({
      where,
      skip,
      take: limit,
      orderBy: { evaluatedAt: 'desc' },
      include: {
        assessment: { select: { id: true, title: true, type: true } },
        targetChapter: { select: { id: true, title: true, orderIndex: true } },
      },
    }),
    prisma.evaluation.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function listRegradeRequests(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const andClauses = [];
  if (query.status) andClauses.push({ status: query.status });
  if (query.attemptId) andClauses.push({ attemptId: query.attemptId });

  if (actor.role === 'student') {
    andClauses.push({ requestedById: actor.id });
  } else if (actor.role === 'parent') {
    const { studentIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (studentIds.length === 0) return paginatedResponse([], 0, { page, limit });
    andClauses.push({ attempt: { studentId: { in: studentIds } } });
  } else if (actor.role === 'teacher') {
    const { pairs } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    if (pairs.length === 0) return paginatedResponse([], 0, { page, limit });
    andClauses.push({
      OR: pairs.map((p) => ({
        attempt: {
          assessment: { subjectId: p.subjectId },
          student: { sectionId: p.sectionId },
        },
      })),
    });
  }

  const where = { schoolId, ...(andClauses.length > 0 ? { AND: andClauses } : {}) };
  const [items, total] = await Promise.all([
    prisma.regradeRequest.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        requestedBy: { select: { id: true, fullName: true, role: true } },
        reviewedBy: { select: { id: true, fullName: true, role: true } },
        attempt: {
          select: {
            id: true,
            assessmentId: true,
            studentId: true,
            totalScore: true,
            percentage: true,
            status: true,
          },
        },
      },
    }),
    prisma.regradeRequest.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createRegradeRequest(schoolId, data, actor, ipAddress, requestId) {
  const attempt = await prisma.assessmentAttempt.findFirst({
    where: { id: data.attemptId, assessment: { schoolId } },
    select: { id: true, studentId: true, status: true },
  });
  if (!attempt) throw new AppError(404, 'Assessment attempt not found');
  if (attempt.status !== 'graded') {
    throw new AppError(400, 'Regrade requests can only be submitted for graded attempts');
  }
  if (actor.role === 'student') {
    if (attempt.studentId !== actor.studentProfile?.id) {
      throw new AppError(403, 'Students can only request regrades for their own attempts');
    }
  } else if (actor.role === 'parent') {
    await assertParentOwnsStudent(actor.id, attempt.studentId);
  } else {
    throw new AppError(403, 'Only students or parents can submit regrade requests');
  }

  const pending = await prisma.regradeRequest.findFirst({
    where: { schoolId, attemptId: attempt.id, status: 'pending' },
    select: { id: true },
  });
  if (pending) {
    throw new AppError(409, 'A pending regrade request already exists for this attempt');
  }

  const created = await prisma.regradeRequest.create({
    data: {
      schoolId,
      attemptId: attempt.id,
      requestedById: actor.id,
      reason: data.reason,
      status: 'pending',
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'REGRADE_REQUEST_CREATED',
    entityType: 'RegradeRequest',
    entityId: created.id,
    metadata: { attemptId: attempt.id },
    requestId,
    ipAddress,
  });

  return created;
}

async function reviewRegradeRequest(id, schoolId, data, actor, ipAddress, requestId) {
  const existing = await prisma.regradeRequest.findFirst({
    where: { id, schoolId },
    include: {
      attempt: {
        include: {
          assessment: { select: { sectionId: true, subjectId: true } },
          student: { select: { sectionId: true } },
        },
      },
    },
  });
  if (!existing) throw new AppError(404, 'Regrade request not found');
  if (existing.status !== 'pending') {
    throw new AppError(400, `Cannot review a regrade request with status "${existing.status}"`);
  }

  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    {
      sectionId: existing.attempt.assessment.sectionId || existing.attempt.student.sectionId,
      subjectId: existing.attempt.assessment.subjectId,
    },
    'You are not assigned to review regrade requests for this attempt'
  );

  const updated = await prisma.regradeRequest.update({
    where: { id },
    data: {
      status: data.status,
      reviewedById: actor.id,
      reviewedAt: new Date(),
      resolutionNote: data.resolutionNote ?? null,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'REGRADE_REQUEST_REVIEWED',
    entityType: 'RegradeRequest',
    entityId: id,
    metadata: { status: data.status, attemptId: existing.attemptId },
    requestId,
    ipAddress,
  });

  return updated;
}

async function listFacultyOverrides(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    schoolId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.studentId ? { studentId: query.studentId } : {}),
    ...(actor.role === 'teacher' ? { requestedById: actor.id } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.facultyOverride.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        student: { select: { id: true, admissionNo: true, user: { select: { id: true, fullName: true } } } },
        chapter: { select: { id: true, title: true, orderIndex: true } },
        requestedBy: { select: { id: true, fullName: true, role: true } },
        decidedBy: { select: { id: true, fullName: true, role: true } },
      },
    }),
    prisma.facultyOverride.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createFacultyOverride(schoolId, data, actor, ipAddress, requestId) {
  const student = await assertSchoolRecord('studentProfile', data.studentId, schoolId, 'StudentProfile');
  const chapter = await prisma.chapter.findUnique({
    where: { id: data.chapterId },
    include: { subject: { select: { schoolId: true } } },
  });
  if (!chapter || (chapter.subject.schoolId && chapter.subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Chapter not found for this school');
  }
  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: student.sectionId, subjectId: chapter.subjectId },
    'You are not assigned to teach this subject for this student section'
  );
  if (data.assessmentId) {
    await assertSchoolRecord('assessment', data.assessmentId, schoolId, 'Assessment');
  }
  if (data.attemptId) {
    const att = await prisma.assessmentAttempt.findFirst({
      where: { id: data.attemptId, assessment: { schoolId }, studentId: student.id },
      select: { id: true },
    });
    if (!att) throw new AppError(404, 'Assessment attempt not found for this student');
  }

  const created = await prisma.facultyOverride.create({
    data: {
      schoolId,
      studentId: data.studentId,
      chapterId: data.chapterId,
      assessmentId: data.assessmentId ?? null,
      attemptId: data.attemptId ?? null,
      requestedById: actor.id,
      reasonCode: data.reasonCode,
      writtenEvidence: data.writtenEvidence,
      status: 'pending_approval',
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'FACULTY_OVERRIDE_REQUESTED',
    entityType: 'FacultyOverride',
    entityId: created.id,
    metadata: { studentId: data.studentId, chapterId: data.chapterId, reasonCode: data.reasonCode },
    requestId,
    ipAddress,
  });

  return created;
}

async function reviewFacultyOverride(id, schoolId, data, actor, ipAddress, requestId) {
  const existing = await prisma.facultyOverride.findFirst({ where: { id, schoolId } });
  if (!existing) throw new AppError(404, 'Faculty override request not found');
  if (existing.status !== 'pending_approval') {
    throw new AppError(400, `Cannot review override with status "${existing.status}"`);
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.facultyOverride.update({
      where: { id },
      data: {
        status: data.status,
        decidedById: actor.id,
        decidedAt: now,
        decisionNote: data.decisionNote ?? null,
      },
    });
    if (data.status === 'approved') {
      await tx.chapterProgression.upsert({
        where: { studentId_chapterId: { studentId: existing.studentId, chapterId: existing.chapterId } },
        update: {
          status: 'unlocked',
          unlockedAt: now,
          overriddenById: actor.id,
          overrideReason: `${existing.reasonCode}: ${existing.writtenEvidence}`.slice(0, 500),
          overriddenAt: now,
        },
        create: {
          studentId: existing.studentId,
          chapterId: existing.chapterId,
          status: 'unlocked',
          unlockedAt: now,
          overriddenById: actor.id,
          overrideReason: `${existing.reasonCode}: ${existing.writtenEvidence}`.slice(0, 500),
          overriddenAt: now,
        },
      });
    }
    return saved;
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'FACULTY_OVERRIDE_REVIEWED',
    entityType: 'FacultyOverride',
    entityId: id,
    metadata: { status: data.status, studentId: existing.studentId, chapterId: existing.chapterId },
    requestId,
    ipAddress,
  });

  return updated;
}

module.exports = {
  DEFAULT_POLICY,
  evaluatePolicyThreshold,
  resolveActiveProgressionPolicy,
  recordScoreVersion,
  recordEvaluation,
  updateProgressionOnAttempt,
  listProgression,
  overrideProgression,
  listPolicies,
  createPolicy,
  listEvaluations,
  listRegradeRequests,
  createRegradeRequest,
  reviewRegradeRequest,
  listFacultyOverrides,
  createFacultyOverride,
  reviewFacultyOverride,
};
