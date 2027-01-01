const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertSchoolRecord, getParentLinkedScopes } = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { getStorageDriver } = require('../files/storage');
const { computeAvailabilityStatus } = require('../content-assignments/contentAssignments.service');

async function getSchoolBoardId(schoolId) {
  if (!schoolId) return null;
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { boardId: true } });
  return school?.boardId || null;
}

async function getStudentGradeLevelId(actor) {
  if (!actor?.studentProfile?.sectionId) return null;
  const section = await prisma.section.findUnique({
    where: { id: actor.studentProfile.sectionId },
    select: { classRoom: { select: { gradeLevelId: true } } },
  });
  return section?.classRoom?.gradeLevelId || null;
}

async function assertTopicAccessible(topicId, schoolId) {
  const topic = await prisma.topic.findUnique({
    where: { id: topicId },
    include: {
      chapter: {
        include: {
          subject: {
            select: { schoolId: true, gradeLevelId: true, gradeLevel: { select: { boardId: true } } },
          },
        },
      },
    },
  });
  if (!topic) throw new AppError(404, 'Topic not found');

  const subjectSchoolId = topic.chapter.subject.schoolId;
  if (subjectSchoolId && subjectSchoolId !== schoolId) {
    throw new AppError(403, 'Topic does not belong to your school');
  }

  if (schoolId) {
    const schoolBoardId = await getSchoolBoardId(schoolId);
    if (schoolBoardId && topic.chapter.subject.gradeLevel.boardId !== schoolBoardId) {
      throw new AppError(403, 'Topic does not belong to your school board');
    }
  }

  return topic;
}

async function assertStoredFileValid(storedFileId, schoolId) {
  if (!storedFileId) return null;
  const file = await prisma.storedFile.findFirst({
    where: { id: storedFileId, schoolId },
  });
  if (!file) {
    throw new AppError(404, 'Stored file not found in this school');
  }
  if (file.purpose !== 'study_material' && file.purpose !== 'video') {
    throw new AppError(400, 'Stored file must have purpose study_material or video');
  }
  return file;
}

async function assertThumbnailFileValid(thumbnailFileId, schoolId) {
  if (!thumbnailFileId) return null;
  const file = await prisma.storedFile.findFirst({
    where: { id: thumbnailFileId, schoolId },
  });
  if (!file) {
    throw new AppError(404, 'Thumbnail file not found in this school');
  }
  if (file.purpose !== 'thumbnail') {
    throw new AppError(400, 'Thumbnail file must have purpose thumbnail');
  }
  return file;
}

function formatMaterial(material) {
  const { storedFile, thumbnailFile, ...rest } = material;
  return {
    ...rest,
    file: storedFile
      ? {
          id: storedFile.id,
          originalName: storedFile.originalName,
          mimeType: storedFile.mimeType,
          sizeBytes: storedFile.sizeBytes,
          downloadPath: `/api/v1/study-materials/${material.id}/download`,
        }
      : null,
    thumbnailFile: thumbnailFile
      ? {
          id: thumbnailFile.id,
          originalName: thumbnailFile.originalName,
          mimeType: thumbnailFile.mimeType,
          sizeBytes: thumbnailFile.sizeBytes,
          downloadPath: `/api/v1/files/${thumbnailFile.id}/download?inline=1`,
        }
      : null,
  };
}

const MATERIAL_INCLUDE = {
  topic: {
    select: {
      id: true,
      title: true,
      chapterId: true,
      orderIndex: true,
      chapter: {
        select: {
          id: true,
          title: true,
          orderIndex: true,
          subjectId: true,
          subject: {
            select: {
              id: true,
              name: true,
              code: true,
              gradeLevelId: true,
              gradeLevel: { select: { id: true, gradeNumber: true, name: true, boardId: true } },
            },
          },
        },
      },
    },
  },
  createdBy: { select: { id: true, fullName: true, role: true } },
  storedFile: {
    select: { id: true, originalName: true, mimeType: true, sizeBytes: true, storageDriver: true, storageKey: true, scanStatus: true },
  },
  thumbnailFile: {
    select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
  },
};

async function listMaterials(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const isLearnerOrParent = actor?.role === 'student' || actor?.role === 'parent';

  let boardIdFilter = query.boardId || null;
  let gradeLevelFilter = query.gradeLevelId || null;

  if (actor && actor.role !== 'super_admin') {
    const schoolBoardId = await getSchoolBoardId(schoolId);
    if (!schoolBoardId) return paginatedResponse([], 0, { page, limit });
    if (boardIdFilter && boardIdFilter !== schoolBoardId) {
      throw new AppError(403, 'Access denied to study materials from another board');
    }
    boardIdFilter = schoolBoardId;

    if (actor.role === 'student') {
      const studentGradeId = await getStudentGradeLevelId(actor);
      if (!studentGradeId) return paginatedResponse([], 0, { page, limit });
      if (gradeLevelFilter && gradeLevelFilter !== studentGradeId) {
        throw new AppError(403, 'Students can only access study materials for their assigned grade level');
      }
      gradeLevelFilter = studentGradeId;
    } else if (actor.role === 'parent') {
      const { gradeLevelIds } = await getParentLinkedScopes(actor.id, schoolId);
      if (gradeLevelIds.length === 0) return paginatedResponse([], 0, { page, limit });
      if (gradeLevelFilter) {
        if (!gradeLevelIds.includes(gradeLevelFilter)) {
          throw new AppError(403, 'Access denied to study materials for an unrelated grade level');
        }
      } else {
        gradeLevelFilter = { in: gradeLevelIds };
      }
    }
  }

  const now = new Date();
  let studentAssignmentClause = null;
  if (actor?.role === 'student' && actor.studentProfile?.id) {
    studentAssignmentClause = {
      OR: [
        { assignments: { none: {} } },
        {
          assignments: {
            some: {
              AND: [
                {
                  OR: [
                    { studentId: actor.studentProfile.id },
                    ...(actor.studentProfile.sectionId ? [{ sectionId: actor.studentProfile.sectionId }] : []),
                  ],
                },
                { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
                { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
              ],
            },
          },
        },
      ],
    };
  }

  const where = {
    schoolId,
    ...(query.topicId ? { topicId: query.topicId } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.processingStatus ? { processingStatus: query.processingStatus } : {}),
    ...(isLearnerOrParent
      ? { status: 'published' }
      : query.status
        ? { status: query.status }
        : {}),
    ...(studentAssignmentClause ? { AND: [studentAssignmentClause] } : {}),
    ...(query.chapterId || query.subjectId || gradeLevelFilter || boardIdFilter
      ? {
          topic: {
            ...(query.chapterId ? { chapterId: query.chapterId } : {}),
            ...(query.subjectId || gradeLevelFilter || boardIdFilter
              ? {
                  chapter: {
                    ...(query.subjectId ? { subjectId: query.subjectId } : {}),
                    ...(gradeLevelFilter || boardIdFilter
                      ? {
                          subject: {
                            ...(gradeLevelFilter ? { gradeLevelId: gradeLevelFilter } : {}),
                            ...(boardIdFilter ? { gradeLevel: { boardId: boardIdFilter } } : {}),
                          },
                        }
                      : {}),
                  },
                }
              : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.studyMaterial.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: MATERIAL_INCLUDE,
    }),
    prisma.studyMaterial.count({ where }),
  ]);

  return paginatedResponse(items.map(formatMaterial), total, { page, limit });
}

async function assertCanViewMaterial(material, schoolId, actor) {
  if (!material || material.schoolId !== schoolId) {
    throw new AppError(404, 'StudyMaterial not found');
  }
  const isLearnerOrParent = actor?.role === 'student' || actor?.role === 'parent';
  if (isLearnerOrParent && material.status !== 'published') {
    throw new AppError(404, 'StudyMaterial not found');
  }

  if (actor && actor.role !== 'super_admin') {
    const schoolBoardId = await getSchoolBoardId(schoolId);
    const matBoardId = material.topic.chapter.subject.gradeLevel.boardId;
    if (!schoolBoardId || matBoardId !== schoolBoardId) {
      throw new AppError(403, 'Access denied to study material from another board');
    }
    const matGradeId = material.topic.chapter.subject.gradeLevelId;
    if (actor.role === 'student') {
      const studentGradeId = await getStudentGradeLevelId(actor);
      if (!studentGradeId || matGradeId !== studentGradeId) {
        throw new AppError(403, 'Students can only access study materials for their assigned grade level');
      }
      // Enforce explicit ContentAssignment scoping when assignments exist for this material
      const explicitAssignments = await prisma.contentAssignment.findMany({
        where: { schoolId, contentKind: 'study_material', studyMaterialId: material.id },
      });
      if (explicitAssignments.length > 0) {
        const now = new Date();
        const authorized = explicitAssignments.some(
          (a) =>
            (a.studentId === actor.studentProfile?.id || a.sectionId === actor.studentProfile?.sectionId) &&
            computeAvailabilityStatus(a, now) === 'active'
        );
        if (!authorized) {
          throw new AppError(403, 'Access denied: this study material is not assigned to you');
        }
      }
    } else if (actor.role === 'parent') {
      const { gradeLevelIds } = await getParentLinkedScopes(actor.id, schoolId);
      if (!gradeLevelIds.includes(matGradeId)) {
        throw new AppError(403, 'Access denied to study material for an unrelated grade level');
      }
    }
  }
}

async function getMaterialById(id, schoolId, actor) {
  const material = await prisma.studyMaterial.findFirst({
    where: { id, schoolId },
    include: MATERIAL_INCLUDE,
  });
  await assertCanViewMaterial(material, schoolId, actor);
  return formatMaterial(material);
}

async function downloadMaterialFile(id, schoolId, actor) {
  const material = await prisma.studyMaterial.findFirst({
    where: { id, schoolId },
    include: MATERIAL_INCLUDE,
  });
  await assertCanViewMaterial(material, schoolId, actor);

  if (!material.storedFileId || !material.storedFile) {
    throw new AppError(404, 'No downloadable file is attached to this study material');
  }
  if (material.storedFile.scanStatus === 'infected') {
    throw new AppError(403, 'File failed security scan and is quarantined');
  }

  const driver = getStorageDriver(material.storedFile.storageDriver);
  if (typeof driver.stat === 'function' && typeof driver.createReadStream === 'function') {
    const stat = await driver.stat(material.storedFile.storageKey);
    return {
      file: material.storedFile,
      sizeBytes: stat.size,
      buffer: null,
      createStream: (opts) => driver.createReadStream(material.storedFile.storageKey, opts),
    };
  }
  const buffer = await driver.get(material.storedFile.storageKey);
  return { file: material.storedFile, sizeBytes: buffer.length, buffer, createStream: null };
}

async function createMaterial(schoolId, data, actor, ipAddress) {
  await assertTopicAccessible(data.topicId, schoolId);
  await assertStoredFileValid(data.storedFileId, schoolId);
  await assertThumbnailFileValid(data.thumbnailFileId, schoolId);

  const resolvedUrl = data.url || `/api/v1/files/${data.storedFileId}/download`;
  const status = data.status || 'published';
  const now = new Date();
  const isVideo = data.type === 'video';
  const processingStatus =
    data.processingStatus || (isVideo ? 'ready' : 'not_applicable');

  const material = await prisma.studyMaterial.create({
    data: {
      schoolId,
      topicId: data.topicId,
      createdById: actor.id,
      storedFileId: data.storedFileId ?? null,
      title: data.title,
      type: data.type,
      url: resolvedUrl,
      description: data.description ?? null,
      status,
      durationSeconds: data.durationSeconds ?? null,
      format: data.format ?? null,
      thumbnailUrl: data.thumbnailUrl ?? null,
      thumbnailFileId: data.thumbnailFileId ?? null,
      processingStatus,
      processingError: data.processingError ?? null,
      uploadProgressPercent: data.uploadProgressPercent ?? (isVideo ? 100 : null),
      publishedAt: status === 'published' ? now : null,
      archivedAt: status === 'archived' ? now : null,
    },
    include: MATERIAL_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'STUDY_MATERIAL_CREATED',
    entityType: 'StudyMaterial',
    entityId: material.id,
    metadata: { type: material.type, status: material.status },
    ipAddress,
  });

  return formatMaterial(material);
}

async function updateMaterial(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('studyMaterial', id, schoolId, 'StudyMaterial');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only update their own study materials');
  }

  if (data.storedFileId) {
    await assertStoredFileValid(data.storedFileId, schoolId);
  }
  if (data.thumbnailFileId) {
    await assertThumbnailFileValid(data.thumbnailFileId, schoolId);
  }

  const nextUrl =
    data.url !== undefined
      ? data.url || (data.storedFileId ? `/api/v1/files/${data.storedFileId}/download` : existing.url)
      : existing.url;

  const updateData = {
    ...(data.title !== undefined ? { title: data.title } : {}),
    ...(data.type !== undefined ? { type: data.type } : {}),
    ...(data.description !== undefined ? { description: data.description } : {}),
    ...(data.storedFileId !== undefined ? { storedFileId: data.storedFileId } : {}),
    ...(data.url !== undefined ? { url: nextUrl } : {}),
    ...(data.durationSeconds !== undefined ? { durationSeconds: data.durationSeconds } : {}),
    ...(data.format !== undefined ? { format: data.format } : {}),
    ...(data.thumbnailUrl !== undefined ? { thumbnailUrl: data.thumbnailUrl } : {}),
    ...(data.thumbnailFileId !== undefined ? { thumbnailFileId: data.thumbnailFileId } : {}),
    ...(data.processingStatus !== undefined ? { processingStatus: data.processingStatus } : {}),
    ...(data.processingError !== undefined ? { processingError: data.processingError } : {}),
    ...(data.uploadProgressPercent !== undefined ? { uploadProgressPercent: data.uploadProgressPercent } : {}),
    ...(data.status !== undefined
      ? {
          status: data.status,
          ...(data.status === 'published' ? { publishedAt: new Date(), archivedAt: null } : {}),
          ...(data.status === 'archived' ? { archivedAt: new Date() } : {}),
          ...(data.status === 'draft' ? { publishedAt: null } : {}),
        }
      : {}),
  };

  const updated = await prisma.studyMaterial.update({
    where: { id },
    data: updateData,
    include: MATERIAL_INCLUDE,
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'STUDY_MATERIAL_UPDATED',
    entityType: 'StudyMaterial',
    entityId: id,
    metadata: { status: updated.status },
    ipAddress,
  });
  return formatMaterial(updated);
}

async function publishMaterial(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('studyMaterial', id, schoolId, 'StudyMaterial');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only publish their own study materials');
  }

  const updated = await prisma.studyMaterial.update({
    where: { id },
    data: { status: 'published', publishedAt: new Date(), archivedAt: null },
    include: MATERIAL_INCLUDE,
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'STUDY_MATERIAL_PUBLISHED',
    entityType: 'StudyMaterial',
    entityId: id,
    ipAddress,
  });
  return formatMaterial(updated);
}

async function unpublishMaterial(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('studyMaterial', id, schoolId, 'StudyMaterial');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only unpublish their own study materials');
  }

  const updated = await prisma.studyMaterial.update({
    where: { id },
    data: { status: 'draft', publishedAt: null },
    include: MATERIAL_INCLUDE,
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'STUDY_MATERIAL_UNPUBLISHED',
    entityType: 'StudyMaterial',
    entityId: id,
    ipAddress,
  });
  return formatMaterial(updated);
}

async function archiveMaterial(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('studyMaterial', id, schoolId, 'StudyMaterial');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only archive their own study materials');
  }

  const updated = await prisma.studyMaterial.update({
    where: { id },
    data: { status: 'archived', archivedAt: new Date() },
    include: MATERIAL_INCLUDE,
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'STUDY_MATERIAL_ARCHIVED',
    entityType: 'StudyMaterial',
    entityId: id,
    ipAddress,
  });
  return formatMaterial(updated);
}

async function deleteMaterial(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('studyMaterial', id, schoolId, 'StudyMaterial');
  if (actor.role === 'teacher' && existing.createdById !== actor.id) {
    throw new AppError(403, 'Teachers can only delete their own study materials');
  }

  await prisma.studyMaterial.delete({ where: { id } });
  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'STUDY_MATERIAL_DELETED',
    entityType: 'StudyMaterial',
    entityId: id,
    ipAddress,
  });
}

module.exports = {
  assertTopicAccessible,
  listMaterials,
  getMaterialById,
  downloadMaterialFile,
  createMaterial,
  updateMaterial,
  publishMaterial,
  unpublishMaterial,
  archiveMaterial,
  deleteMaterial,
};
