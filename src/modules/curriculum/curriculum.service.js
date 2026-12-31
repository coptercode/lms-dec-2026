const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertSchoolRecord, assertSectionInSchool, getParentLinkedScopes } = require('../../utils/ownership');
const { logAudit } = require('../../utils/audit');
const { isAdminRole } = require('../../constants/roles');

async function assertSubjectWritable(subjectId, schoolId, actor) {
  const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
  if (!subject) throw new AppError(404, 'Subject not found');
  if (actor.role !== 'super_admin' && subject.schoolId !== schoolId) {
    throw new AppError(403, 'Cannot modify a subject that does not belong to your school');
  }
  return subject;
}

async function getCurriculumScope(schoolId, actor) {
  if (!actor || actor.role === 'super_admin') {
    return { boardId: null, gradeLevelId: null };
  }
  const school = schoolId
    ? await prisma.school.findUnique({ where: { id: schoolId }, select: { boardId: true } })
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

async function listSubjects(schoolId, query, actor) {
  const scope = await getCurriculumScope(schoolId, actor);

  if (actor && actor.role !== 'super_admin') {
    if (!scope.boardId) return [];
    if (query.gradeLevelId) {
      const grade = await prisma.gradeLevel.findUnique({
        where: { id: query.gradeLevelId },
        select: { id: true, boardId: true },
      });
      if (!grade || grade.boardId !== scope.boardId) {
        throw new AppError(403, 'Access denied to subjects from another education board');
      }
      if (actor.role === 'student' && scope.gradeLevelId && query.gradeLevelId !== scope.gradeLevelId) {
        throw new AppError(403, 'Students can only access subjects for their assigned grade level');
      }
    }
    if (actor.role === 'student' && !scope.gradeLevelId) {
      return [];
    }
  }

  const subjects = await prisma.subject.findMany({
    where: {
      ...(actor?.role === 'student'
        ? { gradeLevelId: scope.gradeLevelId }
        : query.gradeLevelId
          ? { gradeLevelId: query.gradeLevelId }
          : {}),
      ...(scope.boardId ? { gradeLevel: { boardId: scope.boardId } } : {}),
      ...(query.includeArchived === 'true' && isAdminRole(actor?.role)
        ? {}
        : { isArchived: false }),
      OR: schoolId ? [{ schoolId }, { schoolId: null }] : [{ schoolId: null }],
    },
    include: {
      gradeLevel: { select: { id: true, gradeNumber: true, name: true, boardId: true } },
      catalog: { select: { id: true, code: true, name: true, isActive: true, isShared: true } },
      ...(schoolId
        ? { schoolConfigs: { where: { schoolId }, select: { isActive: true } } }
        : {}),
      _count: { select: { chapters: true } },
    },
    orderBy: [{ name: 'asc' }],
  });

  const includeInactive =
    query.includeInactive === 'true' && isAdminRole(actor?.role);

  const enriched = subjects.map((s) => {
    const cfgActive = s.schoolConfigs?.[0]?.isActive;
    const effectiveIsActive =
      !s.isArchived &&
      (s.catalog ? s.catalog.isActive : true) &&
      (cfgActive !== undefined ? cfgActive : s.isActive);
    return { ...s, effectiveIsActive };
  });

  return includeInactive || query.includeArchived === 'true'
    ? enriched
    : enriched.filter((s) => s.effectiveIsActive);
}

async function createSubject(schoolId, data, actor, ipAddress) {
  const grade = await prisma.gradeLevel.findUnique({
    where: { id: data.gradeLevelId },
    select: { id: true, boardId: true },
  });
  if (!grade) throw new AppError(404, 'GradeLevel not found');

  const targetSchoolId = actor.role === 'super_admin' && data.isGlobal ? null : schoolId;
  if (!targetSchoolId && actor.role !== 'super_admin') {
    throw new AppError(403, 'Only super_admin can create global subjects');
  }

  if (actor.role !== 'super_admin') {
    const scope = await getCurriculumScope(targetSchoolId, actor);
    if (!scope.boardId || grade.boardId !== scope.boardId) {
      throw new AppError(403, 'Cannot create a subject for a different education board');
    }
  }

  const dup = await prisma.subject.findFirst({
    where: {
      gradeLevelId: data.gradeLevelId,
      schoolId: targetSchoolId,
      code: { equals: data.code, mode: 'insensitive' },
    },
    select: { id: true },
  });
  if (dup) {
    throw new AppError(409, `Subject code "${data.code}" already exists for this grade level`);
  }

  if (data.catalogId) {
    const catalog = await prisma.subjectCatalog.findUnique({ where: { id: data.catalogId }, select: { id: true } });
    if (!catalog) throw new AppError(404, 'SubjectCatalog entry not found');
    const dupCat = await prisma.subject.findFirst({
      where: { gradeLevelId: data.gradeLevelId, schoolId: targetSchoolId, catalogId: data.catalogId },
      select: { id: true },
    });
    if (dupCat) {
      throw new AppError(409, 'This canonical subject is already mapped for this grade level');
    }
  }

  const subject = await prisma.subject.create({
    data: {
      gradeLevelId: data.gradeLevelId,
      schoolId: targetSchoolId,
      ...(data.catalogId ? { catalogId: data.catalogId } : {}),
      name: data.name,
      code: data.code,
      description: data.description,
      ...(data.curriculumVersion ? { curriculumVersion: data.curriculumVersion } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    },
  });

  await logAudit({
    schoolId: targetSchoolId,
    userId: actor.id,
    action: 'SUBJECT_CREATED',
    entityType: 'Subject',
    entityId: subject.id,
    metadata: { gradeLevelId: data.gradeLevelId, boardId: grade.boardId, code: data.code },
    ipAddress,
  });

  return subject;
}

async function updateSubject(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSubjectWritable(id, schoolId, actor);
  if (data.code && data.code.toLowerCase() !== existing.code.toLowerCase()) {
    const dup = await prisma.subject.findFirst({
      where: {
        id: { not: id },
        gradeLevelId: existing.gradeLevelId,
        schoolId: existing.schoolId,
        code: { equals: data.code, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (dup) {
      throw new AppError(409, `Subject code "${data.code}" already exists for this grade level`);
    }
  }

  if (data.catalogId && data.catalogId !== existing.catalogId) {
    const catalog = await prisma.subjectCatalog.findUnique({ where: { id: data.catalogId }, select: { id: true } });
    if (!catalog) throw new AppError(404, 'SubjectCatalog entry not found');
    const dupCat = await prisma.subject.findFirst({
      where: {
        id: { not: id },
        gradeLevelId: existing.gradeLevelId,
        schoolId: existing.schoolId,
        catalogId: data.catalogId,
      },
      select: { id: true },
    });
    if (dupCat) {
      throw new AppError(409, 'This canonical subject is already mapped for this grade level');
    }
  }

  const subject = await prisma.subject.update({ where: { id }, data });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    action: 'SUBJECT_UPDATED',
    entityType: 'Subject',
    entityId: id,
    ipAddress,
  });

  return subject;
}

async function listChapters(subjectId, schoolId, actor) {
  const subject = await prisma.subject.findUnique({
    where: { id: subjectId },
    select: { id: true, schoolId: true, gradeLevelId: true, gradeLevel: { select: { boardId: true } } },
  });
  if (!subject || (subject.schoolId && schoolId && subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Subject not found');
  }
  if (actor && actor.role !== 'super_admin') {
    const scope = await getCurriculumScope(schoolId, actor);
    if (!scope.boardId || subject.gradeLevel.boardId !== scope.boardId) {
      throw new AppError(403, 'Access denied to chapters from another education board');
    }
    if (actor.role === 'student' && scope.gradeLevelId && subject.gradeLevelId !== scope.gradeLevelId) {
      throw new AppError(403, 'Students can only access chapters for their assigned grade level');
    }
  }

  return prisma.chapter.findMany({
    where: { subjectId, isArchived: false },
    orderBy: { orderIndex: 'asc' },
    include: { _count: { select: { topics: true } } },
  });
}

async function createChapter(schoolId, data, actor, ipAddress) {
  const subject = await assertSubjectWritable(data.subjectId, schoolId, actor);
  const chapter = await prisma.chapter.create({ data });

  await logAudit({
    schoolId: subject.schoolId,
    userId: actor.id,
    action: 'CHAPTER_CREATED',
    entityType: 'Chapter',
    entityId: chapter.id,
    ipAddress,
  });

  return chapter;
}

async function updateChapter(id, schoolId, data, actor, ipAddress) {
  const existing = await prisma.chapter.findUnique({
    where: { id },
    include: { subject: { select: { schoolId: true } } },
  });
  if (!existing) throw new AppError(404, 'Chapter not found');
  if (actor.role !== 'super_admin' && existing.subject.schoolId !== schoolId) {
    throw new AppError(403, 'Cannot modify a chapter outside your school');
  }

  const chapter = await prisma.chapter.update({ where: { id }, data });
  await logAudit({
    schoolId: existing.subject.schoolId,
    userId: actor.id,
    action: 'CHAPTER_UPDATED',
    entityType: 'Chapter',
    entityId: id,
    ipAddress,
  });

  return chapter;
}

async function listTopics(chapterId, schoolId, actor) {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    include: {
      subject: {
        select: { schoolId: true, gradeLevelId: true, gradeLevel: { select: { boardId: true } } },
      },
    },
  });
  if (!chapter || (chapter.subject.schoolId && schoolId && chapter.subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Chapter not found');
  }
  if (actor && actor.role !== 'super_admin') {
    const scope = await getCurriculumScope(schoolId, actor);
    if (!scope.boardId || chapter.subject.gradeLevel.boardId !== scope.boardId) {
      throw new AppError(403, 'Access denied to topics from another education board');
    }
    if (actor.role === 'student' && scope.gradeLevelId && chapter.subject.gradeLevelId !== scope.gradeLevelId) {
      throw new AppError(403, 'Students can only access topics for their assigned grade level');
    }
  }

  return prisma.topic.findMany({
    where: { chapterId, isArchived: false },
    orderBy: { orderIndex: 'asc' },
  });
}

async function createTopic(schoolId, data, actor, ipAddress) {
  const chapter = await prisma.chapter.findUnique({
    where: { id: data.chapterId },
    include: { subject: { select: { schoolId: true } } },
  });
  if (!chapter) throw new AppError(404, 'Chapter not found');
  if (actor.role !== 'super_admin' && chapter.subject.schoolId !== schoolId) {
    throw new AppError(403, 'Cannot add topics to a chapter outside your school');
  }

  const topic = await prisma.topic.create({ data });
  await logAudit({
    schoolId: chapter.subject.schoolId,
    userId: actor.id,
    action: 'TOPIC_CREATED',
    entityType: 'Topic',
    entityId: topic.id,
    ipAddress,
  });

  return topic;
}

async function updateTopic(id, schoolId, data, actor, ipAddress) {
  const existing = await prisma.topic.findUnique({
    where: { id },
    include: { chapter: { include: { subject: { select: { schoolId: true } } } } },
  });
  if (!existing) throw new AppError(404, 'Topic not found');
  if (actor.role !== 'super_admin' && existing.chapter.subject.schoolId !== schoolId) {
    throw new AppError(403, 'Cannot modify a topic outside your school');
  }

  const topic = await prisma.topic.update({ where: { id }, data });
  await logAudit({
    schoolId: existing.chapter.subject.schoolId,
    userId: actor.id,
    action: 'TOPIC_UPDATED',
    entityType: 'Topic',
    entityId: id,
    ipAddress,
  });

  return topic;
}

async function setSubjectArchived(id, schoolId, isArchived, actor, ipAddress) {
  const existing = await assertSubjectWritable(id, schoolId, actor);
  const subject = await prisma.subject.update({
    where: { id },
    data: { isArchived, archivedAt: isArchived ? new Date() : null },
  });
  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    action: isArchived ? 'SUBJECT_ARCHIVED' : 'SUBJECT_RESTORED',
    entityType: 'Subject',
    entityId: id,
    ipAddress,
  });
  return subject;
}

async function setChapterArchived(id, schoolId, isArchived, actor, ipAddress) {
  const existing = await prisma.chapter.findUnique({
    where: { id },
    include: { subject: { select: { schoolId: true } } },
  });
  if (!existing) throw new AppError(404, 'Chapter not found');
  if (actor.role !== 'super_admin' && existing.subject.schoolId !== schoolId) {
    throw new AppError(403, 'Cannot modify a chapter outside your school');
  }
  const chapter = await prisma.chapter.update({
    where: { id },
    data: { isArchived, archivedAt: isArchived ? new Date() : null },
  });
  await logAudit({
    schoolId: existing.subject.schoolId,
    userId: actor.id,
    action: isArchived ? 'CHAPTER_ARCHIVED' : 'CHAPTER_RESTORED',
    entityType: 'Chapter',
    entityId: id,
    ipAddress,
  });
  return chapter;
}

async function setTopicArchived(id, schoolId, isArchived, actor, ipAddress) {
  const existing = await prisma.topic.findUnique({
    where: { id },
    include: { chapter: { include: { subject: { select: { schoolId: true } } } } },
  });
  if (!existing) throw new AppError(404, 'Topic not found');
  if (actor.role !== 'super_admin' && existing.chapter.subject.schoolId !== schoolId) {
    throw new AppError(403, 'Cannot modify a topic outside your school');
  }
  const topic = await prisma.topic.update({
    where: { id },
    data: { isArchived, archivedAt: isArchived ? new Date() : null },
  });
  await logAudit({
    schoolId: existing.chapter.subject.schoolId,
    userId: actor.id,
    action: isArchived ? 'TOPIC_ARCHIVED' : 'TOPIC_RESTORED',
    entityType: 'Topic',
    entityId: id,
    ipAddress,
  });
  return topic;
}

async function listCurriculumVersions(schoolId, query, actor) {
  const scope = await getCurriculumScope(schoolId, actor);
  if (actor.role !== 'super_admin' && !scope.boardId) {
    return [];
  }
  if (actor.role !== 'super_admin' && query.boardId && query.boardId !== scope.boardId) {
    throw new AppError(403, 'Access denied to curriculum versions for another board');
  }

  return prisma.curriculumVersion.findMany({
    where: {
      ...(actor.role === 'super_admin'
        ? { ...(query.boardId ? { boardId: query.boardId } : {}) }
        : { boardId: scope.boardId }),
      ...(query.gradeLevelId ? { gradeLevelId: query.gradeLevelId } : {}),
      ...(schoolId ? { OR: [{ schoolId }, { schoolId: null }] } : {}),
    },
    include: {
      board: { select: { id: true, name: true, code: true } },
      gradeLevel: { select: { id: true, gradeNumber: true, name: true } },
      createdBy: { select: { id: true, fullName: true } },
    },
    orderBy: [{ createdAt: 'desc' }],
  });
}

async function createCurriculumVersion(schoolId, data, actor, ipAddress) {
  const grade = await prisma.gradeLevel.findUnique({
    where: { id: data.gradeLevelId },
    select: { id: true, boardId: true },
  });
  if (!grade || grade.boardId !== data.boardId) {
    throw new AppError(400, 'gradeLevelId does not belong to boardId');
  }

  const targetSchoolId = actor.role === 'super_admin' && data.isGlobal ? null : schoolId;
  if (!targetSchoolId && actor.role !== 'super_admin') {
    throw new AppError(403, 'Only super_admin can create global curriculum versions');
  }
  if (actor.role !== 'super_admin') {
    const scope = await getCurriculumScope(targetSchoolId, actor);
    if (!scope.boardId || grade.boardId !== scope.boardId) {
      throw new AppError(403, 'Cannot create a curriculum version for a different board');
    }
  }

  const version = await prisma.$transaction(async (tx) => {
    if (data.isActive) {
      await tx.curriculumVersion.updateMany({
        where: {
          boardId: data.boardId,
          gradeLevelId: data.gradeLevelId,
          schoolId: targetSchoolId,
          isActive: true,
        },
        data: { isActive: false },
      });
    }
    return tx.curriculumVersion.create({
      data: {
        boardId: data.boardId,
        gradeLevelId: data.gradeLevelId,
        schoolId: targetSchoolId,
        versionLabel: data.versionLabel,
        notes: data.notes ?? null,
        isActive: data.isActive ?? true,
        publishedAt: data.publish ? new Date() : null,
        createdById: actor.id,
      },
    });
  });

  await logAudit({
    schoolId: targetSchoolId,
    userId: actor.id,
    action: 'CURRICULUM_VERSION_CREATED',
    entityType: 'CurriculumVersion',
    entityId: version.id,
    metadata: { boardId: data.boardId, gradeLevelId: data.gradeLevelId, versionLabel: data.versionLabel },
    ipAddress,
  });

  return version;
}

async function listTeacherAssignments(schoolId, query, actor) {
  let extraWhere = {};
  if (actor?.role === 'teacher') {
    if (!actor.teacherProfile?.id) return [];
    extraWhere = { teacherId: actor.teacherProfile.id };
  } else if (actor?.role === 'student') {
    if (!actor.studentProfile?.sectionId) return [];
    extraWhere = { sectionId: actor.studentProfile.sectionId };
  } else if (actor?.role === 'parent') {
    const { sectionIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (sectionIds.length === 0) return [];
    extraWhere = { sectionId: { in: sectionIds } };
  }

  return prisma.teacherSubjectAssignment.findMany({
    where: {
      teacher: { schoolId },
      ...(query.teacherId ? { teacherId: query.teacherId } : {}),
      ...(query.sectionId ? { sectionId: query.sectionId } : {}),
      ...(query.subjectId ? { subjectId: query.subjectId } : {}),
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...extraWhere,
    },
    include: {
      teacher: { include: { user: { select: { id: true, fullName: true, email: true } } } },
      section: { include: { classRoom: { select: { id: true, name: true } } } },
      subject: { select: { id: true, name: true, code: true } },
      academicYear: { select: { id: true, name: true, isCurrent: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

async function createTeacherAssignment(schoolId, data, actor, ipAddress) {
  await assertSchoolRecord('teacherProfile', data.teacherId, schoolId, 'TeacherProfile');
  await assertSectionInSchool(data.sectionId, schoolId);
  await assertSchoolRecord('academicYear', data.academicYearId, schoolId, 'AcademicYear');

  const subject = await prisma.subject.findUnique({ where: { id: data.subjectId } });
  if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Subject not found for this school');
  }

  const assignment = await prisma.teacherSubjectAssignment.create({ data });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'TEACHER_ASSIGNED',
    entityType: 'TeacherSubjectAssignment',
    entityId: assignment.id,
    metadata: data,
    ipAddress,
  });

  return assignment;
}

async function deleteTeacherAssignment(id, schoolId, actor, ipAddress) {
  const existing = await prisma.teacherSubjectAssignment.findUnique({
    where: { id },
    include: { teacher: { select: { schoolId: true } } },
  });
  if (!existing || existing.teacher.schoolId !== schoolId) {
    throw new AppError(404, 'Teacher assignment not found');
  }

  await prisma.teacherSubjectAssignment.delete({ where: { id } });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'TEACHER_UNASSIGNED',
    entityType: 'TeacherSubjectAssignment',
    entityId: id,
    ipAddress,
  });
}

async function importCurriculum(data, actor, ipAddress) {
  const board = await prisma.board.findUnique({ where: { code: data.boardCode } });
  if (!board) {
    throw new AppError(404, `Board "${data.boardCode}" not found`);
  }

  const gradeLevel = await prisma.gradeLevel.findUnique({
    where: { boardId_gradeNumber: { boardId: board.id, gradeNumber: data.gradeNumber } },
  });
  if (!gradeLevel) {
    throw new AppError(404, `Class ${data.gradeNumber} not found for board "${data.boardCode}"`);
  }

  // Validate duplicate codes and orderIndex within the payload before writing
  const subjectCodes = new Set();
  for (const sub of data.subjects) {
    const normalizedCode = sub.code.toLowerCase();
    if (subjectCodes.has(normalizedCode)) {
      throw new AppError(400, `Duplicate subject code "${sub.code}" in import payload`);
    }
    subjectCodes.add(normalizedCode);

    const chOrders = new Set();
    for (const ch of sub.chapters || []) {
      if (chOrders.has(ch.orderIndex)) {
        throw new AppError(400, `Duplicate chapter orderIndex ${ch.orderIndex} in subject "${sub.code}"`);
      }
      chOrders.add(ch.orderIndex);

      const topicOrders = new Set();
      for (const topic of ch.topics || []) {
        if (topicOrders.has(topic.orderIndex)) {
          throw new AppError(400, `Duplicate topic orderIndex ${topic.orderIndex} in chapter ${ch.orderIndex} of "${sub.code}"`);
        }
        topicOrders.add(topic.orderIndex);
      }
    }
  }

  const summary = {
    boardCode: board.code,
    gradeNumber: gradeLevel.gradeNumber,
    subjectsCreated: 0,
    subjectsExisting: 0,
    chaptersCreated: 0,
    chaptersExisting: 0,
    topicsCreated: 0,
    topicsExisting: 0,
  };

  await prisma.$transaction(async (tx) => {
    for (const sub of data.subjects) {
      let subject = await tx.subject.findFirst({
        where: {
          gradeLevelId: gradeLevel.id,
          schoolId: null,
          code: { equals: sub.code, mode: 'insensitive' },
        },
      });
      if (!subject) {
        subject = await tx.subject.create({
          data: {
            gradeLevelId: gradeLevel.id,
            schoolId: null,
            code: sub.code,
            name: sub.name,
            description: sub.description ?? null,
          },
        });
        summary.subjectsCreated++;
      } else {
        summary.subjectsExisting++;
      }

      for (const ch of sub.chapters || []) {
        let chapter = await tx.chapter.findUnique({
          where: { subjectId_orderIndex: { subjectId: subject.id, orderIndex: ch.orderIndex } },
        });
        if (!chapter) {
          chapter = await tx.chapter.create({
            data: {
              subjectId: subject.id,
              orderIndex: ch.orderIndex,
              title: ch.title,
              description: ch.description ?? null,
            },
          });
          summary.chaptersCreated++;
        } else {
          summary.chaptersExisting++;
        }

        for (const topic of ch.topics || []) {
          const existingTopic = await tx.topic.findUnique({
            where: { chapterId_orderIndex: { chapterId: chapter.id, orderIndex: topic.orderIndex } },
          });
          if (!existingTopic) {
            await tx.topic.create({
              data: {
                chapterId: chapter.id,
                orderIndex: topic.orderIndex,
                title: topic.title,
                contentSummary: topic.contentSummary ?? null,
              },
            });
            summary.topicsCreated++;
          } else {
            summary.topicsExisting++;
          }
        }
      }
    }
  });

  await logAudit({
    userId: actor.id,
    action: 'CURRICULUM_IMPORTED',
    entityType: 'GradeLevel',
    entityId: gradeLevel.id,
    metadata: summary,
    ipAddress,
  });

  return summary;
}

module.exports = {
  listSubjects,
  createSubject,
  importCurriculum,
  updateSubject,
  setSubjectArchived,
  listChapters,
  createChapter,
  updateChapter,
  setChapterArchived,
  listTopics,
  createTopic,
  updateTopic,
  setTopicArchived,
  listCurriculumVersions,
  createCurriculumVersion,
  listTeacherAssignments,
  createTeacherAssignment,
  deleteTeacherAssignment,
};
