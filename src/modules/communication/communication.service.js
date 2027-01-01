const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  assertSchoolRecord,
  assertSectionInSchool,
  assertTeacherAssignedToSectionSubject,
  getTeacherAssignedScopes,
  getParentLinkedScopes,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');
const { dispatchNotification } = require('../notifications/notifications.service');
const { isStaffRole } = require('../../constants/roles');
const { notifyAnnouncementPublished, notifyLiveClassScheduled } = require('../notifications/triggers');
const { getLiveClassProviderStatus, createJitsiMeeting } = require('./liveClassProvider');

async function listAnnouncements(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const isStaff = isStaffRole(actor.role);

  let parentSectionClause = null;
  if (actor.role === 'parent') {
    const { sectionIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.sectionId) {
      if (!sectionIds.includes(query.sectionId)) {
        throw new AppError(403, 'Access denied: section is not associated with your linked children');
      }
      parentSectionClause = { OR: [{ sectionId: query.sectionId }, { sectionId: null }] };
    } else if (sectionIds.length > 0) {
      parentSectionClause = { OR: [{ sectionId: { in: sectionIds } }, { sectionId: null }] };
    } else {
      parentSectionClause = { sectionId: null };
    }
  }

  const where = {
    schoolId,
    ...(isStaff
      ? {
          ...(query.targetRole ? { targetRole: query.targetRole } : {}),
          ...(query.sectionId ? { sectionId: query.sectionId } : {}),
        }
      : actor.role === 'parent'
        ? {
            AND: [
              { OR: [{ targetRole: 'parent' }, { targetRole: null }] },
              parentSectionClause,
            ],
          }
        : {
            AND: [
              { OR: [{ targetRole: actor.role }, { targetRole: null }] },
              ...(actor.studentProfile?.sectionId
                ? [{ OR: [{ sectionId: actor.studentProfile.sectionId }, { sectionId: null }] }]
                : [{ sectionId: null }]),
            ],
          }),
  };

  const [items, total] = await Promise.all([
    prisma.announcement.findMany({
      where,
      skip,
      take: limit,
      orderBy: { publishedAt: 'desc' },
      include: {
        author: { select: { id: true, fullName: true, role: true } },
        section: { include: { classRoom: { select: { id: true, name: true } } } },
      },
    }),
    prisma.announcement.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createAnnouncement(schoolId, data, actor, ipAddress) {
  if (data.sectionId) {
    await assertSectionInSchool(data.sectionId, schoolId);
  }

  const announcement = await prisma.announcement.create({
    data: {
      schoolId,
      authorId: actor.id,
      targetRole: data.targetRole ?? null,
      sectionId: data.sectionId ?? null,
      title: data.title,
      body: data.body,
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ANNOUNCEMENT_CREATED',
    entityType: 'Announcement',
    entityId: announcement.id,
    ipAddress,
  });

  await notifyAnnouncementPublished(schoolId, announcement, actor.id);
  return announcement;
}

async function deleteAnnouncement(id, schoolId, actor) {
  const existing = await assertSchoolRecord('announcement', id, schoolId, 'Announcement');
  if (actor.role === 'teacher' && existing.authorId !== actor.id) {
    throw new AppError(403, 'Teachers can only delete their own announcements');
  }
  await prisma.announcement.delete({ where: { id } });
}

async function listMessages(schoolId, userId, box, query) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    schoolId,
    ...(box === 'sent' ? { senderId: userId } : { recipientId: userId }),
  };

  const [items, total] = await Promise.all([
    prisma.message.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        sender: { select: { id: true, fullName: true, role: true } },
        recipient: { select: { id: true, fullName: true, role: true } },
      },
    }),
    prisma.message.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function sendDirectMessage(schoolId, data, actor) {
  const recipient = await prisma.user.findFirst({
    where: { id: data.recipientId, schoolId, isActive: true },
    select: { id: true },
  });
  if (!recipient) {
    throw new AppError(404, 'Recipient not found in this school');
  }

  const { msg, notif } = await prisma.$transaction(async (tx) => {
    const createdMsg = await tx.message.create({
      data: {
        schoolId,
        senderId: actor.id,
        recipientId: data.recipientId,
        subject: data.subject,
        body: data.body,
      },
    });

    const createdNotif = await tx.notification.create({
      data: {
        userId: data.recipientId,
        schoolId,
        title: `New message from ${actor.fullName}`,
        body: data.subject,
        type: 'message',
        metadata: { messageId: createdMsg.id, senderId: actor.id },
      },
    });

    return { msg: createdMsg, notif: createdNotif };
  });

  await dispatchNotification(notif);
  return msg;
}

async function markMessageRead(id, schoolId, userId) {
  const msg = await prisma.message.findFirst({
    where: { id, schoolId, recipientId: userId },
  });
  if (!msg) throw new AppError(404, 'Message not found');
  return prisma.message.update({ where: { id }, data: { isRead: true } });
}

async function listLiveClasses(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  let sectionFilter = query.sectionId;
  let teacherScopeFilter = null;

  if (actor.role === 'student') {
    if (!actor.studentProfile?.sectionId) {
      return paginatedResponse([], 0, { page, limit });
    }
    sectionFilter = actor.studentProfile.sectionId;
  } else if (actor.role === 'teacher') {
    const { pairs } = await getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId);
    const orClauses = [];
    if (actor.teacherProfile?.id) {
      orClauses.push({ teacherId: actor.teacherProfile.id });
    }
    for (const p of pairs) {
      orClauses.push({ sectionId: p.sectionId, subjectId: p.subjectId });
    }
    if (orClauses.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    }
    teacherScopeFilter = { OR: orClauses };
  } else if (actor.role === 'parent') {
    const { sectionIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      const child = await prisma.studentProfile.findFirst({
        where: { id: query.studentId, schoolId },
        select: { sectionId: true },
      });
      if (!child?.sectionId) {
        return paginatedResponse([], 0, { page, limit });
      }
      if (query.sectionId && query.sectionId !== child.sectionId) {
        throw new AppError(403, 'Access denied: section does not match the specified linked child');
      }
      sectionFilter = child.sectionId;
    } else if (query.sectionId) {
      if (!sectionIds.includes(query.sectionId)) {
        throw new AppError(403, 'Access denied: section is not associated with your linked children');
      }
      sectionFilter = query.sectionId;
    } else if (sectionIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    } else {
      sectionFilter = { in: sectionIds };
    }
  }

  const fromDate = query.from ? new Date(query.from) : null;
  const toDate = query.to ? new Date(query.to) : null;
  if (fromDate && Number.isNaN(fromDate.getTime())) throw new AppError(400, 'Invalid "from" date filter');
  if (toDate && Number.isNaN(toDate.getTime())) throw new AppError(400, 'Invalid "to" date filter');

  const andClauses = [{ schoolId }];
  if (sectionFilter) andClauses.push({ sectionId: sectionFilter });
  if (query.subjectId) andClauses.push({ subjectId: query.subjectId });
  if (query.status) andClauses.push({ status: query.status });
  if (fromDate) andClauses.push({ scheduledEnd: { gte: fromDate } });
  if (toDate) andClauses.push({ scheduledStart: { lte: toDate } });
  if (teacherScopeFilter) andClauses.push(teacherScopeFilter);

  const where = { AND: andClauses };

  const [items, total] = await Promise.all([
    prisma.liveClass.findMany({
      where,
      skip,
      take: limit,
      orderBy: { scheduledStart: 'asc' },
      include: {
        section: { include: { classRoom: { select: { id: true, name: true } } } },
        subject: { select: { id: true, name: true, code: true } },
        teacher: { include: { user: { select: { id: true, fullName: true } } } },
      },
    }),
    prisma.liveClass.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function createLiveClass(schoolId, data, actor) {
  if (data.scheduledEnd <= data.scheduledStart) {
    throw new AppError(400, 'scheduledEnd must be after scheduledStart');
  }
  await assertSectionInSchool(data.sectionId, schoolId);

  let teacherId;
  if (actor.role === 'teacher') {
    if (!actor.teacherProfile?.id) {
      throw new AppError(403, 'Teacher profile not found');
    }
    if (data.teacherId && data.teacherId !== actor.teacherProfile.id) {
      throw new AppError(403, 'Faculty cannot schedule live classes on behalf of another teacher');
    }
    teacherId = actor.teacherProfile.id;
  } else {
    teacherId = data.teacherId || actor.teacherProfile?.id;
    if (!teacherId) throw new AppError(400, 'teacherId is required');
    await assertSchoolRecord('teacherProfile', teacherId, schoolId, 'TeacherProfile');
  }

  const subject = await prisma.subject.findUnique({ where: { id: data.subjectId } });
  if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Subject not found for this school');
  }

  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: data.sectionId, subjectId: data.subjectId },
    'You are not assigned to schedule live classes for this section and subject'
  );

  let meetingUrl = data.meetingUrl || null;
  let provider = data.provider ?? null;
  let externalMeetingId = data.externalMeetingId ?? null;

  if (data.autoGenerateMeeting) {
    const generated = createJitsiMeeting({
      title: data.title,
      schoolId,
      sectionId: data.sectionId,
    });
    meetingUrl = generated.meetingUrl;
    provider = generated.provider;
    externalMeetingId = generated.externalMeetingId;
  } else if (!meetingUrl) {
    throw new AppError(400, 'Provide a meetingUrl or enable autoGenerateMeeting with Jitsi Meet configured');
  }

  const liveClass = await prisma.liveClass.create({
    data: {
      schoolId,
      sectionId: data.sectionId,
      subjectId: data.subjectId,
      teacherId,
      title: data.title,
      description: data.description ?? null,
      meetingUrl,
      provider,
      externalMeetingId,
      recordingUrl: data.recordingUrl ?? null,
      status: data.status || 'scheduled',
      cancelledReason: data.cancelledReason ?? null,
      scheduledStart: data.scheduledStart,
      scheduledEnd: data.scheduledEnd,
    },
  });

  await notifyLiveClassScheduled(schoolId, liveClass, actor.id);
  return liveClass;
}

async function updateLiveClass(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('liveClass', id, schoolId, 'LiveClass');
  if (actor) {
    await assertTeacherCanManageLiveClass(
      actor,
      schoolId,
      existing,
      'You are not authorized to update this live class'
    );
  }
  const nextStart = data.scheduledStart || existing.scheduledStart;
  const nextEnd = data.scheduledEnd || existing.scheduledEnd;
  if (nextEnd <= nextStart) {
    throw new AppError(400, 'scheduledEnd must be after scheduledStart');
  }
  if (data.sectionId && data.sectionId !== existing.sectionId) {
    await assertSectionInSchool(data.sectionId, schoolId);
  }
  if (data.subjectId && data.subjectId !== existing.subjectId) {
    const subject = await prisma.subject.findUnique({ where: { id: data.subjectId } });
    if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
      throw new AppError(404, 'Subject not found for this school');
    }
  }
  if (actor && (data.sectionId || data.subjectId)) {
    await assertTeacherCanManageLiveClass(actor, schoolId, {
      teacherId: existing.teacherId,
      sectionId: data.sectionId || existing.sectionId,
      subjectId: data.subjectId || existing.subjectId,
    });
  }
  const updated = await prisma.liveClass.update({ where: { id }, data });
  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      actorRole: actor.role,
      action: 'LIVE_CLASS_UPDATED',
      entityType: 'LiveClass',
      entityId: id,
      ipAddress,
    });
  }
  return updated;
}

async function deleteLiveClass(id, schoolId, actor, ipAddress) {
  const existing = await assertSchoolRecord('liveClass', id, schoolId, 'LiveClass');
  if (actor) {
    await assertTeacherCanManageLiveClass(
      actor,
      schoolId,
      existing,
      'You are not authorized to delete this live class'
    );
  }
  await prisma.liveClass.delete({ where: { id } });
  if (actor) {
    await logAudit({
      schoolId,
      userId: actor.id,
      actorRole: actor.role,
      action: 'LIVE_CLASS_DELETED',
      entityType: 'LiveClass',
      entityId: id,
      ipAddress,
    });
  }
}

async function assertTeacherCanManageLiveClass(actor, schoolId, liveClass, message = 'You are not authorized to manage attendance for this live class') {
  if (actor.role !== 'teacher') return;
  if (actor.teacherProfile?.id && liveClass.teacherId === actor.teacherProfile.id) {
    return;
  }
  await assertTeacherAssignedToSectionSubject(
    actor,
    schoolId,
    { sectionId: liveClass.sectionId, subjectId: liveClass.subjectId },
    message
  );
}

async function listLiveClassAttendance(liveClassId, schoolId, query, actor) {
  const liveClass = await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  let studentIdFilter = query.studentId;

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id || actor.studentProfile.sectionId !== liveClass.sectionId) {
      throw new AppError(403, 'Access denied: you are not enrolled in this live class section');
    }
    if (query.studentId && query.studentId !== actor.studentProfile.id) {
      throw new AppError(403, 'Students can only view their own live class attendance');
    }
    studentIdFilter = actor.studentProfile.id;
  } else if (actor.role === 'parent') {
    const { studentIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      studentIdFilter = query.studentId;
    } else if (studentIds.length === 0) {
      return [];
    } else {
      studentIdFilter = { in: studentIds };
    }
  } else if (actor.role === 'teacher') {
    await assertTeacherCanManageLiveClass(actor, schoolId, liveClass);
  }

  return prisma.liveClassAttendance.findMany({
    where: {
      schoolId,
      liveClassId,
      ...(studentIdFilter ? { studentId: studentIdFilter } : {}),
      ...(query.status ? { status: query.status } : {}),
    },
    include: {
      student: {
        select: {
          id: true,
          admissionNo: true,
          sectionId: true,
          user: { select: { id: true, fullName: true } },
        },
      },
      markedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
}

async function markLiveClassAttendance(liveClassId, schoolId, data, actor, ipAddress) {
  const liveClass = await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass);

  const seenStudentIds = new Set();
  for (const r of data.records) {
    if (seenStudentIds.has(r.studentId)) {
      throw new AppError(400, `Duplicate studentId ${r.studentId} in attendance records`);
    }
    seenStudentIds.add(r.studentId);
    if (r.joinedAt && r.leftAt && r.leftAt < r.joinedAt) {
      throw new AppError(400, `leftAt must be on or after joinedAt for student ${r.studentId}`);
    }
  }

  const studentIds = [...seenStudentIds];
  const validStudents = await prisma.studentProfile.findMany({
    where: { id: { in: studentIds }, schoolId, sectionId: liveClass.sectionId },
    select: { id: true },
  });
  const validIds = new Set(validStudents.map((s) => s.id));
  for (const id of studentIds) {
    if (!validIds.has(id)) {
      throw new AppError(400, `Student ${id} does not belong to this live class section`);
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const existingRows = await tx.liveClassAttendance.findMany({
      where: { liveClassId, studentId: { in: studentIds } },
      select: { id: true, studentId: true },
    });
    const existingSet = new Set(existingRows.map((row) => row.studentId));
    let createdCount = 0;
    let updatedCount = 0;
    const saved = [];

    for (const r of data.records) {
      let durationMinutes = r.durationMinutes ?? null;
      if (durationMinutes === null && r.joinedAt && r.leftAt) {
        durationMinutes = Math.max(0, Math.round((r.leftAt.getTime() - r.joinedAt.getTime()) / 60000));
      }
      const row = await tx.liveClassAttendance.upsert({
        where: {
          liveClassId_studentId: { liveClassId, studentId: r.studentId },
        },
        update: {
          status: r.status,
          joinedAt: r.joinedAt ?? null,
          leftAt: r.leftAt ?? null,
          durationMinutes,
          markedById: actor.id,
          remarks: r.remarks ?? null,
        },
        create: {
          schoolId,
          liveClassId,
          studentId: r.studentId,
          status: r.status,
          joinedAt: r.joinedAt ?? null,
          leftAt: r.leftAt ?? null,
          durationMinutes,
          markedById: actor.id,
          remarks: r.remarks ?? null,
        },
      });
      if (existingSet.has(r.studentId)) updatedCount++;
      else createdCount++;
      saved.push(row);
    }

    return { createdCount, updatedCount, items: saved };
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'LIVE_CLASS_ATTENDANCE_RECORDED',
    entityType: 'LiveClass',
    entityId: liveClassId,
    metadata: {
      createdCount: result.createdCount,
      updatedCount: result.updatedCount,
      total: data.records.length,
    },
    ipAddress,
  });

  return result;
}

async function hasActiveRecordingConsent(schoolId, studentProfileId) {
  const consent = await prisma.consentRecord.findFirst({
    where: {
      schoolId,
      purpose: 'live_class_recording',
      granted: true,
      revokedAt: null,
      guardianLink: {
        studentId: studentProfileId,
        status: 'approved',
      },
    },
    select: { id: true },
  });
  return Boolean(consent);
}

async function startLiveClass(id, schoolId, actor, ipAddress) {
  const liveClass = await assertSchoolRecord('liveClass', id, schoolId, 'LiveClass');
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to start this live class');
  if (liveClass.status === 'cancelled' || liveClass.status === 'completed') {
    throw new AppError(400, `Cannot start a live class with status "${liveClass.status}"`);
  }
  const updated = await prisma.liveClass.update({
    where: { id },
    data: { status: 'live', startedAt: liveClass.startedAt || new Date() },
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'LIVE_CLASS_STARTED',
    entityType: 'LiveClass',
    entityId: id,
    ipAddress,
  });
  return updated;
}

async function endLiveClass(id, schoolId, actor, ipAddress) {
  const liveClass = await assertSchoolRecord('liveClass', id, schoolId, 'LiveClass');
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to end this live class');
  if (liveClass.status === 'cancelled') {
    throw new AppError(400, 'Cannot end a cancelled live class');
  }
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    await tx.liveClassRecording.updateMany({
      where: { liveClassId: id, status: 'recording' },
      data: { status: 'available', stoppedAt: now, stoppedReason: 'Live class ended' },
    });
    return tx.liveClass.update({
      where: { id },
      data: { status: 'completed', endedAt: now },
    });
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'LIVE_CLASS_ENDED',
    entityType: 'LiveClass',
    entityId: id,
    ipAddress,
  });
  return updated;
}

async function setLiveClassLock(id, schoolId, isLocked, actor, ipAddress) {
  const liveClass = await assertSchoolRecord('liveClass', id, schoolId, 'LiveClass');
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to lock/unlock this live class');
  const updated = await prisma.liveClass.update({ where: { id }, data: { isLocked } });
  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: isLocked ? 'LIVE_CLASS_LOCKED' : 'LIVE_CLASS_UNLOCKED',
    entityType: 'LiveClass',
    entityId: id,
    ipAddress,
  });
  return updated;
}

async function joinLiveClassParticipant(liveClassId, schoolId, actor) {
  const liveClass = await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  if (liveClass.status === 'cancelled' || liveClass.status === 'completed') {
    throw new AppError(400, `Cannot join a live class with status "${liveClass.status}"`);
  }
  let consentSnapshot = false;
  if (actor.role === 'student') {
    if (!actor.studentProfile?.id || actor.studentProfile.sectionId !== liveClass.sectionId) {
      throw new AppError(403, 'You are not enrolled in this live class section');
    }
    if (liveClass.isLocked) {
      throw new AppError(403, 'This live class is locked by the instructor');
    }
    consentSnapshot = await hasActiveRecordingConsent(schoolId, actor.studentProfile.id);
  } else if (actor.role === 'teacher') {
    await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to join this live class');
  } else if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Parents cannot join live classes directly as participants');
  }

  const existing = await prisma.liveClassParticipant.findUnique({
    where: { liveClassId_userId: { liveClassId, userId: actor.id } },
  });
  if (existing?.removedAt) {
    throw new AppError(403, 'You have been removed from this live class');
  }

  return prisma.liveClassParticipant.upsert({
    where: { liveClassId_userId: { liveClassId, userId: actor.id } },
    update: {
      leftAt: null,
      recordingConsentSnapshot: consentSnapshot,
    },
    create: {
      liveClassId,
      userId: actor.id,
      role: actor.role,
      recordingConsentSnapshot: consentSnapshot,
    },
  });
}

async function leaveLiveClassParticipant(liveClassId, schoolId, actor) {
  await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  const existing = await prisma.liveClassParticipant.findUnique({
    where: { liveClassId_userId: { liveClassId, userId: actor.id } },
  });
  if (!existing) throw new AppError(404, 'Participant record not found');
  return prisma.liveClassParticipant.update({
    where: { id: existing.id },
    data: { leftAt: new Date() },
  });
}

async function listLiveClassParticipants(liveClassId, schoolId, actor) {
  const liveClass = await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  if (actor.role === 'student') {
    if (actor.studentProfile?.sectionId !== liveClass.sectionId) {
      throw new AppError(403, 'Access denied to this live class');
    }
    return prisma.liveClassParticipant.findMany({
      where: { liveClassId, userId: actor.id },
      include: { user: { select: { id: true, fullName: true, role: true } } },
    });
  }
  if (actor.role === 'parent') {
    throw new AppError(403, 'Parents cannot list live class participants');
  }
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to view participants for this live class');
  return prisma.liveClassParticipant.findMany({
    where: { liveClassId },
    orderBy: { joinedAt: 'asc' },
    include: { user: { select: { id: true, fullName: true, role: true } } },
  });
}

async function updateLiveClassParticipant(liveClassId, userId, schoolId, data, actor) {
  const liveClass = await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to manage participants in this live class');
  const existing = await prisma.liveClassParticipant.findUnique({
    where: { liveClassId_userId: { liveClassId, userId } },
  });
  if (!existing) throw new AppError(404, 'Participant not found');
  return prisma.liveClassParticipant.update({
    where: { id: existing.id },
    data: {
      ...(data.isMuted !== undefined ? { isMuted: data.isMuted } : {}),
      ...(data.remove ? { removedAt: new Date(), leftAt: existing.leftAt || new Date() } : {}),
    },
  });
}

async function startLiveClassRecording(liveClassId, schoolId, data, actor, ipAddress) {
  const liveClass = await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to record this live class');
  if (data.storedFileId) {
    await assertSchoolRecord('storedFile', data.storedFileId, schoolId, 'StoredFile');
  }

  // Verify live_class_recording consent for all participating/enrolled students
  const sectionStudents = await prisma.studentProfile.findMany({
    where: { schoolId, sectionId: liveClass.sectionId },
    select: { id: true },
  });
  const now = new Date();
  let missingConsentCount = 0;
  for (const stu of sectionStudents) {
    const ok = await hasActiveRecordingConsent(schoolId, stu.id);
    if (!ok) missingConsentCount++;
  }

  if (sectionStudents.length > 0 && missingConsentCount > 0) {
    const blocked = await prisma.liveClassRecording.create({
      data: {
        schoolId,
        liveClassId,
        status: 'stopped_consent_missing',
        stoppedReason: `Recording blocked: ${missingConsentCount} enrolled student(s) lack active live_class_recording consent`,
        stoppedAt: now,
        retentionPeriod: data.retentionPeriod || '365d',
      },
    });
    await prisma.liveClass.update({
      where: { id: liveClassId },
      data: { recordingConsentCheckedAt: now, recordingEnabled: false },
    });
    await logAudit({
      schoolId,
      userId: actor.id,
      actorRole: actor.role,
      action: 'LIVE_CLASS_RECORDING_BLOCKED',
      entityType: 'LiveClassRecording',
      entityId: blocked.id,
      metadata: { liveClassId, missingConsentCount },
      ipAddress,
    });
    throw new AppError(403, `Recording blocked: ${missingConsentCount} student(s) lack active parental recording consent`);
  }

  const recording = await prisma.$transaction(async (tx) => {
    await tx.liveClass.update({
      where: { id: liveClassId },
      data: { recordingEnabled: true, recordingConsentCheckedAt: now },
    });
    return tx.liveClassRecording.create({
      data: {
        schoolId,
        liveClassId,
        storageKey: data.storageKey ?? null,
        storedFileId: data.storedFileId ?? null,
        status: 'recording',
        retentionPeriod: data.retentionPeriod || '365d',
      },
    });
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'LIVE_CLASS_RECORDING_STARTED',
    entityType: 'LiveClassRecording',
    entityId: recording.id,
    metadata: { liveClassId },
    ipAddress,
  });

  return recording;
}

async function stopLiveClassRecording(liveClassId, recordingId, schoolId, data, actor, ipAddress) {
  const liveClass = await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to stop recording for this live class');
  const existing = await prisma.liveClassRecording.findFirst({
    where: { id: recordingId, liveClassId, schoolId },
  });
  if (!existing) throw new AppError(404, 'Recording not found');
  if (existing.status !== 'recording') {
    throw new AppError(400, `Cannot stop a recording with status "${existing.status}"`);
  }
  if (data.storedFileId) {
    await assertSchoolRecord('storedFile', data.storedFileId, schoolId, 'StoredFile');
  }
  const updated = await prisma.liveClassRecording.update({
    where: { id: recordingId },
    data: {
      status: 'available',
      storageKey: data.storageKey ?? existing.storageKey,
      storedFileId: data.storedFileId ?? existing.storedFileId,
      stoppedReason: data.stoppedReason ?? 'Stopped by instructor',
      stoppedAt: new Date(),
    },
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'LIVE_CLASS_RECORDING_STOPPED',
    entityType: 'LiveClassRecording',
    entityId: recordingId,
    metadata: { liveClassId },
    ipAddress,
  });
  return updated;
}

async function listLiveClassRecordings(liveClassId, schoolId, actor) {
  const liveClass = await assertSchoolRecord('liveClass', liveClassId, schoolId, 'LiveClass');
  if (actor.role === 'student') {
    if (actor.studentProfile?.sectionId !== liveClass.sectionId) {
      throw new AppError(403, 'Access denied to this live class recordings');
    }
    return prisma.liveClassRecording.findMany({
      where: { schoolId, liveClassId, status: 'available' },
      orderBy: { createdAt: 'desc' },
    });
  }
  if (actor.role === 'parent') {
    const { sectionIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (!sectionIds.includes(liveClass.sectionId)) {
      throw new AppError(403, 'Access denied to this live class recordings');
    }
    return prisma.liveClassRecording.findMany({
      where: { schoolId, liveClassId, status: 'available' },
      orderBy: { createdAt: 'desc' },
    });
  }
  await assertTeacherCanManageLiveClass(actor, schoolId, liveClass, 'You are not authorized to view recordings for this live class');
  return prisma.liveClassRecording.findMany({
    where: { schoolId, liveClassId },
    orderBy: { createdAt: 'desc' },
  });
}

module.exports = {
  listAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  listMessages,
  sendDirectMessage,
  markMessageRead,
  listLiveClasses,
  getLiveClassProviderStatus,
  createLiveClass,
  updateLiveClass,
  deleteLiveClass,
  listLiveClassAttendance,
  markLiveClassAttendance,
  startLiveClass,
  endLiveClass,
  setLiveClassLock,
  joinLiveClassParticipant,
  leaveLiveClassParticipant,
  listLiveClassParticipants,
  updateLiveClassParticipant,
  startLiveClassRecording,
  stopLiveClassRecording,
  listLiveClassRecordings,
};
