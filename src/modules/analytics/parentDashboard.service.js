const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const { isPassingScore } = require('../attempts/attempts.service');
const { buildRecommendations } = require('./studentDashboard.service');

const UNLOCK_RULE = 'strictly_above_70_percent';

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function buildChildAlerts({ childName, attendanceSummary, recentAttendance, chaptersFlat, pendingAssignments }) {
  const alerts = [];

  if (attendanceSummary.totalDays >= 3 && attendanceSummary.attendancePercentage < 75) {
    alerts.push({
      type: 'low_attendance',
      severity: 'high',
      message: `${childName}'s attendance is ${attendanceSummary.attendancePercentage}% across ${attendanceSummary.totalDays} recorded days.`,
    });
  }

  const recentAbsences = recentAttendance.filter((r) => r.status === 'absent').length;
  if (recentAbsences >= 2) {
    alerts.push({
      type: 'recent_absences',
      severity: 'medium',
      message: `${childName} has ${recentAbsences} absences in recent attendance records.`,
    });
  }

  const overdueCount = pendingAssignments.filter((a) => a.isOverdue).length;
  if (overdueCount > 0) {
    alerts.push({
      type: 'overdue_assignments',
      severity: 'high',
      message: `${childName} has ${overdueCount} overdue assignment${overdueCount === 1 ? '' : 's'}.`,
    });
  }

  for (const ch of chaptersFlat) {
    if (ch.bestPercentage > 0 && !isPassingScore(ch.bestPercentage) && ch.status !== 'completed') {
      alerts.push({
        type: 'chapter_progression_blocked',
        severity: 'medium',
        chapterId: ch.chapterId,
        message: `${ch.chapterTitle} score is ${ch.bestPercentage}%. Strictly above 70% is required to unlock the next chapter.`,
      });
    }
  }

  return alerts;
}

async function buildChildDashboard(schoolId, link, now) {
  const student = link.student;
  const effectiveAcademicYear =
    student.academicYear || student.section?.classRoom?.academicYear || null;
  const gradeLevel = student.section?.classRoom?.gradeLevel || null;
  const sectionId = student.section?.id || null;
  const academicYearId = effectiveAcademicYear?.id || null;

  const [
    subjectsRaw,
    teacherAssignmentsRaw,
    progressionsRaw,
    attemptsRaw,
    assignmentsRaw,
    submissionsRaw,
    attendanceGrouped,
    recentAttendanceRaw,
    upcomingAssessmentsRaw,
    upcomingCalendarExamsRaw,
    assessmentFeedbackRaw,
  ] = await Promise.all([
    gradeLevel
      ? prisma.subject.findMany({
          where: {
            gradeLevelId: gradeLevel.id,
            OR: [{ schoolId }, { schoolId: null }],
          },
          orderBy: { name: 'asc' },
          include: {
            chapters: {
              orderBy: { orderIndex: 'asc' },
              select: { id: true, title: true, orderIndex: true },
            },
          },
        })
      : Promise.resolve([]),

    sectionId && academicYearId
      ? prisma.teacherSubjectAssignment.findMany({
          where: {
            sectionId,
            academicYearId,
            teacher: { schoolId },
          },
          include: {
            teacher: {
              select: {
                id: true,
                employeeCode: true,
                user: { select: { id: true, fullName: true } },
              },
            },
          },
        })
      : Promise.resolve([]),

    prisma.chapterProgression.findMany({
      where: { studentId: student.id, student: { schoolId } },
    }),

    prisma.assessmentAttempt.findMany({
      where: {
        studentId: student.id,
        assessment: { schoolId, isResultPublished: true },
      },
      orderBy: [{ submittedAt: 'desc' }, { startedAt: 'desc' }],
      take: 30,
      include: {
        assessment: {
          select: {
            id: true,
            title: true,
            type: true,
            totalMarks: true,
            subject: { select: { id: true, name: true, code: true } },
            chapter: { select: { id: true, title: true, orderIndex: true } },
          },
        },
      },
    }),

    sectionId
      ? prisma.assignment.findMany({
          where: { schoolId, sectionId },
          orderBy: { dueDate: 'asc' },
          include: {
            subject: { select: { id: true, name: true, code: true } },
          },
        })
      : Promise.resolve([]),

    prisma.assignmentSubmission.findMany({
      where: { studentId: student.id, assignment: { schoolId } },
      orderBy: { submittedAt: 'desc' },
      include: {
        assignment: {
          select: {
            id: true,
            title: true,
            maxMarks: true,
            dueDate: true,
            subject: { select: { id: true, name: true, code: true } },
          },
        },
        gradedBy: { select: { id: true, fullName: true, role: true } },
      },
    }),

    prisma.studentAttendance.groupBy({
      by: ['status'],
      where: { schoolId, studentId: student.id },
      _count: { status: true },
    }),

    prisma.studentAttendance.findMany({
      where: { schoolId, studentId: student.id },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, date: true, status: true, remarks: true },
    }),

    prisma.assessment.findMany({
      where: {
        schoolId,
        isPublished: true,
        scheduledAt: { gte: now },
        OR: [
          ...(sectionId ? [{ sectionId }] : []),
          ...(gradeLevel ? [{ sectionId: null, subject: { gradeLevelId: gradeLevel.id } }] : []),
        ],
      },
      orderBy: { scheduledAt: 'asc' },
      take: 10,
      select: {
        id: true,
        title: true,
        type: true,
        durationMinutes: true,
        totalMarks: true,
        scheduledAt: true,
        subject: { select: { id: true, name: true, code: true } },
        chapter: { select: { id: true, title: true, orderIndex: true } },
      },
    }),

    academicYearId
      ? prisma.calendarEvent.findMany({
          where: {
            schoolId,
            academicYearId,
            eventType: 'exam',
            endDate: { gte: now },
          },
          orderBy: { startDate: 'asc' },
          take: 10,
          select: { id: true, title: true, startDate: true, endDate: true, description: true },
        })
      : Promise.resolve([]),

    prisma.questionResponse.findMany({
      where: {
        graderComment: { not: null },
        attempt: { studentId: student.id, status: 'graded', assessment: { schoolId, isResultPublished: true } },
      },
      orderBy: [
        { gradedAt: 'desc' },
        { attempt: { gradedAt: 'desc' } },
        { attempt: { submittedAt: 'desc' } },
      ],
      take: 10,
      select: {
        id: true,
        marksAwarded: true,
        graderComment: true,
        gradedAt: true,
        question: { select: { marks: true } },
        gradedBy: { select: { id: true, fullName: true, role: true } },
        attempt: {
          select: {
            id: true,
            submittedAt: true,
            gradedAt: true,
            assessment: { select: { id: true, title: true, subject: { select: { id: true, name: true } } } },
          },
        },
      },
    }),
  ]);

  // Teachers lookup
  const teachersBySubject = new Map();
  for (const ta of teacherAssignmentsRaw) {
    if (!teachersBySubject.has(ta.subjectId)) teachersBySubject.set(ta.subjectId, []);
    const list = teachersBySubject.get(ta.subjectId);
    if (!list.some((t) => t.teacherProfileId === ta.teacher.id)) {
      list.push({
        teacherProfileId: ta.teacher.id,
        userId: ta.teacher.user.id,
        fullName: ta.teacher.user.fullName,
        employeeCode: ta.teacher.employeeCode,
      });
    }
  }

  // Progression & subjects
  const progressionByChapter = new Map(progressionsRaw.map((p) => [p.chapterId, p]));
  const gradedAttempts = attemptsRaw.filter((a) => a.status === 'graded');
  const gradedBySubject = new Map();
  for (const att of gradedAttempts) {
    const sid = att.assessment.subject.id;
    if (!gradedBySubject.has(sid)) gradedBySubject.set(sid, []);
    gradedBySubject.get(sid).push(att.percentage);
  }

  let totalChapters = 0;
  let completedChapters = 0;
  let unlockedChapters = 0;
  let lockedChapters = 0;
  const chaptersFlat = [];
  const progressBySubject = [];

  const subjects = subjectsRaw.map((sub) => {
    let subCompleted = 0;
    let subUnlocked = 0;
    let subLocked = 0;

    for (const ch of sub.chapters) {
      totalChapters++;
      const prog = progressionByChapter.get(ch.id) || null;
      const status = prog?.status || 'not_started';
      const bestPercentage = round2(prog?.bestPercentage || 0);
      const isLocked = status === 'locked';

      if (status === 'completed') {
        completedChapters++;
        subCompleted++;
      } else if (status === 'unlocked') {
        unlockedChapters++;
        subUnlocked++;
      } else if (status === 'locked') {
        lockedChapters++;
        subLocked++;
      }

      chaptersFlat.push({
        chapterId: ch.id,
        chapterTitle: ch.title,
        orderIndex: ch.orderIndex,
        subjectId: sub.id,
        subjectName: sub.name,
        status,
        isLocked,
        bestPercentage,
        isPassed: isPassingScore(bestPercentage),
        unlockRule: UNLOCK_RULE,
        isOverridden: Boolean(prog?.overriddenAt),
      });
    }

    const subScores = gradedBySubject.get(sub.id) || [];
    const subAvgPct =
      subScores.length > 0
        ? round2(subScores.reduce((acc, v) => acc + v, 0) / subScores.length)
        : 0;

    progressBySubject.push({
      subjectId: sub.id,
      subjectName: sub.name,
      subjectCode: sub.code,
      totalChapters: sub.chapters.length,
      completedChapters: subCompleted,
      unlockedChapters: subUnlocked,
      lockedChapters: subLocked,
      completionPercentage:
        sub.chapters.length > 0 ? round2((subCompleted / sub.chapters.length) * 100) : 0,
      averageAssessmentPercentage: subAvgPct,
    });

    return {
      id: sub.id,
      name: sub.name,
      code: sub.code,
      isGlobal: sub.schoolId === null,
      teachers: teachersBySubject.get(sub.id) || [],
      chapterCount: sub.chapters.length,
    };
  });

  // Attendance summary
  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  let totalDays = 0;
  for (const row of attendanceGrouped) {
    counts[row.status] = row._count.status;
    totalDays += row._count.status;
  }
  const attendanceSummary = {
    studentId: student.id,
    totalDays,
    counts,
    attendancePercentage: totalDays > 0 ? round2(((counts.present + counts.late) / totalDays) * 100) : 0,
  };

  // Assignments
  const submissionByAssignment = new Map(submissionsRaw.map((s) => [s.assignmentId, s]));
  const pendingAssignments = [];
  let overdueCount = 0;
  let gradedSubmissionsCount = 0;

  for (const sub of submissionsRaw) {
    if (sub.marks !== null && sub.marks !== undefined) gradedSubmissionsCount++;
  }

  for (const asg of assignmentsRaw) {
    if (!submissionByAssignment.has(asg.id)) {
      const isOverdue = asg.dueDate < now;
      if (isOverdue) overdueCount++;
      pendingAssignments.push({
        id: asg.id,
        title: asg.title,
        dueDate: asg.dueDate,
        maxMarks: asg.maxMarks,
        subject: asg.subject,
        isOverdue,
        status: isOverdue ? 'overdue' : 'pending',
      });
    }
  }

  // Assessment results summary
  const passedCount = gradedAttempts.filter((a) => isPassingScore(a.percentage)).length;
  const avgAssessmentPct =
    gradedAttempts.length > 0
      ? round2(gradedAttempts.reduce((acc, a) => acc + a.percentage, 0) / gradedAttempts.length)
      : 0;
  const bestAssessmentPct =
    gradedAttempts.length > 0
      ? round2(Math.max(...gradedAttempts.map((a) => a.percentage)))
      : 0;

  // Consolidated teacher feedback (real non-empty comments only)
  const teacherFeedback = [
    ...submissionsRaw
      .filter((s) => Boolean(s.feedback && s.feedback.trim()))
      .slice(0, 10)
      .map((s) => ({
        source: 'assignment',
        referenceId: s.assignment.id,
        title: s.assignment.title,
        subject: s.assignment.subject.name,
        comment: s.feedback,
        marks: s.marks,
        maxMarks: s.assignment.maxMarks,
        teacher: s.gradedBy,
        recordedAt: s.gradedAt || s.submittedAt,
      })),
    ...assessmentFeedbackRaw.map((r) => ({
      source: 'assessment',
      referenceId: r.attempt.assessment.id,
      title: r.attempt.assessment.title,
      subject: r.attempt.assessment.subject.name,
      comment: r.graderComment,
      marks: r.marksAwarded,
      maxMarks: r.question?.marks ?? null,
      teacher: r.gradedBy,
      recordedAt: r.gradedAt || r.attempt.gradedAt || r.attempt.submittedAt,
    })),
  ].sort((a, b) => new Date(b.recordedAt || 0).getTime() - new Date(a.recordedAt || 0).getTime());

  const recommendations = buildRecommendations({
    chaptersFlat,
    pendingAssignments,
    attendanceSummary,
  });

  const alerts = buildChildAlerts({
    childName: student.user.fullName,
    attendanceSummary,
    recentAttendance: recentAttendanceRaw,
    chaptersFlat,
    pendingAssignments,
  });

  return {
    relationship: link.relationship,
    profile: {
      studentProfileId: student.id,
      userId: student.user.id,
      fullName: student.user.fullName,
      email: student.user.email,
      admissionNo: student.admissionNo,
      rollNumber: student.rollNumber,
    },
    academics: {
      school: student.school,
      board: student.school.board,
      academicYear: effectiveAcademicYear,
      gradeLevel,
      classRoom: student.section
        ? { id: student.section.classRoom.id, name: student.section.classRoom.name }
        : null,
      section: student.section
        ? {
            id: student.section.id,
            name: student.section.name,
            classTeacher: student.section.classTeacher,
          }
        : null,
    },
    subjects,
    progress: {
      overall: {
        totalChapters,
        completedChapters,
        unlockedChapters,
        lockedChapters,
        completionPercentage:
          totalChapters > 0 ? round2((completedChapters / totalChapters) * 100) : 0,
      },
      bySubject: progressBySubject,
    },
    chapterLocks: chaptersFlat,
    upcomingExams: {
      assessments: upcomingAssessmentsRaw,
      calendarEvents: upcomingCalendarExamsRaw,
    },
    assessmentResults: {
      summary: {
        gradedCount: gradedAttempts.length,
        averagePercentage: avgAssessmentPct,
        bestPercentage: bestAssessmentPct,
        passedCount,
        failedCount: gradedAttempts.length - passedCount,
      },
      history: attemptsRaw.slice(0, 15).map((a) => ({
        attemptId: a.id,
        assessmentId: a.assessment.id,
        title: a.assessment.title,
        type: a.assessment.type,
        subject: a.assessment.subject,
        chapter: a.assessment.chapter,
        status: a.status,
        totalScore: a.totalScore,
        totalMarks: a.assessment.totalMarks,
        percentage: a.percentage,
        isPassed: a.status === 'graded' ? isPassingScore(a.percentage) : false,
        submittedAt: a.submittedAt,
      })),
    },
    assignments: {
      summary: {
        totalCount: assignmentsRaw.length,
        pendingCount: pendingAssignments.length,
        overdueCount,
        submittedCount: submissionsRaw.length,
        gradedCount: gradedSubmissionsCount,
      },
      pending: pendingAssignments.slice(0, 10),
      recentSubmissions: submissionsRaw.slice(0, 10).map((s) => ({
        submissionId: s.id,
        assignmentId: s.assignment.id,
        title: s.assignment.title,
        subject: s.assignment.subject,
        submittedAt: s.submittedAt,
        marks: s.marks,
        maxMarks: s.assignment.maxMarks,
        feedback: s.feedback,
      })),
    },
    attendance: {
      summary: attendanceSummary,
      recent: recentAttendanceRaw,
    },
    teacherFeedback,
    alerts,
    recommendations,
  };
}

async function getParentDashboard(schoolId, query, actor) {
  if (actor.role !== 'parent') {
    throw new AppError(403, 'Only parents can access the parent dashboard');
  }

  if (query.studentId) {
    await assertParentOwnsStudent(actor.id, query.studentId);
  }

  const now = new Date();

  const [parentUser, links, notificationsRaw, unreadNotificationsCount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actor.id },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        school: { select: { id: true, name: true, code: true } },
      },
    }),

    prisma.parentStudent.findMany({
      where: {
        parentId: actor.id,
        student: {
          schoolId,
          ...(query.studentId ? { id: query.studentId } : {}),
        },
      },
      include: {
        student: {
          include: {
            user: { select: { id: true, fullName: true, email: true } },
            school: {
              select: {
                id: true,
                name: true,
                code: true,
                board: { select: { id: true, name: true, code: true } },
              },
            },
            academicYear: {
              select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true },
            },
            section: {
              select: {
                id: true,
                name: true,
                classTeacher: { select: { id: true, fullName: true } },
                classRoom: {
                  select: {
                    id: true,
                    name: true,
                    gradeLevel: { select: { id: true, gradeNumber: true, name: true } },
                    academicYear: {
                      select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    }),

    prisma.notification.findMany({
      where: { userId: actor.id, schoolId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, title: true, body: true, type: true, isRead: true, metadata: true, createdAt: true },
    }),

    prisma.notification.count({
      where: { userId: actor.id, schoolId, isRead: false },
    }),
  ]);

  if (query.studentId && links.length === 0) {
    throw new AppError(403, 'Access denied: student is not linked to this parent account in your school');
  }

  const children = await Promise.all(
    links.map((link) => buildChildDashboard(schoolId, link, now))
  );

  const linkedSectionIds = [
    ...new Set(links.map((l) => l.student.section?.id).filter(Boolean)),
  ];

  const announcementsRaw = await prisma.announcement.findMany({
    where: {
      schoolId,
      AND: [
        { OR: [{ targetRole: 'parent' }, { targetRole: null }] },
        linkedSectionIds.length > 0
          ? { OR: [{ sectionId: { in: linkedSectionIds } }, { sectionId: null }] }
          : { sectionId: null },
      ],
    },
    orderBy: { publishedAt: 'desc' },
    take: 10,
    include: {
      author: { select: { id: true, fullName: true, role: true } },
    },
  });

  const totalAlerts = children.reduce((acc, c) => acc + c.alerts.length, 0);
  const totalPendingAssignments = children.reduce((acc, c) => acc + c.assignments.summary.pendingCount, 0);
  const totalOverdueAssignments = children.reduce((acc, c) => acc + c.assignments.summary.overdueCount, 0);

  return {
    parent: parentUser,
    summary: {
      totalChildren: children.length,
      totalAlerts,
      totalPendingAssignments,
      totalOverdueAssignments,
    },
    children,
    announcements: announcementsRaw.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      targetRole: a.targetRole,
      sectionId: a.sectionId,
      publishedAt: a.publishedAt,
      author: a.author,
    })),
    notifications: {
      unreadCount: unreadNotificationsCount,
      recent: notificationsRaw,
    },
  };
}

module.exports = {
  getParentDashboard,
};
