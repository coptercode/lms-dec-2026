const prisma = require('../../config/prisma');
const { AppError } = require('../../utils/errors');
const { assertParentOwnsStudent } = require('../../middleware/auth');
const {
  assertSchoolRecord,
  assertSectionInSchool,
  getTeacherAttendanceSectionIds,
  getParentLinkedScopes,
} = require('../../utils/ownership');
const { parsePagination, paginatedResponse } = require('../../utils/pagination');
const { logAudit } = require('../../utils/audit');

async function listAcademicYears(schoolId) {
  return prisma.academicYear.findMany({
    where: { schoolId },
    orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
  });
}

async function createAcademicYear(schoolId, data, actor, ipAddress) {
  if (data.endDate <= data.startDate) {
    throw new AppError(400, 'endDate must be after startDate');
  }

  const year = await prisma.$transaction(async (tx) => {
    if (data.isCurrent) {
      await tx.academicYear.updateMany({
        where: { schoolId, isCurrent: true },
        data: { isCurrent: false },
      });
    }
    return tx.academicYear.create({
      data: { schoolId, ...data },
    });
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ACADEMIC_YEAR_CREATED',
    entityType: 'AcademicYear',
    entityId: year.id,
    ipAddress,
  });

  return year;
}

async function updateAcademicYear(id, schoolId, data, actor, ipAddress) {
  const existing = await assertSchoolRecord('academicYear', id, schoolId, 'AcademicYear');
  const nextStart = data.startDate || existing.startDate;
  const nextEnd = data.endDate || existing.endDate;
  if (nextEnd <= nextStart) {
    throw new AppError(400, 'endDate must be after startDate');
  }

  const year = await prisma.$transaction(async (tx) => {
    if (data.isCurrent) {
      await tx.academicYear.updateMany({
        where: { schoolId, isCurrent: true, id: { not: id } },
        data: { isCurrent: false },
      });
    }
    return tx.academicYear.update({
      where: { id },
      data,
    });
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ACADEMIC_YEAR_UPDATED',
    entityType: 'AcademicYear',
    entityId: year.id,
    ipAddress,
  });

  return year;
}

async function listClassRooms(schoolId, query) {
  return prisma.classRoom.findMany({
    where: {
      schoolId,
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(query.gradeLevelId ? { gradeLevelId: query.gradeLevelId } : {}),
    },
    include: {
      gradeLevel: { select: { id: true, gradeNumber: true, name: true } },
      academicYear: { select: { id: true, name: true, isCurrent: true } },
      sections: {
        orderBy: { name: 'asc' },
        include: { classTeacher: { select: { id: true, fullName: true, email: true } } },
      },
    },
    orderBy: { name: 'asc' },
  });
}

async function createClassRoom(schoolId, data, actor, ipAddress) {
  await assertSchoolRecord('academicYear', data.academicYearId, schoolId, 'AcademicYear');
  const grade = await prisma.gradeLevel.findUnique({ where: { id: data.gradeLevelId }, select: { id: true } });
  if (!grade) throw new AppError(404, 'GradeLevel not found');

  const classRoom = await prisma.classRoom.create({
    data: { schoolId, ...data },
    include: {
      gradeLevel: { select: { id: true, gradeNumber: true, name: true } },
      academicYear: { select: { id: true, name: true } },
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'CLASSROOM_CREATED',
    entityType: 'ClassRoom',
    entityId: classRoom.id,
    ipAddress,
  });

  return classRoom;
}

async function updateClassRoom(id, schoolId, data, actor, ipAddress) {
  await assertSchoolRecord('classRoom', id, schoolId, 'ClassRoom');
  const classRoom = await prisma.classRoom.update({
    where: { id },
    data,
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'CLASSROOM_UPDATED',
    entityType: 'ClassRoom',
    entityId: classRoom.id,
    ipAddress,
  });

  return classRoom;
}

async function listSections(schoolId, query) {
  return prisma.section.findMany({
    where: {
      classRoom: {
        schoolId,
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      },
      ...(query.classRoomId ? { classRoomId: query.classRoomId } : {}),
    },
    include: {
      classRoom: { select: { id: true, name: true, gradeLevelId: true, academicYearId: true } },
      classTeacher: { select: { id: true, fullName: true, email: true } },
      _count: { select: { students: true } },
    },
    orderBy: { name: 'asc' },
  });
}

async function assertClassTeacherInSchool(classTeacherId, schoolId) {
  if (!classTeacherId) return;
  const teacher = await prisma.user.findFirst({
    where: { id: classTeacherId, schoolId, isActive: true },
    select: { id: true, role: true },
  });
  if (!teacher || !['teacher', 'super_admin'].includes(teacher.role)) {
    throw new AppError(400, 'classTeacherId must refer to an active faculty or admin account in this school');
  }
}

async function createSection(schoolId, data, actor, ipAddress) {
  await assertSchoolRecord('classRoom', data.classRoomId, schoolId, 'ClassRoom');
  await assertClassTeacherInSchool(data.classTeacherId, schoolId);

  const section = await prisma.section.create({
    data,
    include: { classTeacher: { select: { id: true, fullName: true, email: true } } },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'SECTION_CREATED',
    entityType: 'Section',
    entityId: section.id,
    ipAddress,
  });

  return section;
}

async function updateSection(id, schoolId, data, actor, ipAddress) {
  await assertSectionInSchool(id, schoolId);
  if (data.classTeacherId !== undefined) {
    await assertClassTeacherInSchool(data.classTeacherId, schoolId);
  }

  const section = await prisma.section.update({
    where: { id },
    data,
    include: { classTeacher: { select: { id: true, fullName: true, email: true } } },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'SECTION_UPDATED',
    entityType: 'Section',
    entityId: section.id,
    ipAddress,
  });

  return section;
}

async function analyzeRollover(schoolId, data) {
  if (data.sourceAcademicYearId === data.targetAcademicYearId) {
    throw new AppError(400, 'sourceAcademicYearId and targetAcademicYearId must be different');
  }

  const [school, sourceYear, targetYear, sourceRooms, targetRooms, students] = await Promise.all([
    prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, boardId: true } }),
    prisma.academicYear.findFirst({ where: { id: data.sourceAcademicYearId, schoolId } }),
    prisma.academicYear.findFirst({ where: { id: data.targetAcademicYearId, schoolId } }),
    prisma.classRoom.findMany({
      where: { schoolId, academicYearId: data.sourceAcademicYearId },
      include: { sections: true, gradeLevel: { select: { id: true, boardId: true, gradeNumber: true } } },
    }),
    prisma.classRoom.findMany({
      where: { schoolId, academicYearId: data.targetAcademicYearId },
      include: { sections: true },
    }),
    prisma.studentProfile.findMany({
      where: { schoolId },
      select: { id: true, admissionNo: true, sectionId: true, academicYearId: true },
    }),
  ]);

  if (!sourceYear) throw new AppError(404, 'Source academic year not found in this school');
  if (!targetYear) throw new AppError(404, 'Target academic year not found in this school');

  const sourceRoomById = new Map(sourceRooms.map((r) => [r.id, r]));
  const targetRoomByName = new Map(targetRooms.map((r) => [r.name.toLowerCase(), r]));
  const studentById = new Map(students.map((s) => [s.id, s]));

  const plannedRooms = [];
  const plannedSections = [];
  const plannedRoomNames = new Map();
  const errors = [];

  for (const mapping of data.classMappings || []) {
    const srcRoom = sourceRoomById.get(mapping.sourceClassRoomId);
    if (!srcRoom) {
      errors.push(`sourceClassRoomId ${mapping.sourceClassRoomId} not found in source academic year`);
      continue;
    }

    const targetGradeId = mapping.targetGradeLevelId || srcRoom.gradeLevelId;
    const grade = await prisma.gradeLevel.findUnique({
      where: { id: targetGradeId },
      select: { id: true, boardId: true, name: true },
    });
    if (!grade || grade.boardId !== school.boardId) {
      errors.push(`targetGradeLevelId ${targetGradeId} does not belong to school board`);
      continue;
    }

    const targetName = mapping.targetClassName || srcRoom.name;
    const existingTarget = targetRoomByName.get(targetName.toLowerCase());
    if (!existingTarget && !plannedRoomNames.has(targetName.toLowerCase())) {
      plannedRooms.push({
        sourceClassRoomId: srcRoom.id,
        name: targetName,
        gradeLevelId: targetGradeId,
        action: 'create',
      });
    }
    const sectionNames = new Set(existingTarget ? existingTarget.sections.map((s) => s.name.toLowerCase()) : []);
    if (mapping.cloneSections !== false) {
      for (const sec of srcRoom.sections) {
        if (!sectionNames.has(sec.name.toLowerCase())) {
          plannedSections.push({
            classRoomName: targetName,
            sectionName: sec.name,
            classTeacherId: sec.classTeacherId || null,
            action: 'create',
          });
          sectionNames.add(sec.name.toLowerCase());
        }
      }
    }
    plannedRoomNames.set(targetName.toLowerCase(), sectionNames);
  }

  const plannedPromotions = [];
  const seenStudents = new Set();
  for (const p of data.studentPromotions || []) {
    const stu = studentById.get(p.studentId);
    if (!stu) {
      errors.push(`studentId ${p.studentId} not found in this school`);
      continue;
    }
    if (seenStudents.has(p.studentId)) {
      errors.push(`Duplicate studentId ${p.studentId} in studentPromotions`);
      continue;
    }
    seenStudents.add(p.studentId);

    const existingTarget = targetRoomByName.get(p.targetClassName.toLowerCase());
    const existingSecExists = Boolean(
      existingTarget?.sections.some((s) => s.name.toLowerCase() === p.targetSectionName.toLowerCase())
    );
    const plannedSecSet = plannedRoomNames.get(p.targetClassName.toLowerCase());
    const willBeCreated = Boolean(plannedSecSet && plannedSecSet.has(p.targetSectionName.toLowerCase()));

    if (!existingSecExists && !willBeCreated) {
      errors.push(`Target section "${p.targetClassName} - ${p.targetSectionName}" does not exist in target year and will not be cloned`);
      continue;
    }

    plannedPromotions.push({
      studentId: stu.id,
      admissionNo: stu.admissionNo,
      targetClassName: p.targetClassName,
      targetSectionName: p.targetSectionName,
      rollNumber: p.rollNumber !== undefined ? p.rollNumber : undefined,
    });
  }

  return {
    sourceYear: { id: sourceYear.id, name: sourceYear.name },
    targetYear: { id: targetYear.id, name: targetYear.name },
    plannedRooms,
    plannedSections,
    plannedPromotions,
    errors,
  };
}

async function previewRollover(schoolId, data) {
  const analysis = await analyzeRollover(schoolId, data);
  return {
    valid: analysis.errors.length === 0,
    sourceYear: analysis.sourceYear,
    targetYear: analysis.targetYear,
    classRoomsToCreate: analysis.plannedRooms.length,
    sectionsToCreate: analysis.plannedSections.length,
    studentsToPromote: analysis.plannedPromotions.length,
    plannedRooms: analysis.plannedRooms,
    plannedSections: analysis.plannedSections,
    plannedPromotions: analysis.plannedPromotions,
    errors: analysis.errors,
  };
}

async function executeRollover(schoolId, data, actor, ipAddress) {
  const analysis = await analyzeRollover(schoolId, data);
  if (analysis.errors.length > 0) {
    throw new AppError(400, `Rollover validation failed: ${analysis.errors.join('; ')}`);
  }

  const result = await prisma.$transaction(async (tx) => {
    const targetRooms = await tx.classRoom.findMany({
      where: { schoolId, academicYearId: data.targetAcademicYearId },
      include: { sections: true },
    });
    const roomMap = new Map(targetRooms.map((r) => [r.name.toLowerCase(), r]));

    let classRoomsCreated = 0;
    let sectionsCreated = 0;
    let studentsPromoted = 0;
    let historyRecordsCreated = 0;

    for (const r of analysis.plannedRooms) {
      if (!roomMap.has(r.name.toLowerCase())) {
        const created = await tx.classRoom.create({
          data: {
            schoolId,
            academicYearId: data.targetAcademicYearId,
            gradeLevelId: r.gradeLevelId,
            name: r.name,
          },
          include: { sections: true },
        });
        roomMap.set(r.name.toLowerCase(), created);
        classRoomsCreated++;
      }
    }

    for (const s of analysis.plannedSections) {
      const room = roomMap.get(s.classRoomName.toLowerCase());
      if (!room) continue;
      const exists = room.sections.some((sec) => sec.name.toLowerCase() === s.sectionName.toLowerCase());
      if (!exists) {
        const createdSec = await tx.section.create({
          data: {
            classRoomId: room.id,
            name: s.sectionName,
            classTeacherId: s.classTeacherId,
          },
        });
        room.sections.push(createdSec);
        sectionsCreated++;
      }
    }

    for (const p of analysis.plannedPromotions) {
      const room = roomMap.get(p.targetClassName.toLowerCase());
      const sec = room?.sections.find((s) => s.name.toLowerCase() === p.targetSectionName.toLowerCase());
      if (!sec) {
        throw new AppError(400, `Target section "${p.targetClassName} - ${p.targetSectionName}" not found`);
      }

      const currentStudent = await tx.studentProfile.findUnique({
        where: { id: p.studentId },
        select: { id: true, academicYearId: true, sectionId: true, rollNumber: true },
      });

      // Preserve prior academic-year enrollment snapshot without ever overwriting existing history
      if (
        currentStudent &&
        currentStudent.academicYearId === data.sourceAcademicYearId &&
        currentStudent.sectionId
      ) {
        const existingSourceHistory = await tx.studentEnrollmentHistory.findUnique({
          where: {
            studentId_academicYearId: {
              studentId: p.studentId,
              academicYearId: data.sourceAcademicYearId,
            },
          },
          select: { id: true },
        });
        if (!existingSourceHistory) {
          await tx.studentEnrollmentHistory.create({
            data: {
              schoolId,
              studentId: p.studentId,
              academicYearId: data.sourceAcademicYearId,
              sectionId: currentStudent.sectionId,
              rollNumber: currentStudent.rollNumber,
              notes: `Preserved during rollover to ${analysis.targetYear.name}`,
            },
          });
          historyRecordsCreated++;
        }
      }

      const updatedStudent = await tx.studentProfile.update({
        where: { id: p.studentId },
        data: {
          academicYearId: data.targetAcademicYearId,
          sectionId: sec.id,
          ...(p.rollNumber !== undefined ? { rollNumber: p.rollNumber } : {}),
        },
        select: { rollNumber: true },
      });

      // Record target academic-year enrollment snapshot without overwriting existing history
      const existingTargetHistory = await tx.studentEnrollmentHistory.findUnique({
        where: {
          studentId_academicYearId: {
            studentId: p.studentId,
            academicYearId: data.targetAcademicYearId,
          },
        },
        select: { id: true },
      });
      if (!existingTargetHistory) {
        await tx.studentEnrollmentHistory.create({
          data: {
            schoolId,
            studentId: p.studentId,
            academicYearId: data.targetAcademicYearId,
            sectionId: sec.id,
            rollNumber: updatedStudent.rollNumber,
            notes: `Rolled over from ${analysis.sourceYear.name}`,
          },
        });
        historyRecordsCreated++;
      }

      studentsPromoted++;
    }

    if (data.setTargetAsCurrent) {
      await tx.academicYear.updateMany({
        where: { schoolId, isCurrent: true, id: { not: data.targetAcademicYearId } },
        data: { isCurrent: false },
      });
      await tx.academicYear.update({
        where: { id: data.targetAcademicYearId },
        data: { isCurrent: true },
      });
    }

    return { classRoomsCreated, sectionsCreated, studentsPromoted, historyRecordsCreated };
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    action: 'ACADEMIC_YEAR_ROLLOVER',
    entityType: 'AcademicYear',
    entityId: data.targetAcademicYearId,
    metadata: {
      sourceAcademicYearId: data.sourceAcademicYearId,
      targetAcademicYearId: data.targetAcademicYearId,
      setTargetAsCurrent: Boolean(data.setTargetAsCurrent),
      ...result,
    },
    ipAddress,
  });

  return {
    sourceYear: analysis.sourceYear,
    targetYear: analysis.targetYear,
    ...result,
    setTargetAsCurrent: Boolean(data.setTargetAsCurrent),
  };
}

async function listEnrollmentHistory(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const andClauses = [];

  if (query.academicYearId) andClauses.push({ academicYearId: query.academicYearId });
  if (query.sectionId) andClauses.push({ sectionId: query.sectionId });

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) return paginatedResponse([], 0, { page, limit });
    if (query.studentId && query.studentId !== actor.studentProfile.id) {
      throw new AppError(403, 'Students can only view their own enrollment history');
    }
    andClauses.push({ studentId: actor.studentProfile.id });
  } else if (actor.role === 'parent') {
    const { studentIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      andClauses.push({ studentId: query.studentId });
    } else if (studentIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    } else {
      andClauses.push({ studentId: { in: studentIds } });
    }
  } else if (actor.role === 'teacher') {
    const sectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (sectionIds.length === 0) return paginatedResponse([], 0, { page, limit });
    andClauses.push({
      OR: [
        { sectionId: { in: sectionIds } },
        { student: { sectionId: { in: sectionIds } } },
      ],
    });
    if (query.studentId) andClauses.push({ studentId: query.studentId });
  } else if (query.studentId) {
    andClauses.push({ studentId: query.studentId });
  }

  const where = { schoolId, ...(andClauses.length > 0 ? { AND: andClauses } : {}) };

  const [items, total] = await Promise.all([
    prisma.studentEnrollmentHistory.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ promotedAt: 'desc' }],
      include: {
        student: {
          select: {
            id: true,
            admissionNo: true,
            user: { select: { id: true, fullName: true } },
          },
        },
        academicYear: { select: { id: true, name: true, startDate: true, endDate: true } },
        section: {
          select: {
            id: true,
            name: true,
            classRoom: { select: { id: true, name: true, gradeLevelId: true } },
          },
        },
      },
    }),
    prisma.studentEnrollmentHistory.count({ where }),
  ]);

  return paginatedResponse(items, total, { page, limit });
}

async function listSubjectSelections(schoolId, query, actor) {
  const { page, limit, skip } = parsePagination(query);
  const andClauses = [];
  if (query.academicYearId) andClauses.push({ academicYearId: query.academicYearId });
  if (query.subjectId) andClauses.push({ subjectId: query.subjectId });
  if (query.status) andClauses.push({ status: query.status });

  if (actor.role === 'student') {
    if (!actor.studentProfile?.id) return paginatedResponse([], 0, { page, limit });
    if (query.studentId && query.studentId !== actor.studentProfile.id) {
      throw new AppError(403, 'Students can only view their own subject selections');
    }
    andClauses.push({ studentId: actor.studentProfile.id });
  } else if (actor.role === 'parent') {
    const { studentIds } = await getParentLinkedScopes(actor.id, schoolId);
    if (query.studentId) {
      await assertParentOwnsStudent(actor.id, query.studentId);
      andClauses.push({ studentId: query.studentId });
    } else if (studentIds.length === 0) {
      return paginatedResponse([], 0, { page, limit });
    } else {
      andClauses.push({ studentId: { in: studentIds } });
    }
  } else if (actor.role === 'teacher') {
    const sectionIds = await getTeacherAttendanceSectionIds(actor, schoolId);
    if (sectionIds.length === 0) return paginatedResponse([], 0, { page, limit });
    andClauses.push({ student: { sectionId: { in: sectionIds } } });
    if (query.studentId) andClauses.push({ studentId: query.studentId });
  } else if (query.studentId) {
    andClauses.push({ studentId: query.studentId });
  }

  const where = { schoolId, ...(andClauses.length > 0 ? { AND: andClauses } : {}) };
  const [items, total] = await Promise.all([
    prisma.studentSubjectSelection.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        student: { select: { id: true, admissionNo: true, user: { select: { id: true, fullName: true } } } },
        academicYear: { select: { id: true, name: true } },
        subject: { select: { id: true, name: true, code: true, gradeLevelId: true } },
      },
    }),
    prisma.studentSubjectSelection.count({ where }),
  ]);
  return paginatedResponse(items, total, { page, limit });
}

async function createSubjectSelection(schoolId, data, actor, ipAddress) {
  const [student, year, subject] = await Promise.all([
    assertSchoolRecord('studentProfile', data.studentId, schoolId, 'StudentProfile'),
    assertSchoolRecord('academicYear', data.academicYearId, schoolId, 'AcademicYear'),
    prisma.subject.findUnique({ where: { id: data.subjectId }, select: { id: true, schoolId: true, gradeLevelId: true, isArchived: true } }),
  ]);
  if (!subject || (subject.schoolId && subject.schoolId !== schoolId)) {
    throw new AppError(404, 'Subject not found for this school');
  }
  if (subject.isArchived) {
    throw new AppError(400, 'Cannot select an archived subject');
  }
  if (student.sectionId) {
    const sec = await prisma.section.findUnique({
      where: { id: student.sectionId },
      select: { classRoom: { select: { gradeLevelId: true } } },
    });
    if (sec && sec.classRoom.gradeLevelId !== subject.gradeLevelId) {
      throw new AppError(400, 'Subject grade level does not match student grade level');
    }
  }

  const existing = await prisma.studentSubjectSelection.findUnique({
    where: {
      studentId_academicYearId_subjectId: {
        studentId: data.studentId,
        academicYearId: year.id,
        subjectId: data.subjectId,
      },
    },
  });
  if (existing) {
    throw new AppError(409, 'Subject is already selected for this student and academic year');
  }

  const created = await prisma.studentSubjectSelection.create({
    data: {
      schoolId,
      studentId: data.studentId,
      academicYearId: year.id,
      subjectId: data.subjectId,
      status: 'active',
    },
    include: {
      subject: { select: { id: true, name: true, code: true } },
      academicYear: { select: { id: true, name: true } },
    },
  });

  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'SUBJECT_SELECTED',
    entityType: 'StudentSubjectSelection',
    entityId: created.id,
    metadata: { studentId: data.studentId, subjectId: data.subjectId, academicYearId: year.id },
    ipAddress,
  });

  return created;
}

async function updateSubjectSelection(id, schoolId, data, actor, ipAddress) {
  await assertSchoolRecord('studentSubjectSelection', id, schoolId, 'StudentSubjectSelection');
  const updated = await prisma.studentSubjectSelection.update({
    where: { id },
    data: { status: data.status },
  });
  await logAudit({
    schoolId,
    userId: actor.id,
    actorRole: actor.role,
    action: 'SUBJECT_SELECTION_UPDATED',
    entityType: 'StudentSubjectSelection',
    entityId: id,
    metadata: { status: data.status },
    ipAddress,
  });
  return updated;
}

module.exports = {
  listAcademicYears,
  createAcademicYear,
  updateAcademicYear,
  listClassRooms,
  createClassRoom,
  updateClassRoom,
  listSections,
  createSection,
  updateSection,
  previewRollover,
  executeRollover,
  listEnrollmentHistory,
  listSubjectSelections,
  createSubjectSelection,
  updateSubjectSelection,
};
