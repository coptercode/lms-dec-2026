const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { isPassingScore } = require('../attempts/attempts.service');
const { getStudentAttendanceSummary } = require('../attendance/attendance.service');

const UNLOCK_RULE = 'strictly_above_70_percent';

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function buildRecommendations({
  chaptersFlat,
  pendingAssignments,
  attendanceSummary,
}) {
  const recommendations = [];

  // 1. Chapters attempted at or below 70% (including 70.00%) — strictly >70% required
  for (const ch of chaptersFlat) {
    if (ch.bestPercentage > 0 && !isPassingScore(ch.bestPercentage) && ch.status !== 'completed') {
      recommendations.push({
        type: 'retry_chapter_quiz',
        priority: 'high',
        subjectId: ch.subjectId,
        subjectName: ch.subjectName,
        chapterId: ch.chapterId,
        chapterTitle: ch.chapterTitle,
        reason: `Best score is ${ch.bestPercentage}%. Score strictly above 70% to unlock the next chapter.`,
      });
    }
    if (recommendations.length >= 3) break;
  }

  // 2. Pending / overdue assignments
  for (const asg of pendingAssignments.slice(0, 3)) {
    recommendations.push({
      type: asg.isOverdue ? 'overdue_assignment' : 'complete_assignment',
      priority: asg.isOverdue ? 'high' : 'medium',
      subjectId: asg.subject.id,
      subjectName: asg.subject.name,
      assignmentId: asg.id,
      title: asg.title,
      reason: asg.isOverdue
        ? `Assignment deadline passed on ${asg.dueDate.toISOString().slice(0, 10)}.`
        : `Assignment due on ${asg.dueDate.toISOString().slice(0, 10)}.`,
    });
  }

  // 3. Low attendance warning when sufficient records exist
  if (attendanceSummary.totalDays >= 3 && attendanceSummary.attendancePercentage < 75) {
    recommendations.push({
      type: 'improve_attendance',
      priority: 'high',
      reason: `Current attendance is ${attendanceSummary.attendancePercentage}% across ${attendanceSummary.totalDays} recorded days.`,
    });
  }

  // 4. Next unlocked chapter ready to continue
  const nextUnlocked = chaptersFlat.find((ch) => ch.status === 'unlocked' && ch.bestPercentage === 0);
  if (nextUnlocked) {
    recommendations.push({
      type: 'study_unlocked_chapter',
      priority: 'normal',
      subjectId: nextUnlocked.subjectId,
      subjectName: nextUnlocked.subjectName,
      chapterId: nextUnlocked.chapterId,
      chapterTitle: nextUnlocked.chapterTitle,
      reason: `Unlocked chapter ready to study in ${nextUnlocked.subjectName}.`,
    });
  }

  return recommendations;
}

async function getStudentDashboard(schoolId, actor) {
  if (actor.role !== 'student' || !actor.studentProfile?.id) {
    throw new AppError(403, 'Only students can access the student dashboard');
  }

  const now = new Date();
  const student = await prisma.studentProfile.findFirst({
    where: {
      id: actor.studentProfile.id,
      userId: actor.id,
      schoolId,
    },
    include: {
      user: { select: { id: true, fullName: true, email: true, role: true } },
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
  });

  if (!student) {
    throw new AppError(404, 'Student profile not found');
  }

  const effectiveAcademicYear =
    student.academicYear || student.section?.classRoom?.academicYear || null;
  const gradeLevel = student.section?.classRoom?.gradeLevel || null;
  const sectionId = student.section?.id || null;
  const academicYearId = effectiveAcademicYear?.id || null;

  // Fetch core sections in parallel (strictly scoped to student, school, section, academic year)
  const [
    subjectsRaw,
    teacherAssignmentsRaw,
    progressionsRaw,
    attemptsRaw,
    assignmentsRaw,
    submissionsRaw,
    attendanceSummary,
    recentAttendanceRaw,
    announcementsRaw,
    notificationsRaw,
    unreadNotificationsCount,
    upcomingAssessmentsRaw,
    upcomingCalendarExamsRaw,
    disabledSubjectConfigsRaw,
    upcomingLiveClassesRaw,
    assignedContentRaw,
    contentProgressRaw,
  ] = await Promise.all([
    gradeLevel
      ? prisma.subject.findMany({
          where: {
            gradeLevelId: gradeLevel.id,
            isArchived: false,
            isActive: true,
            OR: [{ schoolId }, { schoolId: null }],
          },
          orderBy: { name: 'asc' },
          include: {
            chapters: {
              orderBy: { orderIndex: 'asc' },
              include: {
                topics: {
                  orderBy: { orderIndex: 'asc' },
                  select: { id: true, title: true, orderIndex: true },
                },
              },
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
      take: 50,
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

    prisma.assignment.findMany({
      where: {
        schoolId,
        status: { in: ['published', 'closed'] },
        OR: [
          ...(sectionId ? [{ AND: [{ sectionId }, { targets: { none: {} } }] }] : []),
          ...(sectionId ? [{ targets: { some: { targetType: 'section', sectionId } } }] : []),
          { targets: { some: { targetType: 'student', studentId: student.id } } },
        ],
      },
      orderBy: { dueDate: 'asc' },
      include: {
        subject: { select: { id: true, name: true, code: true } },
      },
    }),

    prisma.assignmentSubmission.findMany({
      where: { studentId: student.id, assignment: { schoolId } },
      select: { assignmentId: true, marks: true, submittedAt: true },
    }),

    getStudentAttendanceSummary(schoolId, { studentId: student.id }, actor),

    prisma.studentAttendance.findMany({
      where: { schoolId, studentId: student.id },
      orderBy: { date: 'desc' },
      take: 10,
      select: { id: true, date: true, status: true, remarks: true },
    }),

    prisma.announcement.findMany({
      where: {
        schoolId,
        AND: [
          { OR: [{ targetRole: 'student' }, { targetRole: null }] },
          sectionId
            ? { OR: [{ sectionId }, { sectionId: null }] }
            : { sectionId: null },
        ],
      },
      orderBy: { publishedAt: 'desc' },
      take: 10,
      include: {
        author: { select: { id: true, fullName: true, role: true } },
      },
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

    prisma.schoolSubjectConfig.findMany({
      where: { schoolId, isActive: false },
      select: { subjectId: true },
    }),

    sectionId
      ? prisma.liveClass.findMany({
          where: {
            schoolId,
            sectionId,
            status: { in: ['scheduled', 'live'] },
            scheduledEnd: { gte: now },
          },
          orderBy: { scheduledStart: 'asc' },
          take: 10,
          include: {
            subject: { select: { id: true, name: true, code: true } },
            teacher: { include: { user: { select: { id: true, fullName: true } } } },
          },
        })
      : Promise.resolve([]),

    prisma.contentAssignment.findMany({
      where: {
        schoolId,
        AND: [
          {
            OR: [
              { studentId: student.id },
              ...(sectionId ? [{ sectionId }] : []),
            ],
          },
          { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
          { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        studyMaterial: {
          select: {
            id: true,
            title: true,
            type: true,
            durationSeconds: true,
            thumbnailUrl: true,
            url: true,
            storedFileId: true,
            topic: { select: { id: true, title: true, chapter: { select: { id: true, title: true, subject: { select: { id: true, name: true } } } } } },
          },
        },
        aiVideo: {
          select: {
            id: true,
            title: true,
            durationSeconds: true,
            thumbnailUrl: true,
            videoUrl: true,
            topic: { select: { id: true, title: true, chapter: { select: { id: true, title: true, subject: { select: { id: true, name: true } } } } } },
          },
        },
      },
    }),

    prisma.contentProgress.findMany({
      where: { schoolId, studentId: student.id },
      select: {
        contentKind: true,
        studyMaterialId: true,
        aiVideoId: true,
        status: true,
        lastPositionSeconds: true,
        watchedSeconds: true,
        completionPercentage: true,
      },
    }),
  ]);

  const disabledSubjectIds = new Set(disabledSubjectConfigsRaw.map((c) => c.subjectId));
  const filteredSubjectsRaw = subjectsRaw.filter((s) => !disabledSubjectIds.has(s.id));

  // Index helpers
  const teachersBySubject = new Map();
  for (const ta of teacherAssignmentsRaw) {
    if (!teachersBySubject.has(ta.subjectId)) {
      teachersBySubject.set(ta.subjectId, []);
    }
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

  const progressionByChapter = new Map(progressionsRaw.map((p) => [p.chapterId, p]));

  const gradedAttempts = attemptsRaw.filter((a) => a.status === 'graded');
  const gradedBySubject = new Map();
  for (const att of gradedAttempts) {
    const sid = att.assessment.subject.id;
    if (!gradedBySubject.has(sid)) gradedBySubject.set(sid, []);
    gradedBySubject.get(sid).push(att.percentage);
  }

  // Assemble subjects, chapters, topics, progress & chapter locks
  let totalChapters = 0;
  let completedChapters = 0;
  let unlockedChapters = 0;
  let lockedChapters = 0;
  const chaptersFlat = [];
  const progressBySubject = [];

  const subjects = filteredSubjectsRaw.map((sub) => {
    let subCompleted = 0;
    let subUnlocked = 0;
    let subLocked = 0;

    const chapters = sub.chapters.map((ch) => {
      totalChapters++;
      const prog = progressionByChapter.get(ch.id) || null;
      const status = prog?.status || 'not_started';
      const bestPercentage = round2(prog?.bestPercentage || 0);
      const isLocked = status === 'locked';
      const isPassed = isPassingScore(bestPercentage);
      const isOverridden = Boolean(prog?.overriddenAt);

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

      const chapterSummary = {
        chapterId: ch.id,
        chapterTitle: ch.title,
        orderIndex: ch.orderIndex,
        subjectId: sub.id,
        subjectName: sub.name,
        status,
        isLocked,
        bestPercentage,
        isPassed,
        unlockRule: UNLOCK_RULE,
        isOverridden,
      };
      chaptersFlat.push(chapterSummary);

      return {
        id: ch.id,
        title: ch.title,
        orderIndex: ch.orderIndex,
        topicCount: ch.topics.length,
        topics: ch.topics,
        progression: {
          status,
          isLocked,
          bestPercentage,
          isPassed,
          unlockedAt: prog?.unlockedAt || null,
          isOverridden,
          unlockRule: UNLOCK_RULE,
        },
      };
    });

    const subScores = gradedBySubject.get(sub.id) || [];
    const subAvgPct =
      subScores.length > 0
        ? round2(subScores.reduce((acc, v) => acc + v, 0) / subScores.length)
        : 0;

    progressBySubject.push({
      subjectId: sub.id,
      subjectName: sub.name,
      subjectCode: sub.code,
      totalChapters: chapters.length,
      completedChapters: subCompleted,
      unlockedChapters: subUnlocked,
      lockedChapters: subLocked,
      completionPercentage:
        chapters.length > 0 ? round2((subCompleted / chapters.length) * 100) : 0,
      averageAssessmentPercentage: subAvgPct,
    });

    return {
      id: sub.id,
      name: sub.name,
      code: sub.code,
      description: sub.description,
      isGlobal: sub.schoolId === null,
      teachers: teachersBySubject.get(sub.id) || [],
      chapters,
    };
  });

  // Assignments summary & pending list
  const submissionByAssignment = new Map(submissionsRaw.map((s) => [s.assignmentId, s]));
  const pendingAssignments = [];
  let submittedCount = 0;
  let gradedSubmissionsCount = 0;
  let overdueCount = 0;

  for (const asg of assignmentsRaw) {
    const sub = submissionByAssignment.get(asg.id);
    if (sub) {
      submittedCount++;
      if (sub.marks !== null && sub.marks !== undefined) gradedSubmissionsCount++;
    } else {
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

  // Assessment results summary & history
  const passedCount = gradedAttempts.filter((a) => isPassingScore(a.percentage)).length;
  const avgAssessmentPct =
    gradedAttempts.length > 0
      ? round2(gradedAttempts.reduce((acc, a) => acc + a.percentage, 0) / gradedAttempts.length)
      : 0;
  const bestAssessmentPct =
    gradedAttempts.length > 0
      ? round2(Math.max(...gradedAttempts.map((a) => a.percentage)))
      : 0;

  const assessmentHistory = attemptsRaw.slice(0, 15).map((a) => ({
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
    startedAt: a.startedAt,
    submittedAt: a.submittedAt,
  }));

  const recommendations = buildRecommendations({
    chaptersFlat,
    pendingAssignments,
    attendanceSummary,
  });

  const progressByMaterial = new Map();
  const progressByVideo = new Map();
  for (const cp of contentProgressRaw) {
    if (cp.studyMaterialId) progressByMaterial.set(cp.studyMaterialId, cp);
    if (cp.aiVideoId) progressByVideo.set(cp.aiVideoId, cp);
  }
  const assignedContent = assignedContentRaw.map((ca) => ({
    id: ca.id,
    contentKind: ca.contentKind,
    isRequired: ca.isRequired,
    availableUntil: ca.availableUntil,
    studyMaterial: ca.studyMaterial,
    aiVideo: ca.aiVideo,
    progress: ca.studyMaterialId
      ? progressByMaterial.get(ca.studyMaterialId) || null
      : progressByVideo.get(ca.aiVideoId) || null,
  }));

  return {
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
    upcomingExams: {
      assessments: upcomingAssessmentsRaw,
      calendarEvents: upcomingCalendarExamsRaw,
    },
    assignments: {
      summary: {
        totalCount: assignmentsRaw.length,
        pendingCount: pendingAssignments.length,
        overdueCount,
        submittedCount,
        gradedCount: gradedSubmissionsCount,
      },
      pending: pendingAssignments.slice(0, 10),
    },
    attendance: {
      summary: attendanceSummary,
      recent: recentAttendanceRaw,
    },
    assessmentResults: {
      summary: {
        gradedCount: gradedAttempts.length,
        averagePercentage: avgAssessmentPct,
        bestPercentage: bestAssessmentPct,
        passedCount,
        failedCount: gradedAttempts.length - passedCount,
      },
      history: assessmentHistory,
    },
    chapterLocks: chaptersFlat,
    recommendations,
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
    upcomingLiveClasses: upcomingLiveClassesRaw,
    assignedContent,
  };
}

module.exports = {
  getStudentDashboard,
  buildRecommendations,
};
