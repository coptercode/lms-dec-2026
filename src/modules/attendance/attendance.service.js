const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  assertSchoolRecord,
  assertSectionInSchool,
  getTeacherAttendanceSectionIds,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { notifyAttendanceAlerts } = require('../notifications/triggers');

function normalizeDateOnly(dateInput) {
  const d = new Date(dateInput);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

async function listStudentAttendance(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  let studentIdFilter = query.studentId;
  let sectionIdFilter = query.sectionId;

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) throw new AppError(403, 'Student profile not found');
    studentIdFilter = actor.studentProfile.id;
  } else if (actor.role === 'parent') {
    if (!studentIdFilter) throw new AppError(400, 'studentId query parameter is required for parents');
    await assertParentOwnsStudent(actor.id, studentIdFilter);
    const linkedStudent = await prisma.studentProfile.findFirst({
      where: { id: studentIdFilter, schoolId },
      select: { id: true },
    });
    if (!linkedStudent) throw new AppError(404, 'StudentProfile not found');
  } else if (actor.role === 'teacher') {
    const allowedSectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (query.sectionId) {
      if (!allowedSectionIds.includes(query.sectionId)) {
        throw new AppError(403, 'You are not authorized to view attendance for this section');
      }
      sectionIdFilter = query.sectionId;
    } else if (allowedSectionIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    } else {
      sectionIdFilter = { in: allowedSectionIds };
    }
    if (studentIdFilter) {
      const targetStudent = await prisma.studentProfile.findFirst({
        where: { id: studentIdFilter, schoolId },
        select: { id: true, sectionId: true },
      });
      if (!targetStudent) throw new AppError(404, 'StudentProfile not found');
      if (!targetStudent.sectionId || !allowedSectionIds.includes(targetStudent.sectionId)) {
        throw new AppError(403, 'You are not authorized to view attendance for this student');
      }
    }
  }

  const where = {
    schoolId,
    ...(studentIdFilter ? { studentId: studentIdFilter } : {}),
    ...(sectionIdFilter ? { sectionId: sectionIdFilter } : {}),
    ...(query.from || query.to
      ? {
          date: {
            ...(query.from ? { gte: normalizeDateOnly(query.from) } : {}),
            ...(query.to ? { lte: normalizeDateOnly(query.to) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.studentAttendance.findMany({
      where,
      skip,
      take: limit,
      orderBy: { date: 'desc' },
      include: {
        student: { include: { user: { select: { id: true, fullName: true } } } },
        section: { include: { classRoom: { select: { id: true, name: true } } } },
      },
    }),
    prisma.studentAttendance.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function markStudentAttendance(schoolId, data, actor, ipAddress) {
  await assertSectionInSchool(data.sectionId, schoolId);
  if (actor.role === 'teacher') {
    const allowedSectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (!allowedSectionIds.includes(data.sectionId)) {
      throw new AppError(403, 'You are not authorized to mark attendance for this section');
    }
  }

  const dateOnly = normalizeDateOnly(data.date);
  const studentIds = data.records.map((r) => r.studentId);
  const uniqueIds = new Set(studentIds);
  if (uniqueIds.size !== studentIds.length) {
    throw new AppError(400, 'Duplicate studentId entries are not allowed in bulk attendance records');
  }

  const validInSchool = await prisma.studentProfile.findMany({
    where: { id: { in: [...uniqueIds] }, schoolId },
    select: { id: true, sectionId: true },
  });
  if (validInSchool.length !== uniqueIds.size) {
    throw new AppError(400, 'One or more studentIds do not belong to this school');
  }
  const wrongSection = validInSchool.filter((s) => s.sectionId !== data.sectionId);
  if (wrongSection.length > 0) {
    throw new AppError(400, 'One or more students do not belong to the requested section');
  }

  const results = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const rec of data.records) {
      const existing = await tx.studentAttendance.findUnique({
        where: { studentId_date: { studentId: rec.studentId, date: dateOnly } },
        select: { id: true, status: true },
      });
      const saved = await tx.studentAttendance.upsert({
        where: { studentId_date: { studentId: rec.studentId, date: dateOnly } },
        update: {
          status: rec.status,
          remarks: rec.remarks ?? null,
          sectionId: data.sectionId,
          markedById: actor.id,
        },
        create: {
          schoolId,
          studentId: rec.studentId,
          sectionId: data.sectionId,
          date: dateOnly,
          status: rec.status,
          remarks: rec.remarks ?? null,
          markedById: actor.id,
        },
      });
      if (existing && existing.status !== rec.status) {
        await tx.attendanceCorrectionLog.create({
          data: {
            schoolId,
            attendanceId: saved.id,
            previousStatus: existing.status,
            newStatus: rec.status,
            reason: (rec.remarks && String(rec.remarks).trim()) || 'Attendance status updated',
            correctedById: actor.id,
          },
        });
      }
      out.push(saved);
    }
    return out;
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'STUDENT_ATTENDANCE_MARKED',
    entityType: 'StudentAttendance',
    metadata: { sectionId: data.sectionId, date: dateOnly.toISOString(), count: results.length },
    ipAddress,
  });

  await notifyAttendanceAlerts(schoolId, results);
  return results;
}

async function getStudentAttendanceSummary(schoolId, query, actor) {
  let targetStudentId = query.studentId;
  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) throw new AppError(403, 'Student profile not found');
    targetStudentId = actor.studentProfile.id;
  } else if (actor.role === 'parent') {
    if (!targetStudentId) throw new AppError(400, 'studentId query parameter is required for parents');
    await assertParentOwnsStudent(actor.id, targetStudentId);
    await assertSchoolRecord('studentProfile', targetStudentId, schoolId, 'StudentProfile');
  } else if (actor.role === 'teacher') {
    if (!targetStudentId) throw new AppError(400, 'studentId query parameter is required');
    const student = await assertSchoolRecord('studentProfile', targetStudentId, schoolId, 'StudentProfile');
    const allowedSectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (!student.sectionId || !allowedSectionIds.includes(student.sectionId)) {
      throw new AppError(403, 'You are not authorized to view attendance summary for this student');
    }
  } else {
    if (!targetStudentId) throw new AppError(400, 'studentId query parameter is required');
    await assertSchoolRecord('studentProfile', targetStudentId, schoolId, 'StudentProfile');
  }

  const grouped = await prisma.studentAttendance.groupBy({
    by: ['status'],
    where: { schoolId, studentId: targetStudentId },
    _count: { status: true },
  });

  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  let total = 0;
  for (const row of grouped) {
    counts[row.status] = row._count.status;
    total += row._count.status;
  }
  const attended = counts.present + counts.late;
  const attendancePercentage = total > 0 ? Math.round((attended / total) * 10000) / 100 : 0;

  return { studentId: targetStudentId, totalDays: total, counts, attendancePercentage };
}

async function listTeacherAttendance(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const teacherIdFilter =
    actor.role === 'teacher' ? actor.teacherProfile?.id || '__none__' : query.teacherId;

  const where = {
    schoolId,
    ...(teacherIdFilter ? { teacherId: teacherIdFilter } : {}),
    ...(query.from || query.to
      ? {
          date: {
            ...(query.from ? { gte: normalizeDateOnly(query.from) } : {}),
            ...(query.to ? { lte: normalizeDateOnly(query.to) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.teacherAttendance.findMany({
      where,
      skip,
      take: limit,
      orderBy: { date: 'desc' },
      include: {
        teacher: { include: { user: { select: { id: true, fullName: true } } } },
      },
    }),
    prisma.teacherAttendance.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function markTeacherAttendance(schoolId, data, actor, ipAddress) {
  const dateOnly = normalizeDateOnly(data.date);
  const teacherIds = data.records.map((r) => r.teacherId);
  const validCount = await prisma.teacherProfile.count({
    where: { id: { in: teacherIds }, schoolId },
  });
  if (validCount !== new Set(teacherIds).size) {
    throw new AppError(400, 'One or more teacherIds do not belong to this school');
  }

  const results = await prisma.$transaction(
    data.records.map((rec) =>
      prisma.teacherAttendance.upsert({
        where: { teacherId_date: { teacherId: rec.teacherId, date: dateOnly } },
        update: {
          status: rec.status,
          remarks: rec.remarks ?? null,
          markedById: actor.id,
        },
        create: {
          schoolId,
          teacherId: rec.teacherId,
          date: dateOnly,
          status: rec.status,
          remarks: rec.remarks ?? null,
          markedById: actor.id,
        },
      })
    )
  );

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'TEACHER_ATTENDANCE_MARKED',
    entityType: 'TeacherAttendance',
    metadata: { date: dateOnly.toISOString(), count: results.length },
    ipAddress,
  });

  return results;
}

module.exports = {
  listStudentAttendance,
  markStudentAttendance,
  getStudentAttendanceSummary,
  listTeacherAttendance,
  markTeacherAttendance,
};
