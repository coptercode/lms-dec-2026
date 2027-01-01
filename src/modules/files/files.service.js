const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { getParentLinkedScopes, getTeacherAssignedScopes } = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { getStorageDriver } = require('./storage');
const { isAdminRole, isStaffRole } = require('../../constants/roles');
const { computeAvailabilityStatus } = require('../content-assignments/contentAssignments.service');
const { ALLOWED_MIME_TYPES, FILE_PURPOSES } = require('./files.schema');

const STAFF_PURPOSES = new Set(['study_material', 'video', 'thumbnail', 'assignment_attachment']);

const ALLOWED_EXTENSIONS = new Map([
  ['application/pdf', ['.pdf']],
  ['image/png', ['.png']],
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['image/webp', ['.webp']],
  ['text/plain', ['.txt']],
  ['text/csv', ['.csv']],
  ['application/msword', ['.doc']],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', ['.docx']],
  ['application/vnd.ms-powerpoint', ['.ppt']],
  ['application/vnd.openxmlformats-officedocument.presentationml.presentation', ['.pptx']],
  ['application/vnd.ms-excel', ['.xls']],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ['.xlsx']],
  ['video/mp4', ['.mp4', '.m4v']],
  ['video/webm', ['.webm']],
  ['video/quicktime', ['.mov']],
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
  if (!buffer || buffer.length === 0) {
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
  } else if (mimeType === 'image/webp') {
    if (
      buffer.length < 12 ||
      buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      throw new AppError(400, 'File contents do not match declared WebP type');
    }
  } else if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') {
    const box = buffer.length >= 8 ? buffer.subarray(4, 8).toString('ascii') : '';
    const validBoxes = mimeType === 'video/mp4' ? ['ftyp'] : ['ftyp', 'moov', 'mdat', 'wide', 'free'];
    if (!validBoxes.includes(box)) {
      throw new AppError(400, `File contents do not match declared ${mimeType} video type`);
    }
  } else if (mimeType === 'video/webm') {
    const sig = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
    if (buffer.length < 4 || !buffer.subarray(0, 4).equals(sig)) {
      throw new AppError(400, 'File contents do not match declared WebM video type');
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

function assertUploadPermission(purpose, actor) {
  if (!FILE_PURPOSES.includes(purpose)) {
    throw new AppError(400, `Unsupported file purpose "${purpose}"`);
  }
  if (STAFF_PURPOSES.has(purpose)) {
    if (!isStaffRole(actor.role)) {
      throw new AppError(403, `Only staff can upload ${purpose} files`);
    }
  } else if (purpose === 'assignment_submission') {
    if (actor.role !== 'student') {
      throw new AppError(403, 'Only students can upload assignment submission files');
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
  assertUploadPermission(data.purpose, actor);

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

/**
 * Streaming binary upload designed for large videos and documents (up to env.maxFileSizeBytes, default 200 MB).
 * Writes directly to a temp file on disk, computes SHA-256 incrementally, checks magic bytes and school quota.
 */
async function uploadFileStream({ schoolId, req, filename, mimeType, purpose, actor, ipAddress }) {
  assertUploadPermission(purpose, actor);

  if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
    throw new AppError(400, `Unsupported MIME type "${mimeType}"`);
  }
  const safeName = sanitizeFilename(filename);
  const ext = path.extname(safeName).toLowerCase();
  const allowedExts = ALLOWED_EXTENSIONS.get(mimeType) || [];
  if (!allowedExts.includes(ext)) {
    throw new AppError(400, `File extension "${ext || '(none)'}" is not allowed for ${mimeType}`);
  }

  const driver = getStorageDriver();
  if (driver.name !== 'local' || typeof driver.putFromTempFile !== 'function') {
    throw new AppError(501, 'Streaming upload is currently implemented for local storage driver only');
  }

  const tmpDir = path.join(driver.getRootDir(), '.tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const tempPath = path.join(tmpDir, `${crypto.randomUUID()}.upload`);
  const hash = crypto.createHash('sha256');
  const headerChunks = [];
  let headerBytes = 0;
  let totalBytes = 0;

  try {
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(tempPath, { flags: 'wx' });
      let failed = false;
      const fail = (err) => {
        if (failed) return;
        failed = true;
        out.destroy();
        reject(err);
      };
      req.on('data', (chunk) => {
        if (failed) return;
        totalBytes += chunk.length;
        if (totalBytes > env.maxFileSizeBytes) {
          req.unpipe(out);
          req.resume();
          fail(new AppError(413, `File exceeds maximum allowed size of ${env.maxFileSizeBytes} bytes`));
          return;
        }
        hash.update(chunk);
        if (headerBytes < 64) {
          const slice = chunk.subarray(0, 64 - headerBytes);
          headerChunks.push(slice);
          headerBytes += slice.length;
        }
        if (!out.write(chunk)) {
          req.pause();
          out.once('drain', () => req.resume());
        }
      });
      req.on('end', () => {
        if (!failed) out.end();
      });
      req.on('error', fail);
      req.on('aborted', () => fail(new AppError(400, 'Upload stream was aborted')));
      out.on('error', fail);
      out.on('finish', () => {
        if (!failed) resolve();
      });
    });

    if (totalBytes === 0) {
      throw new AppError(400, 'File cannot be empty');
    }
    validateMagicBytes(mimeType, Buffer.concat(headerChunks));

    const sha256 = hash.digest('hex');
    const storageKey = `${crypto.randomUUID()}${ext}`;

    const fileRecord = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`file_quota:${schoolId}`}, 0))`;
      const [school, usage] = await Promise.all([
        tx.school.findUnique({ where: { id: schoolId }, select: { storageLimitMb: true } }),
        tx.storedFile.aggregate({ where: { schoolId }, _sum: { sizeBytes: true } }),
      ]);
      if (!school) throw new AppError(404, 'School not found');
      const limitBytes = school.storageLimitMb * 1024 * 1024;
      const usedBytes = usage._sum.sizeBytes || 0;
      if (usedBytes + totalBytes > limitBytes) {
        throw new AppError(413, 'School storage quota exceeded');
      }

      const created = await tx.storedFile.create({
        data: {
          schoolId,
          uploadedById: actor.id,
          purpose,
          storageDriver: driver.name,
          storageKey,
          originalName: safeName,
          mimeType,
          sizeBytes: totalBytes,
          sha256,
        },
      });

      await driver.putFromTempFile(storageKey, tempPath);
      return created;
    });

    await logAudit({
      schoolId,
      userId: actor.id,
      actorRole: actor.role,
      action: 'FILE_UPLOADED',
      entityType: 'StoredFile',
      entityId: fileRecord.id,
      metadata: {
        purpose: fileRecord.purpose,
        mimeType: fileRecord.mimeType,
        sizeBytes: fileRecord.sizeBytes,
        uploadMode: 'stream',
      },
      ipAddress,
    });

    return formatFileMetadata(fileRecord);
  } finally {
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  }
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
    if (STAFF_PURPOSES.has(file.purpose)) {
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
  if ((file.purpose === 'study_material' || file.purpose === 'video' || file.purpose === 'thumbnail') && (actor.role === 'student' || actor.role === 'parent')) {
    const linkedMaterials = await prisma.studyMaterial.findMany({
      where: {
        schoolId,
        OR: [{ storedFileId: file.id }, { thumbnailFileId: file.id }],
      },
      select: {
        id: true,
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
      const gradeMatched = published.filter(
        (m) =>
          studentGradeId &&
          m.topic.chapter.subject.gradeLevelId === studentGradeId &&
          m.topic.chapter.subject.gradeLevel.boardId === schoolBoardId
      );
      if (gradeMatched.length === 0) {
        throw new AppError(403, 'Access denied: study material is not assigned to your board or grade level');
      }
      const materialIds = gradeMatched.map((m) => m.id);
      const assignments = await prisma.contentAssignment.findMany({
        where: { schoolId, contentKind: 'study_material', studyMaterialId: { in: materialIds } },
      });
      if (assignments.length > 0) {
        const now = new Date();
        const assignedIds = new Set(assignments.map((a) => a.studyMaterialId));
        const hasOpenMaterial = gradeMatched.some((m) => !assignedIds.has(m.id));
        const hasAuthorizedAssigned = assignments.some(
          (a) =>
            (a.studentId === actor.studentProfile?.id || a.sectionId === actor.studentProfile?.sectionId) &&
            computeAvailabilityStatus(a, now) === 'active'
        );
        if (!hasOpenMaterial && !hasAuthorizedAssigned) {
          throw new AppError(403, 'Access denied: this material is not assigned to you');
        }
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
  if (file.purpose === 'assignment_attachment' && actor.role === 'student') {
    const studentId = actor.studentProfile?.id;
    const sectionId = actor.studentProfile?.sectionId;
    const linked = await prisma.assignment.findFirst({
      where: {
        schoolId,
        storedFileId: file.id,
        status: { in: ['published', 'closed'] },
        OR: [
          ...(sectionId ? [{ sectionId }] : []),
          ...(studentId ? [{ targets: { some: { studentId } } }] : []),
          ...(sectionId ? [{ targets: { some: { sectionId } } }] : []),
        ],
      },
      select: { id: true },
    });
    if (linked) return;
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
  if (typeof driver.stat === 'function' && typeof driver.createReadStream === 'function') {
    const stat = await driver.stat(file.storageKey);
    return {
      file,
      sizeBytes: stat.size,
      buffer: null,
      createStream: (opts) => driver.createReadStream(file.storageKey, opts),
    };
  }
  const buffer = await driver.get(file.storageKey);
  return { file, sizeBytes: buffer.length, buffer, createStream: null };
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
  uploadFileStream,
  listFiles,
  getFileMetadata,
  downloadFile,
  updateFileScanStatus,
  deleteFile,
  sanitizeFilename,
  validateMagicBytes,
};
