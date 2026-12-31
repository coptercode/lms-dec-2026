const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { decryptField } = require('../../utils/crypto');
const { serializeCsv, buildXlsxBuffer } = require('../../utils/csv');

function assertSchoolReportAccess(schoolId, actor) {
  if (actor.role !== 'super_admin' && actor.schoolId !== schoolId) {
    throw new AppError(403, 'Access denied to reports for another school');
  }
}

async function getSchoolReportSummary(schoolId, actor) {
  assertSchoolReportAccess(schoolId, actor);

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    include: { board: { select: { id: true, name: true, code: true, isActive: true } } },
  });
  if (!school) throw new AppError(404, 'School not found');

  const [
    studentsTotal,
    studentsActive,
    teachersTotal,
    teachersActive,
    parentsTotal,
    academicYearsCount,
    classRoomsCount,
    sectionsCount,
    subjectsCount,
    publishedAssessmentsCount,
    assignmentsCount,
    storageAgg,
    attendanceGrouped,
  ] = await Promise.all([
    prisma.studentProfile.count({ where: { schoolId } }),
    prisma.studentProfile.count({ where: { schoolId, user: { isActive: true } } }),
    prisma.teacherProfile.count({ where: { schoolId } }),
    prisma.teacherProfile.count({ where: { schoolId, user: { isActive: true } } }),
    prisma.user.count({ where: { schoolId, role: 'parent' } }),
    prisma.academicYear.count({ where: { schoolId } }),
    prisma.classRoom.count({ where: { schoolId } }),
    prisma.section.count({ where: { classRoom: { schoolId } } }),
    prisma.subject.count({
      where: {
        isArchived: false,
        gradeLevel: { boardId: school.boardId },
        OR: [{ schoolId }, { schoolId: null }],
      },
    }),
    prisma.assessment.count({ where: { schoolId, isPublished: true } }),
    prisma.assignment.count({ where: { schoolId } }),
    prisma.storedFile.aggregate({ where: { schoolId }, _sum: { sizeBytes: true } }),
    prisma.studentAttendance.groupBy({
      by: ['status'],
      where: { schoolId },
      _count: { status: true },
    }),
  ]);

  const attCounts = { present: 0, absent: 0, late: 0, excused: 0 };
  let attTotal = 0;
  for (const row of attendanceGrouped) {
    attCounts[row.status] = row._count.status;
    attTotal += row._count.status;
  }
  const attendancePercentage =
    attTotal > 0 ? Math.round(((attCounts.present + attCounts.late) / attTotal) * 10000) / 100 : 0;

  return {
    school: { id: school.id, name: school.name, code: school.code, board: school.board, isActive: school.isActive },
    users: {
      studentsTotal,
      studentsActive,
      teachersTotal,
      teachersActive,
      parentsTotal,
    },
    academics: {
      academicYearsCount,
      classRoomsCount,
      sectionsCount,
      subjectsCount,
      publishedAssessmentsCount,
      assignmentsCount,
    },
    attendance: {
      totalRecords: attTotal,
      counts: attCounts,
      attendancePercentage,
    },
    storage: {
      usedBytes: storageAgg._sum.sizeBytes || 0,
      limitMb: school.storageLimitMb,
    },
  };
}

async function exportSchoolReport(schoolId, type, format = 'csv', actor) {
  assertSchoolReportAccess(schoolId, actor);

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, code: true, boardId: true },
  });
  if (!school) throw new AppError(404, 'School not found');

  let headers = [];
  let rows = [];
  let baseName = `${school.code}_${type}`;

  if (type === 'students') {
    const list = await prisma.studentProfile.findMany({
      where: { schoolId },
      orderBy: [{ admissionNo: 'asc' }],
      include: {
        user: { select: { fullName: true, email: true, phone: true, isActive: true } },
        section: { include: { classRoom: { select: { name: true } } } },
        academicYear: { select: { name: true } },
      },
    });
    headers = ['FullName', 'Email', 'AdmissionNo', 'RollNumber', 'ClassRoom', 'Section', 'AcademicYear', 'Phone', 'GuardianContact', 'Active'];
    rows = list.map((s) => [
      s.user.fullName,
      s.user.email,
      s.admissionNo,
      s.rollNumber || '',
      s.section?.classRoom?.name || '',
      s.section?.name || '',
      s.academicYear?.name || '',
      decryptField(s.user.phone) || '',
      decryptField(s.guardianContact) || '',
      s.user.isActive ? 'yes' : 'no',
    ]);
  } else if (type === 'teachers') {
    const list = await prisma.teacherProfile.findMany({
      where: { schoolId },
      orderBy: [{ employeeCode: 'asc' }],
      include: { user: { select: { fullName: true, email: true, phone: true, isActive: true } } },
    });
    headers = ['FullName', 'Email', 'EmployeeCode', 'Qualification', 'Phone', 'Active'];
    rows = list.map((t) => [
      t.user.fullName,
      t.user.email,
      t.employeeCode,
      t.qualification || '',
      decryptField(t.user.phone) || '',
      t.user.isActive ? 'yes' : 'no',
    ]);
  } else if (type === 'enrollments') {
    const sections = await prisma.section.findMany({
      where: { classRoom: { schoolId } },
      include: {
        classRoom: { include: { gradeLevel: { select: { gradeNumber: true, name: true } }, academicYear: { select: { name: true } } } },
        classTeacher: { select: { fullName: true } },
        _count: { select: { students: true } },
      },
      orderBy: [{ classRoom: { name: 'asc' } }, { name: 'asc' }],
    });
    headers = ['AcademicYear', 'Grade', 'ClassRoom', 'Section', 'ClassTeacher', 'StudentCount'];
    rows = sections.map((s) => [
      s.classRoom.academicYear.name,
      s.classRoom.gradeLevel.name,
      s.classRoom.name,
      s.name,
      s.classTeacher?.fullName || '',
      s._count.students,
    ]);
  } else if (type === 'teacher-assignments') {
    const list = await prisma.teacherSubjectAssignment.findMany({
      where: { teacher: { schoolId } },
      include: {
        academicYear: { select: { name: true } },
        teacher: { select: { employeeCode: true, user: { select: { fullName: true } } } },
        section: { include: { classRoom: { select: { name: true } } } },
        subject: { select: { code: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
    headers = ['AcademicYear', 'TeacherName', 'EmployeeCode', 'ClassRoom', 'Section', 'SubjectCode', 'SubjectName'];
    rows = list.map((a) => [
      a.academicYear.name,
      a.teacher.user.fullName,
      a.teacher.employeeCode,
      a.section.classRoom.name,
      a.section.name,
      a.subject.code,
      a.subject.name,
    ]);
  } else if (type === 'curriculum') {
    const subjects = await prisma.subject.findMany({
      where: {
        gradeLevel: { boardId: school.boardId },
        OR: [{ schoolId }, { schoolId: null }],
      },
      include: {
        gradeLevel: { select: { gradeNumber: true, board: { select: { code: true } } } },
        chapters: {
          orderBy: { orderIndex: 'asc' },
          include: { topics: { orderBy: { orderIndex: 'asc' } } },
        },
      },
      orderBy: [{ gradeLevel: { gradeNumber: 'asc' } }, { code: 'asc' }],
    });
    headers = [
      'BoardCode',
      'GradeNumber',
      'Scope',
      'SubjectCode',
      'SubjectName',
      'CurriculumVersion',
      'ChapterOrderIndex',
      'ChapterTitle',
      'TopicOrderIndex',
      'TopicTitle',
      'LearningObjectives',
      'Archived',
    ];
    for (const sub of subjects) {
      const scope = sub.schoolId ? 'school' : 'global';
      if (sub.chapters.length === 0) {
        rows.push([sub.gradeLevel.board.code, sub.gradeLevel.gradeNumber, scope, sub.code, sub.name, sub.curriculumVersion, '', '', '', '', '', sub.isArchived ? 'yes' : 'no']);
      } else {
        for (const ch of sub.chapters) {
          if (ch.topics.length === 0) {
            rows.push([sub.gradeLevel.board.code, sub.gradeLevel.gradeNumber, scope, sub.code, sub.name, sub.curriculumVersion, ch.orderIndex, ch.title, '', '', '', ch.isArchived || sub.isArchived ? 'yes' : 'no']);
          } else {
            for (const tp of ch.topics) {
              rows.push([
                sub.gradeLevel.board.code,
                sub.gradeLevel.gradeNumber,
                scope,
                sub.code,
                sub.name,
                sub.curriculumVersion,
                ch.orderIndex,
                ch.title,
                tp.orderIndex,
                tp.title,
                (tp.learningObjectives || []).join(' | '),
                tp.isArchived || ch.isArchived || sub.isArchived ? 'yes' : 'no',
              ]);
            }
          }
        }
      }
    }
  } else {
    throw new AppError(400, `Unsupported report type "${type}"`);
  }

  const safeBase = baseName.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (format === 'xlsx') {
    const buffer = await buildXlsxBuffer(type, headers, rows);
    return {
      filename: `${safeBase}.xlsx`,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    };
  }
  return {
    filename: `${safeBase}.csv`,
    contentType: 'text/csv; charset=utf-8',
    buffer: Buffer.from(serializeCsv(headers, rows), 'utf8'),
  };
}

module.exports = {
  getSchoolReportSummary,
  exportSchoolReport,
};
