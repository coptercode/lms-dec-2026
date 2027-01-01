const prisma = require('../../config/prisma');
const { createAndDispatchNotifications } = require('./notifications.service');

async function getStudentAndParentUserIds(schoolId, studentProfileIds) {
  if (!studentProfileIds || studentProfileIds.length === 0) return [];

  const [students, links] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { schoolId, id: { in: studentProfileIds } },
      select: { userId: true },
    }),
    prisma.parentStudent.findMany({
      where: {
        studentId: { in: studentProfileIds },
        student: { schoolId },
      },
      select: { parentId: true },
    }),
  ]);

  return [...new Set([...students.map((s) => s.userId), ...links.map((l) => l.parentId)])];
}

async function getSectionRecipientUserIds(schoolId, sectionId, { includeStudents = true, includeParents = true, includeAssignedTeachers = false, subjectId = null } = {}) {
  const userIds = [];

  if (includeStudents || includeParents) {
    const students = await prisma.studentProfile.findMany({
      where: { schoolId, sectionId },
      select: { id: true, userId: true },
    });
    if (includeStudents) {
      for (const s of students) userIds.push(s.userId);
    }
    if (includeParents && students.length > 0) {
      const links = await prisma.parentStudent.findMany({
        where: {
          studentId: { in: students.map((s) => s.id) },
          student: { schoolId },
        },
        select: { parentId: true },
      });
      for (const l of links) userIds.push(l.parentId);
    }
  }

  if (includeAssignedTeachers) {
    const assignments = await prisma.teacherSubjectAssignment.findMany({
      where: {
        sectionId,
        ...(subjectId ? { subjectId } : {}),
        teacher: { schoolId },
      },
      select: { teacher: { select: { userId: true } } },
    });
    for (const a of assignments) userIds.push(a.teacher.userId);
  }

  return [...new Set(userIds)];
}

async function getGradeRecipientUserIds(schoolId, gradeLevelId, { includeAssignedTeachers = false, subjectId = null } = {}) {
  const students = await prisma.studentProfile.findMany({
    where: {
      schoolId,
      section: { classRoom: { gradeLevelId } },
    },
    select: { id: true, userId: true },
  });

  const userIds = students.map((s) => s.userId);
  if (students.length > 0) {
    const links = await prisma.parentStudent.findMany({
      where: {
        studentId: { in: students.map((s) => s.id) },
        student: { schoolId },
      },
      select: { parentId: true },
    });
    for (const l of links) userIds.push(l.parentId);
  }

  if (includeAssignedTeachers) {
    const assignments = await prisma.teacherSubjectAssignment.findMany({
      where: {
        ...(subjectId ? { subjectId } : {}),
        section: { classRoom: { schoolId, gradeLevelId } },
        teacher: { schoolId },
      },
      select: { teacher: { select: { userId: true } } },
    });
    for (const a of assignments) userIds.push(a.teacher.userId);
  }

  return [...new Set(userIds)];
}

async function notifyExamCalendarEvent(schoolId, event, actorId) {
  try {
    if (!event || event.eventType !== 'exam') return [];
    const users = await prisma.user.findMany({
      where: {
        schoolId,
        isActive: true,
        role: { in: ['student', 'parent', 'teacher'] },
      },
      select: { id: true },
    });
    const dateLabel = event.startDate.toISOString().slice(0, 10);
    return await createAndDispatchNotifications({
      schoolId,
      userIds: users.map((u) => u.id),
      excludeUserId: actorId,
      title: `Exam scheduled: ${event.title}`,
      body: `Scheduled starting ${dateLabel}.`,
      type: 'exam_schedule',
      metadata: { calendarEventId: event.id, startDate: event.startDate.toISOString() },
      dedupeKey: `exam_event:${event.id}`,
    });
  } catch (err) {
    console.error('notifyExamCalendarEvent error:', err.message);
    return [];
  }
}

async function notifyAssessmentPublished(schoolId, assessment, actorId) {
  try {
    let userIds = [];
    if (assessment.sectionId) {
      userIds = await getSectionRecipientUserIds(schoolId, assessment.sectionId, {
        includeStudents: true,
        includeParents: true,
        includeAssignedTeachers: true,
        subjectId: assessment.subjectId,
      });
    } else {
      const subject = await prisma.subject.findUnique({
        where: { id: assessment.subjectId },
        select: { gradeLevelId: true },
      });
      if (subject?.gradeLevelId) {
        userIds = await getGradeRecipientUserIds(schoolId, subject.gradeLevelId, {
          includeAssignedTeachers: true,
          subjectId: assessment.subjectId,
        });
      }
    }

    const scheduleText = assessment.scheduledAt
      ? ` Scheduled for ${assessment.scheduledAt.toISOString().slice(0, 10)}.`
      : '';
    return await createAndDispatchNotifications({
      schoolId,
      userIds,
      excludeUserId: actorId,
      title: assessment.scheduledAt
        ? `Exam scheduled: ${assessment.title}`
        : `New assessment published: ${assessment.title}`,
      body: `${assessment.title} (${assessment.totalMarks} marks, ${assessment.durationMinutes} min).${scheduleText}`,
      type: 'exam_schedule',
      metadata: { assessmentId: assessment.id, sectionId: assessment.sectionId || null },
      dedupeKey: `assessment_published:${assessment.id}`,
    });
  } catch (err) {
    console.error('notifyAssessmentPublished error:', err.message);
    return [];
  }
}

async function notifyAssignmentCreated(schoolId, assignment, actorId) {
  try {
    if (!assignment || assignment.status === 'draft') return [];
    const targets = await prisma.assignmentTarget.findMany({
      where: { assignmentId: assignment.id, schoolId },
      select: { targetType: true, sectionId: true, studentId: true },
    });

    let userIds = [];
    if (targets.length > 0) {
      const sectionIds = targets.filter((t) => t.targetType === 'section' && t.sectionId).map((t) => t.sectionId);
      const studentIds = targets.filter((t) => t.targetType === 'student' && t.studentId).map((t) => t.studentId);
      for (const sid of [...new Set(sectionIds)]) {
        const ids = await getSectionRecipientUserIds(schoolId, sid, {
          includeStudents: true,
          includeParents: true,
          includeAssignedTeachers: false,
        });
        userIds.push(...ids);
      }
      if (studentIds.length > 0) {
        const ids = await getStudentAndParentUserIds(schoolId, [...new Set(studentIds)]);
        userIds.push(...ids);
      }
      userIds = [...new Set(userIds)];
    } else {
      userIds = await getSectionRecipientUserIds(schoolId, assignment.sectionId, {
        includeStudents: true,
        includeParents: true,
        includeAssignedTeachers: false,
      });
    }

    const dueLabel = assignment.dueDate.toISOString().slice(0, 10);
    return await createAndDispatchNotifications({
      schoolId,
      userIds,
      excludeUserId: actorId,
      title: `New assignment: ${assignment.title}`,
      body: `Due ${dueLabel} (${assignment.maxMarks} marks).`,
      type: 'assignment',
      metadata: {
        assignmentId: assignment.id,
        sectionId: assignment.sectionId,
        dueDate: assignment.dueDate.toISOString(),
      },
      dedupeKey: `assignment_created:${assignment.id}`,
    });
  } catch (err) {
    console.error('notifyAssignmentCreated error:', err.message);
    return [];
  }
}

async function notifyAssignmentGraded(schoolId, assignment, submission, actorId) {
  try {
    const userIds = await getStudentAndParentUserIds(schoolId, [submission.studentId]);
    const isReturned = submission.status === 'returned';
    return await createAndDispatchNotifications({
      schoolId,
      userIds,
      excludeUserId: actorId,
      title: isReturned
        ? `Resubmission requested: ${assignment.title}`
        : `Assignment graded: ${assignment.title}`,
      body: isReturned
        ? `Your instructor requested a resubmission${submission.feedback ? `: ${submission.feedback.slice(0, 120)}` : '.'}`
        : `Score: ${submission.marks}/${assignment.maxMarks}.${submission.feedback ? ` Feedback: ${submission.feedback.slice(0, 120)}` : ''}`,
      type: 'assignment',
      metadata: {
        assignmentId: assignment.id,
        submissionId: submission.id,
        status: submission.status,
        marks: submission.marks,
      },
      dedupeKey: `assignment_grade:${submission.id}:${submission.status}:${submission.marks}:${submission.attemptNumber}`,
    });
  } catch (err) {
    console.error('notifyAssignmentGraded error:', err.message);
    return [];
  }
}

async function notifyAttendanceAlerts(schoolId, attendanceRecords) {
  try {
    const created = [];
    for (const rec of attendanceRecords) {
      if (rec.status !== 'absent' && rec.status !== 'late') continue;
      const userIds = await getStudentAndParentUserIds(schoolId, [rec.studentId]);
      const dateLabel = rec.date.toISOString().slice(0, 10);
      const batch = await createAndDispatchNotifications({
        schoolId,
        userIds,
        title: `Attendance alert: ${rec.status}`,
        body: `Marked ${rec.status} on ${dateLabel}.`,
        type: 'attendance',
        metadata: {
          attendanceId: rec.id,
          studentId: rec.studentId,
          sectionId: rec.sectionId,
          date: dateLabel,
          status: rec.status,
        },
        dedupeKey: `attendance:${rec.studentId}:${dateLabel}:${rec.status}`,
      });
      created.push(...batch);
    }
    return created;
  } catch (err) {
    console.error('notifyAttendanceAlerts error:', err.message);
    return [];
  }
}

async function notifyLiveClassScheduled(schoolId, liveClass, actorId) {
  try {
    const userIds = await getSectionRecipientUserIds(schoolId, liveClass.sectionId, {
      includeStudents: true,
      includeParents: true,
      includeAssignedTeachers: false,
    });
    if (liveClass.teacherId) {
      const teacherProfile = await prisma.teacherProfile.findUnique({
        where: { id: liveClass.teacherId },
        select: { userId: true },
      });
      if (teacherProfile?.userId) userIds.push(teacherProfile.userId);
    }

    const startLabel = liveClass.scheduledStart.toISOString().slice(0, 16).replace('T', ' ');
    return await createAndDispatchNotifications({
      schoolId,
      userIds,
      excludeUserId: actorId,
      title: `Live class scheduled: ${liveClass.title}`,
      body: `Starts at ${startLabel} UTC.`,
      type: 'live_class',
      metadata: {
        liveClassId: liveClass.id,
        sectionId: liveClass.sectionId,
        scheduledStart: liveClass.scheduledStart.toISOString(),
      },
      dedupeKey: `live_class:${liveClass.id}`,
    });
  } catch (err) {
    console.error('notifyLiveClassScheduled error:', err.message);
    return [];
  }
}

async function notifyAssessmentResult(schoolId, attempt, assessment) {
  try {
    if (!attempt || attempt.status !== 'graded') return [];
    const userIds = await getStudentAndParentUserIds(schoolId, [attempt.studentId]);
    return await createAndDispatchNotifications({
      schoolId,
      userIds,
      title: `Assessment result published: ${assessment.title}`,
      body: `Score: ${attempt.totalScore}/${assessment.totalMarks} (${attempt.percentage}%).`,
      type: 'assessment_result',
      metadata: {
        attemptId: attempt.id,
        assessmentId: assessment.id,
        studentId: attempt.studentId,
        percentage: attempt.percentage,
        isPassed: attempt.isPassed,
      },
      dedupeKey: `attempt_result:${attempt.id}:${attempt.status}:${attempt.totalScore}`,
    });
  } catch (err) {
    console.error('notifyAssessmentResult error:', err.message);
    return [];
  }
}

async function notifyAnnouncementPublished(schoolId, announcement, actorId) {
  try {
    let userIds = [];
    if (announcement.sectionId) {
      const target = announcement.targetRole;
      userIds = await getSectionRecipientUserIds(schoolId, announcement.sectionId, {
        includeStudents: target === null || target === 'student',
        includeParents: target === null || target === 'parent',
        includeAssignedTeachers: target === null || target === 'teacher',
      });
      if (target === null || target === 'super_admin') {
        const admins = await prisma.user.findMany({
          where: {
            isActive: true,
            role: 'super_admin',
            ...(target === null ? { OR: [{ schoolId }, { schoolId: null }] } : {}),
          },
          select: { id: true },
        });
        userIds.push(...admins.map((a) => a.id));
      }
    } else {
      const users = await prisma.user.findMany({
        where: {
          schoolId,
          isActive: true,
          ...(announcement.targetRole ? { role: announcement.targetRole } : {}),
        },
        select: { id: true },
      });
      userIds = users.map((u) => u.id);
    }

    return await createAndDispatchNotifications({
      schoolId,
      userIds,
      excludeUserId: actorId,
      title: `Announcement: ${announcement.title}`,
      body: announcement.body.slice(0, 200),
      type: 'announcement',
      metadata: {
        announcementId: announcement.id,
        sectionId: announcement.sectionId || null,
        targetRole: announcement.targetRole || null,
      },
      dedupeKey: `announcement:${announcement.id}`,
    });
  } catch (err) {
    console.error('notifyAnnouncementPublished error:', err.message);
    return [];
  }
}

module.exports = {
  notifyExamCalendarEvent,
  notifyAssessmentPublished,
  notifyAssignmentCreated,
  notifyAssignmentGraded,
  notifyAttendanceAlerts,
  notifyLiveClassScheduled,
  notifyAssessmentResult,
  notifyAnnouncementPublished,
};
