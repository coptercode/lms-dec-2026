const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const { assertSchoolRecord } = require('../../utils/ownership');
const { getSchoolMonthlyAiUsage } = require('../ai-tutor/aiTutor.service');
const { getStudentAttendanceSummary } = require('../attendance/attendance.service');

async function getSchoolOverview(schoolId) {
  const [studentsCount, teachersCount, sectionsCount, assessmentsCount, aiUsage] = await Promise.all([
    prisma.studentProfile.count({ where: { schoolId } }),
    prisma.teacherProfile.count({ where: { schoolId } }),
    prisma.section.count({ where: { classRoom: { schoolId } } }),
    prisma.assessment.count({ where: { schoolId, isPublished: true } }),
    getSchoolMonthlyAiUsage(schoolId),
  ]);

  return {
    schoolId,
    studentsCount,
    teachersCount,
    sectionsCount,
    publishedAssessmentsCount: assessmentsCount,
    aiUsage,
  };
}

async function getStudentProgress(schoolId, query, actor) {
  let targetStudentId = query.studentId;
  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) throw new AppError(403, 'Student profile not found');
    targetStudentId = actor.studentProfile.id;
  } else if (actor.role === 'parent') {
    if (!targetStudentId) throw new AppError(400, 'studentId query parameter is required for parents');
    await assertParentOwnsStudent(actor.id, targetStudentId);
  } else {
    if (!targetStudentId) throw new AppError(400, 'studentId query parameter is required');
    await assertSchoolRecord('studentProfile', targetStudentId, schoolId, 'StudentProfile');
  }

  const [attemptAgg, progressions, submissionsCount, attendance] = await Promise.all([
    prisma.assessmentAttempt.aggregate({
      where: { studentId: targetStudentId, status: 'graded' },
      _count: { id: true },
      _avg: { percentage: true },
    }),
    prisma.chapterProgression.groupBy({
      by: ['status'],
      where: { studentId: targetStudentId },
      _count: { status: true },
    }),
    prisma.assignmentSubmission.count({ where: { studentId: targetStudentId } }),
    getStudentAttendanceSummary(schoolId, { studentId: targetStudentId }, actor),
  ]);

  const chapterStatusCounts = { locked: 0, unlocked: 0, completed: 0 };
  for (const row of progressions) {
    chapterStatusCounts[row.status] = row._count.status;
  }

  return {
    studentId: targetStudentId,
    gradedAssessmentsCount: attemptAgg._count.id,
    averageAssessmentPercentage: Math.round((attemptAgg._avg.percentage || 0) * 100) / 100,
    chapterProgression: chapterStatusCounts,
    assignmentSubmissionsCount: submissionsCount,
    attendance,
  };
}

async function getPlatformOverview(actor = null) {
  const now = new Date();
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [
    totalSchools,
    activeSchools,
    totalUsers,
    activeAccounts,
    inactiveAccounts,
    totalStudents,
    totalFaculty,
    totalBoards,
    pendingInvitations,
    unreadNotifications,
    totalAssignments,
    publishedAssignments,
    draftAssignments,
    overdueAssignments,
    submissionsTotal,
    submissionsGraded,
    submissionsReturned,
    gradedAttemptsAgg,
    revenueAgg,
    aiAgg,
    recentActivities,
  ] = await Promise.all([
    prisma.school.count(),
    prisma.school.count({ where: { isActive: true } }),
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { isActive: false } }),
    prisma.studentProfile.count(),
    prisma.teacherProfile.count(),
    prisma.board.count({ where: { isActive: true } }),
    prisma.userInvitation.count({ where: { status: 'pending', expiresAt: { gt: now } } }),
    actor?.id ? prisma.notification.count({ where: { userId: actor.id, isRead: false } }) : Promise.resolve(0),
    prisma.assignment.count(),
    prisma.assignment.count({ where: { status: 'published' } }),
    prisma.assignment.count({ where: { status: 'draft' } }),
    prisma.assignment.count({ where: { status: 'published', dueDate: { lt: now } } }),
    prisma.assignmentSubmission.count(),
    prisma.assignmentSubmission.count({ where: { status: 'graded' } }),
    prisma.assignmentSubmission.count({ where: { status: 'returned' } }),
    prisma.assessmentAttempt.aggregate({
      where: { status: 'graded' },
      _count: { id: true },
      _avg: { percentage: true },
    }),
    prisma.paymentRecord.aggregate({
      where: { status: 'paid' },
      _sum: { amount: true },
    }),
    prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: startOfMonth } },
      _sum: { tokensUsed: true },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        actorRole: true,
        schoolId: true,
        createdAt: true,
        user: { select: { id: true, fullName: true, email: true } },
      },
    }),
  ]);

  return {
    totalSchools,
    activeSchools,
    totalUsers,
    activeAccounts,
    inactiveAccounts,
    totalStudents,
    totalFaculty,
    totalBoards,
    pendingInvitations,
    unreadNotifications,
    totalRevenue: revenueAgg._sum.amount || 0,
    monthlyAiTokensUsed: aiAgg._sum.tokensUsed || 0,
    assignments: {
      total: totalAssignments,
      published: publishedAssignments,
      draft: draftAssignments,
      overdue: overdueAssignments,
      submissionsTotal,
      gradedTotal: submissionsGraded,
      returnedTotal: submissionsReturned,
      pendingReviewTotal: Math.max(0, submissionsTotal - submissionsGraded - submissionsReturned),
    },
    studentPerformance: {
      gradedAttemptsCount: gradedAttemptsAgg._count.id,
      averagePercentage: Math.round((gradedAttemptsAgg._avg.percentage || 0) * 100) / 100,
    },
    recentActivities,
  };
}

async function getFacultyActivityReport(schoolId) {
  const teacherWhere = schoolId ? { schoolId } : {};
  const teachers = await prisma.teacherProfile.findMany({
    where: teacherWhere,
    include: {
      user: { select: { id: true, fullName: true, email: true, isActive: true, lastLoginAt: true } },
      school: { select: { id: true, name: true, code: true } },
      _count: { select: { subjectAssignments: true, liveClasses: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const userIds = teachers.map((t) => t.userId);
  const [materialsByUser, assignmentsByUser, gradedByUser] =
    userIds.length > 0
      ? await Promise.all([
          prisma.studyMaterial.groupBy({
            by: ['createdById'],
            where: { createdById: { in: userIds }, ...(schoolId ? { schoolId } : {}) },
            _count: { id: true },
          }),
          prisma.assignment.groupBy({
            by: ['teacherId'],
            where: { teacherId: { in: userIds }, ...(schoolId ? { schoolId } : {}) },
            _count: { id: true },
          }),
          prisma.assignmentSubmission.groupBy({
            by: ['gradedById'],
            where: {
              gradedById: { in: userIds },
              ...(schoolId ? { assignment: { schoolId } } : {}),
            },
            _count: { id: true },
          }),
        ])
      : [[], [], []];

  const matMap = new Map(materialsByUser.map((r) => [r.createdById, r._count.id]));
  const asgMap = new Map(assignmentsByUser.map((r) => [r.teacherId, r._count.id]));
  const grdMap = new Map(gradedByUser.map((r) => [r.gradedById, r._count.id]));

  return teachers.map((t) => ({
    teacherProfileId: t.id,
    user: t.user,
    school: t.school,
    employeeCode: t.employeeCode,
    assignedSubjectsCount: t._count.subjectAssignments,
    liveClassesCount: t._count.liveClasses,
    materialsUploadedCount: matMap.get(t.userId) || 0,
    assignmentsCreatedCount: asgMap.get(t.userId) || 0,
    submissionsGradedCount: grdMap.get(t.userId) || 0,
  }));
}

async function getAssignmentPerformanceReport(schoolId) {
  const now = new Date();
  const where = schoolId ? { schoolId } : {};
  const assignments = await prisma.assignment.findMany({
    where,
    include: {
      subject: { select: { id: true, name: true, code: true } },
      section: { include: { classRoom: { select: { id: true, name: true } }, _count: { select: { students: true } } } },
      teacher: { select: { id: true, fullName: true } },
      submissions: { select: { status: true, marks: true, isLate: true } },
    },
    orderBy: { dueDate: 'desc' },
    take: 100,
  });

  return assignments.map((a) => {
    const graded = a.submissions.filter((s) => s.marks !== null && s.marks !== undefined);
    const avgMarks =
      graded.length > 0
        ? Math.round((graded.reduce((sum, s) => sum + Number(s.marks || 0), 0) / graded.length) * 100) / 100
        : null;
    const avgPct =
      avgMarks !== null && a.maxMarks > 0 ? Math.round((avgMarks / a.maxMarks) * 10000) / 100 : null;
    return {
      assignmentId: a.id,
      title: a.title,
      status: a.status,
      isOverdue: a.status === 'published' && a.dueDate < now,
      dueDate: a.dueDate,
      maxMarks: a.maxMarks,
      subject: a.subject,
      section: { id: a.section.id, name: a.section.name, className: a.section.classRoom.name },
      createdBy: a.teacher,
      expectedStudents: a.section._count.students,
      submittedCount: a.submissions.length,
      lateCount: a.submissions.filter((s) => s.isLate).length,
      gradedCount: graded.length,
      returnedCount: a.submissions.filter((s) => s.status === 'returned').length,
      averageMarks: avgMarks,
      averagePercentage: avgPct,
    };
  });
}

async function getAttendanceReport(schoolId, query = {}) {
  const fromDate = query.from ? new Date(query.from) : null;
  const toDate = query.to ? new Date(query.to) : null;
  const where = {
    ...(schoolId ? { schoolId } : {}),
    ...(query.sectionId ? { sectionId: query.sectionId } : {}),
    ...(fromDate || toDate
      ? {
          date: {
            ...(fromDate && !Number.isNaN(fromDate.getTime()) ? { gte: fromDate } : {}),
            ...(toDate && !Number.isNaN(toDate.getTime()) ? { lte: toDate } : {}),
          },
        }
      : {}),
  };

  const [grouped, liveGrouped] = await Promise.all([
    prisma.studentAttendance.groupBy({ by: ['status'], where, _count: { status: true } }),
    prisma.liveClassAttendance.groupBy({
      by: ['status'],
      where: schoolId ? { schoolId } : {},
      _count: { status: true },
    }),
  ]);

  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  let totalRecords = 0;
  for (const r of grouped) {
    counts[r.status] = r._count.status;
    totalRecords += r._count.status;
  }

  const liveCounts = { present: 0, absent: 0, late: 0, excused: 0 };
  let liveTotal = 0;
  for (const r of liveGrouped) {
    liveCounts[r.status] = r._count.status;
    liveTotal += r._count.status;
  }

  return {
    daily: {
      totalRecords,
      counts,
      attendancePercentage:
        totalRecords > 0 ? Math.round(((counts.present + counts.late) / totalRecords) * 10000) / 100 : 0,
    },
    liveClasses: {
      totalRecords: liveTotal,
      counts: liveCounts,
      attendancePercentage:
        liveTotal > 0 ? Math.round(((liveCounts.present + liveCounts.late) / liveTotal) * 10000) / 100 : 0,
    },
  };
}

async function getCurriculumReport() {
  const boards = await prisma.board.findMany({
    orderBy: { name: 'asc' },
    include: {
      _count: { select: { schools: true, grades: true } },
      grades: {
        orderBy: { gradeNumber: 'asc' },
        include: {
          subjects: {
            where: { isArchived: false },
            select: {
              id: true,
              name: true,
              code: true,
              schoolId: true,
              _count: { select: { chapters: true } },
            },
          },
        },
      },
    },
  });

  return boards.map((b) => ({
    boardId: b.id,
    name: b.name,
    code: b.code,
    isActive: b.isActive,
    schoolsCount: b._count.schools,
    gradesCount: b._count.grades,
    grades: b.grades.map((g) => ({
      gradeLevelId: g.id,
      gradeNumber: g.gradeNumber,
      name: g.name,
      subjectsCount: g.subjects.length,
      globalSubjectsCount: g.subjects.filter((s) => s.schoolId === null).length,
      schoolCustomSubjectsCount: g.subjects.filter((s) => s.schoolId !== null).length,
      totalChaptersCount: g.subjects.reduce((sum, s) => sum + s._count.chapters, 0),
    })),
  }));
}

async function getTeacherOverview(schoolId, query, actor) {
  let targetTeacherId = query.teacherId;
  if (actor.role === 'teacher') {
    if (!actor.teacherProfile?.id) {
      throw new AppError(403, 'Teacher profile not found');
    }
    targetTeacherId = actor.teacherProfile.id;
  } else {
    if (!targetTeacherId) {
      throw new AppError(400, 'teacherId query parameter is required');
    }
    await assertSchoolRecord('teacherProfile', targetTeacherId, schoolId, 'TeacherProfile');
  }

  const teachingAssignments = await prisma.teacherSubjectAssignment.findMany({
    where: {
      teacherId: targetTeacherId,
      teacher: { schoolId },
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
    },
    include: {
      section: {
        include: {
          classRoom: { select: { id: true, name: true, gradeLevelId: true, academicYearId: true } },
          _count: { select: { students: true } },
        },
      },
      subject: { select: { id: true, name: true, code: true } },
    },
  });

  if (teachingAssignments.length === 0) {
    return {
      teacherId: targetTeacherId,
      assignedSections: [],
      totalAssignedSections: 0,
      totalAssignedSubjects: 0,
      totalStudents: 0,
      assessments: { count: 0, publishedCount: 0, gradedAttemptsCount: 0, averagePercentage: 0 },
      assignments: { count: 0, expectedSubmissionsCount: 0, submittedCount: 0, gradedCount: 0, completionRatePercentage: 0 },
      attendance: { totalRecords: 0, counts: { present: 0, absent: 0, late: 0, excused: 0 }, averageAttendancePercentage: 0 },
    };
  }

  const sectionMap = new Map();
  const subjectIdsSet = new Set();
  const pairClauses = [];

  for (const ta of teachingAssignments) {
    subjectIdsSet.add(ta.subjectId);
    pairClauses.push({ subjectId: ta.subjectId, sectionId: ta.sectionId });
    if (!sectionMap.has(ta.sectionId)) {
      sectionMap.set(ta.sectionId, {
        sectionId: ta.sectionId,
        sectionName: ta.section.name,
        classRoomName: ta.section.classRoom.name,
        gradeLevelId: ta.section.classRoom.gradeLevelId,
        academicYearId: ta.section.classRoom.academicYearId,
        studentCount: ta.section._count.students,
        subjects: [],
      });
    }
    const secEntry = sectionMap.get(ta.sectionId);
    if (!secEntry.subjects.some((s) => s.subjectId === ta.subjectId)) {
      secEntry.subjects.push({
        subjectId: ta.subjectId,
        subjectName: ta.subject.name,
        subjectCode: ta.subject.code,
      });
    }
  }

  const sectionIds = [...sectionMap.keys()];
  const assignedSections = [...sectionMap.values()];
  const totalStudents = assignedSections.reduce((sum, s) => sum + s.studentCount, 0);

  const assessmentWhere = {
    schoolId,
    OR: [
      ...pairClauses,
      { subjectId: { in: [...subjectIdsSet] }, sectionId: null },
    ],
  };

  const assignmentWhere = {
    schoolId,
    OR: pairClauses,
  };

  const [
    assessmentsCount,
    publishedAssessmentsCount,
    attemptAgg,
    assignmentsList,
    submissionsTotal,
    submissionsGraded,
    attendanceGrouped,
  ] = await Promise.all([
    prisma.assessment.count({ where: assessmentWhere }),
    prisma.assessment.count({ where: { ...assessmentWhere, isPublished: true } }),
    prisma.assessmentAttempt.aggregate({
      where: {
        status: 'graded',
        student: { schoolId, sectionId: { in: sectionIds } },
        assessment: assessmentWhere,
      },
      _count: { id: true },
      _avg: { percentage: true },
    }),
    prisma.assignment.findMany({
      where: assignmentWhere,
      select: { id: true, sectionId: true },
    }),
    prisma.assignmentSubmission.count({
      where: { assignment: assignmentWhere },
    }),
    prisma.assignmentSubmission.count({
      where: { assignment: assignmentWhere, marks: { not: null } },
    }),
    prisma.studentAttendance.groupBy({
      by: ['status'],
      where: { schoolId, sectionId: { in: sectionIds } },
      _count: { status: true },
    }),
  ]);

  let expectedSubmissionsCount = 0;
  for (const asg of assignmentsList) {
    expectedSubmissionsCount += sectionMap.get(asg.sectionId)?.studentCount || 0;
  }
  const completionRatePercentage =
    expectedSubmissionsCount > 0
      ? Math.round((submissionsTotal / expectedSubmissionsCount) * 10000) / 100
      : 0;

  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  let totalRecords = 0;
  for (const row of attendanceGrouped) {
    counts[row.status] = row._count.status;
    totalRecords += row._count.status;
  }
  const attended = counts.present + counts.late;
  const averageAttendancePercentage =
    totalRecords > 0 ? Math.round((attended / totalRecords) * 10000) / 100 : 0;

  return {
    teacherId: targetTeacherId,
    assignedSections,
    totalAssignedSections: assignedSections.length,
    totalAssignedSubjects: subjectIdsSet.size,
    totalStudents,
    assessments: {
      count: assessmentsCount,
      publishedCount: publishedAssessmentsCount,
      gradedAttemptsCount: attemptAgg._count.id,
      averagePercentage: Math.round((attemptAgg._avg.percentage || 0) * 100) / 100,
    },
    assignments: {
      count: assignmentsList.length,
      expectedSubmissionsCount,
      submittedCount: submissionsTotal,
      gradedCount: submissionsGraded,
      completionRatePercentage,
    },
    attendance: {
      totalRecords,
      counts,
      averageAttendancePercentage,
    },
  };
}

module.exports = {
  getSchoolOverview,
  getTeacherOverview,
  getStudentProgress,
  getPlatformOverview,
  getFacultyActivityReport,
  getAssignmentPerformanceReport,
  getAttendanceReport,
  getCurriculumReport,
};
