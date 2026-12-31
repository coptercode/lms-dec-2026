const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');

const CONSENT_INCLUDE = {
  guardianLink: {
    select: {
      id: true,
      parentId: true,
      studentId: true,
      relationship: true,
      status: true,
      parent: { select: { id: true, fullName: true, email: true } },
      student: { select: { id: true, admissionNo: true, user: { select: { id: true, fullName: true } } } },
    },
  },
  capturedBy: { select: { id: true, fullName: true, role: true } },
};

const DATA_REQ_INCLUDE = {
  requester: { select: { id: true, fullName: true, email: true, role: true } },
  targetUser: { select: { id: true, fullName: true, email: true, role: true } },
  approvedBy: { select: { id: true, fullName: true, role: true } },
};

async function listConsents(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    schoolId,
    ...(query.guardianLinkId ? { guardianLinkId: query.guardianLinkId } : {}),
    ...(query.purpose ? { purpose: query.purpose } : {}),
    ...(actor.role === 'parent' ? { guardianLink: { parentId: actor.id } } : {}),
    ...(actor.role === 'student' ? { guardianLink: { studentId: actor.studentProfile?.id || '__none__' } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.consentRecord.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: CONSENT_INCLUDE,
    }),
    prisma.consentRecord.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createConsent(schoolId, data, actor, ipAddress, requestId) {
  const link = await prisma.parentStudent.findUnique({
    where: { id: data.guardianLinkId },
    include: { student: { select: { schoolId: true } } },
  });
  if (!link || link.student.schoolId !== schoolId) {
    throw new AppError(404, 'Guardian link not found in this school');
  }
  if (actor.role === 'parent' && link.parentId !== actor.id) {
    throw new AppError(403, 'Parents can only record consent for their own linked children');
  }
  if (actor.role !== 'super_admin' && actor.role !== 'parent') {
    throw new AppError(403, 'Only Admin or linked Parent can record consent');
  }
  if (link.status !== 'approved') {
    throw new AppError(400, `Cannot record consent on a guardian link with status "${link.status}"`);
  }

  const now = new Date();
  const created = await prisma.consentRecord.create({
    data: {
      schoolId,
      guardianLinkId: link.id,
      purpose: data.purpose,
      policyVersion: data.policyVersion,
      granted: data.granted,
      grantedAt: data.granted ? now : null,
      revokedAt: data.granted ? null : now,
      method: data.method ?? null,
      evidenceRef: data.evidenceRef ?? null,
      capturedById: actor.id,
    },
    include: CONSENT_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: data.granted ? 'CONSENT_GRANTED' : 'CONSENT_DENIED',
    entityType: 'ConsentRecord',
    entityId: created.id,
    metadata: { guardianLinkId: link.id, purpose: data.purpose, policyVersion: data.policyVersion },
    requestId,
    ipAddress,
  });

  return created;
}

async function revokeConsent(id, schoolId, actor, ipAddress, requestId) {
  const existing = await prisma.consentRecord.findFirst({
    where: { id, schoolId },
    include: { guardianLink: { select: { parentId: true } } },
  });
  if (!existing) throw new AppError(404, 'Consent record not found');
  if (actor.role === 'parent' && existing.guardianLink.parentId !== actor.id) {
    throw new AppError(403, 'Parents can only revoke consent for their own linked children');
  }
  if (actor.role !== 'super_admin' && actor.role !== 'parent') {
    throw new AppError(403, 'Only Admin or linked Parent can revoke consent');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.consentRecord.update({
      where: { id },
      data: { granted: false, revokedAt: existing.revokedAt || new Date() },
      include: CONSENT_INCLUDE,
    });

    // Automatically block active live-class recordings if recording consent is withdrawn
    if (existing.purpose === 'live_class_recording') {
      const student = await tx.studentProfile.findFirst({
        where: { id: saved.guardianLink.studentId, schoolId },
        select: { userId: true, sectionId: true },
      });
      if (student?.sectionId) {
        await tx.liveClassRecording.updateMany({
          where: {
            schoolId,
            status: 'recording',
            liveClass: {
              OR: [
                { sectionId: student.sectionId },
                { participants: { some: { userId: student.userId } } },
              ],
            },
          },
          data: {
            status: 'blocked_consent_withdrawn',
            stoppedReason: 'Parental live_class_recording consent withdrawn',
            stoppedAt: new Date(),
          },
        });
      }
    }

    return saved;
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'CONSENT_REVOKED',
    entityType: 'ConsentRecord',
    entityId: id,
    metadata: { purpose: existing.purpose },
    requestId,
    ipAddress,
  });

  return updated;
}

async function listDataRequests(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    ...(actor.role === 'super_admin' ? (schoolId ? { schoolId } : {}) : { schoolId }),
    ...(query.status ? { status: query.status } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(actor.role !== 'super_admin'
      ? { OR: [{ requesterId: actor.id }, { targetUserId: actor.id }] }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.dataRequest.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: DATA_REQ_INCLUDE,
    }),
    prisma.dataRequest.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function getDataRequest(id, schoolId, actor) {
  const reqItem = await prisma.dataRequest.findFirst({
    where: { id, ...(actor.role === 'super_admin' ? {} : { schoolId }) },
    include: DATA_REQ_INCLUDE,
  });
  if (!reqItem) throw new AppError(404, 'Data request not found');
  if (
    actor.role !== 'super_admin' &&
    reqItem.requesterId !== actor.id &&
    reqItem.targetUserId !== actor.id
  ) {
    throw new AppError(403, 'Access denied to this data request');
  }
  return reqItem;
}

async function createDataRequest(schoolId, data, actor, ipAddress, requestId) {
  let targetUserId = data.targetUserId || actor.id;
  if (targetUserId !== actor.id) {
    if (actor.role === 'parent') {
      const targetUser = await prisma.user.findUnique({
        where: { id: targetUserId },
        include: { studentProfile: { select: { id: true, schoolId: true } } },
      });
      if (!targetUser?.studentProfile || targetUser.studentProfile.schoolId !== schoolId) {
        throw new AppError(404, 'Target child user not found in this school');
      }
      const link = await prisma.parentStudent.findUnique({
        where: { parentId_studentId: { parentId: actor.id, studentId: targetUser.studentProfile.id } },
      });
      if (!link || link.status !== 'approved') {
        throw new AppError(403, 'You can only submit data requests for your approved linked children');
      }
    } else if (actor.role !== 'super_admin') {
      throw new AppError(403, 'You can only submit data requests for yourself');
    }
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, schoolId: true },
  });
  if (!targetUser) throw new AppError(404, 'Target user not found');

  const created = await prisma.dataRequest.create({
    data: {
      schoolId: targetUser.schoolId || schoolId || null,
      requesterId: actor.id,
      targetUserId,
      type: data.type,
      status: 'pending',
      reason: data.reason,
      correctionPayloadJson: data.correctionPayloadJson ?? undefined,
    },
    include: DATA_REQ_INCLUDE,
  });

  await logAudit({
    schoolId: created.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'DATA_REQUEST_CREATED',
    entityType: 'DataRequest',
    entityId: created.id,
    metadata: { type: data.type, targetUserId },
    requestId,
    ipAddress,
  });

  return created;
}

async function reviewDataRequest(id, data, actor, ipAddress, requestId) {
  const existing = await prisma.dataRequest.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Data request not found');
  if (existing.status !== 'pending') {
    throw new AppError(400, `Cannot review a data request with status "${existing.status}"`);
  }

  const updated = await prisma.dataRequest.update({
    where: { id },
    data: {
      status: data.status,
      reviewNote: data.reviewNote ?? null,
      approvedById: actor.id,
      reviewedAt: new Date(),
    },
    include: DATA_REQ_INCLUDE,
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'DATA_REQUEST_REVIEWED',
    entityType: 'DataRequest',
    entityId: id,
    metadata: { status: data.status },
    requestId,
    ipAddress,
  });

  return updated;
}

async function completeDataRequest(id, actor, ipAddress, requestId) {
  const existing = await prisma.dataRequest.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Data request not found');
  if (existing.status !== 'approved') {
    throw new AppError(400, 'Only approved data requests can be marked completed');
  }

  const updated = await prisma.dataRequest.update({
    where: { id },
    data: { status: 'completed', completedAt: new Date() },
    include: DATA_REQ_INCLUDE,
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'DATA_REQUEST_COMPLETED',
    entityType: 'DataRequest',
    entityId: id,
    metadata: { type: existing.type },
    requestId,
    ipAddress,
  });

  return updated;
}

module.exports = {
  listConsents,
  createConsent,
  revokeConsent,
  listDataRequests,
  getDataRequest,
  createDataRequest,
  reviewDataRequest,
  completeDataRequest,
};
