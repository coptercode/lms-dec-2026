const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const {
  assertSchoolRecord,
  assertSectionInSchool,
  getTeacherAttendanceSectionIds,
  getStudentScope,
  getParentLinkedScopes,
} = require('../../utils/ownership');
const { logAudit } = require('../../utils/audit');
const { notifyExamCalendarEvent } = require('../notifications/triggers');

function normalizeDateOnly(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, 'Invalid date value');
  }
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function assertDateWithinAcademicYear(dateInput, academicYear, label = 'Date') {
  const target = normalizeDateOnly(dateInput);
  const start = normalizeDateOnly(academicYear.startDate);
  const end = normalizeDateOnly(academicYear.endDate);
  if (target < start || target > end) {
    throw new AppError(
      400,
      `${label} must fall within academic year "${academicYear.name}" (${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)})`
    );
  }
  return target;
}

async function assertTimetableConsistency(schoolId, { section, subjectId, teacherId }) {
  const subject = await prisma.subject.findUnique({
    where: { id: subjectId },
    select: { id: true, schoolId: true, gradeLevelId: true, isArchived: true, name: true },
  });
  if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Subject not found for this school');
  }
  if (subject.isArchived) {
    throw new AppError(400, 'Cannot schedule a timetable slot for an archived subject');
  }
  if (subject.gradeLevelId !== section.classRoom.gradeLevelId) {
    throw new AppError(400, 'Subject grade level does not match the section grade level');
  }

  const assignment = await prisma.teacherSubjectAssignment.findFirst({
    where: {
      teacherId,
      sectionId: section.id,
      subjectId,
      academicYearId: section.classRoom.academicYearId,
      teacher: { schoolId },
    },
    select: { id: true },
  });
  if (!assignment) {
    throw new AppError(
      400,
      'Teacher is not assigned to teach this subject for the selected section and academic year'
    );
  }
}

function slotsOverlap(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

function normalizeRoom(room) {
  if (typeof room !== 'string') return null;
  const trimmed = room.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function lockTimetableKeys(tx, { schoolId, dayOfWeek, sectionId, teacherId, room }) {
  const keys = [
    `tt:${schoolId}:${dayOfWeek}:section:${sectionId}`,
    `tt:${schoolId}:${dayOfWeek}:teacher:${teacherId}`,
  ];
  const normalizedRoom = normalizeRoom(room);
  if (normalizedRoom) {
    keys.push(`tt:${schoolId}:${dayOfWeek}:room:${normalizedRoom.toLowerCase()}`);
  }
  keys.sort();

  for (const key of keys) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}

async function assertNoTimetableConflict(tx, { schoolId, dayOfWeek, startTime, endTime, sectionId, teacherId, room = null, excludeId = null }) {
  const commonWhere = {
    schoolId,
    dayOfWeek,
    ...(excludeId ? { id: { not: excludeId } } : {}),
    startTime: { lt: endTime },
    endTime: { gt: startTime },
  };
  const normalizedRoom = normalizeRoom(room);

  const [sectionConflict, teacherConflict, roomConflict] = await Promise.all([
    tx.timetableSlot.findFirst({
      where: { ...commonWhere, sectionId },
      select: { id: true, startTime: true, endTime: true },
    }),
    tx.timetableSlot.findFirst({
      where: { ...commonWhere, teacherId },
      select: { id: true, startTime: true, endTime: true },
    }),
    normalizedRoom
      ? tx.timetableSlot.findFirst({
          where: { ...commonWhere, room: { equals: normalizedRoom, mode: 'insensitive' } },
          select: { id: true, startTime: true, endTime: true, room: true },
        })
      : Promise.resolve(null),
  ]);

  if (sectionConflict) {
    throw new AppError(
      409,
      `Section already has an overlapping timetable slot (${sectionConflict.startTime}-${sectionConflict.endTime})`
    );
  }
  if (teacherConflict) {
    throw new AppError(
      409,
      `Teacher is already assigned to an overlapping timetable slot (${teacherConflict.startTime}-${teacherConflict.endTime})`
    );
  }
  if (roomConflict) {
    throw new AppError(
      409,
      `Room "${normalizedRoom}" is already booked for an overlapping timetable slot (${roomConflict.startTime}-${roomConflict.endTime})`
    );
  }
}

async function listTimetable(schoolId, query, actor) {
  let sectionIdFilter = query.sectionId;
  let teacherIdFilter = query.teacherId;
  let teacherOrFilter = null;

  if (actor?.role === 'student') {
    const { sectionId } = await getStudentScope(actor.studentProfile, schoolId);
    if (!sectionId) return [];
    if (query.sectionId && query.sectionId !== sectionId) {
      throw new AppError(403, 'Students can only view their own section timetable');
    }
    sectionIdFilter = sectionId;
  } else if (actor?.role === 'parent') {
    const { sectionIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (sectionIds.length === 0) return [];
    if (query.sectionId) {
      if (!sectionIds.includes(query.sectionId)) {
        throw new AppError(403, 'Parents can only view timetables for their linked children');
      }
      sectionIdFilter = query.sectionId;
    } else {
      sectionIdFilter = { in: sectionIds };
    }
  } else if (actor?.role === 'teacher') {
    const allowedSectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    const ownTeacherId = actor.teacherProfile?.id || null;
    if (query.teacherId && query.teacherId !== ownTeacherId) {
      throw new AppError(403, 'Teachers cannot view another teacher timetable');
    }
    if (query.sectionId && !allowedSectionIds.includes(query.sectionId)) {
      throw new AppError(403, 'Teachers can only view timetables for their assigned sections');
    }
    if (!query.sectionId && !query.teacherId) {
      const orClauses = [];
      if (ownTeacherId) orClauses.push({ teacherId: ownTeacherId });
      if (allowedSectionIds.length > 0) orClauses.push({ sectionId: { in: allowedSectionIds } });
      if (orClauses.length === 0) return [];
      teacherOrFilter = { OR: orClauses };
    }
  }

  return prisma.timetableSlot.findMany({
    where: {
      schoolId,
      ...(sectionIdFilter ? { sectionId: sectionIdFilter } : {}),
      ...(teacherIdFilter ? { teacherId: teacherIdFilter } : {}),
      ...(query.dayOfWeek !== undefined ? { dayOfWeek: Number(query.dayOfWeek) } : {}),
      ...(teacherOrFilter ? teacherOrFilter : {}),
    },
    include: {
      section: { include: { classRoom: { select: { id: true, name: true } } } },
      subject: { select: { id: true, name: true, code: true } },
      teacher: { include: { user: { select: { id: true, fullName: true } } } },
    },
    orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
  });
}

async function createTimetableSlot(schoolId, data, actor, ipAddress) {
  if (data.endTime <= data.startTime) {
    throw new AppError(400, 'endTime must be after startTime');
  }
  const section = await assertSectionInSchool(data.sectionId, schoolId);
  await assertSchoolRecord('teacherProfile', data.teacherId, schoolId, 'TeacherProfile');
  await assertTimetableConsistency(schoolId, {
    section,
    subjectId: data.subjectId,
    teacherId: data.teacherId,
  });

  const normalizedRoom = normalizeRoom(data.room);
  const slotData = data.room !== undefined ? { ...data, room: normalizedRoom } : data;

  const slot = await prisma.$transaction(async (tx) => {
    await lockTimetableKeys(tx, {
      schoolId,
      dayOfWeek: data.dayOfWeek,
      sectionId: data.sectionId,
      teacherId: data.teacherId,
      room: normalizedRoom,
    });
    await assertNoTimetableConflict(tx, {
      schoolId,
      dayOfWeek: data.dayOfWeek,
      startTime: data.startTime,
      endTime: data.endTime,
      sectionId: data.sectionId,
      teacherId: data.teacherId,
      room: normalizedRoom,
    });
    return tx.timetableSlot.create({
      data: { schoolId, ...slotData },
    });
  });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'TIMETABLE_SLOT_CREATED',
      entityType: 'TimetableSlot',
      entityId: slot.id,
      metadata: {
        sectionId: slot.sectionId,
        subjectId: slot.subjectId,
        teacherId: slot.teacherId,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
      },
      ipAddress,
    });
  }

  return slot;
}

async function updateTimetableSlot(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('timetableSlot', id, schoolId, 'TimetableSlot');
  const nextStart = data.startTime || existing.startTime;
  const nextEnd = data.endTime || existing.endTime;
  const nextDay = data.dayOfWeek !== undefined ? data.dayOfWeek : existing.dayOfWeek;
  const nextSectionId = data.sectionId || existing.sectionId;
  const nextTeacherId = data.teacherId || existing.teacherId;

  if (nextEnd <= nextStart) {
    throw new AppError(400, 'endTime must be after startTime');
  }
  const nextSubjectId = data.subjectId || existing.subjectId;
  const section = await assertSectionInSchool(nextSectionId, schoolId);
  if (data.teacherId) await assertSchoolRecord('teacherProfile', data.teacherId, schoolId, 'TeacherProfile');
  if (data.sectionId || data.subjectId || data.teacherId) {
    await assertTimetableConsistency(schoolId, {
      section,
      subjectId: nextSubjectId,
      teacherId: nextTeacherId,
    });
  }

  const nextRoom = data.room !== undefined ? normalizeRoom(data.room) : normalizeRoom(existing.room);
  const updateData = data.room !== undefined ? { ...data, room: nextRoom } : data;

  const updated = await prisma.$transaction(async (tx) => {
    await lockTimetableKeys(tx, {
      schoolId,
      dayOfWeek: nextDay,
      sectionId: nextSectionId,
      teacherId: nextTeacherId,
      room: nextRoom,
    });
    await assertNoTimetableConflict(tx, {
      schoolId,
      dayOfWeek: nextDay,
      startTime: nextStart,
      endTime: nextEnd,
      sectionId: nextSectionId,
      teacherId: nextTeacherId,
      room: nextRoom,
      excludeId: id,
    });
    return tx.timetableSlot.update({ where: { id }, data: updateData });
  });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'TIMETABLE_SLOT_UPDATED',
      entityType: 'TimetableSlot',
      entityId: updated.id,
      metadata: {
        sectionId: updated.sectionId,
        subjectId: updated.subjectId,
        teacherId: updated.teacherId,
        dayOfWeek: updated.dayOfWeek,
        startTime: updated.startTime,
        endTime: updated.endTime,
      },
      ipAddress,
    });
  }

  return updated;
}

async function deleteTimetableSlot(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('timetableSlot', id, schoolId, 'TimetableSlot');
  await prisma.timetableSlot.delete({ where: { id } });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'TIMETABLE_SLOT_DELETED',
      entityType: 'TimetableSlot',
      entityId: id,
      metadata: {
        sectionId: existing.sectionId,
        teacherId: existing.teacherId,
        dayOfWeek: existing.dayOfWeek,
        startTime: existing.startTime,
        endTime: existing.endTime,
      },
      ipAddress,
    });
  }
}

async function listHolidays(schoolId, query) {
  const fromDate = query.from ? normalizeDateOnly(query.from) : null;
  const toDate = query.to ? normalizeDateOnly(query.to) : null;
  if (fromDate && toDate && toDate < fromDate) {
    throw new AppError(400, 'to date must be on or after from date');
  }

  return prisma.holiday.findMany({
    where: {
      schoolId,
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(fromDate || toDate
        ? {
            date: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    },
    orderBy: { date: 'asc' },
  });
}

async function createHoliday(schoolId, data, actor, ipAddress) {
  const academicYear = await assertSchoolRecord('academicYear', data.academicYearId, schoolId, 'AcademicYear');
  const dateOnly = assertDateWithinAcademicYear(data.date, academicYear, 'Holiday date');

  const duplicate = await prisma.holiday.findFirst({
    where: { schoolId, academicYearId: data.academicYearId, date: dateOnly },
    select: { id: true, title: true },
  });
  if (duplicate) {
    throw new AppError(409, `A holiday ("${duplicate.title}") already exists on ${dateOnly.toISOString().slice(0, 10)}`);
  }

  const holiday = await prisma.holiday.create({
    data: { schoolId, ...data, date: dateOnly },
  });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'HOLIDAY_CREATED',
      entityType: 'Holiday',
      entityId: holiday.id,
      metadata: {
        academicYearId: holiday.academicYearId,
        date: holiday.date.toISOString().slice(0, 10),
      },
      ipAddress,
    });
  }

  return holiday;
}

async function updateHoliday(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('holiday', id, schoolId, 'Holiday');
  const academicYear = await assertSchoolRecord('academicYear', existing.academicYearId, schoolId, 'AcademicYear');

  let nextDate = existing.date;
  if (data.date !== undefined) {
    nextDate = assertDateWithinAcademicYear(data.date, academicYear, 'Holiday date');
    const duplicate = await prisma.holiday.findFirst({
      where: {
        schoolId,
        academicYearId: existing.academicYearId,
        date: nextDate,
        id: { not: id },
      },
      select: { id: true, title: true },
    });
    if (duplicate) {
      throw new AppError(409, `A holiday ("${duplicate.title}") already exists on ${nextDate.toISOString().slice(0, 10)}`);
    }
  }

  const updated = await prisma.holiday.update({
    where: { id },
    data: {
      ...data,
      ...(data.date !== undefined ? { date: nextDate } : {}),
    },
  });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'HOLIDAY_UPDATED',
      entityType: 'Holiday',
      entityId: updated.id,
      metadata: {
        academicYearId: updated.academicYearId,
        date: updated.date.toISOString().slice(0, 10),
      },
      ipAddress,
    });
  }

  return updated;
}

async function deleteHoliday(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('holiday', id, schoolId, 'Holiday');
  await prisma.holiday.delete({ where: { id } });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'HOLIDAY_DELETED',
      entityType: 'Holiday',
      entityId: id,
      metadata: {
        academicYearId: existing.academicYearId,
        date: existing.date.toISOString().slice(0, 10),
      },
      ipAddress,
    });
  }
}

async function listCalendarEvents(schoolId, query, actor) {
  const fromDate = query.from ? normalizeDateOnly(query.from) : null;
  const toDate = query.to ? normalizeDateOnly(query.to) : null;
  if (fromDate && toDate && toDate < fromDate) {
    throw new AppError(400, 'to date must be on or after from date');
  }

  const andClauses = [];
  if (query.academicYearId) andClauses.push({ academicYearId: query.academicYearId });
  if (query.eventType) andClauses.push({ eventType: query.eventType });
  if (query.subjectId) andClauses.push({ subjectId: query.subjectId });
  if (fromDate) andClauses.push({ endDate: { gte: fromDate } });
  if (toDate) andClauses.push({ startDate: { lte: new Date(toDate.getTime() + 86399999) } });

  if (actor?.role === 'student') {
    const { sectionId } = await getStudentScope(actor.studentProfile, schoolId);
    if (query.sectionId && query.sectionId !== sectionId) {
      throw new AppError(403, 'Students can only view calendar events for their own section');
    }
    andClauses.push({
      OR: [{ sectionId: null }, ...(sectionId ? [{ sectionId }] : [])],
    });
    andClauses.push({
      OR: [{ targetRole: null }, { targetRole: 'student' }],
    });
  } else if (actor?.role === 'parent') {
    const { sectionIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.sectionId && !sectionIds.includes(query.sectionId)) {
      throw new AppError(403, 'Parents can only view calendar events for their linked children sections');
    }
    andClauses.push({
      OR: [{ sectionId: null }, ...(sectionIds.length > 0 ? [{ sectionId: { in: sectionIds } }] : [])],
    });
    andClauses.push({
      OR: [{ targetRole: null }, { targetRole: 'parent' }],
    });
  } else if (actor?.role === 'teacher') {
    const sectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (query.sectionId && !sectionIds.includes(query.sectionId)) {
      throw new AppError(403, 'Teachers can only view calendar events for their assigned sections');
    }
    andClauses.push({
      OR: [{ sectionId: null }, ...(sectionIds.length > 0 ? [{ sectionId: { in: sectionIds } }] : [])],
    });
    andClauses.push({
      OR: [{ targetRole: null }, { targetRole: 'teacher' }],
    });
  } else {
    if (query.sectionId) andClauses.push({ sectionId: query.sectionId });
    if (query.targetRole) andClauses.push({ targetRole: query.targetRole });
  }

  if (query.sectionId && actor?.role && actor.role !== 'super_admin') {
    andClauses.push({ sectionId: query.sectionId });
  }

  return prisma.calendarEvent.findMany({
    where: {
      schoolId,
      ...(andClauses.length > 0 ? { AND: andClauses } : {}),
    },
    include: {
      section: { select: { id: true, name: true, classRoom: { select: { id: true, name: true } } } },
      subject: { select: { id: true, name: true, code: true } },
      createdBy: { select: { id: true, fullName: true } },
    },
    orderBy: { startDate: 'asc' },
  });
}

async function getUnifiedCalendar(schoolId, query, actor) {
  const [holidays, events] = await Promise.all([
    query.eventType ? Promise.resolve([]) : listHolidays(schoolId, query),
    listCalendarEvents(schoolId, query, actor),
  ]);

  const items = [
    ...holidays.map((h) => ({
      kind: 'holiday',
      id: h.id,
      academicYearId: h.academicYearId,
      title: h.title,
      eventType: 'holiday',
      startDate: h.date,
      endDate: h.date,
      description: h.description,
    })),
    ...events.map((e) => ({
      kind: 'calendar_event',
      id: e.id,
      academicYearId: e.academicYearId,
      sectionId: e.sectionId,
      subjectId: e.subjectId,
      targetRole: e.targetRole,
      createdById: e.createdById,
      title: e.title,
      eventType: e.eventType,
      startDate: e.startDate,
      endDate: e.endDate,
      description: e.description,
    })),
  ].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

  return { holidays, events, items };
}

async function validateCalendarEventScope(schoolId, academicYearId, { sectionId, subjectId }) {
  let section = null;
  if (sectionId) {
    section = await assertSectionInSchool(sectionId, schoolId);
    if (section.classRoom.academicYearId !== academicYearId) {
      throw new AppError(400, 'sectionId does not belong to the selected academic year');
    }
  }
  if (subjectId) {
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { boardId: true } });
    const subject = await prisma.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, schoolId: true, gradeLevelId: true, isArchived: true, gradeLevel: { select: { boardId: true } } },
    });
    if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
      throw new AppError(404, 'Subject not found for this school');
    }
    if (subject.gradeLevel?.boardId && school?.boardId && subject.gradeLevel.boardId !== school.boardId) {
      throw new AppError(400, 'Subject board does not match the school board');
    }
    if (section && subject.gradeLevelId !== section.classRoom.gradeLevelId) {
      throw new AppError(400, 'Subject grade level does not match the selected section grade level');
    }
  }
}

async function createCalendarEvent(schoolId, data, actor, ipAddress) {
  if (data.endDate < data.startDate) {
    throw new AppError(400, 'endDate must be on or after startDate');
  }
  const academicYear = await assertSchoolRecord('academicYear', data.academicYearId, schoolId, 'AcademicYear');
  assertDateWithinAcademicYear(data.startDate, academicYear, 'Event startDate');
  assertDateWithinAcademicYear(data.endDate, academicYear, 'Event endDate');
  await validateCalendarEventScope(schoolId, data.academicYearId, {
    sectionId: data.sectionId,
    subjectId: data.subjectId,
  });

  const event = await prisma.calendarEvent.create({
    data: {
      schoolId,
      ...data,
      createdById: actor?.id || null,
    },
  });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'CALENDAR_EVENT_CREATED',
      entityType: 'CalendarEvent',
      entityId: event.id,
      metadata: {
        academicYearId: event.academicYearId,
        eventType: event.eventType,
        startDate: event.startDate.toISOString(),
        endDate: event.endDate.toISOString(),
      },
      ipAddress,
    });
  }

  if (event.eventType === 'exam') {
    await notifyExamCalendarEvent(schoolId, event, actor?.id || null);
  }

  return event;
}

async function updateCalendarEvent(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('calendarEvent', id, schoolId, 'CalendarEvent');
  const academicYear = await assertSchoolRecord('academicYear', existing.academicYearId, schoolId, 'AcademicYear');
  const nextStart = data.startDate || existing.startDate;
  const nextEnd = data.endDate || existing.endDate;
  if (nextEnd < nextStart) {
    throw new AppError(400, 'endDate must be on or after startDate');
  }
  if (data.startDate !== undefined) {
    assertDateWithinAcademicYear(nextStart, academicYear, 'Event startDate');
  }
  if (data.endDate !== undefined) {
    assertDateWithinAcademicYear(nextEnd, academicYear, 'Event endDate');
  }
  if (data.sectionId !== undefined || data.subjectId !== undefined) {
    await validateCalendarEventScope(schoolId, existing.academicYearId, {
      sectionId: data.sectionId !== undefined ? data.sectionId : existing.sectionId,
      subjectId: data.subjectId !== undefined ? data.subjectId : existing.subjectId,
    });
  }
  const updated = await prisma.calendarEvent.update({ where: { id }, data });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'CALENDAR_EVENT_UPDATED',
      entityType: 'CalendarEvent',
      entityId: updated.id,
      metadata: {
        academicYearId: updated.academicYearId,
        eventType: updated.eventType,
        startDate: updated.startDate.toISOString(),
        endDate: updated.endDate.toISOString(),
      },
      ipAddress,
    });
  }

  return updated;
}

async function deleteCalendarEvent(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('calendarEvent', id, schoolId, 'CalendarEvent');
  await prisma.calendarEvent.delete({ where: { id } });

  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      action: 'CALENDAR_EVENT_DELETED',
      entityType: 'CalendarEvent',
      entityId: id,
      metadata: {
        academicYearId: existing.academicYearId,
        eventType: existing.eventType,
      },
      ipAddress,
    });
  }
}

module.exports = {
  slotsOverlap,
  listTimetable,
  createTimetableSlot,
  updateTimetableSlot,
  deleteTimetableSlot,
  listHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday,
  getUnifiedCalendar,
  listCalendarEvents,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
};
