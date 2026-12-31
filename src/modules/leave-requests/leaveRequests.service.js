const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  getTeacherAttendanceSectionIds,
  getParentLinkedScopes,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');

const LEAVE_INCLUDE = {
  student: {
    select: {
      id: true,
      admissionNo: true,
      sectionId: true,
      user: { select: { id: true, fullName: true } },
      section: {
        select: {
          id: true,
          name: true,
          classRoom: { select: { id: true, name: true } },
        },
      },
    },
  },
  requestedBy: { select: { id: true, fullName: true, role: true } },
  reviewedBy: { select: { id: true, fullName: true, role: true } },
};

function normalizeDateOnly(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, 'Invalid date value');
  }
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

async function listLeaveRequests(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const andClauses = [];

  if (query.status) andClauses.push({ status: query.status });
  if (query.from) andClauses.push({ endDate: { gte: normalizeDateOnly(query.from) } });
  if (query.to) andClauses.push({ startDate: { lte: normalizeDateOnly(query.to) } });

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) return paginatedResponse([], 0, { page, limit });
    if (query.studentId && query.studentId !== actor.studentProfile.id) {
      throw new AppError(403, 'Students can only view their own leave requests');
    }
    andClauses.push({ studentId: actor.studentProfile.id });
  } else if (actor.role === 'parent') {
    const { studentIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      andClauses.push({ studentId: query.studentId });
    } else if (studentIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    } else {
      andClauses.push({ studentId: { in: studentIds } });
    }
  } else if (actor.role === 'teacher') {
    const sectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (sectionIds.length === 0) return paginatedResponse([], 0, { page, limit });
    andClauses.push({ student: { sectionId: { in: sectionIds } } });
    if (query.studentId) andClauses.push({ studentId: query.studentId });
  } else if (query.studentId) {
    andClauses.push({ studentId: query.studentId });
  }

  const where = { schoolId, ...(andClauses.length > 0 ? { AND: andClauses } : {}) };

  const [items, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ createdAt: 'desc' }],
      include: LEAVE_INCLUDE,
    }),
    prisma.leaveRequest.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function getLeaveRequest(id, schoolId, actor) {
  const item = await prisma.leaveRequest.findFirst({
    where: { id, schoolId },
    include: LEAVE_INCLUDE,
  });
  if (!item) throw new AppError(404, 'Leave request not found');

  if (actor.role === 'student') {
    if (item.studentId !== actor.studentProfile?.id) {
      throw new AppError(403, 'Students can only view their own leave requests');
    }
  } else if (actor.role === 'parent') {
    await assertParentOwnsStudent(actor.id, item.studentId);
  } else if (actor.role === 'teacher') {
    const sectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (!item.student?.sectionId || !sectionIds.includes(item.student.sectionId)) {
      throw new AppError(403, 'You are not authorized to view leave requests for this section');
    }
  }

  return item;
}

async function createLeaveRequest(schoolId, data, actor, ipAddress) {
  let studentId;
  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) {
      throw new AppError(403, 'Student profile not found');
    }
    if (data.studentId && data.studentId !== actor.studentProfile.id) {
      throw new AppError(403, 'Students can only submit leave requests for themselves');
    }
    studentId = actor.studentProfile.id;
  } else if (actor.role === 'parent') {
    if (!data.studentId) {
      throw new AppError(400, 'studentId is required when a parent submits a leave request');
    }
    await assertParentOwnsStudent(actor.id, data.studentId);
    studentId = data.studentId;
  } else {
    throw new AppError(403, 'Only students or parents can submit leave requests');
  }

  const student = await prisma.studentProfile.findFirst({
    where: { id: studentId, schoolId },
    select: { id: true },
  });
  if (!student) throw new AppError(404, 'Student not found in this school');

  const startDate = normalizeDateOnly(data.startDate);
  const endDate = normalizeDateOnly(data.endDate);
  if (endDate < startDate) {
    throw new AppError(400, 'endDate must be on or after startDate');
  }

  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      schoolId,
      studentId,
      status: { in: ['pending', 'approved'] },
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
    select: { id: true, status: true },
  });
  if (overlap) {
    throw new AppError(409, `An overlapping ${overlap.status} leave request already exists for these dates`);
  }

  const created = await prisma.leaveRequest.create({
    data: {
      schoolId,
      studentId,
      requestedById: actor.id,
      startDate,
      endDate,
      reason: data.reason,
      status: 'pending',
    },
    include: LEAVE_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'LEAVE_REQUEST_CREATED',
    entityType: 'LeaveRequest',
    entityId: created.id,
    metadata: {
      studentId,
      startDate: startDate.toISOString().slice(0, 10),
      endDate: endDate.toISOString().slice(0, 10),
    },
    ipAddress,
  });

  return created;
}

async function reviewLeaveRequest(id, schoolId, data, actor, ipAddress) {
  const existing = await prisma.leaveRequest.findFirst({
    where: { id, schoolId },
    include: { student: { select: { id: true, sectionId: true } } },
  });
  if (!existing) throw new AppError(404, 'Leave request not found');

  if (actor.role === 'teacher') {
    const sectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (!existing.student?.sectionId || !sectionIds.includes(existing.student.sectionId)) {
      throw new AppError(403, 'You are not authorized to review leave requests for this section');
    }
  } else if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only Admin or authorized Faculty can review leave requests');
  }

  if (existing.status !== 'pending') {
    throw new AppError(400, `Cannot review a leave request with status "${existing.status}"`);
  }

  const updated = await prisma.leaveRequest.update({
    where: { id },
    data: {
      status: data.status,
      reviewedById: actor.id,
      reviewNotes: data.reviewNotes ?? null,
      reviewedAt: new Date(),
    },
    include: LEAVE_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'LEAVE_REQUEST_REVIEWED',
    entityType: 'LeaveRequest',
    entityId: id,
    metadata: { status: data.status, studentId: existing.studentId },
    ipAddress,
  });

  return updated;
}

async function cancelLeaveRequest(id, schoolId, actor, ipAddress) {
  const existing = await prisma.leaveRequest.findFirst({
    where: { id, schoolId },
  });
  if (!existing) throw new AppError(404, 'Leave request not found');

  if (actor.role === 'student') {
    if (existing.studentId !== actor.studentProfile?.id) {
      throw new AppError(403, 'Students can only cancel their own leave requests');
    }
  } else if (actor.role === 'parent') {
    await assertParentOwnsStudent(actor.id, existing.studentId);
  } else if (actor.role !== 'super_admin') {
    throw new AppError(403, 'You are not authorized to cancel this leave request');
  }

  if (existing.status !== 'pending') {
    throw new AppError(400, `Cannot cancel a leave request with status "${existing.status}"`);
  }

  const updated = await prisma.leaveRequest.update({
    where: { id },
    data: { status: 'cancelled' },
    include: LEAVE_INCLUDE,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'LEAVE_REQUEST_CANCELLED',
    entityType: 'LeaveRequest',
    entityId: id,
    metadata: { studentId: existing.studentId },
    ipAddress,
  });

  return updated;
}

module.exports = {
  listLeaveRequests,
  getLeaveRequest,
  createLeaveRequest,
  reviewLeaveRequest,
  cancelLeaveRequest,
};
