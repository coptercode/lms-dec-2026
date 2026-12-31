const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { logAudit } = require('../../utils/audit');

async function listBoards({ includeGrades = false } = {}) {
  return prisma.board.findMany({
    orderBy: { name: 'asc' },
    include: includeGrades
      ? { grades: { orderBy: { gradeNumber: 'asc' } } }
      : undefined,
  });
}

async function createBoard(data, actor, ipAddress) {
  const board = await prisma.board.create({ data });
  await logAudit({
    userId: actor.id,
    action: 'BOARD_CREATED',
    entityType: 'Board',
    entityId: board.id,
    metadata: { code: board.code },
    ipAddress,
  });
  return board;
}

async function updateBoard(id, data, actor, ipAddress) {
  const board = await prisma.board.update({ where: { id }, data });
  await logAudit({
    userId: actor.id,
    action: 'BOARD_UPDATED',
    entityType: 'Board',
    entityId: board.id,
    ipAddress,
  });
  return board;
}

async function listGrades(boardId) {
  const board = await prisma.board.findUnique({ where: { id: boardId }, select: { id: true } });
  if (!board) throw new AppError(404, 'Board not found');

  return prisma.gradeLevel.findMany({
    where: { boardId },
    orderBy: { gradeNumber: 'asc' },
  });
}

async function createGrade(boardId, data, actor, ipAddress) {
  const board = await prisma.board.findUnique({ where: { id: boardId }, select: { id: true } });
  if (!board) throw new AppError(404, 'Board not found');

  const grade = await prisma.gradeLevel.create({
    data: { boardId, ...data },
  });
  await logAudit({
    userId: actor.id,
    action: 'GRADE_LEVEL_CREATED',
    entityType: 'GradeLevel',
    entityId: grade.id,
    metadata: { boardId, gradeNumber: grade.gradeNumber },
    ipAddress,
  });
  return grade;
}

function assertExamPatternAccess(subjectSchoolId, actor) {
  if (actor.role === 'super_admin') {
    return;
  }
  if (!subjectSchoolId || subjectSchoolId !== actor.schoolId) {
    throw new AppError(403, 'You can only manage exam patterns for your own school subjects');
  }
}

async function getActorBoardAndGradeScope(actor) {
  if (!actor || actor.role === 'super_admin') {
    return { boardId: null, gradeLevelId: null };
  }
  const school = actor.schoolId
    ? await prisma.school.findUnique({ where: { id: actor.schoolId }, select: { boardId: true } })
    : null;
  let gradeLevelId = null;
  if (actor.role === 'student' && actor.studentProfile?.sectionId) {
    const section = await prisma.section.findUnique({
      where: { id: actor.studentProfile.sectionId },
      select: { classRoom: { select: { gradeLevelId: true } } },
    });
    gradeLevelId = section?.classRoom?.gradeLevelId || null;
  }
  return { boardId: school?.boardId || null, gradeLevelId };
}

function calculateExamPatternMarks(sections) {
  const sum = sections.reduce((acc, s) => acc + Number(s.count) * Number(s.marksPerQuestion), 0);
  return Math.round(sum * 100) / 100;
}

async function assertExamPatternHierarchy({ boardId, gradeLevelId, subjectId, totalMarks, sections }, actor) {
  const [grade, subject] = await Promise.all([
    prisma.gradeLevel.findUnique({ where: { id: gradeLevelId }, select: { id: true, boardId: true } }),
    prisma.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, schoolId: true, gradeLevelId: true, gradeLevel: { select: { boardId: true } } },
    }),
  ]);

  if (!subject) throw new AppError(404, 'Subject not found');
  assertExamPatternAccess(subject.schoolId, actor);

  if (!grade) throw new AppError(404, 'GradeLevel not found');
  if (grade.boardId !== boardId) {
    throw new AppError(400, 'gradeLevelId does not belong to boardId');
  }
  if (subject.gradeLevelId !== gradeLevelId || subject.gradeLevel.boardId !== boardId) {
    throw new AppError(400, 'subjectId does not belong to the specified board and grade level');
  }

  if (actor.role !== 'super_admin') {
    const { boardId: actorBoardId } = await getActorBoardAndGradeScope(actor);
    if (!actorBoardId || actorBoardId !== boardId) {
      throw new AppError(403, 'You can only manage exam patterns for your school board');
    }
  }

  const sectionSum = calculateExamPatternMarks(sections);
  if (Math.abs(sectionSum - Number(totalMarks)) > 1e-6) {
    throw new AppError(
      400,
      `Exam pattern section marks (${sectionSum}) must equal totalMarks (${totalMarks})`
    );
  }

  return subject;
}

async function listExamPatterns({ boardId, gradeLevelId, subjectId }, actor) {
  const scope = await getActorBoardAndGradeScope(actor);

  if (actor.role !== 'super_admin') {
    if (!scope.boardId) return [];
    if (boardId && boardId !== scope.boardId) {
      throw new AppError(403, 'Access denied to exam patterns for another board');
    }
    if (actor.role === 'student') {
      if (!scope.gradeLevelId) return [];
      if (gradeLevelId && gradeLevelId !== scope.gradeLevelId) {
        throw new AppError(403, 'Access denied to exam patterns for another grade level');
      }
    }
  }

  return prisma.examPattern.findMany({
    where: {
      ...(actor.role === 'super_admin'
        ? {
            ...(boardId ? { boardId } : {}),
            ...(gradeLevelId ? { gradeLevelId } : {}),
          }
        : {
            boardId: scope.boardId,
            ...(actor.role === 'student'
              ? { gradeLevelId: scope.gradeLevelId }
              : gradeLevelId
                ? { gradeLevelId }
                : {}),
            subject: { OR: [{ schoolId: actor.schoolId }, { schoolId: null }] },
          }),
      ...(subjectId ? { subjectId } : {}),
    },
    include: {
      board: { select: { id: true, name: true, code: true } },
      gradeLevel: { select: { id: true, gradeNumber: true, name: true } },
      subject: { select: { id: true, name: true, code: true, schoolId: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

async function createExamPattern(data, actor, ipAddress) {
  const subject = await assertExamPatternHierarchy(data, actor);

  const pattern = await prisma.examPattern.create({ data });
  await logAudit({
    schoolId: subject.schoolId || actor.schoolId,
    userId: actor.id,
    action: 'EXAM_PATTERN_CREATED',
    entityType: 'ExamPattern',
    entityId: pattern.id,
    metadata: { boardId: data.boardId, gradeLevelId: data.gradeLevelId, subjectId: data.subjectId },
    ipAddress,
  });
  return pattern;
}

async function updateExamPattern(id, data, actor, ipAddress) {
  const existing = await prisma.examPattern.findUnique({
    where: { id },
    include: { subject: { select: { schoolId: true } } },
  });
  if (!existing) throw new AppError(404, 'ExamPattern not found');
  assertExamPatternAccess(existing.subject.schoolId, actor);

  const merged = {
    boardId: data.boardId || existing.boardId,
    gradeLevelId: data.gradeLevelId || existing.gradeLevelId,
    subjectId: data.subjectId || existing.subjectId,
    totalMarks: data.totalMarks !== undefined ? data.totalMarks : existing.totalMarks,
    sections: data.sections || existing.sections,
  };
  await assertExamPatternHierarchy(merged, actor);

  const pattern = await prisma.examPattern.update({ where: { id }, data });
  await logAudit({
    schoolId: existing.subject.schoolId || actor.schoolId,
    userId: actor.id,
    action: 'EXAM_PATTERN_UPDATED',
    entityType: 'ExamPattern',
    entityId: pattern.id,
    ipAddress,
  });
  return pattern;
}

async function deleteExamPattern(id, actor, ipAddress) {
  await prisma.examPattern.delete({ where: { id } });
  await logAudit({
    userId: actor.id,
    action: 'EXAM_PATTERN_DELETED',
    entityType: 'ExamPattern',
    entityId: id,
    ipAddress,
  });
}

module.exports = {
  assertExamPatternAccess,
  calculateExamPatternMarks,
  listBoards,
  createBoard,
  updateBoard,
  listGrades,
  createGrade,
  listExamPatterns,
  createExamPattern,
  updateExamPattern,
  deleteExamPattern,
};
