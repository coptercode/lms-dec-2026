const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  assertSchoolRecord,
  assertSectionInSchool,
  assertTeacherCanAccessAssessment,
  getTeacherAssignedScopes,
  getStudentScope,
  getParentLinkedScopes,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { notifyAssessmentPublished, notifyAssessmentResult } = require('../notifications/triggers');
const { assertValidQuestion } = require('./questionValidation');
const { deterministicShuffle } = require('./assessmentsAnalytics.service');

function buildParentVisibilityClause(sectionIds, gradeLevelIds) {
  const clauses = [];
  if (sectionIds.length > 0) {
    clauses.push({ sectionId: { in: sectionIds } });
  }
  if (gradeLevelIds.length > 0) {
    clauses.push({ sectionId: null, subject: { gradeLevelId: { in: gradeLevelIds } } });
  }
  return clauses.length > 0 ? { OR: clauses } : null;
}

async function validateAssessmentHierarchy(schoolId, { subjectId, chapterId, sectionId }) {
  const [school, subject] = await Promise.all([
    prisma.school.findUnique({ where: { id: schoolId }, select: { boardId: true } }),
    prisma.subject.findUnique({
      where: { id: subjectId },
      include: { gradeLevel: { select: { id: true, boardId: true } } },
    }),
  ]);

  if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Subject not found for this school');
  }
  if (school && subject.gradeLevel.boardId !== school.boardId) {
    throw new AppError(400, 'Subject does not belong to the school board');
  }

  if (chapterId) {
    const chapter = await prisma.chapter.findUnique({ where: { id: chapterId } });
    if (!chapter || chapter.subjectId !== subjectId) {
      throw new AppError(400, 'chapterId does not belong to subjectId');
    }
  }

  if (sectionId) {
    const section = await assertSectionInSchool(sectionId, schoolId);
    if (section.classRoom.gradeLevelId !== subject.gradeLevelId) {
      throw new AppError(400, 'sectionId grade level does not match subjectId grade level');
    }
  }
}

async function assertAssessmentQuestionsEditable(assessment) {
  if (assessment.isPublished) {
    throw new AppError(409, 'Cannot modify questions on a published assessment');
  }
  const attemptCount = await prisma.assessmentAttempt.count({
    where: { assessmentId: assessment.id },
  });
  if (attemptCount > 0) {
    throw new AppError(409, 'Cannot modify questions on an assessment that already has student attempts');
  }
}

function datesEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return new Date(a).getTime() === new Date(b).getTime();
}

async function listAssessments(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);

  let roleFilter = {};
  if (actor.role === 'parent') {
    let parentSectionFilter = null;
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      const child = await prisma.studentProfile.findFirst({
        where: { id: query.studentId, schoolId },
        select: {
          sectionId: true,
          section: { select: { classRoom: { select: { gradeLevelId: true } } } },
        },
      });
      if (!child?.sectionId) {
        return paginatedResponse([], 0, { page, limit });
      }
      const gradeId = child.section?.classRoom?.gradeLevelId;
      parentSectionFilter = buildParentVisibilityClause(
        [child.sectionId],
        gradeId ? [gradeId] : []
      );
    } else {
      const { sectionIds, gradeLevelIds } = await getParentLinkedScopes(actor.id, schoolId);
      if (sectionIds.length === 0 && gradeLevelIds.length === 0) {
        return paginatedResponse([], 0, { page, limit });
      }
      if (query.sectionId) {
        if (!sectionIds.includes(query.sectionId)) {
          throw new AppError(403, 'Access denied: section is not associated with your linked children');
        }
        const section = await assertSectionInSchool(query.sectionId, schoolId);
        parentSectionFilter = buildParentVisibilityClause(
          [query.sectionId],
          [section.classRoom.gradeLevelId]
        );
      } else {
        parentSectionFilter = buildParentVisibilityClause(sectionIds, gradeLevelIds);
      }
    }

    if (!parentSectionFilter) {
      return paginatedResponse([], 0, { page, limit });
    }
    roleFilter = { isPublished: true, ...parentSectionFilter };
  } else if (actor.role === 'student') {
    const { sectionId, gradeLevelId } = await getStudentScope(actor.studentProfile, schoolId);
    if (!sectionId || !gradeLevelId) {
      return paginatedResponse([], 0, { page, limit });
    }
    roleFilter = {
      isPublished: true,
      OR: [
        { sectionId },
        { sectionId: null, subject: { gradeLevelId } },
      ],
    };
  } else if (actor.role === 'teacher') {
    const { pairs, subjectIds } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    if (pairs.length === 0 && subjectIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    }
    roleFilter = {
      ...(query.isPublished !== undefined ? { isPublished: query.isPublished === 'true' } : {}),
      OR: [
        ...pairs.map((p) => ({ sectionId: p.sectionId, subjectId: p.subjectId })),
        ...(subjectIds.length > 0 ? [{ sectionId: null, subjectId: { in: subjectIds } }] : []),
      ],
    };
  } else if (query.isPublished !== undefined) {
    roleFilter = { isPublished: query.isPublished === 'true' };
  }

  const where = {
    schoolId,
    ...(query.subjectId ? { subjectId: query.subjectId } : {}),
    ...(query.chapterId ? { chapterId: query.chapterId } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...roleFilter,
  };

  const [items, total] = await Promise.all([
    prisma.assessment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        subject: { select: { id: true, name: true, code: true, gradeLevelId: true } },
        chapter: { select: { id: true, title: true, orderIndex: true } },
        _count: { select: { questions: true } },
      },
    }),
    prisma.assessment.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function getAssessment(id, schoolId, actor) {
  const assessment = await prisma.assessment.findFirst({
    where: { id, schoolId },
    include: {
      subject: { select: { id: true, name: true, code: true, gradeLevelId: true } },
      chapter: { select: { id: true, title: true, orderIndex: true } },
      questions: { orderBy: { orderIndex: 'asc' } },
    },
  });

  if (!assessment) throw new AppError(404, 'Assessment not found');

  const isLearnerOrParent = actor.role === 'student' || actor.role === 'parent';
  if (isLearnerOrParent && !assessment.isPublished) {
    throw new AppError(404, 'Assessment not found');
  }

  if (actor.role === 'student') {
    const { sectionId, gradeLevelId } = await getStudentScope(actor.studentProfile, schoolId);
    if (assessment.sectionId) {
      if (!sectionId || assessment.sectionId !== sectionId) {
        throw new AppError(403, 'Access denied: assessment is not assigned to your section');
      }
    } else if (!gradeLevelId || assessment.subject.gradeLevelId !== gradeLevelId) {
      throw new AppError(403, 'Access denied: assessment grade level does not match your grade');
    }
  } else if (actor.role === 'parent') {
    const { sectionIds, gradeLevelIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (assessment.sectionId) {
      if (!sectionIds.includes(assessment.sectionId)) {
        throw new AppError(403, 'Access denied: assessment is not assigned to your linked children');
      }
    } else if (!gradeLevelIds.includes(assessment.subject.gradeLevelId)) {
      throw new AppError(403, 'Access denied: assessment grade level does not match your linked children');
    }
  } else if (actor.role === 'teacher') {
    await assertTeacherCanAccessAssessment(
      actor,
      schoolId,
      { sectionId: assessment.sectionId, subjectId: assessment.subjectId },
      'Access denied: you are not assigned to this assessment section and subject'
    );
  }

  if (isLearnerOrParent) {
    let qs = assessment.questions.map(({ correctAnswer, explanation, ...q }) => q);
    if (actor.role === 'student') {
      const seed = `${assessment.id}:${actor.studentProfile?.id || actor.id}`;
      if (assessment.shuffleQuestions) {
        qs = deterministicShuffle(qs, seed);
      }
      if (assessment.shuffleOptions) {
        qs = qs.map((q) => {
          if ((q.questionType === 'mcq' || q.questionType === 'multiple_select') && Array.isArray(q.options)) {
            return { ...q, options: deterministicShuffle(q.options, `${seed}:${q.id}`) };
          }
          return q;
        });
      }
    }
    assessment.questions = qs;
  }

  return assessment;
}

async function createAssessment(schoolId, data, actor, ipAddress) {
  await validateAssessmentHierarchy(schoolId, {
    subjectId: data.subjectId,
    chapterId: data.chapterId ?? null,
    sectionId: data.sectionId ?? null,
  });

  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: data.sectionId ?? null, subjectId: data.subjectId },
    'You are not assigned to create assessments for this section and subject'
  );

  const assessment = await prisma.assessment.create({
    data: {
      schoolId,
      createdById: actor.id,
      ...data,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ASSESSMENT_CREATED',
    entityType: 'Assessment',
    entityId: assessment.id,
    ipAddress,
  });

  return assessment;
}

async function updateAssessment(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('assessment', id, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only update their own assessments');
  }

  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to update assessments for this section and subject'
  );

  const effectiveSubjectId = data.subjectId !== undefined ? data.subjectId : existing.subjectId;
  const effectiveChapterId = data.chapterId !== undefined ? data.chapterId : existing.chapterId;
  const effectiveSectionId = data.sectionId !== undefined ? data.sectionId : existing.sectionId;

  const isScopeOrStructureChange =
    (data.subjectId !== undefined && data.subjectId !== existing.subjectId) ||
    (data.chapterId !== undefined && (data.chapterId ?? null) !== (existing.chapterId ?? null)) ||
    (data.sectionId !== undefined && (data.sectionId ?? null) !== (existing.sectionId ?? null)) ||
    (data.type !== undefined && data.type !== existing.type) ||
    (data.durationMinutes !== undefined && data.durationMinutes !== existing.durationMinutes) ||
    (data.totalMarks !== undefined && Math.abs(Number(data.totalMarks) - Number(existing.totalMarks)) > 1e-6) ||
    (data.passPercentage !== undefined && Math.abs(Number(data.passPercentage) - Number(existing.passPercentage)) > 1e-6) ||
    (data.maxAttempts !== undefined && (data.maxAttempts ?? null) !== (existing.maxAttempts ?? null)) ||
    (data.shuffleQuestions !== undefined && data.shuffleQuestions !== existing.shuffleQuestions) ||
    (data.shuffleOptions !== undefined && data.shuffleOptions !== existing.shuffleOptions);

  const isScheduleChange =
    (data.scheduledAt !== undefined && !datesEqual(data.scheduledAt, existing.scheduledAt)) ||
    (data.endsAt !== undefined && !datesEqual(data.endsAt, existing.endsAt));

  const effectiveScheduledAt = data.scheduledAt !== undefined ? data.scheduledAt : existing.scheduledAt;
  const effectiveEndsAt = data.endsAt !== undefined ? data.endsAt : existing.endsAt;
  if (effectiveScheduledAt && effectiveEndsAt && new Date(effectiveEndsAt) <= new Date(effectiveScheduledAt)) {
    throw new AppError(400, 'endsAt must be after scheduledAt');
  }

  if (isScopeOrStructureChange || isScheduleChange) {
    const attemptCount = await prisma.assessmentAttempt.count({ where: { assessmentId: id } });
    const examStarted = existing.isPublished && existing.scheduledAt && new Date(existing.scheduledAt) <= new Date();

    if (isScopeOrStructureChange && (existing.isPublished || attemptCount > 0)) {
      throw new AppError(
        409,
        'Cannot modify structure, scope, duration, or totalMarks of a published assessment or one with student attempts'
      );
    }

    if (isScheduleChange && (attemptCount > 0 || examStarted)) {
      throw new AppError(
        409,
        'Cannot modify scheduledAt after the examination has started or student attempts exist'
      );
    }
  }

  if (
    data.subjectId !== undefined ||
    data.chapterId !== undefined ||
    data.sectionId !== undefined
  ) {
    await validateAssessmentHierarchy(schoolId, {
      subjectId: effectiveSubjectId,
      chapterId: effectiveChapterId ?? null,
      sectionId: effectiveSectionId ?? null,
    });

    await assertTeacherCanAccessAssessment(
      actor,
      schoolId,
      { sectionId: effectiveSectionId ?? null, subjectId: effectiveSubjectId },
      'You are not assigned to move this assessment to the target section and subject'
    );
  }

  const updated = await prisma.assessment.update({ where: { id }, data });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ASSESSMENT_UPDATED',
    entityType: 'Assessment',
    entityId: id,
    ipAddress,
  });
  return updated;
}

async function deleteAssessment(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('assessment', id, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only delete their own assessments');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to delete assessments for this section and subject'
  );

  const attemptCount = await prisma.assessmentAttempt.count({ where: { assessmentId: id } });
  if (attemptCount > 0) {
    throw new AppError(409, 'Cannot delete an assessment that already has student attempts');
  }

  await prisma.assessment.delete({ where: { id } });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ASSESSMENT_DELETED',
    entityType: 'Assessment',
    entityId: id,
    ipAddress,
  });
}

async function unpublishAssessment(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('assessment', id, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only unpublish their own assessments');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to unpublish assessments for this section and subject'
  );

  const attemptCount = await prisma.assessmentAttempt.count({ where: { assessmentId: id } });
  if (attemptCount > 0) {
    throw new AppError(409, 'Cannot unpublish an assessment that already has student attempts');
  }

  const updated = await prisma.assessment.update({
    where: { id },
    data: { isPublished: false },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ASSESSMENT_UNPUBLISHED',
    entityType: 'Assessment',
    entityId: id,
    ipAddress,
  });
  return updated;
}

async function publishResults(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('assessment', id, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only publish results for their own assessments');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to publish results for this section and subject'
  );

  const now = new Date();
  const updated = await prisma.assessment.update({
    where: { id },
    data: { isResultPublished: true, resultsReleasedAt: existing.resultsReleasedAt || now },
  });

  const gradedAttempts = await prisma.assessmentAttempt.findMany({
    where: { assessmentId: id, status: 'graded' },
  });
  for (const att of gradedAttempts) {
    await notifyAssessmentResult(schoolId, att, updated);
  }

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ASSESSMENT_RESULTS_PUBLISHED',
    entityType: 'Assessment',
    entityId: id,
    metadata: { notifiedAttemptCount: gradedAttempts.length },
    ipAddress,
  });

  return updated;
}

function calculateTotalQuestionMarks(questions) {
  const sum = questions.reduce((acc, q) => acc + Number(q.marks || 0), 0);
  return Math.round(sum * 100) / 100;
}

async function publishAssessment(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('assessment', id, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only publish their own assessments');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to publish assessments for this section and subject'
  );

  const questions = await prisma.question.findMany({
    where: { assessmentId: id },
    select: { marks: true },
  });
  if (questions.length === 0) {
    throw new AppError(400, 'Cannot publish an assessment without questions');
  }

  const sumMarks = calculateTotalQuestionMarks(questions);
  const expectedMarks = Math.round(Number(existing.totalMarks) * 100) / 100;
  if (Math.abs(sumMarks - expectedMarks) > 1e-6) {
    throw new AppError(
      400,
      `Total question marks (${sumMarks}) must equal assessment totalMarks (${expectedMarks}) before publishing`
    );
  }

  const updated = await prisma.assessment.update({
    where: { id },
    data: { isPublished: true },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ASSESSMENT_PUBLISHED',
    entityType: 'Assessment',
    entityId: id,
    ipAddress,
  });

  await notifyAssessmentPublished(schoolId, updated, actor.id);
  return updated;
}

async function addQuestion(assessmentId, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('assessment', assessmentId, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only add questions to their own assessments');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to modify questions for this section and subject'
  );
  await assertAssessmentQuestionsEditable(existing);
  assertValidQuestion(data);

  const duplicateOrder = await prisma.question.findFirst({
    where: { assessmentId, orderIndex: data.orderIndex },
    select: { id: true },
  });
  if (duplicateOrder) {
    throw new AppError(409, `Question orderIndex ${data.orderIndex} already exists on this assessment`);
  }

  const question = await prisma.question.create({
    data: { assessmentId, ...data },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'QUESTION_ADDED',
    entityType: 'Question',
    entityId: question.id,
    metadata: { assessmentId },
    ipAddress,
  });
  return question;
}

async function addQuestionFromBank(assessmentId, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('assessment', assessmentId, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only add questions to their own assessments');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to modify questions for this section and subject'
  );
  await assertAssessmentQuestionsEditable(existing);

  const bankItem = await prisma.questionBankItem.findFirst({
    where: { id: data.questionBankItemId, schoolId, isArchived: false },
  });
  if (!bankItem) throw new AppError(404, 'Question bank item not found or archived');
  if (bankItem.subjectId !== existing.subjectId) {
    throw new AppError(400, 'Question bank item subject must match assessment subject');
  }

  const duplicateOrder = await prisma.question.findFirst({
    where: { assessmentId, orderIndex: data.orderIndex },
    select: { id: true },
  });
  if (duplicateOrder) {
    throw new AppError(409, `Question orderIndex ${data.orderIndex} already exists on this assessment`);
  }

  const payload = {
    questionType: bankItem.questionType,
    prompt: bankItem.prompt,
    options: bankItem.options,
    correctAnswer: bankItem.correctAnswer,
    marks: data.marks ?? bankItem.marks,
    negativeMarks: bankItem.negativeMarks,
    partialCredit: bankItem.partialCredit,
    numericTolerance: bankItem.numericTolerance,
    numericUnit: bankItem.numericUnit,
    maxWords: bankItem.maxWords,
    maxChars: bankItem.maxChars,
    orderIndex: data.orderIndex,
    explanation: bankItem.explanation,
  };
  assertValidQuestion(payload);

  const question = await prisma.question.create({
    data: {
      assessmentId,
      questionBankItemId: bankItem.id,
      ...payload,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'QUESTION_ADDED_FROM_BANK',
    entityType: 'Question',
    entityId: question.id,
    metadata: { assessmentId, questionBankItemId: bankItem.id },
    ipAddress,
  });
  return question;
}

async function updateQuestion(assessmentId, questionId, schoolId, data, actor) {
  const existing = await assertSchoolRecord('assessment', assessmentId, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only update questions on their own assessments');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to modify questions for this section and subject'
  );
  await assertAssessmentQuestionsEditable(existing);

  const q = await prisma.question.findFirst({ where: { id: questionId, assessmentId } });
  if (!q) throw new AppError(404, 'Question not found');

  if (data.orderIndex !== undefined && data.orderIndex !== q.orderIndex) {
    const duplicateOrder = await prisma.question.findFirst({
      where: { assessmentId, orderIndex: data.orderIndex, id: { not: questionId } },
      select: { id: true },
    });
    if (duplicateOrder) {
      throw new AppError(409, `Question orderIndex ${data.orderIndex} already exists on this assessment`);
    }
  }

  const mergedQuestion = { ...q, ...data };
  assertValidQuestion(mergedQuestion);

  return prisma.question.update({ where: { id: questionId }, data });
}

async function deleteQuestion(assessmentId, questionId, schoolId, actor) {
  const existing = await assertSchoolRecord('assessment', assessmentId, schoolId, 'Assessment');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only delete questions on their own assessments');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: existing.sectionId, subjectId: existing.subjectId },
    'You are not assigned to modify questions for this section and subject'
  );
  await assertAssessmentQuestionsEditable(existing);

  const q = await prisma.question.findFirst({ where: { id: questionId, assessmentId } });
  if (!q) throw new AppError(404, 'Question not found');

  await prisma.question.delete({ where: { id: questionId } });
}

module.exports = {
  calculateTotalQuestionMarks,
  listAssessments,
  getAssessment,
  createAssessment,
  updateAssessment,
  deleteAssessment,
  publishAssessment,
  unpublishAssessment,
  publishResults,
  addQuestion,
  addQuestionFromBank,
  updateQuestion,
  deleteQuestion,
};
