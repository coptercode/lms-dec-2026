const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertSchoolRecord, assertSectionInSchool, assertTeacherAssignedToSectionSubject } = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { assertTopicAccessible } = require('../study-materials/studyMaterials.service');

async function getLessonPlanById(id, schoolId, actor) {
  const plan = await prisma.lessonPlan.findFirst({
    where: { id, schoolId },
    include: {
      teacher: { select: { id: true, fullName: true } },
      section: { include: { classRoom: { select: { id: true, name: true } } } },
      topic: { select: { id: true, title: true, chapterId: true } },
    },
  });
  if (!plan) throw new AppError(404, 'LessonPlan not found');
  if (actor.role === 'teacher' && plan.teacherId !== actor.id) {
    throw new AppError(403, 'Teachers can only access their own lesson plans');
  }
  return plan;
}

async function listLessonPlans(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    schoolId,
    ...(actor.role === 'teacher' ? { teacherId: actor.id } : query.teacherId ? { teacherId: query.teacherId } : {}),
    ...(query.sectionId ? { sectionId: query.sectionId } : {}),
    ...(query.topicId ? { topicId: query.topicId } : {}),
    ...(query.status ? { status: query.status } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.lessonPlan.findMany({
      where,
      skip,
      take: limit,
      orderBy: { scheduledDate: 'asc' },
      include: {
        teacher: { select: { id: true, fullName: true } },
        section: { include: { classRoom: { select: { id: true, name: true } } } },
        topic: { select: { id: true, title: true } },
      },
    }),
    prisma.lessonPlan.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createLessonPlan(schoolId, data, actor, ipAddress) {
  await assertSectionInSchool(data.sectionId, schoolId);
  const topic = await assertTopicAccessible(data.topicId, schoolId);

  if (actor.role === 'teacher') {
    await assertTeacherAssignedToSectionSubject(
      actor,
      schoolId,
      { sectionId: data.sectionId, subjectId: topic.chapter.subjectId },
      'Teachers must be assigned to the subject and section for this academic year before creating a lesson plan'
    );
  }

  const plan = await prisma.lessonPlan.create({
    data: {
      schoolId,
      teacherId: actor.id,
      ...data,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'LESSON_PLAN_CREATED',
    entityType: 'LessonPlan',
    entityId: plan.id,
    ipAddress,
  });

  return plan;
}

async function updateLessonPlan(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('lessonPlan', id, schoolId, 'LessonPlan');
  if (actor.role === 'teacher') {
    if (existing.teacherId !== actor.id) {
      throw new AppError(403, 'Teachers can only update their own lesson plans');
    }
    const topic = await assertTopicAccessible(existing.topicId, schoolId);
    await assertTeacherAssignedToSectionSubject(
      actor,
      schoolId,
      { sectionId: existing.sectionId, subjectId: topic.chapter.subjectId },
      'Teachers must be assigned to the subject and section for this academic year before modifying a lesson plan'
    );
  }

  const updated = await prisma.lessonPlan.update({ where: { id }, data });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'LESSON_PLAN_UPDATED',
    entityType: 'LessonPlan',
    entityId: id,
    ipAddress,
  });
  return updated;
}

async function deleteLessonPlan(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('lessonPlan', id, schoolId, 'LessonPlan');
  if (actor.role === 'teacher' && existing.teacherId !== actor.id) {
    throw new AppError(403, 'Teachers can only delete their own lesson plans');
  }

  await prisma.lessonPlan.delete({ where: { id } });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'LESSON_PLAN_DELETED',
    entityType: 'LessonPlan',
    entityId: id,
    ipAddress,
  });
}

module.exports = {
  getLessonPlanById,
  listLessonPlans,
  createLessonPlan,
  updateLessonPlan,
  deleteLessonPlan,
};
