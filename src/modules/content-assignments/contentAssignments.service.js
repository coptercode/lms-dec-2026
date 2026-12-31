const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  assertSchoolRecord,
  assertSectionInSchool,
  assertTeacherAssignedToSectionSubject,
  getTeacherAssignedScopes,
  getStudentScope,
  getParentLinkedScopes,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');

const CONTENT_ASSIGNMENT_INCLUDE = {
  studyMaterial: {
    select: {
      id: true,
      title: true,
      type: true,
      status: true,
      url: true,
      storedFileId: true,
      topic: {
        select: {
          id: true,
          title: true,
          chapter: {
            select: {
              id: true,
              title: true,
              subject: { select: { id: true, name: true, code: true, gradeLevelId: true, gradeLevel: { select: { boardId: true } } } },
            },
          },
        },
      },
    },
  },
  aiVideo: {
    select: {
      id: true,
      title: true,
      status: true,
      videoUrl: true,
      thumbnailUrl: true,
      durationSeconds: true,
      storedFileId: true,
      topic: {
        select: {
          id: true,
          title: true,
          chapter: {
            select: {
              id: true,
              title: true,
              subject: { select: { id: true, name: true, code: true, gradeLevelId: true, gradeLevel: { select: { boardId: true } } } },
            },
          },
        },
      },
    },
  },
  section: {
    select: {
      id: true,
      name: true,
      classRoom: { select: { id: true, name: true, gradeLevelId: true, academicYearId: true } },
    },
  },
  student: {
    select: {
      id: true,
      admissionNo: true,
      sectionId: true,
      user: { select: { id: true, fullName: true } },
    },
  },
  assignedBy: { select: { id: true, fullName: true } },
};

function computeAvailabilityStatus(item, now = new Date()) {
  if (item.availableFrom && new Date(item.availableFrom) > now) return 'scheduled';
  if (item.availableUntil && new Date(item.availableUntil) < now) return 'expired';
  return 'active';
}

function decorateAssignment(item, now = new Date()) {
  const availabilityStatus = computeAvailabilityStatus(item, now);
  return {
    ...item,
    availabilityStatus,
    isAvailable: availabilityStatus === 'active',
  };
}

function getContentSubject(item) {
  return item.studyMaterial?.topic?.chapter?.subject || item.aiVideo?.topic?.chapter?.subject || null;
}

async function resolveContentContext(schoolId, contentKind, studyMaterialId, aiVideoId) {
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, boardId: true } });
  if (!school) throw new AppError(404, 'School not found');

  if (contentKind === 'study_material') {
    const material = await prisma.studyMaterial.findFirst({
      where: { id: studyMaterialId, schoolId },
      include: {
        topic: {
          include: {
            chapter: {
              include: { subject: { select: { id: true, gradeLevelId: true, schoolId: true, isArchived: true, gradeLevel: { select: { boardId: true } } } } },
            },
          },
        },
      },
    });
    if (!material) throw new AppError(404, 'Study material not found in this school');
    if (material.status !== 'published') {
      throw new AppError(400, 'Only published study materials can be assigned');
    }
    const subject = material.topic.chapter.subject;
    if (subject.isArchived) {
      throw new AppError(400, 'Cannot assign content belonging to an archived subject');
    }
    if (subject.schoolId && subject.schoolId !== schoolId) {
      throw new AppError(403, 'Content subject does not belong to this school');
    }
    if (subject.gradeLevel?.boardId && subject.gradeLevel.boardId !== school.boardId) {
      throw new AppError(400, 'Content board does not match the school board');
    }
    return { content: material, subject };
  }

  const video = await prisma.aiVideo.findFirst({
    where: { id: aiVideoId, schoolId },
    include: {
      topic: {
        include: {
          chapter: {
            include: { subject: { select: { id: true, gradeLevelId: true, schoolId: true, isArchived: true, gradeLevel: { select: { boardId: true } } } } },
          },
        },
      },
    },
  });
  if (!video) throw new AppError(404, 'AI video not found in this school');
  if (video.status !== 'published') {
    throw new AppError(400, 'Only published AI videos can be assigned');
  }
  const subject = video.topic.chapter.subject;
  if (subject.isArchived) {
    throw new AppError(400, 'Cannot assign content belonging to an archived subject');
  }
  if (subject.schoolId && subject.schoolId !== schoolId) {
    throw new AppError(403, 'Content subject does not belong to this school');
  }
  if (subject.gradeLevel?.boardId && subject.gradeLevel.boardId !== school.boardId) {
    throw new AppError(400, 'Content board does not match the school board');
  }
  return { content: video, subject };
}

async function resolveTargetContext(schoolId, targetType, sectionId, studentId) {
  if (targetType === 'section') {
    const section = await assertSectionInSchool(sectionId, schoolId);
    return { sectionId: section.id, gradeLevelId: section.classRoom.gradeLevelId, studentId: null };
  }
  const student = await prisma.studentProfile.findFirst({
    where: { id: studentId, schoolId },
    include: {
      section: {
        include: { classRoom: { select: { schoolId: true, gradeLevelId: true, academicYearId: true } } },
      },
    },
  });
  if (!student) throw new AppError(404, 'Student not found in this school');
  if (!student.sectionId || !student.section) {
    throw new AppError(400, 'Student is not enrolled in a section');
  }
  return {
    sectionId: student.section.id,
    gradeLevelId: student.section.classRoom.gradeLevelId,
    studentId: student.id,
  };
}

async function listContentAssignments(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const now = new Date();
  const andClauses = [];

  if (query.contentKind) andClauses.push({ contentKind: query.contentKind });
  if (query.targetType) andClauses.push({ targetType: query.targetType });
  if (query.studyMaterialId) andClauses.push({ studyMaterialId: query.studyMaterialId });
  if (query.aiVideoId) andClauses.push({ aiVideoId: query.aiVideoId });

  if (query.availabilityStatus === 'active') {
    andClauses.push({
      OR: [{ availableFrom: null }, { availableFrom: { lte: now } }],
    });
    andClauses.push({
      OR: [{ availableUntil: null }, { availableUntil: { gte: now } }],
    });
  } else if (query.availabilityStatus === 'scheduled') {
    andClauses.push({ availableFrom: { gt: now } });
  } else if (query.availabilityStatus === 'expired') {
    andClauses.push({ availableUntil: { lt: now } });
  }

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) return paginatedResponse([], 0, { page, limit });
    if (query.studentId && query.studentId !== actor.studentProfile.id) {
      throw new AppError(403, 'Students can only view their own content assignments');
    }
    const { sectionId } = await getStudentScope(actor.studentProfile, schoolId);
    if (query.sectionId && query.sectionId !== sectionId) {
      throw new AppError(403, 'Students can only view content assignments for their own section');
    }
    const targets = [{ studentId: actor.studentProfile.id }];
    if (sectionId) targets.push({ sectionId });
    andClauses.push({ OR: targets });
    // Students only see currently available items (respect release/expiry dates)
    if (!query.availabilityStatus) {
      andClauses.push({ OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] });
      andClauses.push({ OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] });
    }
  } else if (actor.role === 'parent') {
    const { studentIds, sectionIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      const child = await prisma.studentProfile.findFirst({
        where: { id: query.studentId, schoolId },
        select: { id: true, sectionId: true },
      });
      if (!child) return paginatedResponse([], 0, { page, limit });
      const targets = [{ studentId: child.id }];
      if (child.sectionId) targets.push({ sectionId: child.sectionId });
      andClauses.push({ OR: targets });
    } else if (query.sectionId) {
      if (!sectionIds.includes(query.sectionId)) {
        throw new AppError(403, 'Access denied: section is not associated with your linked children');
      }
      andClauses.push({ sectionId: query.sectionId });
    } else {
      if (studentIds.length === 0 && sectionIds.length === 0) {
        return paginatedResponse([], 0, { page, limit });
      }
      const targets = [];
      if (studentIds.length > 0) targets.push({ studentId: { in: studentIds } });
      if (sectionIds.length > 0) targets.push({ sectionId: { in: sectionIds } });
      andClauses.push({ OR: targets });
    }
  } else if (actor.role === 'teacher') {
    const { sectionIds, subjectIds } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    if (query.sectionId && !sectionIds.includes(query.sectionId)) {
      throw new AppError(403, 'Teachers can only view content assignments for their assigned sections');
    }
    const scopeOr = [{ assignedById: actor.id }];
    if (sectionIds.length > 0 && subjectIds.length > 0) {
      scopeOr.push({
        AND: [
          {
            OR: [
              { sectionId: { in: sectionIds } },
              { student: { sectionId: { in: sectionIds } } },
            ],
          },
          {
            OR: [
              { studyMaterial: { topic: { chapter: { subjectId: { in: subjectIds } } } } },
              { aiVideo: { topic: { chapter: { subjectId: { in: subjectIds } } } } },
            ],
          },
        ],
      });
    }
    andClauses.push({ OR: scopeOr });
    if (query.sectionId) andClauses.push({ sectionId: query.sectionId });
    if (query.studentId) andClauses.push({ studentId: query.studentId });
  } else {
    if (query.sectionId) andClauses.push({ sectionId: query.sectionId });
    if (query.studentId) andClauses.push({ studentId: query.studentId });
  }

  const where = { schoolId, ...(andClauses.length > 0 ? { AND: andClauses } : {}) };

  const [items, total] = await Promise.all([
    prisma.contentAssignment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: CONTENT_ASSIGNMENT_INCLUDE,
    }),
    prisma.contentAssignment.count({ where }),
  ]);

  return paginatedResponse(items.map((item) => decorateAssignment(item, now)), total, { page, limit });
}

async function getContentAssignment(id, schoolId, actor) {
  const item = await prisma.contentAssignment.findFirst({
    where: { id, schoolId },
    include: CONTENT_ASSIGNMENT_INCLUDE,
  });
  if (!item) throw new AppError(404, 'Content assignment not found');

  const now = new Date();
  if (actor.role === 'student') {
    const isDirect = item.studentId && item.studentId === actor.studentProfile?.id;
    const isSection = item.sectionId && item.sectionId === actor.studentProfile?.sectionId;
    if (!isDirect && !isSection) {
      throw new AppError(403, 'Access denied: content is not assigned to you');
    }
    if (computeAvailabilityStatus(item, now) !== 'active') {
      throw new AppError(403, 'This assigned content is not currently available');
    }
  } else if (actor.role === 'parent') {
    const { studentIds, sectionIds } = await getParentLinkedScopes(actor.id, schoolId);
    const isLinkedStudent = item.studentId && studentIds.includes(item.studentId);
    const isLinkedSection = item.sectionId && sectionIds.includes(item.sectionId);
    if (!isLinkedStudent && !isLinkedSection) {
      throw new AppError(403, 'Access denied: content assignment does not belong to your linked children');
    }
  } else if (actor.role === 'teacher') {
    if (item.assignedById !== actor.id) {
      const targetSectionId = item.sectionId || item.student?.sectionId;
      const subject = getContentSubject(item);
      await assertTeacherAssignedToSectionSubject(actor, schoolId, {
        sectionId: targetSectionId,
        subjectId: subject?.id,
      });
    }
  }

  return decorateAssignment(item, now);
}

async function createContentAssignment(schoolId, data, actor, ipAddress) {
  const { subject } = await resolveContentContext(
    schoolId,
    data.contentKind,
    data.studyMaterialId,
    data.aiVideoId
  );
  const target = await resolveTargetContext(schoolId, data.targetType, data.sectionId, data.studentId);

  if (subject.gradeLevelId !== target.gradeLevelId) {
    throw new AppError(400, 'Content grade level does not match the target section/student grade level');
  }

  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: target.sectionId, subjectId: subject.id },
    'You are not assigned to teach this subject for the target section'
  );

  const duplicateWhere = {
    schoolId,
    contentKind: data.contentKind,
    studyMaterialId: data.contentKind === 'study_material' ? data.studyMaterialId : null,
    aiVideoId: data.contentKind === 'ai_video' ? data.aiVideoId : null,
    targetType: data.targetType,
    sectionId: data.targetType === 'section' ? data.sectionId : null,
    studentId: data.targetType === 'student' ? data.studentId : null,
  };
  const existing = await prisma.contentAssignment.findFirst({ where: duplicateWhere, select: { id: true } });
  if (existing) {
    throw new AppError(409, 'This content is already assigned to the selected target');
  }

  const created = await prisma.contentAssignment.create({
    data: {
      schoolId,
      contentKind: data.contentKind,
      studyMaterialId: data.contentKind === 'study_material' ? data.studyMaterialId : null,
      aiVideoId: data.contentKind === 'ai_video' ? data.aiVideoId : null,
      targetType: data.targetType,
      sectionId: data.targetType === 'section' ? data.sectionId : null,
      studentId: data.targetType === 'student' ? data.studentId : null,
      assignedById: actor.id,
      isRequired: data.isRequired ?? true,
      availableFrom: data.availableFrom ?? null,
      availableUntil: data.availableUntil ?? null,
      notes: data.notes ?? null,
    },
    include: CONTENT_ASSIGNMENT_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'CONTENT_ASSIGNED',
    entityType: 'ContentAssignment',
    entityId: created.id,
    metadata: {
      contentKind: created.contentKind,
      targetType: created.targetType,
      sectionId: created.sectionId,
      studentId: created.studentId,
    },
    ipAddress,
  });

  return decorateAssignment(created);
}

async function updateContentAssignment(id, schoolId, data, actor, ipAddress) {
  const existing = await prisma.contentAssignment.findFirst({
    where: { id, schoolId },
    include: CONTENT_ASSIGNMENT_INCLUDE,
  });
  if (!existing) throw new AppError(404, 'Content assignment not found');

  if (actor.role === 'teacher' && existing.assignedById !== actor.id) {
    const targetSectionId = existing.sectionId || existing.student?.sectionId;
    const subject = getContentSubject(existing);
    await assertTeacherAssignedToSectionSubject(actor, schoolId, {
      sectionId: targetSectionId,
      subjectId: subject?.id,
    });
  }

  const nextFrom = data.availableFrom !== undefined ? data.availableFrom : existing.availableFrom;
  const nextUntil = data.availableUntil !== undefined ? data.availableUntil : existing.availableUntil;
  if (nextFrom && nextUntil && new Date(nextUntil) < new Date(nextFrom)) {
    throw new AppError(400, 'availableUntil must be on or after availableFrom');
  }

  const updated = await prisma.contentAssignment.update({
    where: { id },
    data: {
      ...(data.isRequired !== undefined ? { isRequired: data.isRequired } : {}),
      ...(data.availableFrom !== undefined ? { availableFrom: data.availableFrom } : {}),
      ...(data.availableUntil !== undefined ? { availableUntil: data.availableUntil } : {}),
      ...(data.notes !== undefined ? { notes: data.notes } : {}),
    },
    include: CONTENT_ASSIGNMENT_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'CONTENT_ASSIGNMENT_UPDATED',
    entityType: 'ContentAssignment',
    entityId: id,
    ipAddress,
  });

  return decorateAssignment(updated);
}

async function deleteContentAssignment(id, schoolId, actor, ipAddress) {
  const existing = await prisma.contentAssignment.findFirst({
    where: { id, schoolId },
    include: CONTENT_ASSIGNMENT_INCLUDE,
  });
  if (!existing) throw new AppError(404, 'Content assignment not found');

  if (actor.role === 'teacher' && existing.assignedById !== actor.id) {
    const targetSectionId = existing.sectionId || existing.student?.sectionId;
    const subject = getContentSubject(existing);
    await assertTeacherAssignedToSectionSubject(actor, schoolId, {
      sectionId: targetSectionId,
      subjectId: subject?.id,
    });
  }

  await prisma.contentAssignment.delete({ where: { id } });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'CONTENT_ASSIGNMENT_DELETED',
    entityType: 'ContentAssignment',
    entityId: id,
    ipAddress,
  });
}

module.exports = {
  listContentAssignments,
  getContentAssignment,
  createContentAssignment,
  updateContentAssignment,
  deleteContentAssignment,
  computeAvailabilityStatus,
};
