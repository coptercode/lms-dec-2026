const prisma = require('../config/prisma');
const { AppError } = require('./errors');

/**
 * Verifies that a record exists in Prisma and belongs to the expected schoolId.
 */
async function assertSchoolRecord(modelName, id, schoolId, label = 'Record') {
  if (!schoolId) {
    throw new AppError(400, 'schoolId is required for this operation');
  }
  const delegate = prisma[modelName];
  if (!delegate) {
    throw new Error(`Unknown Prisma model: ${modelName}`);
  }
  const record = await delegate.findFirst({
    where: { id, schoolId },
  });
  if (!record) {
    throw new AppError(404, `${label} not found`);
  }
  return record;
}

/**
 * Verifies that a section exists and belongs to the expected schoolId via its classRoom.
 */
async function assertSectionInSchool(sectionId, schoolId) {
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    include: { classRoom: { select: { schoolId: true, gradeLevelId: true, academicYearId: true } } },
  });
  if (!section || section.classRoom.schoolId !== schoolId) {
    throw new AppError(404, 'Section not found in this school');
  }
  return section;
}

/**
 * Ensures teachers are assigned to teach the given subject in the given section & academic year.
 * super_admin (Admin) is permitted within schoolId.
 */
async function assertTeacherAssignedToSectionSubject(actor, schoolId, { sectionId, subjectId }, message = 'You are not assigned to teach this subject for this section') {
  if (actor.role !== 'teacher') {
    return;
  }
  if (!actor.teacherProfile?.id) {
    throw new AppError(403, 'Teacher profile not found');
  }
  if (!sectionId || !subjectId) {
    throw new AppError(403, message);
  }

  const section = await assertSectionInSchool(sectionId, schoolId);
  const assignment = await prisma.teacherSubjectAssignment.findFirst({
    where: {
      teacherId: actor.teacherProfile.id,
      sectionId,
      subjectId,
      academicYearId: section.classRoom.academicYearId,
      teacher: { schoolId },
    },
    select: { id: true },
  });

  if (!assignment) {
    throw new AppError(403, message);
  }
}

async function assertTeacherCanGrade(actor, schoolId, scope, message) {
  return assertTeacherAssignedToSectionSubject(actor, schoolId, scope, message);
}

/**
 * Ensures teachers are authorized for an assessment (section-specific or subject-wide).
 * super_admin (Admin) is permitted within schoolId.
 */
async function assertTeacherCanAccessAssessment(
  actor,
  schoolId,
  { sectionId, subjectId },
  message = 'You are not assigned to teach this subject for this section'
) {
  if (actor.role !== 'teacher') {
    return;
  }
  if (!actor.teacherProfile?.id) {
    throw new AppError(403, 'Teacher profile not found');
  }
  if (!subjectId) {
    throw new AppError(403, message);
  }
  if (sectionId) {
    return assertTeacherAssignedToSectionSubject(actor, schoolId, { sectionId, subjectId }, message);
  }

  const assignments = await prisma.teacherSubjectAssignment.findMany({
    where: {
      teacherId: actor.teacherProfile.id,
      subjectId,
      teacher: { schoolId },
      section: { classRoom: { schoolId } },
    },
    select: {
      academicYearId: true,
      section: { select: { classRoom: { select: { academicYearId: true } } } },
    },
  });

  const hasActiveAssignment = assignments.some(
    (a) => a.academicYearId === a.section.classRoom.academicYearId
  );
  if (!hasActiveAssignment) {
    throw new AppError(403, message);
  }
}

/**
 * Resolves active (sectionId, subjectId) teaching assignments for a teacher within schoolId.
 */
async function getTeacherAssignedScopes(teacherProfileId, schoolId) {
  if (!teacherProfileId) {
    return { sectionIds: [], subjectIds: [], pairs: [] };
  }
  const assignments = await prisma.teacherSubjectAssignment.findMany({
    where: {
      teacherId: teacherProfileId,
      teacher: { schoolId },
      section: { classRoom: { schoolId } },
    },
    select: {
      sectionId: true,
      subjectId: true,
      academicYearId: true,
      section: { select: { classRoom: { select: { academicYearId: true } } } },
    },
  });

  const sectionIds = new Set();
  const subjectIds = new Set();
  const pairs = [];
  const pairKeys = new Set();

  for (const a of assignments) {
    if (a.academicYearId !== a.section.classRoom.academicYearId) continue;
    sectionIds.add(a.sectionId);
    subjectIds.add(a.subjectId);
    const key = `${a.sectionId}:${a.subjectId}`;
    if (!pairKeys.has(key)) {
      pairKeys.add(key);
      pairs.push({ sectionId: a.sectionId, subjectId: a.subjectId });
    }
  }

  return {
    sectionIds: [...sectionIds],
    subjectIds: [...subjectIds],
    pairs,
  };
}

/**
 * Resolves section IDs a teacher may access for attendance & timetable scoping:
 * union of active TeacherSubjectAssignment sections and sections where user is classTeacher.
 */
async function getTeacherAttendanceSectionIds(actor, schoolId) {
  if (!actor?.id) return [];
  const [{ sectionIds }, classTeacherSections] = await Promise.all([
    getTeacherAssignedScopes(actor.teacherProfile?.id, schoolId),
    prisma.section.findMany({
      where: {
        classTeacherId: actor.id,
        classRoom: { schoolId },
      },
      select: { id: true },
    }),
  ]);
  return [...new Set([...sectionIds, ...classTeacherSections.map((s) => s.id)])];
}

/**
 * Resolves a student's verified sectionId and gradeLevelId within schoolId.
 */
async function getStudentScope(studentProfile, schoolId) {
  if (!studentProfile?.id || !studentProfile?.sectionId) {
    return { sectionId: null, gradeLevelId: null };
  }
  const section = await prisma.section.findUnique({
    where: { id: studentProfile.sectionId },
    select: {
      id: true,
      classRoom: { select: { schoolId: true, gradeLevelId: true } },
    },
  });
  if (!section || section.classRoom.schoolId !== schoolId) {
    return { sectionId: null, gradeLevelId: null };
  }
  return {
    sectionId: section.id,
    gradeLevelId: section.classRoom.gradeLevelId,
  };
}

/**
 * Resolves linked children's student IDs, section IDs, and grade level IDs for a parent within schoolId.
 */
async function getParentLinkedScopes(parentUserId, schoolId) {
  const links = await prisma.parentStudent.findMany({
    where: {
      parentId: parentUserId,
      status: 'approved',
      student: { schoolId },
    },
    select: {
      student: {
        select: {
          id: true,
          sectionId: true,
          section: {
            select: {
              classRoom: { select: { gradeLevelId: true } },
            },
          },
        },
      },
    },
  });

  const studentIds = [];
  const sectionIds = new Set();
  const gradeLevelIds = new Set();

  for (const link of links) {
    studentIds.push(link.student.id);
    if (link.student.sectionId) sectionIds.add(link.student.sectionId);
    const gradeLevelId = link.student.section?.classRoom?.gradeLevelId;
    if (gradeLevelId) gradeLevelIds.add(gradeLevelId);
  }

  return {
    studentIds,
    sectionIds: [...sectionIds],
    gradeLevelIds: [...gradeLevelIds],
  };
}

module.exports = {
  assertSchoolRecord,
  assertSectionInSchool,
  assertTeacherAssignedToSectionSubject,
  assertTeacherCanGrade,
  assertTeacherCanAccessAssessment,
  getTeacherAssignedScopes,
  getTeacherAttendanceSectionIds,
  getStudentScope,
  getParentLinkedScopes,
};
