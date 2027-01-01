const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { encryptField, decryptField } = require('../../utils/crypto');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { sanitizeUser, issuePasswordResetToken } = require('../auth/auth.service');

function getDeliveryMessage(deliveryStatus) {
  if (deliveryStatus === 'sent') return null;
  if (deliveryStatus === 'failed') {
    return 'Email delivery failed. Verify email provider configuration and retry.';
  }
  return 'Email delivery is unavailable because no email provider is configured on the server.';
}

async function listUsers(schoolId, query) {
  const { page, limit, skip } = parsePagination(query);
  const andClauses = [];
  if (schoolId) andClauses.push({ schoolId });
  if (query.role) andClauses.push({ role: query.role });
  if (query.isActive !== undefined) andClauses.push({ isActive: query.isActive === 'true' });
  if (query.boardId) andClauses.push({ school: { boardId: query.boardId } });
  if (query.sectionId) {
    andClauses.push({ studentProfile: { sectionId: query.sectionId } });
  }
  if (query.gradeLevelId) {
    andClauses.push({ studentProfile: { section: { classRoom: { gradeLevelId: query.gradeLevelId } } } });
  }
  if (query.search) {
    andClauses.push({
      OR: [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ],
    });
  }
  const where = andClauses.length > 0 ? { AND: andClauses } : {};

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true, rollNumber: true } },
        teacherProfile: { select: { id: true, employeeCode: true, qualification: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return paginatedResponse(items.map(sanitizeUser), total, { page, limit });
}

async function getUserById(id, schoolId, actor) {
  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true, rollNumber: true, guardianContact: true } },
      teacherProfile: { select: { id: true, employeeCode: true, qualification: true } },
    },
  });

  if (!user) throw new AppError(404, 'User not found');
  if (actor.role !== 'super_admin' && user.schoolId !== schoolId) {
    throw new AppError(404, 'User not found');
  }

  const sanitized = sanitizeUser(user);
  if (sanitized.studentProfile?.guardianContact) {
    sanitized.studentProfile.guardianContact = decryptField(sanitized.studentProfile.guardianContact);
  }
  return sanitized;
}

async function updateUser(id, data, schoolId, actor, ipAddress) {
  const existing = await prisma.user.findUnique({
    where: { id },
    include: { studentProfile: true, teacherProfile: true },
  });

  if (!existing) throw new AppError(404, 'User not found');
  if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only super_admin can modify user accounts');
  }

  if (existing.studentProfile && data.sectionId) {
    const section = await prisma.section.findUnique({
      where: { id: data.sectionId },
      include: { classRoom: { select: { schoolId: true } } },
    });
    if (!section || section.classRoom.schoolId !== existing.schoolId) {
      throw new AppError(400, 'Invalid sectionId for this school');
    }
  }

  if (existing.studentProfile && data.academicYearId) {
    const year = await prisma.academicYear.findFirst({
      where: { id: data.academicYearId, schoolId: existing.schoolId },
      select: { id: true },
    });
    if (!year) throw new AppError(400, 'Invalid academicYearId for this school');
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: {
        ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
        ...(data.phone !== undefined ? { phone: encryptField(data.phone) } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.isActive === false ? { tokenVersion: { increment: 1 } } : {}),
      },
    });

    if (data.isActive === false) {
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'user_deactivated' },
      });
    }

    if (existing.studentProfile) {
      const studentData = {};
      if (data.sectionId !== undefined) studentData.sectionId = data.sectionId;
      if (data.academicYearId !== undefined) studentData.academicYearId = data.academicYearId;
      if (data.rollNumber !== undefined) studentData.rollNumber = data.rollNumber;
      if (data.guardianContact !== undefined) studentData.guardianContact = encryptField(data.guardianContact);
      if (Object.keys(studentData).length > 0) {
        await tx.studentProfile.update({
          where: { id: existing.studentProfile.id },
          data: studentData,
        });
      }
    }

    if (existing.teacherProfile && data.qualification !== undefined) {
      await tx.teacherProfile.update({
        where: { id: existing.teacherProfile.id },
        data: { qualification: data.qualification },
      });
    }

    return tx.user.findUnique({
      where: { id },
      include: {
        studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true, rollNumber: true } },
        teacherProfile: { select: { id: true, employeeCode: true, qualification: true } },
      },
    });
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    action: 'USER_UPDATED',
    entityType: 'User',
    entityId: id,
    ipAddress,
  });

  return sanitizeUser(updated);
}

async function listParentLinks(schoolId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const where = {
    ...(schoolId ? { student: { schoolId } } : {}),
    ...(query.parentId ? { parentId: query.parentId } : {}),
    ...(query.studentId ? { studentId: query.studentId } : {}),
    ...(search
      ? {
          OR: [
            { parent: { fullName: { contains: search, mode: 'insensitive' } } },
            { parent: { email: { contains: search, mode: 'insensitive' } } },
            { student: { admissionNo: { contains: search, mode: 'insensitive' } } },
            { student: { user: { fullName: { contains: search, mode: 'insensitive' } } } },
            { student: { user: { email: { contains: search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.parentStudent.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        parent: { select: { id: true, fullName: true, email: true, isActive: true, schoolId: true } },
        student: {
          select: {
            id: true,
            admissionNo: true,
            rollNumber: true,
            schoolId: true,
            user: { select: { id: true, fullName: true, email: true, isActive: true } },
            section: { select: { id: true, name: true, classRoom: { select: { id: true, name: true } } } },
          },
        },
      },
    }),
    prisma.parentStudent.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createParentLink(data, schoolId, actor, ipAddress) {
  const [parent, student] = await Promise.all([
    prisma.user.findUnique({ where: { id: data.parentId }, select: { id: true, role: true, schoolId: true } }),
    prisma.studentProfile.findUnique({ where: { id: data.studentId }, select: { id: true, schoolId: true } }),
  ]);

  if (!parent || parent.role !== 'parent') {
    throw new AppError(400, 'parentId must refer to a user with role parent');
  }
  if (!student) {
    throw new AppError(404, 'Student profile not found');
  }
  if (actor.role !== 'super_admin' && (parent.schoolId !== schoolId || student.schoolId !== schoolId)) {
    throw new AppError(403, 'Parent and student must belong to your school');
  }
  if (parent.schoolId !== student.schoolId) {
    throw new AppError(400, 'Parent and student must belong to the same school');
  }

  const status = data.status || 'approved';
  const now = new Date();
  const link = await prisma.parentStudent.create({
    data: {
      parentId: data.parentId,
      studentId: data.studentId,
      relationship: data.relationship,
      status,
      approvedById: status === 'approved' ? actor.id : null,
      approvedAt: status === 'approved' ? now : null,
    },
  });

  await logAudit({
    schoolId: student.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'PARENT_STUDENT_LINKED',
    entityType: 'ParentStudent',
    entityId: link.id,
    metadata: { parentId: data.parentId, studentId: data.studentId, status },
    ipAddress,
  });

  return link;
}

async function updateParentLinkStatus(id, data, schoolId, actor, ipAddress) {
  const link = await prisma.parentStudent.findUnique({
    where: { id },
    include: { student: { select: { schoolId: true } } },
  });
  if (!link) throw new AppError(404, 'Parent-student link not found');
  if (actor.role !== 'super_admin' && link.student.schoolId !== schoolId) {
    throw new AppError(404, 'Parent-student link not found');
  }

  const now = new Date();
  const updated = await prisma.parentStudent.update({
    where: { id },
    data:
      data.status === 'approved'
        ? { status: 'approved', approvedById: actor.id, approvedAt: now, revokedAt: null }
        : { status: 'revoked', revokedAt: now },
  });

  await logAudit({
    schoolId: link.student.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: data.status === 'approved' ? 'PARENT_STUDENT_APPROVED' : 'PARENT_STUDENT_REVOKED',
    entityType: 'ParentStudent',
    entityId: id,
    metadata: { previousStatus: link.status, newStatus: data.status },
    ipAddress,
  });

  return updated;
}

async function deleteParentLink(id, schoolId, actor, ipAddress) {
  const link = await prisma.parentStudent.findUnique({
    where: { id },
    include: { student: { select: { schoolId: true } } },
  });
  if (!link) throw new AppError(404, 'Parent-student link not found');
  if (actor.role !== 'super_admin' && link.student.schoolId !== schoolId) {
    throw new AppError(404, 'Parent-student link not found');
  }

  await prisma.parentStudent.delete({ where: { id } });
  await logAudit({
    schoolId: link.student.schoolId,
    userId: actor.id,
    action: 'PARENT_STUDENT_UNLINKED',
    entityType: 'ParentStudent',
    entityId: id,
    ipAddress,
  });
}

async function getMyChildren(parentUserId) {
  const links = await prisma.parentStudent.findMany({
    where: { parentId: parentUserId, status: 'approved' },
    include: {
      student: {
        include: {
          user: { select: { id: true, fullName: true, email: true, isActive: true } },
          section: { include: { classRoom: { select: { id: true, name: true } } } },
          academicYear: { select: { id: true, name: true, isCurrent: true } },
        },
      },
    },
  });

  return links.map((l) => ({
    linkId: l.id,
    relationship: l.relationship,
    student: {
      ...l.student,
      guardianContact: decryptField(l.student.guardianContact),
    },
  }));
}

async function issueActivation(userId, schoolId, actor, ipAddress) {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, schoolId: true, isActive: true },
  });
  if (!existing) throw new AppError(404, 'User not found');
  if (actor.role !== 'super_admin' && existing.schoolId !== schoolId) {
    throw new AppError(404, 'User not found');
  }
  if (!existing.isActive) {
    throw new AppError(400, 'Cannot issue activation token for an inactive user');
  }
  if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only super_admin can issue activation tokens');
  }

  const issued = await issuePasswordResetToken(existing, {
    purpose: 'activation',
    createdById: actor.id,
    ttlHours: 24,
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    action: 'USER_ACTIVATION_TOKEN_ISSUED',
    entityType: 'User',
    entityId: existing.id,
    metadata: { deliveryStatus: issued.deliveryStatus, expiresAt: issued.expiresAt.toISOString() },
    ipAddress,
  });

  return {
    userId: existing.id,
    purpose: 'activation',
    expiresAt: issued.expiresAt,
    deliveryStatus: issued.deliveryStatus,
    deliveryMessage: getDeliveryMessage(issued.deliveryStatus),
  };
}

async function issuePasswordReset(userId, schoolId, actor, ipAddress) {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, schoolId: true, isActive: true },
  });
  if (!existing) throw new AppError(404, 'User not found');
  if (actor.role !== 'super_admin' && existing.schoolId !== schoolId) {
    throw new AppError(404, 'User not found');
  }
  if (!existing.isActive) {
    throw new AppError(400, 'Cannot issue password reset token for an inactive user');
  }
  if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only super_admin can issue password reset tokens');
  }

  const issued = await issuePasswordResetToken(existing, {
    purpose: 'password_reset',
    createdById: actor.id,
    ttlHours: 1,
  });

  await logAudit({
    schoolId: existing.schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'USER_PASSWORD_RESET_ISSUED',
    entityType: 'User',
    entityId: existing.id,
    metadata: { deliveryStatus: issued.deliveryStatus, expiresAt: issued.expiresAt.toISOString() },
    ipAddress,
  });

  return {
    userId: existing.id,
    purpose: 'password_reset',
    expiresAt: issued.expiresAt,
    deliveryStatus: issued.deliveryStatus,
    deliveryMessage: getDeliveryMessage(issued.deliveryStatus),
  };
}

module.exports = {
  listUsers,
  getUserById,
  updateUser,
  issueActivation,
  issuePasswordReset,
  listParentLinks,
  createParentLink,
  updateParentLinkStatus,
  deleteParentLink,
  getMyChildren,
};
