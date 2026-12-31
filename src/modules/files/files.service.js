const crypto = require('crypto');
const path = require('path');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { getParentLinkedScopes, getTeacherAssignedScopes } = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { getStorageDriver } = require('./storage');
const { isAdminRole, isStaffRole } = require('../../constants/roles');

const ALLOWED_EXTENSIONS = new Map([
  ['application/pdf', ['.pdf']],
  ['image/png', ['.png']],
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['text/plain', ['.txt']],
  ['text/csv', ['.csv']],
  ['application/msword', ['.doc']],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', ['.docx']],
  ['application/vnd.ms-powerpoint', ['.ppt']],
  ['application/vnd.openxmlformats-officedocument.presentationml.presentation', ['.pptx']],
  ['application/vnd.ms-excel', ['.xls']],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ['.xlsx']],
]);

function sanitizeFilename(raw) {
  const base = path.basename(String(raw || '').replace(/\\/g, '/'));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new AppError(400, 'Invalid filename');
  }
  return cleaned.slice(0, 180);
}

function validateMagicBytes(mimeType, buffer) {
  if (buffer.length === 0) {
    throw new AppError(400, 'File cannot be empty');
  }
  if (mimeType === 'application/pdf') {
    if (buffer.length < 4 || buffer.subarray(0, 4).toString('ascii') !== '%PDF') {
      throw new AppError(400, 'File contents do not match declared PDF type');
    }
  } else if (mimeType === 'image/png') {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    if (buffer.length < 4 || !buffer.subarray(0, 4).equals(sig)) {
      throw new AppError(400, 'File contents do not match declared PNG type');
    }
  } else if (mimeType === 'image/jpeg') {
    const sig = Buffer.from([0xff, 0xd8, 0xff]);
    if (buffer.length < 3 || !buffer.subarray(0, 3).equals(sig)) {
      throw new AppError(400, 'File contents do not match declared JPEG type');
    }
  } else if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    const sig = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    if (buffer.length < 4 || !buffer.subarray(0, 4).equals(sig)) {
      throw new AppError(400, 'File contents do not match declared Office document type');
    }
  }
}

function formatFileMetadata(file) {
  // Never expose storageKey or local filesystem path
  return {
    id: file.id,
    schoolId: file.schoolId,
    uploadedById: file.uploadedById,
    purpose: file.purpose,
    originalName: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    sha256: file.sha256,
    scanStatus: file.scanStatus || 'pending_scan',
    scannedAt: file.scannedAt || null,
    scanReport: file.scanReport || null,
    downloadPath: `/api/v1/files/${file.id}/download`,
    createdAt: file.createdAt,
  };
}

function decodeBase64Strict(raw) {
  const cleaned = String(raw || '').trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned) || cleaned.length % 4 !== 0) {
    throw new AppError(400, 'contentBase64 must be valid base64 data');
  }
  return Buffer.from(cleaned, 'base64');
}

async function uploadFile(schoolId, data, actor, ipAddress) {
  // Role-based purpose validation
  if (data.purpose === 'study_material') {
    if (!isStaffRole(actor.role)) {
      throw new AppError(403, 'Only staff can upload study material files');
    }
  } else if (data.purpose === 'assignment_submission') {
    if (actor.role !== 'student') {
      throw new AppError(403, 'Only students can upload assignment submission files');
    }
  }

  const safeName = sanitizeFilename(data.filename);
  const ext = path.extname(safeName).toLowerCase();
  const allowedExts = ALLOWED_EXTENSIONS.get(data.mimeType) || [];
  if (!allowedExts.includes(ext)) {
    throw new AppError(400, `File extension "${ext || '(none)'}" is not allowed for ${data.mimeType}`);
  }

  const buffer = decodeBase64Strict(data.contentBase64);
  if (buffer.length > env.maxFileSizeBytes) {
    throw new AppError(413, `File exceeds maximum allowed size of ${env.maxFileSizeBytes} bytes`);
  }
  validateMagicBytes(data.mimeType, buffer);

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const storageKey = `${crypto.randomUUID()}${ext}`;
  const driver = getStorageDriver();

  let fileRecord;
  try {
    fileRecord = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`file_quota:${schoolId}`}, 0))`;
      const [school, usage] = await Promise.all([
        tx.school.findUnique({ where: { id: schoolId }, select: { storageLimitMb: true } }),
        tx.storedFile.aggregate({ where: { schoolId }, _sum: { sizeBytes: true } }),
      ]);
      if (!school) throw new AppError(404, 'School not found');
      const limitBytes = school.storageLimitMb * 1024 * 1024;
      const usedBytes = usage._sum.sizeBytes || 0;
      if (usedBytes + buffer.length > limitBytes) {
        throw new AppError(413, 'School storage quota exceeded');
      }

      const created = await tx.storedFile.create({
        data: {
          schoolId,
          uploadedById: actor.id,
          purpose: data.purpose,
          storageDriver: driver.name,
          storageKey,
          originalName: safeName,
          mimeType: data.mimeType,
          sizeBytes: buffer.length,
          sha256,
        },
      });

      await driver.put(storageKey, buffer);
      return created;
    });
  } catch (err) {
    await driver.delete(storageKey).catch(() => {});
    throw err;
  }

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'FILE_UPLOADED',
    entityType: 'StoredFile',
    entityId: fileRecord.id,
    metadata: { purpose: fileRecord.purpose, mimeType: fileRecord.mimeType, sizeBytes: fileRecord.sizeBytes },
    ipAddress,
  });

  return formatFileMetadata(fileRecord);
}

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

async function listFiles(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const baseWhere = {
    schoolId,
    ...(query.purpose ? { purpose: query.purpose } : {}),
  };

  let where = baseWhere;
  if (actor.role === 'student') {
    const [schoolBoardId, studentGradeId] = await Promise.all([
      getSchoolBoardId(schoolId),
      getStudentGradeLevelId(actor),
    ]);
    const orClauses = [{ uploadedById: actor.id }];
    if (schoolBoardId && studentGradeId) {
      orClauses.push({
        purpose: 'study_material',
        studyMaterials: {
          some: {
            schoolId,
            status: 'published',
            topic: {
              chapter: {
                subject: {
                  gradeLevelId: studentGradeId,
                  gradeLevel: { boardId: schoolBoardId },
                },
              },
            },
          },
        },
      });
    }
    where = { ...baseWhere, OR: orClauses };
  } else if (actor.role === 'parent') {
    const [schoolBoardId, { gradeLevelIds }] = await Promise.all([
      getSchoolBoardId(schoolId),
      getParentLinkedScopes(actor.id, schoolId),
    ]);
    if (!schoolBoardId || gradeLevelIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    }
    where = {
      ...baseWhere,
      purpose: 'study_material',
      studyMaterials: {
        some: {
          schoolId,
          status: 'published',
          topic: {
            chapter: {
              subject: {
                gradeLevelId: { in: gradeLevelIds },
                gradeLevel: { boardId: schoolBoardId },
              },
            },
          },
        },
      },
    };
  } else if (actor.role === 'teacher') {
    const { sectionIds } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    const orClauses = [{ uploadedById: actor.id }, { purpose: 'study_material' }];
    if (sectionIds.length > 0) {
      orClauses.push({
        purpose: 'assignment_submission',
        uploadedBy: {
          studentProfile: {
            schoolId,
            sectionId: { in: sectionIds },
          },
        },
      });
    }
    where = { ...baseWhere, OR: orClauses };
  }

  const [items, total] = await Promise.all([
    prisma.storedFile.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.storedFile.count({ where }),
  ]);

  return paginatedResponse(items.map(formatFileMetadata), total, { page, limit });
}

async function assertCanReadFile(file, schoolId, actor) {
  if (!file || file.schoolId !== schoolId) {
    throw new AppError(404, 'File not found');
  }
  const isAdmin = isAdminRole(actor.role);
  if (isAdmin || file.uploadedById === actor.id) {
    return;
  }
  if (actor.role === 'teacher') {
    if (file.purpose === 'study_material') {
      return;
    }
    if (file.purpose === 'assignment_submission') {
      const uploader = await prisma.user.findFirst({
        where: { id: file.uploadedById, schoolId },
        select: { studentProfile: { select: { id: true, sectionId: true } } },
      });
      if (!uploader?.studentProfile?.id || !uploader.studentProfile.sectionId) {
        throw new AppError(403, 'Access denied to this assignment submission file');
      }

      const { sectionIds, pairs } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
      const linkedSubmissions = await prisma.assignmentSubmission.findMany({
        where: {
          studentId: uploader.studentProfile.id,
          submissionUrl: { contains: `/api/v1/files/${file.id}/download` },
          assignment: { schoolId },
        },
        select: {
          assignment: { select: { sectionId: true, subjectId: true } },
        },
      });

      if (linkedSubmissions.length > 0) {
        const pairKeys = new Set(pairs.map((p) => `${p.sectionId}:${p.subjectId}`));
        const allowed = linkedSubmissions.some((s) =>
          pairKeys.has(`${s.assignment.sectionId}:${s.assignment.subjectId}`)
        );
        if (!allowed) {
          throw new AppError(403, 'Access denied: you are not assigned to this assignment section and subject');
        }
        return;
      }

      if (!sectionIds.includes(uploader.studentProfile.sectionId)) {
        throw new AppError(403, 'Access denied: you are not assigned to this student section');
      }
      return;
    }
    throw new AppError(403, 'Access denied to this file');
  }
  if (file.purpose === 'study_material' && (actor.role === 'student' || actor.role === 'parent')) {
    const linkedMaterials = await prisma.studyMaterial.findMany({
      where: { storedFileId: file.id, schoolId },
      select: {
        status: true,
        topic: {
          select: {
            chapter: { select: { subject: { select: { gradeLevelId: true, gradeLevel: { select: { boardId: true } } } } } },
          },
        },
      },
    });
    if (linkedMaterials.length === 0) {
      throw new AppError(403, 'Access denied: study material file is not linked to a published material');
    }
    const published = linkedMaterials.filter((m) => m.status === 'published');
    if (published.length === 0) {
      throw new AppError(403, 'Access denied: study material is not published');
    }
    const schoolBoardId = await getSchoolBoardId(schoolId);
    if (!schoolBoardId) {
      throw new AppError(403, 'Access denied: study material is not available for your board');
    }
    if (actor.role === 'student') {
      const studentGradeId = await getStudentGradeLevelId(actor);
      if (
        !studentGradeId ||
        !published.some(
          (m) =>
            m.topic.chapter.subject.gradeLevelId === studentGradeId &&
            m.topic.chapter.subject.gradeLevel.boardId === schoolBoardId
        )
      ) {
        throw new AppError(403, 'Access denied: study material is not assigned to your board or grade level');
      }
      return;
    }
    if (actor.role === 'parent') {
      const { gradeLevelIds } = await getParentLinkedScopes(actor.id, schoolId);
      if (
        gradeLevelIds.length === 0 ||
        !published.some(
          (m) =>
            gradeLevelIds.includes(m.topic.chapter.subject.gradeLevelId) &&
            m.topic.chapter.subject.gradeLevel.boardId === schoolBoardId
        )
      ) {
        throw new AppError(403, 'Access denied: study material is not assigned to your linked children');
      }
      return;
    }
  }
  if (file.purpose === 'assignment_submission' && actor.role === 'parent') {
    const { studentIds } = await getParentLinkedScopes(actor.id, schoolId);
    const uploader = await prisma.user.findFirst({
      where: { id: file.uploadedById, schoolId },
      select: { studentProfile: { select: { id: true } } },
    });
    if (uploader?.studentProfile?.id && studentIds.includes(uploader.studentProfile.id)) {
      return;
    }
  }
  throw new AppError(403, 'Access denied to this file');
}

async function getFileMetadata(id, schoolId, actor) {
  const file = await prisma.storedFile.findUnique({ where: { id } });
  await assertCanReadFile(file, schoolId, actor);
  return formatFileMetadata(file);
}

async function downloadFile(id, schoolId, actor) {
  const file = await prisma.storedFile.findUnique({ where: { id } });
  await assertCanReadFile(file, schoolId, actor);
  if (file.scanStatus === 'infected') {
    throw new AppError(403, 'File failed security scan and is quarantined');
  }
  const driver = getStorageDriver(file.storageDriver);
  const buffer = await driver.get(file.storageKey);
  return { file, buffer };
}

async function updateFileScanStatus(id, schoolId, data, actor, ipAddress) {
  const file = await prisma.storedFile.findFirst({ where: { id, schoolId } });
  if (!file) throw new AppError(404, 'File not found');
  const updated = await prisma.storedFile.update({
    where: { id },
    data: {
      scanStatus: data.scanStatus,
      scanReport: data.scanReport ?? null,
      scannedAt: new Date(),
    },
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'FILE_SCAN_STATUS_UPDATED',
    entityType: 'StoredFile',
    entityId: id,
    metadata: { scanStatus: data.scanStatus },
    ipAddress,
  });
  return formatFileMetadata(updated);
}

async function deleteFile(id, schoolId, actor, ipAddress) {
  const file = await prisma.storedFile.findFirst({ where: { id, schoolId } });
  if (!file) throw new AppError(404, 'File not found');

  const isAdmin = isAdminRole(actor.role);
  if (!isAdmin && file.uploadedById !== actor.id) {
    throw new AppError(403, 'You do not have permission to delete this file');
  }

  await prisma.storedFile.delete({ where: { id } });
  const driver = getStorageDriver(file.storageDriver);
  await driver.delete(file.storageKey);

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'FILE_DELETED',
    entityType: 'StoredFile',
    entityId: id,
    metadata: { purpose: file.purpose, sizeBytes: file.sizeBytes },
    ipAddress,
  });
}

module.exports = {
  uploadFile,
  listFiles,
  getFileMetadata,
  downloadFile,
  updateFileScanStatus,
  deleteFile,
  sanitizeFilename,
};
