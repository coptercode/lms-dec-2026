require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const { encryptField } = require('../src/utils/crypto');

const prisma = new PrismaClient();

async function main() {
  const seedPassword = process.env.SEED_PASSWORD;
  if (!seedPassword || seedPassword.trim().length < 8) {
    throw new Error(
      'SEED_PASSWORD environment variable is required (minimum 8 characters) to run prisma/seed.js'
    );
  }

  const passwordHash = await bcrypt.hash(seedPassword, 10);

  // 1. Seed Boards and Grades 9-12
  const boardsData = [
    { name: 'Tamil Nadu State Board', code: 'TN_STATE', description: 'Tamil Nadu State Board of School Examination' },
    { name: 'CBSE', code: 'CBSE', description: 'Central Board of Secondary Education' },
    { name: 'ICSE', code: 'ICSE', description: 'Indian Certificate of Secondary Education' },
    { name: 'ISC', code: 'ISC', description: 'Indian School Certificate' },
  ];

  const boards = {};
  for (const b of boardsData) {
    const board = await prisma.board.upsert({
      where: { code: b.code },
      update: { name: b.name, description: b.description },
      create: b,
    });
    boards[b.code] = board;

    for (const gradeNumber of [9, 10, 11, 12]) {
      await prisma.gradeLevel.upsert({
        where: { boardId_gradeNumber: { boardId: board.id, gradeNumber } },
        update: {},
        create: {
          boardId: board.id,
          gradeNumber,
          name: `Class ${gradeNumber}`,
        },
      });
    }
  }

  // 2. Seed Subscription Plans
  const standardPlan = await prisma.subscriptionPlan.upsert({
    where: { name: 'Standard School Plan' },
    update: {},
    create: {
      name: 'Standard School Plan',
      maxStudents: 1000,
      maxTeachers: 100,
      storageLimitMb: 5120,
      aiTokenLimit: 500000,
      priceMonthly: 9999,
      features: { aiTutor: true, aiVideos: true, analytics: true },
    },
  });

  // 3. Seed Super Admin
  await prisma.user.upsert({
    where: { email: 'superadmin@lms.local' },
    update: {},
    create: {
      email: 'superadmin@lms.local',
      passwordHash,
      fullName: 'Platform Super Admin',
      role: 'super_admin',
      phone: encryptField('+91-9000000001'),
    },
  });

  // 4. Seed Sample School (CBSE)
  const school = await prisma.school.upsert({
    where: { code: 'SCH-CBSE-01' },
    update: {},
    create: {
      name: 'Green Valley Public School',
      code: 'SCH-CBSE-01',
      boardId: boards.CBSE.id,
      address: encryptField('12 Anna Salai, Chennai, TN'),
      phone: encryptField('+91-44-22223333'),
      storageLimitMb: 5120,
      aiTokenLimit: 500000,
    },
  });

  const existingSubscription = await prisma.schoolSubscription.findFirst({
    where: {
      schoolId: school.id,
      planId: standardPlan.id,
      status: 'active',
    },
  });

  if (!existingSubscription) {
    await prisma.schoolSubscription.create({
      data: {
        schoolId: school.id,
        planId: standardPlan.id,
        status: 'active',
        startDate: new Date('2026-04-01'),
        endDate: new Date('2027-03-31'),
      },
    });
  }

  // 5. Academic Year, ClassRoom & Section for Class 10 CBSE
  const academicYear = await prisma.academicYear.upsert({
    where: { schoolId_name: { schoolId: school.id, name: '2026-2027' } },
    update: {},
    create: {
      schoolId: school.id,
      name: '2026-2027',
      startDate: new Date('2026-04-01'),
      endDate: new Date('2027-03-31'),
      isCurrent: true,
    },
  });

  const cbseGrade10 = await prisma.gradeLevel.findUnique({
    where: { boardId_gradeNumber: { boardId: boards.CBSE.id, gradeNumber: 10 } },
  });

  const classRoom = await prisma.classRoom.upsert({
    where: {
      schoolId_academicYearId_name: {
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: 'Class 10',
      },
    },
    update: {},
    create: {
      schoolId: school.id,
      gradeLevelId: cbseGrade10.id,
      academicYearId: academicYear.id,
      name: 'Class 10',
    },
  });

  const sectionA = await prisma.section.upsert({
    where: { classRoomId_name: { classRoomId: classRoom.id, name: 'A' } },
    update: {},
    create: {
      classRoomId: classRoom.id,
      name: 'A',
    },
  });

  // 6. Seed School Admin, Coordinator, Teacher, Student, Parent
  await prisma.user.upsert({
    where: { email: 'admin@greenvalley.local' },
    update: {},
    create: {
      email: 'admin@greenvalley.local',
      passwordHash,
      fullName: 'School Admin',
      role: 'school_admin',
      schoolId: school.id,
      phone: encryptField('+91-9000000002'),
    },
  });

  await prisma.user.upsert({
    where: { email: 'coordinator@greenvalley.local' },
    update: {},
    create: {
      email: 'coordinator@greenvalley.local',
      passwordHash,
      fullName: 'Academic Coordinator',
      role: 'academic_coordinator',
      schoolId: school.id,
    },
  });

  const teacherUser = await prisma.user.upsert({
    where: { email: 'teacher@greenvalley.local' },
    update: {},
    create: {
      email: 'teacher@greenvalley.local',
      passwordHash,
      fullName: 'Priya Raman',
      role: 'teacher',
      schoolId: school.id,
      phone: encryptField('+91-9000000003'),
    },
  });

  const teacherProfile = await prisma.teacherProfile.upsert({
    where: { userId: teacherUser.id },
    update: {},
    create: {
      userId: teacherUser.id,
      schoolId: school.id,
      employeeCode: 'TCH-001',
      qualification: 'M.Sc., B.Ed.',
    },
  });

  const studentUser = await prisma.user.upsert({
    where: { email: 'student@greenvalley.local' },
    update: {},
    create: {
      email: 'student@greenvalley.local',
      passwordHash,
      fullName: 'Arjun Karthik',
      role: 'student',
      schoolId: school.id,
      phone: encryptField('+91-9000000004'),
    },
  });

  const studentProfile = await prisma.studentProfile.upsert({
    where: { userId: studentUser.id },
    update: {},
    create: {
      userId: studentUser.id,
      schoolId: school.id,
      sectionId: sectionA.id,
      academicYearId: academicYear.id,
      admissionNo: 'ADM-2026-001',
      rollNumber: '10A-01',
      guardianContact: encryptField('+91-9000000005'),
    },
  });

  const parentUser = await prisma.user.upsert({
    where: { email: 'parent@greenvalley.local' },
    update: {},
    create: {
      email: 'parent@greenvalley.local',
      passwordHash,
      fullName: 'Karthik Subramanian',
      role: 'parent',
      schoolId: school.id,
      phone: encryptField('+91-9000000005'),
    },
  });

  await prisma.parentStudent.upsert({
    where: {
      parentId_studentId: { parentId: parentUser.id, studentId: studentProfile.id },
    },
    update: {},
    create: {
      parentId: parentUser.id,
      studentId: studentProfile.id,
      relationship: 'father',
    },
  });

  // 7. Seed Sample Subject -> Chapters -> Topics & ExamPattern
  let mathSubject = await prisma.subject.findFirst({
    where: { gradeLevelId: cbseGrade10.id, code: 'MATH-10', schoolId: school.id },
  });
  if (!mathSubject) {
    mathSubject = await prisma.subject.create({
      data: {
        gradeLevelId: cbseGrade10.id,
        schoolId: school.id,
        name: 'Mathematics',
        code: 'MATH-10',
        description: 'CBSE Class 10 Mathematics',
      },
    });
  }

  const ch1 = await prisma.chapter.upsert({
    where: { subjectId_orderIndex: { subjectId: mathSubject.id, orderIndex: 1 } },
    update: {},
    create: {
      subjectId: mathSubject.id,
      title: 'Real Numbers',
      orderIndex: 1,
      description: 'Euclid division lemma and fundamental theorem of arithmetic',
    },
  });

  const ch2 = await prisma.chapter.upsert({
    where: { subjectId_orderIndex: { subjectId: mathSubject.id, orderIndex: 2 } },
    update: {},
    create: {
      subjectId: mathSubject.id,
      title: 'Polynomials',
      orderIndex: 2,
      description: 'Zeroes of a polynomial and relationship with coefficients',
    },
  });

  await prisma.topic.upsert({
    where: { chapterId_orderIndex: { chapterId: ch1.id, orderIndex: 1 } },
    update: {},
    create: {
      chapterId: ch1.id,
      title: 'Fundamental Theorem of Arithmetic',
      orderIndex: 1,
      contentSummary: 'Prime factorization of composite numbers',
    },
  });

  await prisma.topic.upsert({
    where: { chapterId_orderIndex: { chapterId: ch2.id, orderIndex: 1 } },
    update: {},
    create: {
      chapterId: ch2.id,
      title: 'Geometrical Meaning of Zeroes',
      orderIndex: 1,
      contentSummary: 'Graphs of linear and quadratic polynomials',
    },
  });

  // Unlock Chapter 1 for seeded student; Chapter 2 starts locked
  await prisma.chapterProgression.upsert({
    where: { studentId_chapterId: { studentId: studentProfile.id, chapterId: ch1.id } },
    update: {},
    create: {
      studentId: studentProfile.id,
      chapterId: ch1.id,
      status: 'unlocked',
      unlockedAt: new Date(),
    },
  });

  await prisma.chapterProgression.upsert({
    where: { studentId_chapterId: { studentId: studentProfile.id, chapterId: ch2.id } },
    update: {},
    create: {
      studentId: studentProfile.id,
      chapterId: ch2.id,
      status: 'locked',
    },
  });

  // Assign teacher to Mathematics in Section A
  await prisma.teacherSubjectAssignment.upsert({
    where: {
      teacherId_sectionId_subjectId_academicYearId: {
        teacherId: teacherProfile.id,
        sectionId: sectionA.id,
        subjectId: mathSubject.id,
        academicYearId: academicYear.id,
      },
    },
    update: {},
    create: {
      teacherId: teacherProfile.id,
      sectionId: sectionA.id,
      subjectId: mathSubject.id,
      academicYearId: academicYear.id,
    },
  });

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
