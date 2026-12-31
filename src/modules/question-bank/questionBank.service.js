const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const {
  assertSchoolRecord,
  assertTeacherCanAccessAssessment,
  getTeacherAssignedScopes,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { assertValidQuestion } = require('../assessments/questionValidation');

async function validateBankHierarchy(schoolId, { subjectId, chapterId, topicId }) {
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

  if (topicId) {
    const topic = await prisma.topic.findUnique({
      where: { id: topicId },
      include: { chapter: { select: { id: true, subjectId: true } } },
    });
    if (!topic || topic.chapter.subjectId !== subjectId) {
      throw new AppError(400, 'topicId does not belong to subjectId');
    }
    if (chapterId && topic.chapterId !== chapterId) {
      throw new AppError(400, 'topicId does not belong to chapterId');
    }
  }
}

async function listBankItems(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);

  let subjectScope = {};
  if (actor.role === 'teacher') {
    const { subjectIds } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    if (subjectIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    }
    if (query.subjectId && !subjectIds.includes(query.subjectId)) {
      throw new AppError(403, 'Access denied: you are not assigned to this subject');
    }
    subjectScope = { subjectId: query.subjectId ? query.subjectId : { in: subjectIds } };
  } else if (query.subjectId) {
    subjectScope = { subjectId: query.subjectId };
  }

  const where = {
    schoolId,
    ...subjectScope,
    ...(query.chapterId ? { chapterId: query.chapterId } : {}),
    ...(query.topicId ? { topicId: query.topicId } : {}),
    ...(query.questionType ? { questionType: query.questionType } : {}),
    ...(query.difficulty ? { difficulty: query.difficulty } : {}),
    ...(query.tag ? { tags: { has: String(query.tag).trim() } } : {}),
    ...(query.isArchived !== undefined ? { isArchived: query.isArchived === 'true' } : { isArchived: false }),
    ...(query.search
      ? { prompt: { contains: String(query.search).trim(), mode: 'insensitive' } }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.questionBankItem.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        subject: { select: { id: true, name: true, code: true, gradeLevelId: true } },
        chapter: { select: { id: true, title: true, orderIndex: true } },
        topic: { select: { id: true, title: true, orderIndex: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
    }),
    prisma.questionBankItem.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function getBankItem(id, schoolId, actor) {
  const item = await prisma.questionBankItem.findFirst({
    where: { id, schoolId },
    include: {
      subject: { select: { id: true, name: true, code: true, gradeLevelId: true } },
      chapter: { select: { id: true, title: true, orderIndex: true } },
      topic: { select: { id: true, title: true, orderIndex: true } },
      createdBy: { select: { id: true, fullName: true } },
    },
  });
  if (!item) throw new AppError(404, 'Question bank item not found');

  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: null, subjectId: item.subjectId },
    'Access denied: you are not assigned to this subject'
  );
  return item;
}

async function createBankItem(schoolId, data, actor, ipAddress) {
  await validateBankHierarchy(schoolId, {
    subjectId: data.subjectId,
    chapterId: data.chapterId ?? null,
    topicId: data.topicId ?? null,
  });
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: null, subjectId: data.subjectId },
    'You are not assigned to create question bank items for this subject'
  );
  assertValidQuestion(data);

  const item = await prisma.questionBankItem.create({
    data: {
      schoolId,
      createdById: actor.id,
      subjectId: data.subjectId,
      chapterId: data.chapterId ?? null,
      topicId: data.topicId ?? null,
      questionType: data.questionType,
      prompt: data.prompt,
      options: data.options ?? null,
      correctAnswer: data.correctAnswer ?? null,
      marks: data.marks,
      negativeMarks: data.negativeMarks ?? null,
      partialCredit: data.partialCredit ?? false,
      numericTolerance: data.numericTolerance ?? null,
      numericUnit: data.numericUnit ?? null,
      maxWords: data.maxWords ?? null,
      maxChars: data.maxChars ?? null,
      difficulty: data.difficulty ?? 'medium',
      tags: data.tags ? [...new Set(data.tags.map((t) => t.trim()))] : [],
      explanation: data.explanation ?? null,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'QUESTION_BANK_ITEM_CREATED',
    entityType: 'QuestionBankItem',
    entityId: item.id,
    metadata: { subjectId: item.subjectId, questionType: item.questionType },
    ipAddress,
  });
  return item;
}

async function updateBankItem(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('questionBankItem', id, schoolId, 'QuestionBankItem');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only update their own question bank items');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: null, subjectId: existing.subjectId },
    'You are not assigned to update question bank items for this subject'
  );

  const effectiveSubjectId = data.subjectId !== undefined ? data.subjectId : existing.subjectId;
  const effectiveChapterId = data.chapterId !== undefined ? data.chapterId : existing.chapterId;
  const effectiveTopicId = data.topicId !== undefined ? data.topicId : existing.topicId;

  if (data.subjectId !== undefined || data.chapterId !== undefined || data.topicId !== undefined) {
    await validateBankHierarchy(schoolId, {
      subjectId: effectiveSubjectId,
      chapterId: effectiveChapterId ?? null,
      topicId: effectiveTopicId ?? null,
    });
    await assertTeacherCanAccessAssessment(
      actor,
      schoolId,
      { sectionId: null, subjectId: effectiveSubjectId },
      'You are not assigned to move this question bank item to the target subject'
    );
  }

  const merged = { ...existing, ...data };
  assertValidQuestion(merged);

  const updated = await prisma.questionBankItem.update({
    where: { id },
    data: {
      ...data,
      ...(data.tags ? { tags: [...new Set(data.tags.map((t) => t.trim()))] } : {}),
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'QUESTION_BANK_ITEM_UPDATED',
    entityType: 'QuestionBankItem',
    entityId: id,
    ipAddress,
  });
  return updated;
}

async function setBankItemArchived(id, schoolId, isArchived, actor, ipAddress) {
  const existing = await assertSchoolRecord('questionBankItem', id, schoolId, 'QuestionBankItem');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only archive or restore their own question bank items');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: null, subjectId: existing.subjectId },
    'You are not assigned to modify question bank items for this subject'
  );

  const updated = await prisma.questionBankItem.update({
    where: { id },
    data: { isArchived },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: isArchived ? 'QUESTION_BANK_ITEM_ARCHIVED' : 'QUESTION_BANK_ITEM_RESTORED',
    entityType: 'QuestionBankItem',
    entityId: id,
    ipAddress,
  });
  return updated;
}

async function deleteBankItem(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('questionBankItem', id, schoolId, 'QuestionBankItem');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only delete their own question bank items');
  }
  await assertTeacherCanAccessAssessment(
    actor,
    schoolId,
    { sectionId: null, subjectId: existing.subjectId },
    'You are not assigned to delete question bank items for this subject'
  );

  await prisma.questionBankItem.delete({ where: { id } });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'QUESTION_BANK_ITEM_DELETED',
    entityType: 'QuestionBankItem',
    entityId: id,
    ipAddress,
  });
}

module.exports = {
  listBankItems,
  getBankItem,
  createBankItem,
  updateBankItem,
  setBankItemArchived,
  deleteBankItem,
};
