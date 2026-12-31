const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { encryptField } = require('../../src/utils/crypto');
const { getStorageDriver } = require('../../src/modules/files/storage');

function createRunId() {
  return `it_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function generateTestPassword() {
  return `Tp!${crypto.randomBytes(10).toString('base64url')}9`;
}

function createTracker() {
  return {
    boardIds: new Set(),
    schoolIds: new Set(),
    userIds: new Set(),
    subjectIds: new Set(),
    catalogIds: new Set(),
    assessmentIds: new Set(),
    assignmentIds: new Set(),
    planIds: new Set(),
    extraUserIdsByEmail: new Set(),
  };
}

/**
 * Deletes ONLY records associated with IDs registered in tracker,
 * in foreign-key-safe order. Never truncates or deletes pre-existing records.
 */
async function cleanupTracked(prisma, tracker) {
  if (tracker.extraUserIdsByEmail.size > 0) {
    const found = await prisma.user.findMany({
      where: { email: { in: [...tracker.extraUserIdsByEmail] } },
      select: { id: true },
    });
    for (const u of found) tracker.userIds.add(u.id);
  }

  const schoolIds = [...tracker.schoolIds];
  const userIds = [...tracker.userIds];
  const subjectIds = [...tracker.subjectIds];
  const boardIds = [...tracker.boardIds];

  // Collect all users belonging to tracked schools (in case tests registered additional users)
  if (schoolIds.length > 0) {
    const schoolUsers = await prisma.user.findMany({
      where: { schoolId: { in: schoolIds } },
      select: { id: true },
    });
    for (const u of schoolUsers) userIds.push(u.id);
  }
  const uniqueUserIds = [...new Set(userIds)];

  // 1. Audit logs, notifications & password reset tokens
  if (schoolIds.length > 0 || uniqueUserIds.length > 0) {
    if (uniqueUserIds.length > 0) {
      await prisma.passwordResetToken.deleteMany({
        where: {
          OR: [
            { userId: { in: uniqueUserIds } },
            { createdById: { in: uniqueUserIds } },
          ],
        },
      });
    }
    await prisma.importJob.deleteMany({
      where: {
        OR: [
          ...(schoolIds.length > 0 ? [{ schoolId: { in: schoolIds } }] : []),
          ...(uniqueUserIds.length > 0 ? [{ createdById: { in: uniqueUserIds } }] : []),
        ],
      },
    });
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "AuditLog" DISABLE TRIGGER trg_audit_log_no_update_delete');
      await tx.auditLog.deleteMany({
        where: {
          OR: [
            ...(schoolIds.length > 0 ? [{ schoolId: { in: schoolIds } }] : []),
            ...(uniqueUserIds.length > 0 ? [{ userId: { in: uniqueUserIds } }] : []),
          ],
        },
      });
      await tx.$executeRawUnsafe('ALTER TABLE "AuditLog" ENABLE TRIGGER trg_audit_log_no_update_delete');
    });
    await prisma.notification.deleteMany({
      where: {
        OR: [
          ...(schoolIds.length > 0 ? [{ schoolId: { in: schoolIds } }] : []),
          ...(uniqueUserIds.length > 0 ? [{ userId: { in: uniqueUserIds } }] : []),
        ],
      },
    });
  }

  // 2. School-scoped communication & content referencing users with non-cascading FKs
  if (schoolIds.length > 0) {
    await prisma.message.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.announcement.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.liveClass.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.studentAttendance.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.teacherAttendance.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.timetableSlot.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.holiday.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.calendarEvent.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.aiTutorMessage.deleteMany({ where: { session: { schoolId: { in: schoolIds } } } });
    await prisma.aiTutorSession.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.aiVideo.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.lessonPlan.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.studyMaterial.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.assignmentSubmission.deleteMany({ where: { assignment: { schoolId: { in: schoolIds } } } });
    await prisma.assignment.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.questionResponse.deleteMany({ where: { attempt: { assessment: { schoolId: { in: schoolIds } } } } });
    await prisma.assessmentAttempt.deleteMany({ where: { assessment: { schoolId: { in: schoolIds } } } });
    await prisma.question.deleteMany({ where: { assessment: { schoolId: { in: schoolIds } } } });
    await prisma.assessment.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.questionBankItem.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.chapterProgression.deleteMany({ where: { student: { schoolId: { in: schoolIds } } } });
    await prisma.teacherSubjectAssignment.deleteMany({ where: { teacher: { schoolId: { in: schoolIds } } } });
    await prisma.parentStudent.deleteMany({ where: { student: { schoolId: { in: schoolIds } } } });
    await prisma.aiUsageLog.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.paymentRecord.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.schoolSubscription.deleteMany({ where: { schoolId: { in: schoolIds } } });
    const storedFiles = await prisma.storedFile.findMany({
      where: { schoolId: { in: schoolIds } },
      select: { id: true, storageDriver: true, storageKey: true },
    });
    if (storedFiles.length > 0) {
      await prisma.storedFile.deleteMany({ where: { schoolId: { in: schoolIds } } });
      for (const sf of storedFiles) {
        await getStorageDriver(sf.storageDriver).delete(sf.storageKey).catch(() => {});
      }
    }
    await prisma.schoolSubjectConfig.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.studentProfile.deleteMany({ where: { schoolId: { in: schoolIds } } });
    await prisma.teacherProfile.deleteMany({ where: { schoolId: { in: schoolIds } } });
  }

  // 3. Curriculum versions / Subjects / Chapters / Topics / ExamPatterns
  if (subjectIds.length > 0 || schoolIds.length > 0 || boardIds.length > 0 || uniqueUserIds.length > 0) {
    const cvOr = [];
    if (schoolIds.length > 0) cvOr.push({ schoolId: { in: schoolIds } });
    if (boardIds.length > 0) cvOr.push({ boardId: { in: boardIds } });
    if (uniqueUserIds.length > 0) cvOr.push({ createdById: { in: uniqueUserIds } });
    if (cvOr.length > 0) {
      await prisma.curriculumVersion.deleteMany({ where: { OR: cvOr } });
    }
  }
  if (subjectIds.length > 0 || schoolIds.length > 0) {
    const subjectWhere = {
      OR: [
        ...(subjectIds.length > 0 ? [{ id: { in: subjectIds } }] : []),
        ...(schoolIds.length > 0 ? [{ schoolId: { in: schoolIds } }] : []),
      ],
    };
    await prisma.examPattern.deleteMany({ where: { subject: subjectWhere } });
    await prisma.schoolSubjectConfig.deleteMany({ where: { subject: subjectWhere } });
    await prisma.subject.deleteMany({ where: subjectWhere });
  }
  if (tracker.catalogIds?.size > 0) {
    await prisma.subjectCatalog.deleteMany({ where: { id: { in: [...tracker.catalogIds] } } });
  }

  // 4. Delete tracked schools (cascades academicYears, classRooms, sections)
  if (schoolIds.length > 0) {
    await prisma.school.deleteMany({ where: { id: { in: schoolIds } } });
  }

  // 5. Delete tracked users (including global super_admins created by tests)
  if (uniqueUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: uniqueUserIds } } });
  }

  // 6. Delete tracked boards (cascades gradeLevels and any remaining board examPatterns/subjects)
  if (boardIds.length > 0) {
    await prisma.board.deleteMany({ where: { id: { in: boardIds } } });
  }

  // 7. Delete tracked subscription plans
  if (tracker.planIds.size > 0) {
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: [...tracker.planIds] } } });
  }
}

async function loginAs(app, email, password) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  const token = res.body?.data?.token;
  if (res.status !== 200 || !token) {
    throw new Error(`Login failed for test user ${email} (status ${res.status})`);
  }
  return token;
}

/**
 * Seeds a completely isolated school environment with all 6 roles.
 * If board/grade10/superAdmin are passed, reuses them; otherwise creates fresh ones.
 */
async function seedSchoolContext(prisma, tracker, label, shared = {}) {
  const runId = `${createRunId()}_${label.toLowerCase()}`;
  const password = shared.password || generateTestPassword();
  const passwordHash = shared.passwordHash || (await bcrypt.hash(password, 4));

  let board = shared.board;
  let grade10 = shared.grade10;
  let grade9 = shared.grade9;

  if (!board) {
    board = await prisma.board.create({
      data: {
        name: `Test Board ${runId}`,
        code: `TB_${runId.slice(-16).toUpperCase()}`,
        description: 'Isolated integration test board',
      },
    });
    tracker.boardIds.add(board.id);

    grade9 = await prisma.gradeLevel.create({
      data: { boardId: board.id, gradeNumber: 9, name: 'Class 9' },
    });
    grade10 = await prisma.gradeLevel.create({
      data: { boardId: board.id, gradeNumber: 10, name: 'Class 10' },
    });
  }

  let superAdmin = shared.superAdmin;
  if (!superAdmin) {
    superAdmin = await prisma.user.create({
      data: {
        email: `superadmin_${runId}@lms-test.local`,
        passwordHash,
        fullName: `Super Admin ${label}`,
        role: 'super_admin',
        phone: encryptField('+91-9000000099'),
      },
    });
    tracker.userIds.add(superAdmin.id);
  }

  const school = await prisma.school.create({
    data: {
      name: `Test School ${runId}`,
      code: `SCH_${runId.slice(-16).toUpperCase()}`,
      boardId: board.id,
      address: encryptField(`1 Test Way, ${label}`),
      phone: encryptField('+91-44-11112222'),
    },
  });
  tracker.schoolIds.add(school.id);

  const academicYear = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: '2026-2027',
      startDate: new Date('2026-04-01'),
      endDate: new Date('2027-03-31'),
      isCurrent: true,
    },
  });

  const classRoom = await prisma.classRoom.create({
    data: {
      schoolId: school.id,
      gradeLevelId: grade10.id,
      academicYearId: academicYear.id,
      name: 'Class 10',
    },
  });

  const sectionA = await prisma.section.create({
    data: { classRoomId: classRoom.id, name: 'A' },
  });
  const sectionB = await prisma.section.create({
    data: { classRoomId: classRoom.id, name: 'B' },
  });

  const schoolAdmin = await prisma.user.create({
    data: {
      email: `schooladmin_${runId}@lms-test.local`,
      passwordHash,
      fullName: `School Admin ${label}`,
      role: 'school_admin',
      schoolId: school.id,
      phone: encryptField('+91-9000000010'),
    },
  });
  tracker.userIds.add(schoolAdmin.id);

  const coordinator = await prisma.user.create({
    data: {
      email: `coordinator_${runId}@lms-test.local`,
      passwordHash,
      fullName: `Coordinator ${label}`,
      role: 'academic_coordinator',
      schoolId: school.id,
    },
  });
  tracker.userIds.add(coordinator.id);

  const teacherUser = await prisma.user.create({
    data: {
      email: `teacher_${runId}@lms-test.local`,
      passwordHash,
      fullName: `Teacher ${label}`,
      role: 'teacher',
      schoolId: school.id,
      phone: encryptField('+91-9000000020'),
    },
  });
  tracker.userIds.add(teacherUser.id);

  const teacherProfile = await prisma.teacherProfile.create({
    data: {
      userId: teacherUser.id,
      schoolId: school.id,
      employeeCode: `EMP_${runId.slice(-12)}`,
      qualification: 'M.Sc.',
    },
  });

  const studentUser = await prisma.user.create({
    data: {
      email: `student_${runId}@lms-test.local`,
      passwordHash,
      fullName: `Student A ${label}`,
      role: 'student',
      schoolId: school.id,
      phone: encryptField('+91-9000000030'),
    },
  });
  tracker.userIds.add(studentUser.id);

  const studentProfile = await prisma.studentProfile.create({
    data: {
      userId: studentUser.id,
      schoolId: school.id,
      sectionId: sectionA.id,
      academicYearId: academicYear.id,
      admissionNo: `ADM_${runId.slice(-12)}_1`,
      rollNumber: '10A-01',
      guardianContact: encryptField('+91-9000000040'),
    },
  });

  const student2User = await prisma.user.create({
    data: {
      email: `student2_${runId}@lms-test.local`,
      passwordHash,
      fullName: `Student B ${label}`,
      role: 'student',
      schoolId: school.id,
    },
  });
  tracker.userIds.add(student2User.id);

  const student2Profile = await prisma.studentProfile.create({
    data: {
      userId: student2User.id,
      schoolId: school.id,
      sectionId: sectionB.id,
      academicYearId: academicYear.id,
      admissionNo: `ADM_${runId.slice(-12)}_2`,
      rollNumber: '10B-01',
    },
  });

  const parentUser = await prisma.user.create({
    data: {
      email: `parent_${runId}@lms-test.local`,
      passwordHash,
      fullName: `Parent ${label}`,
      role: 'parent',
      schoolId: school.id,
    },
  });
  tracker.userIds.add(parentUser.id);

  await prisma.parentStudent.create({
    data: {
      parentId: parentUser.id,
      studentId: studentProfile.id,
      relationship: 'father',
    },
  });

  const subject = await prisma.subject.create({
    data: {
      gradeLevelId: grade10.id,
      schoolId: school.id,
      name: `Mathematics ${label}`,
      code: `MTH_${runId.slice(-10).toUpperCase()}`,
      description: 'Test math subject',
    },
  });
  tracker.subjectIds.add(subject.id);

  const chapter1 = await prisma.chapter.create({
    data: {
      subjectId: subject.id,
      title: 'Chapter 1: Real Numbers',
      orderIndex: 1,
    },
  });
  const chapter2 = await prisma.chapter.create({
    data: {
      subjectId: subject.id,
      title: 'Chapter 2: Polynomials',
      orderIndex: 2,
    },
  });
  const chapter3 = await prisma.chapter.create({
    data: {
      subjectId: subject.id,
      title: 'Chapter 3: Linear Equations',
      orderIndex: 3,
    },
  });

  const topic1 = await prisma.topic.create({
    data: {
      chapterId: chapter1.id,
      title: 'Prime Factorization',
      orderIndex: 1,
    },
  });

  await prisma.chapterProgression.createMany({
    data: [
      { studentId: studentProfile.id, chapterId: chapter1.id, status: 'unlocked', unlockedAt: new Date() },
      { studentId: studentProfile.id, chapterId: chapter2.id, status: 'locked' },
      { studentId: studentProfile.id, chapterId: chapter3.id, status: 'locked' },
    ],
  });

  await prisma.teacherSubjectAssignment.create({
    data: {
      teacherId: teacherProfile.id,
      sectionId: sectionA.id,
      subjectId: subject.id,
      academicYearId: academicYear.id,
    },
  });

  return {
    runId,
    password,
    passwordHash,
    board,
    grade9,
    grade10,
    school,
    academicYear,
    classRoom,
    sectionA,
    sectionB,
    subject,
    chapter1,
    chapter2,
    chapter3,
    topic1,
    users: {
      superAdmin,
      schoolAdmin,
      coordinator,
      teacher: teacherUser,
      student: studentUser,
      student2: student2User,
      parent: parentUser,
    },
    profiles: {
      teacher: teacherProfile,
      student: studentProfile,
      student2: student2Profile,
    },
  };
}

module.exports = {
  createRunId,
  generateTestPassword,
  createTracker,
  cleanupTracked,
  loginAs,
  seedSchoolContext,
};
