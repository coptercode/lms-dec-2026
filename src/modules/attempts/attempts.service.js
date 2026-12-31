const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  assertTeacherCanGrade,
  getTeacherAssignedScopes,
  getStudentScope,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const {
  evaluatePolicyThreshold,
  resolveActiveProgressionPolicy,
  recordScoreVersion,
  recordEvaluation,
  updateProgressionOnAttempt,
} = require('../progression/progression.service');
const { notifyAssessmentResult } = require('../notifications/triggers');
const {
  SUBJECTIVE_TYPES,
  DEFAULT_NUMERIC_TOLERANCE,
  normalizeText,
  isPlainObject,
  parseStrictFiniteNumber,
  validateStudentAnswer,
} = require('../assessments/questionValidation');

const { deterministicShuffle } = require('../assessments/assessmentsAnalytics.service');

const PASS_PERCENTAGE = 70;

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function isPassingScore(percentage) {
  return percentage > PASS_PERCENTAGE;
}

function isAssessmentPassed(percentage, passPercentage = PASS_PERCENTAGE) {
  const threshold = Number.isFinite(Number(passPercentage)) ? Number(passPercentage) : PASS_PERCENTAGE;
  return percentage > threshold;
}

function getAttemptTiming(attempt, durationMinutes, now = new Date(), endsAt = null) {
  let expiresAt = new Date(attempt.startedAt.getTime() + durationMinutes * 60 * 1000);
  if (endsAt) {
    const windowEnd = new Date(endsAt);
    if (windowEnd < expiresAt) {
      expiresAt = windowEnd;
    }
  }
  const diffMs = expiresAt.getTime() - now.getTime();
  return {
    expiresAt,
    isExpired: diffMs < 0,
    remainingSeconds: Math.max(0, Math.floor(diffMs / 1000)),
  };
}

function maskUnpublishedAttemptForViewer(attempt, isResultPublished) {
  if (isResultPublished) return attempt;
  return {
    ...attempt,
    autoScore: 0,
    manualScore: 0,
    totalScore: 0,
    percentage: 0,
    isPassed: false,
    gradedAt: null,
    resultsPending: true,
    ...(Array.isArray(attempt.responses)
      ? {
          responses: attempt.responses.map((r) => ({
            ...r,
            isCorrect: null,
            marksAwarded: 0,
            graderComment: null,
            gradedAt: null,
            gradedById: null,
          })),
        }
      : {}),
  };
}

function buildNormalizedObjectMap(obj) {
  const entries = Object.entries(obj);
  if (entries.length === 0) return null;
  const map = new Map();
  for (const [k, v] of entries) {
    const normKey = normalizeText(k);
    const normVal = normalizeText(v);
    if (normKey === '' || normVal === '') return null;
    if (map.has(normKey)) return null;
    map.set(normKey, normVal);
  }
  return map;
}

function isBlankAnswer(questionType, answer) {
  if (answer === null || answer === undefined) return true;
  switch (questionType) {
    case 'mcq':
    case 'fill_in_the_blank':
    case 'short_answer':
    case 'long_answer':
      return typeof answer === 'string' && answer.trim() === '';
    case 'numerical':
      if (typeof answer === 'string') return answer.trim() === '';
      if (isPlainObject(answer)) {
        return (
          Object.keys(answer).length === 0 ||
          answer.value === null ||
          answer.value === undefined ||
          (typeof answer.value === 'string' && answer.value.trim() === '')
        );
      }
      return false;
    case 'multiple_select':
      return Array.isArray(answer) && answer.length === 0;
    case 'matching':
      return isPlainObject(answer) && Object.keys(answer).length === 0;
    default:
      return false;
  }
}

function negativePenalty(question) {
  const neg = Number(question.negativeMarks);
  if (!Number.isFinite(neg) || neg <= 0) return 0;
  return round2(Math.min(neg, Number(question.marks || 0)));
}

function autoGradeQuestion(question, answer) {
  if (SUBJECTIVE_TYPES.has(question.questionType)) {
    return { isSubjective: true, isCorrect: null, marksAwarded: 0 };
  }

  const expected = question.correctAnswer;
  if (expected === null || expected === undefined || isBlankAnswer(question.questionType, answer)) {
    return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
  }

  const maxMarks = Number(question.marks || 0);
  const neg = negativePenalty(question);

  switch (question.questionType) {
    case 'mcq': {
      if (typeof answer !== 'string' || typeof expected !== 'string') {
        return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
      }
      const isCorrect = normalizeText(answer) === normalizeText(expected);
      return {
        isSubjective: false,
        isCorrect,
        marksAwarded: isCorrect ? maxMarks : neg > 0 ? -neg : 0,
      };
    }

    case 'fill_in_the_blank': {
      if (typeof answer !== 'string') {
        return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
      }
      const normAns = normalizeText(answer).replace(/\s+/g, ' ');
      const accepted = Array.isArray(expected) ? expected : [expected];
      const isCorrect = accepted.some(
        (item) => typeof item === 'string' && normalizeText(item).replace(/\s+/g, ' ') === normAns
      );
      return {
        isSubjective: false,
        isCorrect,
        marksAwarded: isCorrect ? maxMarks : neg > 0 ? -neg : 0,
      };
    }

    case 'multiple_select': {
      if (!Array.isArray(answer) || !Array.isArray(expected) || expected.length === 0) {
        return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
      }
      const aSet = new Set(answer.filter((v) => typeof v === 'string').map(normalizeText));
      const eSet = new Set(expected.filter((v) => typeof v === 'string').map(normalizeText));
      if (aSet.size === 0 || eSet.size === 0) {
        return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
      }

      let correctSelected = 0;
      let wrongSelected = 0;
      for (const v of aSet) {
        if (eSet.has(v)) correctSelected++;
        else wrongSelected++;
      }

      if (correctSelected === eSet.size && wrongSelected === 0) {
        return { isSubjective: false, isCorrect: true, marksAwarded: maxMarks };
      }

      if (question.partialCredit) {
        const ratio = (correctSelected - wrongSelected) / eSet.size;
        if (ratio > 0) {
          return {
            isSubjective: false,
            isCorrect: false,
            marksAwarded: round2(maxMarks * ratio),
          };
        }
      }

      return {
        isSubjective: false,
        isCorrect: false,
        marksAwarded: neg > 0 ? -neg : 0,
      };
    }

    case 'numerical': {
      let rawVal = answer;
      let suppliedUnit = null;
      if (isPlainObject(answer)) {
        rawVal = answer.value;
        suppliedUnit = typeof answer.unit === 'string' ? answer.unit : null;
      }

      const aNum = parseStrictFiniteNumber(rawVal);
      const eNum = parseStrictFiniteNumber(expected);
      if (aNum === null || eNum === null) {
        return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
      }

      const expectedUnit =
        typeof question.numericUnit === 'string' && question.numericUnit.trim() !== ''
          ? normalizeText(question.numericUnit)
          : null;
      const unitMatches =
        !expectedUnit ||
        suppliedUnit === null ||
        normalizeText(suppliedUnit) === expectedUnit;

      const tolerance =
        typeof question.numericTolerance === 'number' &&
        Number.isFinite(question.numericTolerance) &&
        question.numericTolerance >= 0
          ? question.numericTolerance
          : DEFAULT_NUMERIC_TOLERANCE;

      const isCorrect = unitMatches && Math.abs(aNum - eNum) <= tolerance + 1e-12;
      return {
        isSubjective: false,
        isCorrect,
        marksAwarded: isCorrect ? maxMarks : neg > 0 ? -neg : 0,
      };
    }

    case 'matching': {
      if (!isPlainObject(answer) || !isPlainObject(expected)) {
        return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
      }
      const eMap = buildNormalizedObjectMap(expected);
      const aMap = buildNormalizedObjectMap(answer);
      if (eMap === null || aMap === null) {
        return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
      }

      let correctPairs = 0;
      for (const [k, v] of eMap.entries()) {
        if (aMap.get(k) === v) correctPairs++;
      }

      if (aMap.size === eMap.size && correctPairs === eMap.size) {
        return { isSubjective: false, isCorrect: true, marksAwarded: maxMarks };
      }

      if (question.partialCredit && correctPairs > 0) {
        return {
          isSubjective: false,
          isCorrect: false,
          marksAwarded: round2(maxMarks * (correctPairs / eMap.size)),
        };
      }

      return {
        isSubjective: false,
        isCorrect: false,
        marksAwarded: neg > 0 ? -neg : 0,
      };
    }

    default:
      return { isSubjective: false, isCorrect: false, marksAwarded: 0 };
  }
}

function computeGradingSummary(questions, responses) {
  const respByQ = new Map(responses.map((r) => [r.questionId, r]));
  const pendingQuestionIds = [];
  for (const q of questions) {
    if (SUBJECTIVE_TYPES.has(q.questionType)) {
      const r = respByQ.get(q.id);
      if (!r || !r.gradedById) {
        pendingQuestionIds.push(q.id);
      }
    }
  }
  return {
    pendingGradingCount: pendingQuestionIds.length,
    pendingQuestionIds,
    isGradingComplete: pendingQuestionIds.length === 0,
  };
}

async function listAttempts(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  let studentIdFilter = query.studentId;
  let teacherScopeFilter = null;

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) throw new AppError(403, 'Student profile not found');
    studentIdFilter = actor.studentProfile.id;
  } else if (actor.role === 'parent') {
    if (!studentIdFilter) throw new AppError(400, 'studentId query parameter is required for parents');
    await assertParentOwnsStudent(actor.id, studentIdFilter);
  } else if (actor.role === 'teacher') {
    const { pairs } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    if (pairs.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    }
    teacherScopeFilter = {
      OR: [
        ...pairs.map((p) => ({
          assessment: { sectionId: p.sectionId, subjectId: p.subjectId },
        })),
        ...pairs.map((p) => ({
          assessment: { sectionId: null, subjectId: p.subjectId },
          student: { sectionId: p.sectionId },
        })),
      ],
    };
  }

  const where = {
    assessment: { schoolId },
    ...(studentIdFilter ? { studentId: studentIdFilter } : {}),
    ...(query.assessmentId ? { assessmentId: query.assessmentId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(teacherScopeFilter ? { AND: [teacherScopeFilter] } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.assessmentAttempt.findMany({
      where,
      skip,
      take: limit,
      orderBy: { startedAt: 'desc' },
      include: {
        assessment: {
          select: {
            id: true,
            title: true,
            type: true,
            totalMarks: true,
            isResultPublished: true,
            questions: { select: { id: true, questionType: true } },
          },
        },
        responses: { select: { questionId: true, gradedById: true } },
        student: { include: { user: { select: { id: true, fullName: true } } } },
      },
    }),
    prisma.assessmentAttempt.count({ where }),
  ]);

  const isLearnerOrParent = actor.role === 'student' || actor.role === 'parent';
  const enriched = items.map(({ responses, assessment, ...rest }) => {
    const { questions, ...assessmentMeta } = assessment;
    const summary =
      rest.status === 'submitted'
        ? computeGradingSummary(questions, responses)
        : { pendingGradingCount: 0, pendingQuestionIds: [], isGradingComplete: rest.status === 'graded' };
    const row = {
      ...rest,
      assessment: assessmentMeta,
      pendingGradingCount: summary.pendingGradingCount,
    };
    return isLearnerOrParent && !assessmentMeta.isResultPublished
      ? maskUnpublishedAttemptForViewer(row, false)
      : row;
  });

  return paginatedResponse(enriched, total, { page, limit });
}

async function startAttempt(schoolId, assessmentId, actor) {
  if (!actor.studentProfile?.id) {
    throw new AppError(403, 'Only students can start assessment attempts');
  }

  const assessment = await prisma.assessment.findFirst({
    where: { id: assessmentId, schoolId },
    include: { subject: { select: { gradeLevelId: true } } },
  });
  if (!assessment) throw new AppError(404, 'Assessment not found');
  if (!assessment.isPublished) {
    throw new AppError(400, 'Assessment is not published');
  }

  const now = new Date();
  if (assessment.scheduledAt && now < new Date(assessment.scheduledAt)) {
    throw new AppError(403, 'Examination has not started yet');
  }
  if (assessment.endsAt && now > new Date(assessment.endsAt)) {
    throw new AppError(403, 'Examination window has closed');
  }

  const { sectionId, gradeLevelId } = await getStudentScope(actor.studentProfile, schoolId);
  if (assessment.sectionId) {
    if (!sectionId || assessment.sectionId !== sectionId) {
      throw new AppError(403, 'Assessment is not assigned to your section');
    }
  } else if (!gradeLevelId || assessment.subject.gradeLevelId !== gradeLevelId) {
    throw new AppError(403, 'Assessment grade level does not match your grade');
  }

  if (assessment.chapterId && assessment.type === 'chapter_quiz') {
    const progression = await prisma.chapterProgression.findUnique({
      where: {
        studentId_chapterId: {
          studentId: actor.studentProfile.id,
          chapterId: assessment.chapterId,
        },
      },
    });
    if (progression && progression.status === 'locked') {
      throw new AppError(403, 'This chapter is currently locked');
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`attempt_start:${assessmentId}:${actor.studentProfile.id}`}, 0))`;
    const existingCount = await tx.assessmentAttempt.count({
      where: { assessmentId, studentId: actor.studentProfile.id },
    });
    if (assessment.maxAttempts && existingCount >= assessment.maxAttempts) {
      throw new AppError(403, `Maximum number of attempts (${assessment.maxAttempts}) reached`);
    }
    return tx.assessmentAttempt.create({
      data: {
        assessmentId,
        studentId: actor.studentProfile.id,
        attemptNumber: existingCount + 1,
        status: 'in_progress',
      },
    });
  });

  const timing = getAttemptTiming(created, assessment.durationMinutes, now, assessment.endsAt);
  return {
    ...created,
    expiresAt: timing.expiresAt,
    remainingSeconds: timing.remainingSeconds,
  };
}

async function getAttempt(id, schoolId, actor) {
  const isLearnerOrParent = actor.role === 'student' || actor.role === 'parent';
  const attempt = await prisma.assessmentAttempt.findFirst({
    where: { id, assessment: { schoolId } },
    include: {
      assessment: {
        select: {
          id: true,
          title: true,
          type: true,
          totalMarks: true,
          passPercentage: true,
          durationMinutes: true,
          chapterId: true,
          sectionId: true,
          subjectId: true,
          endsAt: true,
          isResultPublished: true,
          shuffleQuestions: true,
          shuffleOptions: true,
          questions: { select: { id: true, questionType: true } },
        },
      },
      student: { select: { id: true, sectionId: true } },
      responses: {
        include: {
          question: {
            select: {
              id: true,
              questionType: true,
              prompt: true,
              options: true,
              marks: true,
              negativeMarks: true,
              partialCredit: true,
              numericTolerance: true,
              numericUnit: true,
              maxWords: true,
              maxChars: true,
              orderIndex: true,
              explanation: true,
              ...(isLearnerOrParent ? {} : { correctAnswer: true }),
            },
          },
        },
      },
    },
  });

  if (!attempt) throw new AppError(404, 'Attempt not found');
  if (actor.role === 'student' && attempt.studentId !== actor.studentProfile?.id) {
    throw new AppError(403, 'Access denied to this attempt');
  }
  if (actor.role === 'parent') {
    await assertParentOwnsStudent(actor.id, attempt.studentId);
  }
  if (actor.role === 'teacher') {
    await assertTeacherCanGrade(
      actor,
      schoolId,
      {
        sectionId: attempt.assessment.sectionId || attempt.student.sectionId,
        subjectId: attempt.assessment.subjectId,
      },
      'Access denied: you are not assigned to this attempt section and subject'
    );
  }

  const { questions, ...assessmentMeta } = attempt.assessment;
  const gradingSummary =
    attempt.status === 'submitted'
      ? computeGradingSummary(questions, attempt.responses)
      : { pendingGradingCount: 0, pendingQuestionIds: [], isGradingComplete: attempt.status === 'graded' };

  const revealExplanation = !isLearnerOrParent || (attempt.status === 'graded' && assessmentMeta.isResultPublished);
  let responses = attempt.responses.map((r) => {
    const q = { ...r.question };
    if (!revealExplanation) {
      delete q.explanation;
    }
    if (
      actor.role === 'student' &&
      assessmentMeta.shuffleOptions &&
      (q.questionType === 'mcq' || q.questionType === 'multiple_select') &&
      Array.isArray(q.options)
    ) {
      q.options = deterministicShuffle(q.options, `${assessmentMeta.id}:${attempt.studentId}:${q.id}`);
    }
    return { ...r, question: q };
  });

  if (actor.role === 'student' && assessmentMeta.shuffleQuestions) {
    responses = deterministicShuffle(responses, `${assessmentMeta.id}:${attempt.studentId}`);
  }

  const timing = getAttemptTiming(attempt, assessmentMeta.durationMinutes, new Date(), assessmentMeta.endsAt);
  const payload = {
    ...attempt,
    responses,
    assessment: assessmentMeta,
    pendingGradingCount: gradingSummary.pendingGradingCount,
    pendingQuestionIds: gradingSummary.pendingQuestionIds,
    expiresAt: timing.expiresAt,
    remainingSeconds: attempt.status === 'in_progress' ? timing.remainingSeconds : 0,
    isExpired: attempt.status === 'in_progress' ? timing.isExpired : false,
  };

  return isLearnerOrParent && !assessmentMeta.isResultPublished
    ? maskUnpublishedAttemptForViewer(payload, false)
    : payload;
}

async function autosaveAttempt(id, schoolId, responses, actor) {
  if (!actor.studentProfile?.id) {
    throw new AppError(403, 'Only students can autosave attempts');
  }

  const attempt = await prisma.assessmentAttempt.findFirst({
    where: { id, assessment: { schoolId } },
    include: { assessment: { include: { questions: true } } },
  });
  if (!attempt) throw new AppError(404, 'Attempt not found');
  if (attempt.studentId !== actor.studentProfile.id) {
    throw new AppError(403, 'Access denied to this attempt');
  }
  if (attempt.status !== 'in_progress') {
    throw new AppError(400, 'Cannot autosave an attempt that is no longer in progress');
  }

  const now = new Date();
  const timing = getAttemptTiming(attempt, attempt.assessment.durationMinutes, now, attempt.assessment.endsAt);
  if (timing.isExpired) {
    throw new AppError(403, 'Examination time has expired; autosave is no longer accepted');
  }

  const questionMap = new Map(attempt.assessment.questions.map((q) => [q.id, q]));
  const seen = new Set();
  for (const r of responses) {
    const q = questionMap.get(r.questionId);
    if (!q) throw new AppError(400, `Question ${r.questionId} does not belong to this assessment`);
    if (seen.has(r.questionId)) throw new AppError(400, `Duplicate questionId in responses: ${r.questionId}`);
    validateStudentAnswer(q, r.answer);
    seen.add(r.questionId);
  }

  await prisma.$transaction(async (tx) => {
    for (const r of responses) {
      await tx.questionResponse.upsert({
        where: { attemptId_questionId: { attemptId: id, questionId: r.questionId } },
        update: {
          answer: r.answer ?? null,
          isCorrect: null,
          marksAwarded: 0,
          gradedAt: null,
        },
        create: {
          attemptId: id,
          questionId: r.questionId,
          answer: r.answer ?? null,
          isCorrect: null,
          marksAwarded: 0,
          gradedAt: null,
        },
      });
    }
    await tx.assessmentAttempt.update({
      where: { id },
      data: { lastSavedAt: now },
    });
  });

  return {
    attemptId: id,
    savedCount: responses.length,
    lastSavedAt: now,
    expiresAt: timing.expiresAt,
    remainingSeconds: timing.remainingSeconds,
  };
}

async function finalizeAttemptResponses(attempt, schoolId, answerMap, actor, ipAddress, now, isAutoSubmitted, submitIdempotencyKey = null) {
  let autoScore = 0;
  let hasSubjective = false;
  const responseRows = [];
  const pendingQuestionIds = [];

  for (const question of attempt.assessment.questions) {
    const answer = answerMap.has(question.id) ? answerMap.get(question.id) : null;
    const result = autoGradeQuestion(question, answer);
    if (result.isSubjective) {
      hasSubjective = true;
      pendingQuestionIds.push(question.id);
    } else {
      autoScore += result.marksAwarded;
    }

    responseRows.push({
      attemptId: attempt.id,
      questionId: question.id,
      answer,
      isCorrect: result.isCorrect,
      marksAwarded: result.marksAwarded,
      gradedAt: result.isSubjective ? null : now,
    });
  }

  autoScore = round2(autoScore);
  const totalMarks = attempt.assessment.totalMarks || 1;
  const status = hasSubjective ? 'submitted' : 'graded';
  const totalScore = hasSubjective ? 0 : round2(Math.max(0, autoScore));
  const percentage = hasSubjective ? 0 : round2((totalScore / totalMarks) * 100);
  const isPassed = !hasSubjective && isAssessmentPassed(percentage, attempt.assessment.passPercentage);
  const gradedAt = hasSubjective ? null : now;

  const updated = await prisma.$transaction(async (tx) => {
    const policy = await resolveActiveProgressionPolicy(tx, schoolId);
    const isPassedForProgression = !hasSubjective && evaluatePolicyThreshold(percentage, policy);

    const claimed = await tx.assessmentAttempt.updateMany({
      where: { id: attempt.id, status: 'in_progress' },
      data: {
        submittedAt: now,
        gradedAt,
        isAutoSubmitted,
        status,
        autoScore,
        totalScore,
        percentage,
        isPassed,
        ...(submitIdempotencyKey ? { submitIdempotencyKey } : {}),
      },
    });
    if (claimed.count === 0) {
      throw new AppError(400, 'Attempt has already been submitted');
    }

    for (const row of responseRows) {
      await tx.questionResponse.upsert({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: row.questionId } },
        update: {
          answer: row.answer,
          isCorrect: row.isCorrect,
          marksAwarded: row.marksAwarded,
          gradedAt: row.gradedAt,
        },
        create: row,
      });
    }

    const saved = await tx.assessmentAttempt.findUnique({ where: { id: attempt.id } });

    await recordScoreVersion(tx, {
      attemptId: attempt.id,
      earnedMarks: hasSubjective ? autoScore : totalScore,
      maxMarks: totalMarks,
      hasUngradedSubjective: hasSubjective,
      isFinal: !hasSubjective,
      createdById: actor.id,
      reason: isAutoSubmitted ? 'auto_submitted' : 'submitted',
    });

    await recordEvaluation(tx, {
      schoolId,
      studentId: attempt.studentId,
      assessmentId: attempt.assessmentId,
      attemptId: attempt.id,
      targetChapterId: attempt.assessment.chapterId || null,
      policy,
      earnedMarks: hasSubjective ? autoScore : totalScore,
      maxMarks: totalMarks,
      percentage,
      passed: isPassedForProgression,
      resultCode: hasSubjective ? 'PENDING_GRADING' : isPassedForProgression ? 'PASSED' : 'BELOW_THRESHOLD',
    });

    if (status === 'graded' && attempt.assessment.chapterId) {
      await updateProgressionOnAttempt(
        tx,
        attempt.studentId,
        attempt.assessment.chapterId,
        percentage,
        isPassedForProgression
      );
    }

    return saved;
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: isAutoSubmitted ? 'ASSESSMENT_ATTEMPT_AUTO_SUBMITTED' : 'ASSESSMENT_ATTEMPT_SUBMITTED',
    entityType: 'AssessmentAttempt',
    entityId: attempt.id,
    metadata: { status, percentage, isPassed, isAutoSubmitted, pendingGradingCount: pendingQuestionIds.length },
    ipAddress,
  });

  if (status === 'graded' && attempt.assessment.isResultPublished) {
    await notifyAssessmentResult(schoolId, updated, attempt.assessment);
  }

  const responsePayload = {
    ...updated,
    pendingGradingCount: pendingQuestionIds.length,
    pendingQuestionIds,
  };
  return actor.role === 'student' && !attempt.assessment.isResultPublished
    ? maskUnpublishedAttemptForViewer(responsePayload, false)
    : responsePayload;
}

async function autoSubmitAttempt(id, schoolId, actor, ipAddress) {
  if (actor.role === 'parent') {
    throw new AppError(403, 'Parents cannot auto-submit assessment attempts');
  }

  const attempt = await prisma.assessmentAttempt.findFirst({
    where: { id, assessment: { schoolId } },
    include: {
      assessment: { include: { questions: true } },
      student: { select: { id: true, sectionId: true } },
      responses: true,
    },
  });
  if (!attempt) throw new AppError(404, 'Attempt not found');

  if (actor.role === 'student' && attempt.studentId !== actor.studentProfile?.id) {
    throw new AppError(403, 'Access denied to this attempt');
  }
  if (actor.role === 'teacher') {
    await assertTeacherCanGrade(
      actor,
      schoolId,
      {
        sectionId: attempt.assessment.sectionId || attempt.student.sectionId,
        subjectId: attempt.assessment.subjectId,
      },
      'Access denied: you are not assigned to auto-submit this attempt'
    );
  }
  if (attempt.status !== 'in_progress') {
    throw new AppError(400, 'Attempt has already been submitted');
  }

  const now = new Date();
  const timing = getAttemptTiming(attempt, attempt.assessment.durationMinutes, now, attempt.assessment.endsAt);
  if (!timing.isExpired) {
    throw new AppError(400, 'Attempt has not expired yet; auto-submit is only allowed after expiry');
  }

  const answerMap = new Map(attempt.responses.map((r) => [r.questionId, r.answer]));
  return finalizeAttemptResponses(attempt, schoolId, answerMap, actor, ipAddress, now, true);
}

async function submitAttempt(id, schoolId, responses, actor, ipAddress, submitIdempotencyKey = null) {
  if (!actor.studentProfile?.id) {
    throw new AppError(403, 'Only students can submit attempts');
  }

  const attempt = await prisma.assessmentAttempt.findFirst({
    where: { id, assessment: { schoolId } },
    include: {
      assessment: { include: { questions: true } },
    },
  });

  if (!attempt) throw new AppError(404, 'Attempt not found');
  if (attempt.studentId !== actor.studentProfile.id) {
    throw new AppError(403, 'Access denied to this attempt');
  }
  if (submitIdempotencyKey && attempt.submitIdempotencyKey === submitIdempotencyKey && attempt.status !== 'in_progress') {
    return actor.role === 'student' && !attempt.assessment.isResultPublished
      ? maskUnpublishedAttemptForViewer(attempt, false)
      : attempt;
  }
  if (attempt.status !== 'in_progress') {
    throw new AppError(400, 'Attempt has already been submitted');
  }

  const now = new Date();
  const timing = getAttemptTiming(attempt, attempt.assessment.durationMinutes, now, attempt.assessment.endsAt);
  if (timing.isExpired) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'ASSESSMENT_ATTEMPT_EXPIRED',
      entityType: 'AssessmentAttempt',
      entityId: id,
      metadata: {
        assessmentId: attempt.assessmentId,
        startedAt: attempt.startedAt.toISOString(),
        expiresAt: timing.expiresAt.toISOString(),
      },
      ipAddress,
    });
    throw new AppError(403, 'Examination time has expired; submissions are no longer accepted');
  }

  const questionMap = new Map(attempt.assessment.questions.map((q) => [q.id, q]));
  const answerMap = new Map();
  for (const r of responses) {
    const question = questionMap.get(r.questionId);
    if (!question) {
      throw new AppError(400, `Question ${r.questionId} does not belong to this assessment`);
    }
    if (answerMap.has(r.questionId)) {
      throw new AppError(400, `Duplicate questionId in responses: ${r.questionId}`);
    }
    validateStudentAnswer(question, r.answer);
    answerMap.set(r.questionId, r.answer);
  }

  return finalizeAttemptResponses(attempt, schoolId, answerMap, actor, ipAddress, now, false, submitIdempotencyKey);
}

async function gradeAttempt(id, schoolId, grades, actor, ipAddress) {
  const attempt = await prisma.assessmentAttempt.findFirst({
    where: { id, assessment: { schoolId } },
    include: {
      assessment: { include: { questions: true } },
      student: { select: { id: true, sectionId: true, schoolId: true } },
      responses: true,
    },
  });

  if (!attempt) throw new AppError(404, 'Attempt not found');
  await assertTeacherCanGrade(actor, schoolId, {
    sectionId: attempt.assessment.sectionId || attempt.student.sectionId,
    subjectId: attempt.assessment.subjectId,
  });
  if (attempt.status === 'in_progress') {
    throw new AppError(400, 'Cannot grade an attempt that has not been submitted');
  }

  const questionMap = new Map(attempt.assessment.questions.map((q) => [q.id, q]));
  const seenGradeQuestionIds = new Set();
  for (const g of grades) {
    const question = questionMap.get(g.questionId);
    if (!question) {
      throw new AppError(400, `Question ${g.questionId} does not belong to this assessment`);
    }
    if (seenGradeQuestionIds.has(g.questionId)) {
      throw new AppError(400, `Duplicate questionId in grades: ${g.questionId}`);
    }
    if (g.marksAwarded > question.marks) {
      throw new AppError(400, `marksAwarded cannot exceed question max marks (${question.marks})`);
    }
    seenGradeQuestionIds.add(g.questionId);
  }

  const now = new Date();
  const { saved, gradingSummary } = await prisma.$transaction(async (tx) => {
    for (const g of grades) {
      await tx.questionResponse.upsert({
        where: { attemptId_questionId: { attemptId: id, questionId: g.questionId } },
        update: {
          marksAwarded: g.marksAwarded,
          isCorrect: g.isCorrect ?? g.marksAwarded > 0,
          graderComment: g.graderComment ?? null,
          gradedById: actor.id,
          gradedAt: now,
        },
        create: {
          attemptId: id,
          questionId: g.questionId,
          marksAwarded: g.marksAwarded,
          isCorrect: g.isCorrect ?? g.marksAwarded > 0,
          graderComment: g.graderComment ?? null,
          gradedById: actor.id,
          gradedAt: now,
        },
      });
    }

    const allResponses = await tx.questionResponse.findMany({ where: { attemptId: id } });
    const summary = computeGradingSummary(attempt.assessment.questions, allResponses);

    let manualScore = 0;
    let autoScore = 0;
    for (const r of allResponses) {
      const q = questionMap.get(r.questionId);
      if (q && SUBJECTIVE_TYPES.has(q.questionType)) {
        if (r.gradedById) {
          manualScore += r.marksAwarded;
        }
      } else {
        autoScore += r.marksAwarded;
      }
    }

    autoScore = round2(autoScore);
    manualScore = round2(manualScore);

    if (!summary.isGradingComplete) {
      const partial = await tx.assessmentAttempt.update({
        where: { id },
        data: {
          status: 'submitted',
          gradedAt: null,
          autoScore,
          manualScore,
          totalScore: 0,
          percentage: 0,
          isPassed: false,
        },
      });
      return { saved: partial, gradingSummary: summary };
    }

    const totalScore = round2(Math.max(0, autoScore + manualScore));
    const totalMarks = attempt.assessment.totalMarks || 1;
    const percentage = round2((totalScore / totalMarks) * 100);
    const policy = await resolveActiveProgressionPolicy(tx, schoolId);
    const isPassed = isAssessmentPassed(percentage, attempt.assessment.passPercentage);
    const isPassedForProgression = evaluatePolicyThreshold(percentage, policy);

    const finalized = await tx.assessmentAttempt.update({
      where: { id },
      data: {
        status: 'graded',
        gradedAt: now,
        autoScore,
        manualScore,
        totalScore,
        percentage,
        isPassed,
      },
    });

    await recordScoreVersion(tx, {
      attemptId: id,
      earnedMarks: totalScore,
      maxMarks: totalMarks,
      hasUngradedSubjective: false,
      isFinal: true,
      createdById: actor.id,
      reason: 'manual_grading_completed',
    });

    await recordEvaluation(tx, {
      schoolId,
      studentId: attempt.studentId,
      assessmentId: attempt.assessmentId,
      attemptId: id,
      targetChapterId: attempt.assessment.chapterId || null,
      policy,
      earnedMarks: totalScore,
      maxMarks: totalMarks,
      percentage,
      passed: isPassedForProgression,
      resultCode: isPassedForProgression ? 'PASSED' : 'BELOW_THRESHOLD',
    });

    if (attempt.assessment.chapterId) {
      await updateProgressionOnAttempt(
        tx,
        attempt.studentId,
        attempt.assessment.chapterId,
        percentage,
        isPassedForProgression
      );
    }

    return { saved: finalized, gradingSummary: summary };
  });

  if (!gradingSummary.isGradingComplete) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'ASSESSMENT_ATTEMPT_PARTIALLY_GRADED',
      entityType: 'AssessmentAttempt',
      entityId: id,
      metadata: {
        gradedQuestionIds: grades.map((g) => g.questionId),
        pendingGradingCount: gradingSummary.pendingGradingCount,
      },
      ipAddress,
    });
  } else {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'ASSESSMENT_ATTEMPT_GRADED',
      entityType: 'AssessmentAttempt',
      entityId: id,
      metadata: { totalScore: saved.totalScore, percentage: saved.percentage, isPassed: saved.isPassed },
      ipAddress,
    });
    if (attempt.assessment.isResultPublished) {
      await notifyAssessmentResult(schoolId, saved, attempt.assessment);
    }
  }

  return {
    ...saved,
    pendingGradingCount: gradingSummary.pendingGradingCount,
    pendingQuestionIds: gradingSummary.pendingQuestionIds,
  };
}

async function listAttemptScores(id, schoolId, actor) {
  const attempt = await prisma.assessmentAttempt.findFirst({
    where: { id, assessment: { schoolId } },
    include: {
      assessment: { select: { sectionId: true, subjectId: true, isResultPublished: true } },
      student: { select: { id: true, sectionId: true } },
    },
  });
  if (!attempt) throw new AppError(404, 'Attempt not found');

  if (actor.role === 'student') {
    if (attempt.studentId !== actor.studentProfile?.id) {
      throw new AppError(403, 'Access denied to this attempt scores');
    }
    if (!attempt.assessment.isResultPublished) {
      throw new AppError(403, 'Results have not been published yet');
    }
  } else if (actor.role === 'parent') {
    await assertParentOwnsStudent(actor.id, attempt.studentId);
    if (!attempt.assessment.isResultPublished) {
      throw new AppError(403, 'Results have not been published yet');
    }
  } else if (actor.role === 'teacher') {
    await assertTeacherCanGrade(actor, schoolId, {
      sectionId: attempt.assessment.sectionId || attempt.student.sectionId,
      subjectId: attempt.assessment.subjectId,
    });
  }

  return prisma.score.findMany({
    where: { attemptId: id },
    orderBy: { versionNumber: 'asc' },
    include: { createdBy: { select: { id: true, fullName: true, role: true } } },
  });
}

module.exports = {
  autoGradeQuestion,
  computeGradingSummary,
  isPassingScore,
  isAssessmentPassed,
  getAttemptTiming,
  listAttempts,
  startAttempt,
  getAttempt,
  listAttemptScores,
  autosaveAttempt,
  autoSubmitAttempt,
  submitAttempt,
  gradeAttempt,
};
