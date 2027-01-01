/**
 * Safe, idempotent local development initializer for lms_dev ONLY.
 *
 * Inserts ONLY:
 * - Official 4 Boards (Tamil Nadu State Board, CBSE, ICSE, ISC) and Grades 9-12
 * - Canonical SubjectCatalog definitions (NO invented chapters, topics, or syllabus content)
 * - Default active Subject offerings per board/grade (no duplicates)
 * - One platform Admin (super_admin) account using SEED_PASSWORD from .env.dev
 *
 * Refuses to run against any database other than lms_dev.
 * Never creates retired roles (school_admin, academic_coordinator).
 * Never creates fake schools, students, teachers, chapters, or topics.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const envPath = path.resolve(__dirname, '../.env.dev');
if (!fs.existsSync(envPath)) {
  console.error('Missing .env.dev. Aborting safe dev initialization.');
  process.exit(1);
}

const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
const dbName = ((parsed.DATABASE_URL || '').match(/\/([^/?]+)(\?|$)/) || [])[1];
if (dbName !== 'lms_dev') {
  console.error(`SAFETY ABORT: Refusing to initialize "${dbName}". Expected "lms_dev".`);
  process.exit(1);
}

const seedPassword = (parsed.SEED_PASSWORD || '').trim();
if (seedPassword.length < 8) {
  console.error('SEED_PASSWORD in .env.dev must be at least 8 characters.');
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url: parsed.DATABASE_URL } } });

const BOARDS = [
  { name: 'Tamil Nadu State Board', code: 'TN_STATE', description: 'Tamil Nadu State Board of School Examination' },
  { name: 'CBSE', code: 'CBSE', description: 'Central Board of Secondary Education' },
  { name: 'ICSE', code: 'ICSE', description: 'Indian Certificate of Secondary Education' },
  { name: 'ISC', code: 'ISC', description: 'Indian School Certificate' },
];

// Required subjects per project specification (no syllabus/chapters invented)
const SUBJECTS = [
  { code: 'MATHEMATICS', name: 'Mathematics', grades: [9, 10, 11, 12] },
  { code: 'SCIENCE', name: 'Science', grades: [9, 10, 11, 12] },
  { code: 'SOCIAL_SCIENCE', name: 'Social Science', grades: [9, 10, 11, 12] },
  { code: 'COMPUTER_SCIENCE', name: 'Computer Science', grades: [11, 12] },
  { code: 'PHYSICS', name: 'Physics', grades: [11, 12] },
  { code: 'CHEMISTRY', name: 'Chemistry', grades: [11, 12] },
  { code: 'BIOLOGY', name: 'Biology', grades: [11, 12] },
];

async function main() {
  console.log('[init-dev-basics] Verified target: lms_dev');

  // 1. Boards & Grades 9-12
  const boards = [];
  for (const b of BOARDS) {
    const board = await prisma.board.upsert({
      where: { code: b.code },
      update: { name: b.name, description: b.description, isActive: true },
      create: b,
    });
    const grades = [];
    for (const gradeNumber of [9, 10, 11, 12]) {
      const grade = await prisma.gradeLevel.upsert({
        where: { boardId_gradeNumber: { boardId: board.id, gradeNumber } },
        update: {},
        create: { boardId: board.id, gradeNumber, name: `Class ${gradeNumber}` },
      });
      grades.push(grade);
    }
    boards.push({ board, grades });
  }

  // 2. Canonical SubjectCatalog + global board/grade offerings (no chapters/topics!)
  const catalogMap = new Map();
  for (const s of SUBJECTS) {
    const cat = await prisma.subjectCatalog.upsert({
      where: { code: s.code },
      update: { name: s.name, isActive: true, isShared: true },
      create: { code: s.code, name: s.name, isActive: true, isShared: true },
    });
    catalogMap.set(s.code, cat);
  }

  let offeringsCreated = 0;
  for (const { grades } of boards) {
    for (const grade of grades) {
      for (const s of SUBJECTS) {
        if (!s.grades.includes(grade.gradeNumber)) continue;
        const cat = catalogMap.get(s.code);
        const code = `${s.code}-${grade.gradeNumber}`;
        const existing = await prisma.subject.findFirst({
          where: {
            gradeLevelId: grade.id,
            schoolId: null,
            OR: [{ catalogId: cat.id }, { code }],
          },
          select: { id: true },
        });
        if (!existing) {
          await prisma.subject.create({
            data: {
              gradeLevelId: grade.id,
              schoolId: null,
              catalogId: cat.id,
              code,
              name: s.name,
              curriculumVersion: '1.0',
              isActive: true,
            },
          });
          offeringsCreated += 1;
        }
      }
    }
  }

  // 3. Single Admin (super_admin) account for local login (email printed, password never printed)
  const adminEmail = (parsed.DEV_ADMIN_EMAIL || 'superadmin@lms.local').trim().toLowerCase();
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail }, select: { id: true } });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(seedPassword, 10);
    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        fullName: 'Platform Admin',
        role: 'super_admin',
        isActive: true,
        emailVerifiedAt: new Date(),
      },
    });
    console.log(`[init-dev-basics] Created Admin account: ${adminEmail} (password = SEED_PASSWORD from .env.dev)`);
  } else {
    console.log(`[init-dev-basics] Admin account already exists: ${adminEmail}`);
  }

  console.log(
    `[init-dev-basics] Done. Boards=${boards.length}, CanonicalSubjects=${SUBJECTS.length}, NewGlobalOfferings=${offeringsCreated}. Zero syllabus chapters/topics invented.`
  );
}

main()
  .catch((err) => {
    console.error('[init-dev-basics] Error:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
