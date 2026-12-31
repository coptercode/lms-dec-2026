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

async function getPlatformOverview() {
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [totalSchools, activeSchools, totalUsers, revenueAgg, aiAgg] = await Promise.all([
    prisma.school.count(),
    prisma.school.count({ where: { isActive: true } }),
    prisma.user.count(),
    prisma.paymentRecord.aggregate({
      where: { status: 'paid' },
      _sum: { amount: true },
    }),
    prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: startOfMonth } },
      _sum: { tokensUsed: true },
    }),
  ]);

  return {
    totalSchools,
    activeSchools,
    totalUsers,
    totalRevenue: revenueAgg._sum.amount || 0,
    monthlyAiTokensUsed: aiAgg._sum.tokensUsed || 0,
  };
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
};
