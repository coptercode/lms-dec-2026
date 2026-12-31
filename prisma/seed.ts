import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, BoardCode, RoleCode } from '../src/generated/prisma/client.js';

const ROLES: ReadonlyArray<{ code: RoleCode; name: string; description: string }> = [
  {
    code: RoleCode.STUDENT,
    name: 'Student',
    description: 'Learns, practises, submits assessments and tracks own progress.',
  },
  {
    code: RoleCode.PARENT,
    name: 'Parent / Guardian',
    description: 'Views consent-authorized linked learner data.',
  },
  {
    code: RoleCode.TEACHER,
    name: 'Teacher / Faculty',
    description: 'Teaches, assesses, grades and submits permitted progression overrides.',
  },
  {
    code: RoleCode.COORDINATOR,
    name: 'Academic Coordinator',
    description: 'Coordinates grades/departments, allocations and override approvals.',
  },
  {
    code: RoleCode.SCHOOL_ADMIN,
    name: 'School Administrator',
    description: 'Operates tenant-scoped users, campuses, sections, timetable and enrolment.',
  },
  {
    code: RoleCode.CONTENT_REVIEWER,
    name: 'Content Reviewer',
    description: 'Reviews and approves curriculum and AI-generated assets before publishing.',
  },
  {
    code: RoleCode.SUPER_ADMIN,
    name: 'Platform Super Admin',
    description: 'Operates global tenants, plans, configuration, audit and service health.',
  },
  {
    code: RoleCode.SUPPORT,
    name: 'Support Agent',
    description: 'Resolves tickets with ticket-scoped access and masked sensitive fields.',
  },
];

const BOARDS: ReadonlyArray<{
  code: BoardCode;
  name: string;
  jurisdiction: string;
  description: string;
  classLevels: ReadonlyArray<number>;
}> = [
  {
    code: BoardCode.TN_STATE,
    name: 'Tamil Nadu State Board',
    jurisdiction: 'Tamil Nadu, India',
    description: 'State syllabus/session versions in Tamil and English medium (Classes 9-12).',
    classLevels: [9, 10, 11, 12],
  },
  {
    code: BoardCode.CBSE,
    name: 'Central Board of Secondary Education',
    jurisdiction: 'India (National)',
    description: 'CBSE session-specific curriculum and competency outcomes (Classes 9-12).',
    classLevels: [9, 10, 11, 12],
  },
  {
    code: BoardCode.ICSE,
    name: 'Indian Certificate of Secondary Education',
    jurisdiction: 'CISCE (Secondary)',
    description: 'Distinct ICSE qualification context for Classes 9-10 only.',
    classLevels: [9, 10],
  },
  {
    code: BoardCode.ISC,
    name: 'Indian School Certificate',
    jurisdiction: 'CISCE (Higher Secondary)',
    description: 'Distinct ISC qualification context for Classes 11-12 only.',
    classLevels: [11, 12],
  },
];

const CLASSES: ReadonlyArray<{ level: number; code: string; name: string; displayOrder: number }> =
  [
    { level: 9, code: 'CLASS_9', name: 'Class 9', displayOrder: 9 },
    { level: 10, code: 'CLASS_10', name: 'Class 10', displayOrder: 10 },
    { level: 11, code: 'CLASS_11', name: 'Class 11', displayOrder: 11 },
    { level: 12, code: 'CLASS_12', name: 'Class 12', displayOrder: 12 },
  ];

async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to run the seed script.');
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    // 1. Seed 8 global roles
    for (const role of ROLES) {
      await prisma.role.upsert({
        where: { code: role.code },
        update: { name: role.name, description: role.description },
        create: role,
      });
    }

    // 2. Seed global classes 9-12
    const classByLevel = new Map<number, string>();
    for (const cls of CLASSES) {
      const saved = await prisma.class.upsert({
        where: { level: cls.level },
        update: { code: cls.code, name: cls.name, displayOrder: cls.displayOrder },
        create: cls,
      });
      classByLevel.set(cls.level, saved.id);
    }

    // 3. Seed 4 global boards and explicit BoardClass mappings
    for (const board of BOARDS) {
      const savedBoard = await prisma.board.upsert({
        where: { code: board.code },
        update: {
          name: board.name,
          jurisdiction: board.jurisdiction,
          description: board.description,
        },
        create: {
          code: board.code,
          name: board.name,
          jurisdiction: board.jurisdiction,
          description: board.description,
        },
      });

      for (const level of board.classLevels) {
        const classId = classByLevel.get(level);
        if (!classId) {
          throw new Error(`Missing class id for level ${String(level)}`);
        }
        await prisma.boardClass.upsert({
          where: {
            boardId_classId: {
              boardId: savedBoard.id,
              classId,
            },
          },
          update: {},
          create: {
            boardId: savedBoard.id,
            classId,
          },
        });
      }
    }

    // 4. Seed 1 demo school with a main campus and current academic year
    const demoSchool = await prisma.school.upsert({
      where: { code: 'DEMO_SCHOOL' },
      update: { name: 'Demo Public School', isActive: true },
      create: {
        code: 'DEMO_SCHOOL',
        name: 'Demo Public School',
        isActive: true,
      },
    });

    await prisma.campus.upsert({
      where: {
        schoolId_code: {
          schoolId: demoSchool.id,
          code: 'MAIN',
        },
      },
      update: { name: 'Main Campus', isActive: true },
      create: {
        schoolId: demoSchool.id,
        code: 'MAIN',
        name: 'Main Campus',
        isActive: true,
      },
    });

    await prisma.academicYear.upsert({
      where: {
        schoolId_label: {
          schoolId: demoSchool.id,
          label: '2026-2027',
        },
      },
      update: { isCurrent: true },
      create: {
        schoolId: demoSchool.id,
        label: '2026-2027',
        startDate: new Date('2026-06-01'),
        endDate: new Date('2027-04-30'),
        isCurrent: true,
      },
    });

    const [roleCount, boardCount, classCount, mappingCount, schoolCount] = await Promise.all([
      prisma.role.count(),
      prisma.board.count(),
      prisma.class.count(),
      prisma.boardClass.count(),
      prisma.school.count(),
    ]);

    console.log(
      `Seed completed: roles=${String(roleCount)}, boards=${String(boardCount)}, classes=${String(classCount)}, boardClassMappings=${String(mappingCount)}, schools=${String(schoolCount)}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
});
