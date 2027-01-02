import 'dotenv/config';
import { randomBytes, scryptSync } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AIJobStatus,
  AIJobType,
  AnnouncementPriority,
  AssessmentType,
  AssignmentType,
  AttendanceStatus,
  AttemptPolicy,
  AttemptStatus,
  BillingCycle,
  BoardCode,
  CalendarEventType,
  CheckpointStatus,
  ContentAssetType,
  ContentLifecycle,
  DifficultyLevel,
  EnrolmentStatus,
  GemKeyId,
  GeneratedAssetStatus,
  GeneratedAssetType,
  GuardianVerificationStatus,
  ConsentType,
  InterventionStatus,
  LearningActivityType,
  LearningStatus,
  LessonType,
  LiveClassStatus,
  NotificationCategory,
  NotificationChannel,
  NotificationSeverity,
  OverrideStatus,
  PlanTier,
  PreferredLanguage,
  PrismaClient,
  ProgressionState,
  QuestionLifecycle,
  QuestionType,
  ReviewDecisionType,
  RevisionStatus,
  RiskLevel,
  RoleCode,
  ScanStatus,
  StaffType,
  SubjectType,
  SubmissionStatus,
  SubscriptionStatus,
  SupportAccessApproval,
  TicketPriority,
  TicketStatus,
  UnlockSource,
} from '../src/generated/prisma/client.js';

/**
 * Generates a salted scrypt password hash for synthetic development users.
 * Never prints plaintext passwords or commits credentials.
 * Set SEED_DEMO_PASSWORD in your local .env if you want a known local dev login password.
 */
function createPasswordHash(plaintext?: string): string {
  const password = plaintext ?? process.env['SEED_DEMO_PASSWORD'] ?? randomBytes(24).toString('base64url');
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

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

const PERMISSIONS: ReadonlyArray<{ code: string; module: string; action: string; description: string }> = [
  { code: 'curriculum:read', module: 'curriculum', action: 'read', description: 'Read board-scoped curriculum hierarchy.' },
  { code: 'curriculum:write', module: 'curriculum', action: 'write', description: 'Create/edit syllabus versions, subjects, chapters and topics.' },
  { code: 'learning:read', module: 'learning', action: 'read', description: 'Access topic learning materials and personal progress.' },
  { code: 'learning:write', module: 'learning', action: 'write', description: 'Update notes, bookmarks and learning progress.' },
  { code: 'assessment:take', module: 'assessment', action: 'take', description: 'Start and submit assigned assessments.' },
  { code: 'assessment:manage', module: 'assessment', action: 'manage', description: 'Create assessments, question bank items and grade work.' },
  { code: 'progression:read', module: 'progression', action: 'read', description: 'View chapter unlock status and evaluation history.' },
  { code: 'progression:override_request', module: 'progression', action: 'override_request', description: 'Submit faculty chapter unlock override requests.' },
  { code: 'progression:override_approve', module: 'progression', action: 'override_approve', description: 'Approve or reject chapter unlock override requests.' },
  { code: 'attendance:manage', module: 'operations', action: 'attendance_manage', description: 'Take and update class attendance.' },
  { code: 'assignment:submit', module: 'operations', action: 'assignment_submit', description: 'Submit homework, practicals and projects.' },
  { code: 'assignment:grade', module: 'operations', action: 'assignment_grade', description: 'Create and grade student assignments.' },
  { code: 'guardian:view_linked', module: 'guardian', action: 'view_linked', description: 'View consented linked learners only.' },
  { code: 'treasure_hunt:play', module: 'treasure_hunt', action: 'play', description: 'Access Treasure Hunt maps, quizzes, keys and rewards.' },
  { code: 'content:review', module: 'content', action: 'review', description: 'Approve or reject human/AI-generated educational assets.' },
  { code: 'school:admin', module: 'school', action: 'admin', description: 'Manage tenant users, sections, timetables and policies.' },
  { code: 'platform:admin', module: 'platform', action: 'admin', description: 'Manage global tenants, feature flags, plans and system health.' },
  { code: 'support:tickets', module: 'support', action: 'tickets', description: 'Manage support tickets with masked contact details.' },
  { code: 'audit:read', module: 'audit', action: 'read', description: 'Read scoped append-only audit logs.' },
];

const ROLE_PERMISSION_MAP: Record<RoleCode, ReadonlyArray<string>> = {
  STUDENT: ['curriculum:read', 'learning:read', 'learning:write', 'assessment:take', 'progression:read', 'assignment:submit', 'treasure_hunt:play'],
  PARENT: ['guardian:view_linked', 'progression:read'],
  TEACHER: ['curriculum:read', 'curriculum:write', 'learning:read', 'assessment:manage', 'progression:read', 'progression:override_request', 'attendance:manage', 'assignment:grade'],
  COORDINATOR: ['curriculum:read', 'curriculum:write', 'progression:read', 'progression:override_approve', 'assessment:manage', 'audit:read'],
  SCHOOL_ADMIN: ['curriculum:read', 'school:admin', 'progression:read', 'progression:override_approve', 'attendance:manage', 'audit:read'],
  CONTENT_REVIEWER: ['curriculum:read', 'learning:read', 'content:review'],
  SUPER_ADMIN: ['platform:admin', 'school:admin', 'curriculum:read', 'curriculum:write', 'content:review', 'audit:read'],
  SUPPORT: ['support:tickets', 'audit:read'],
};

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

const CLASSES: ReadonlyArray<{ level: number; code: string; name: string; displayOrder: number }> = [
  { level: 9, code: 'CLASS_9', name: 'Class 9', displayOrder: 9 },
  { level: 10, code: 'CLASS_10', name: 'Class 10', displayOrder: 10 },
  { level: 11, code: 'CLASS_11', name: 'Class 11', displayOrder: 11 },
  { level: 12, code: 'CLASS_12', name: 'Class 12', displayOrder: 12 },
];

const STREAMS = [
  { code: 'BIO_MATHS', name: 'Science (Bio-Maths)', nameTa: 'அறிவியல் (உயிரியல்-கணிதம்)', description: 'Physics, Chemistry, Biology, Mathematics.' },
  { code: 'CS_MATHS', name: 'Science (CS-Maths)', nameTa: 'அறிவியல் (கணினி-கணிதம்)', description: 'Physics, Chemistry, Computer Science, Mathematics.' },
  { code: 'COMMERCE', name: 'Commerce', nameTa: 'வணிகவியல்', description: 'Accountancy, Commerce, Economics, Business Maths.' },
  { code: 'HUMANITIES', name: 'Humanities & Social Sciences', nameTa: 'மானுடவியல்', description: 'History, Geography, Civics, Economics.' },
];

const GEM_CATALOG: ReadonlyArray<{ gemId: GemKeyId; name: string; colorHex: string; description: string }> = [
  { gemId: GemKeyId.RUBY, name: 'Ruby Key', colorHex: '#EF4444', description: 'First gemstone key awarded for Unit 1 mastery (>70%).' },
  { gemId: GemKeyId.SAPPHIRE, name: 'Sapphire Key', colorHex: '#3B82F6', description: 'Gemstone key awarded for Unit 2 mastery (>70%).' },
  { gemId: GemKeyId.EMERALD, name: 'Emerald Key', colorHex: '#10B981', description: 'Gemstone key awarded for Unit 3 mastery (>70%).' },
  { gemId: GemKeyId.AMETHYST, name: 'Amethyst Key', colorHex: '#7C3AED', description: 'Gemstone key awarded for Unit 4 mastery (>70%).' },
  { gemId: GemKeyId.TOPAZ, name: 'Topaz Key', colorHex: '#F97316', description: 'Gemstone key awarded for Unit 5 mastery (>70%).' },
];

const TREASURE_MAPS_SEED: ReadonlyArray<{
  mapKey: string;
  subjectCode: string;
  name: string;
  themeName: string;
  tagline: string;
  iconKey: string;
  primaryHex: string;
  secondaryHex: string;
  trophyTitle: string;
  badgeCode: string;
  totalCheckpoints: number;
  displayOrder: number;
}> = [
  {
    mapKey: 'chemistry-global',
    subjectCode: 'chemistry',
    name: 'Chemistry',
    themeName: 'Magical Laboratory',
    tagline: 'Mix reactions across glowing potion vaults and crystal benches.',
    iconKey: 'flask',
    primaryHex: '#7C3AED',
    secondaryHex: '#EC4899',
    trophyTitle: 'Crystal Crucible Trophy',
    badgeCode: 'GRAND_ALCHEMIST',
    totalCheckpoints: 5,
    displayOrder: 1,
  },
  {
    mapKey: 'physics-global',
    subjectCode: 'physics',
    name: 'Physics',
    themeName: 'Space Exploration',
    tagline: 'Pilot through planetary orbits, nebulae and magnetic starfields.',
    iconKey: 'rocket',
    primaryHex: '#3B82F6',
    secondaryHex: '#06B6D4',
    trophyTitle: 'Orbital Beacon Trophy',
    badgeCode: 'STARLIGHT_NAVIGATOR',
    totalCheckpoints: 4,
    displayOrder: 2,
  },
  {
    mapKey: 'mathematics-global',
    subjectCode: 'mathematics',
    name: 'Mathematics',
    themeName: 'Puzzle Island',
    tagline: 'Cross geometric bridges and floating polyhedra to solve the island.',
    iconKey: 'compass',
    primaryHex: '#F97316',
    secondaryHex: '#FBBF24',
    trophyTitle: 'Golden Prism Trophy',
    badgeCode: 'MASTER_STRATEGIST',
    totalCheckpoints: 4,
    displayOrder: 3,
  },
  {
    mapKey: 'biology-global',
    subjectCode: 'biology',
    name: 'Biology',
    themeName: 'Forest Adventure',
    tagline: 'Explore glowing waterfalls, fern canopies and living ecosystems.',
    iconKey: 'leaf',
    primaryHex: '#10B981',
    secondaryHex: '#06B6D4',
    trophyTitle: 'Emerald Canopy Trophy',
    badgeCode: 'BIOTIC_EXPLORER',
    totalCheckpoints: 4,
    displayOrder: 4,
  },
  {
    mapKey: 'computer_science-global',
    subjectCode: 'computer_science',
    name: 'Computer Science',
    themeName: 'Futuristic Digital World',
    tagline: 'Decrypt neon circuit portals and power up the core vault.',
    iconKey: 'cpu',
    primaryHex: '#7C3AED',
    secondaryHex: '#06B6D4',
    trophyTitle: 'Quantum Portal Trophy',
    badgeCode: 'CYBER_ARCHITECT',
    totalCheckpoints: 4,
    displayOrder: 5,
  },
  {
    mapKey: 'history-global',
    subjectCode: 'history',
    name: 'History',
    themeName: 'Ancient Civilization',
    tagline: 'Uncover temple inscriptions, monuments and royal archives.',
    iconKey: 'landmark',
    primaryHex: '#F97316',
    secondaryHex: '#EF4444',
    trophyTitle: 'Royal Temple Relic',
    badgeCode: 'CHRONICLE_KEEPER',
    totalCheckpoints: 4,
    displayOrder: 6,
  },
  {
    mapKey: 'geography-global',
    subjectCode: 'geography',
    name: 'Geography',
    themeName: 'World Exploration',
    tagline: 'Chart alpine peaks, coral oceans and global landforms.',
    iconKey: 'mountain',
    primaryHex: '#3B82F6',
    secondaryHex: '#10B981',
    trophyTitle: 'Meridian Globe Trophy',
    badgeCode: 'ATLAS_VOYAGER',
    totalCheckpoints: 4,
    displayOrder: 7,
  },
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
    const roleMap = new Map<RoleCode, string>();
    for (const role of ROLES) {
      const saved = await prisma.role.upsert({
        where: { code: role.code },
        update: { name: role.name, description: role.description },
        create: role,
      });
      roleMap.set(role.code, saved.id);
    }

    // 2. Seed permissions & RolePermission mappings
    const permMap = new Map<string, string>();
    for (const perm of PERMISSIONS) {
      const saved = await prisma.permission.upsert({
        where: { code: perm.code },
        update: { module: perm.module, action: perm.action, description: perm.description },
        create: perm,
      });
      permMap.set(perm.code, saved.id);
    }
    for (const [roleCode, codes] of Object.entries(ROLE_PERMISSION_MAP) as Array<[RoleCode, ReadonlyArray<string>]>) {
      const roleId = roleMap.get(roleCode)!;
      for (const code of codes) {
        const permissionId = permMap.get(code)!;
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId, permissionId } },
          update: {},
          create: { roleId, permissionId },
        });
      }
    }

    // 3. Seed global classes 9-12
    const classByLevel = new Map<number, string>();
    for (const cls of CLASSES) {
      const saved = await prisma.class.upsert({
        where: { level: cls.level },
        update: { code: cls.code, name: cls.name, displayOrder: cls.displayOrder },
        create: cls,
      });
      classByLevel.set(cls.level, saved.id);
    }

    // 4. Seed 4 global boards and explicit BoardClass mappings
    // TN_STATE: 9-12; CBSE: 9-12; ICSE: 9-10; ISC: 11-12
    const boardByCode = new Map<BoardCode, string>();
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
      boardByCode.set(board.code, savedBoard.id);

      for (const level of board.classLevels) {
        const classId = classByLevel.get(level)!;
        await prisma.boardClass.upsert({
          where: { boardId_classId: { boardId: savedBoard.id, classId } },
          update: {},
          create: { boardId: savedBoard.id, classId },
        });
      }
    }

    // 5. Seed academic streams
    const streamByCode = new Map<string, string>();
    for (const s of STREAMS) {
      const saved = await prisma.stream.upsert({
        where: { code: s.code },
        update: { name: s.name, nameTa: s.nameTa, description: s.description },
        create: s,
      });
      streamByCode.set(s.code, saved.id);
    }

    // 6. Seed schools, campuses and current academic year (2026-2027)
    // Preserve DEMO_SCHOOL from original team seed, plus synthetic schools matching frontend metadata.
    const schoolDefs = [
      { code: 'DEMO_SCHOOL', name: 'Demo Public School', campusCode: 'MAIN', campusName: 'Main Campus' },
      { code: 'CVMHS', name: 'Chennai Vidya Mandir Higher Secondary School', campusCode: 'MAIN', campusName: 'Chennai Main Campus' },
      { code: 'MBA', name: 'Madurai Bharathi Academy', campusCode: 'MAIN', campusName: 'Madurai Campus' },
      { code: 'CSTI', name: 'Coimbatore St. Thomas International', campusCode: 'MAIN', campusName: 'Coimbatore Main Campus' },
    ];

    const schoolByCode = new Map<string, string>();
    const campusBySchoolCode = new Map<string, string>();
    const yearBySchoolCode = new Map<string, string>();

    for (const def of schoolDefs) {
      const school = await prisma.school.upsert({
        where: { code: def.code },
        update: { name: def.name, isActive: true },
        create: { code: def.code, name: def.name, isActive: true },
      });
      schoolByCode.set(def.code, school.id);

      const campus = await prisma.campus.upsert({
        where: { schoolId_code: { schoolId: school.id, code: def.campusCode } },
        update: { name: def.campusName, isActive: true },
        create: { schoolId: school.id, code: def.campusCode, name: def.campusName, isActive: true },
      });
      campusBySchoolCode.set(def.code, campus.id);

      const ay = await prisma.academicYear.upsert({
        where: { schoolId_label: { schoolId: school.id, label: '2026-2027' } },
        update: { isCurrent: true },
        create: {
          schoolId: school.id,
          label: '2026-2027',
          startDate: new Date('2026-06-01'),
          endDate: new Date('2027-04-30'),
          isCurrent: true,
        },
      });
      yearBySchoolCode.set(def.code, ay.id);
    }

    const cvmhsId = schoolByCode.get('CVMHS')!;
    const cvmhsCampusId = campusBySchoolCode.get('CVMHS')!;
    const cvmhsYearId = yearBySchoolCode.get('CVMHS')!;
    const cstiId = schoolByCode.get('CSTI')!;
    const cstiCampusId = campusBySchoolCode.get('CSTI')!;
    const cstiYearId = yearBySchoolCode.get('CSTI')!;

    const tnBoardId = boardByCode.get(BoardCode.TN_STATE)!;
    const cbseBoardId = boardByCode.get(BoardCode.CBSE)!;
    const icseBoardId = boardByCode.get(BoardCode.ICSE)!;
    const iscBoardId = boardByCode.get(BoardCode.ISC)!;
    const class9Id = classByLevel.get(9)!;
    const class10Id = classByLevel.get(10)!;
    const class12Id = classByLevel.get(12)!;
    const bioMathsId = streamByCode.get('BIO_MATHS')!;

    // 7. Seed 4 strictly separate board syllabus versions
    const syllabusByBoard = new Map<BoardCode, string>();
    const syllabusDefs: ReadonlyArray<{ board: BoardCode; code: string; ref: string }> = [
      { board: BoardCode.TN_STATE, code: 'TN_STATE-2026-v1', ref: 'SCERT TN Samacheer Kalvi 2026-27' },
      { board: BoardCode.CBSE, code: 'CBSE-2026-v1', ref: 'CBSE / NCERT Curriculum 2026-27' },
      { board: BoardCode.ICSE, code: 'ICSE-2026-v1', ref: 'CISCE ICSE Secondary Syllabus 2026-27' },
      { board: BoardCode.ISC, code: 'ISC-2026-v1', ref: 'CISCE ISC Senior Secondary Syllabus 2026-27' },
    ];
    for (const def of syllabusDefs) {
      const boardId = boardByCode.get(def.board)!;
      const saved = await prisma.syllabusVersion.upsert({
        where: { boardId_versionCode: { boardId, versionCode: def.code } },
        update: { status: ContentLifecycle.PUBLISHED, officialRef: def.ref },
        create: {
          boardId,
          academicYearLabel: '2026-2027',
          versionCode: def.code,
          status: ContentLifecycle.PUBLISHED,
          effectiveFrom: new Date('2026-06-01'),
          officialRef: def.ref,
          publishedAt: new Date('2026-06-01T00:00:00Z'),
        },
      });
      syllabusByBoard.set(def.board, saved.id);
    }

    const tnSyllabusId = syllabusByBoard.get(BoardCode.TN_STATE)!;
    const cbseSyllabusId = syllabusByBoard.get(BoardCode.CBSE)!;
    const icseSyllabusId = syllabusByBoard.get(BoardCode.ICSE)!;
    const iscSyllabusId = syllabusByBoard.get(BoardCode.ISC)!;

    // 8. Seed synthetic users covering ALL 8 portals (zero real personal data)
    const upsertUser = async (spec: {
      email: string;
      fullName: string;
      initials: string;
      schoolId: string | null;
      role: RoleCode;
      language?: PreferredLanguage;
    }) => {
      const user = await prisma.user.upsert({
        where: { email: spec.email },
        update: { fullName: spec.fullName, avatarInitials: spec.initials, schoolId: spec.schoolId },
        create: {
          email: spec.email,
          fullName: spec.fullName,
          avatarInitials: spec.initials,
          schoolId: spec.schoolId,
          passwordHash: createPasswordHash(),
          preferredLanguage: spec.language ?? PreferredLanguage.EN,
          isEmailVerified: true,
        },
      });
      await prisma.userProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          city: spec.schoolId === cstiId ? 'Coimbatore' : 'Chennai',
          state: 'Tamil Nadu',
          accessibilityPrefs: { reducedMotion: false, highContrast: false, liteMode: false },
        },
      });
      const roleId = roleMap.get(spec.role)!;
      const existingRole = await prisma.userRole.findFirst({
        where: { userId: user.id, roleId, schoolId: spec.schoolId },
      });
      if (!existingRole) {
        await prisma.userRole.create({
          data: {
            userId: user.id,
            roleId,
            schoolId: spec.schoolId,
            reason: 'Initial synthetic seed assignment',
          },
        });
      }
      return user;
    };

    const student1 = await upsertUser({
      email: 'kavya.student@lms.example.test',
      fullName: 'Kavya Subramanian (Demo)',
      initials: 'KS',
      schoolId: cvmhsId,
      role: RoleCode.STUDENT,
      language: PreferredLanguage.BILINGUAL,
    });
    const student2 = await upsertUser({
      email: 'arjun.student@lms.example.test',
      fullName: 'Arjun Krishnan (Demo)',
      initials: 'AK',
      schoolId: cvmhsId,
      role: RoleCode.STUDENT,
    });
    const student3 = await upsertUser({
      email: 'rohan.student@lms.example.test',
      fullName: 'Rohan Subramanian (Demo)',
      initials: 'RS',
      schoolId: cstiId,
      role: RoleCode.STUDENT,
    });
    const teacher1 = await upsertUser({
      email: 'aravind.teacher@lms.example.test',
      fullName: 'Dr. Aravind Narayanan (Demo)',
      initials: 'AN',
      schoolId: cvmhsId,
      role: RoleCode.TEACHER,
    });
    const teacher2 = await upsertUser({
      email: 'revathi.teacher@lms.example.test',
      fullName: 'Mrs. Revathi Sundaram (Demo)',
      initials: 'RS',
      schoolId: cvmhsId,
      role: RoleCode.TEACHER,
    });
    const parentUser = await upsertUser({
      email: 'meenakshi.parent@lms.example.test',
      fullName: 'Meenakshi Subramanian (Demo)',
      initials: 'MS',
      schoolId: cvmhsId,
      role: RoleCode.PARENT,
    });
    const coordinatorUser = await upsertUser({
      email: 'lakshmi.coordinator@lms.example.test',
      fullName: 'Prof. Lakshmi Venkataraman (Demo)',
      initials: 'LV',
      schoolId: cvmhsId,
      role: RoleCode.COORDINATOR,
    });
    const schoolAdminUser = await upsertUser({
      email: 'principal.admin@lms.example.test',
      fullName: 'Senthil Kumar R. (Demo)',
      initials: 'SK',
      schoolId: cvmhsId,
      role: RoleCode.SCHOOL_ADMIN,
    });
    const reviewerUser = await upsertUser({
      email: 'priya.reviewer@lms.example.test',
      fullName: 'Dr. Priya Balasubramanian (Demo)',
      initials: 'PB',
      schoolId: null,
      role: RoleCode.CONTENT_REVIEWER,
    });
    const superAdminUser = await upsertUser({
      email: 'superadmin@lms.example.test',
      fullName: 'Vikram Rajagopal (Demo)',
      initials: 'VR',
      schoolId: null,
      role: RoleCode.SUPER_ADMIN,
    });
    const supportUser = await upsertUser({
      email: 'support.agent@lms.example.test',
      fullName: 'Divya Chandrasekhar (Demo)',
      initials: 'DC',
      schoolId: null,
      role: RoleCode.SUPPORT,
    });

    // Role-specific profiles
    await prisma.studentProfile.upsert({
      where: { userId: student1.id },
      update: {},
      create: {
        userId: student1.id,
        schoolId: cvmhsId,
        admissionNumber: 'CVM-2026-0101',
        rollNumber: '12A-01',
        boardId: tnBoardId,
        classId: class12Id,
        streamId: bioMathsId,
        currentAcademicYearId: cvmhsYearId,
        medium: PreferredLanguage.BILINGUAL,
      },
    });
    await prisma.studentProfile.upsert({
      where: { userId: student2.id },
      update: {},
      create: {
        userId: student2.id,
        schoolId: cvmhsId,
        admissionNumber: 'CVM-2026-0102',
        rollNumber: '12A-02',
        boardId: tnBoardId,
        classId: class12Id,
        streamId: bioMathsId,
        currentAcademicYearId: cvmhsYearId,
        medium: PreferredLanguage.EN,
      },
    });
    await prisma.studentProfile.upsert({
      where: { userId: student3.id },
      update: {},
      create: {
        userId: student3.id,
        schoolId: cstiId,
        admissionNumber: 'CSTI-2026-0109',
        rollNumber: '9B-09',
        boardId: icseBoardId,
        classId: class9Id,
        currentAcademicYearId: cstiYearId,
        medium: PreferredLanguage.EN,
      },
    });

    await prisma.teacherProfile.upsert({
      where: { userId: teacher1.id },
      update: {},
      create: {
        userId: teacher1.id,
        schoolId: cvmhsId,
        employeeCode: 'EMP-PHY-01',
        department: 'Physics',
        designation: 'Senior PGT Physics / HOD Science',
        qualification: 'Ph.D. Physics',
        specialization: 'Electromagnetism & Modern Physics',
      },
    });
    await prisma.teacherProfile.upsert({
      where: { userId: teacher2.id },
      update: {},
      create: {
        userId: teacher2.id,
        schoolId: cvmhsId,
        employeeCode: 'EMP-MAT-02',
        department: 'Mathematics',
        designation: 'Senior PGT Mathematics',
        qualification: 'M.Sc. Mathematics',
        specialization: 'Algebra & Calculus',
      },
    });

    const staffSeeds = [
      { userId: coordinatorUser.id, schoolId: cvmhsId, staffCode: 'STF-CRD-01', staffType: StaffType.COORDINATOR, title: 'Senior Secondary Academic Coordinator' },
      { userId: schoolAdminUser.id, schoolId: cvmhsId, staffCode: 'STF-ADM-01', staffType: StaffType.SCHOOL_ADMIN, title: 'Principal & School Administrator' },
      { userId: reviewerUser.id, schoolId: null, staffCode: 'STF-REV-01', staffType: StaffType.CONTENT_REVIEWER, title: 'Lead Subject Matter Reviewer' },
      { userId: superAdminUser.id, schoolId: null, staffCode: 'STF-SUP-01', staffType: StaffType.SUPER_ADMIN, title: 'Platform Super Administrator' },
      { userId: supportUser.id, schoolId: null, staffCode: 'STF-AGT-01', staffType: StaffType.SUPPORT, title: 'Tier-2 Academic Support Specialist' },
    ];
    for (const st of staffSeeds) {
      await prisma.staffProfile.upsert({
        where: { userId: st.userId },
        update: {},
        create: st,
      });
    }

    // Guardian links & consents
    await prisma.guardianLink.upsert({
      where: { guardianUserId_studentUserId: { guardianUserId: parentUser.id, studentUserId: student1.id } },
      update: { verificationStatus: GuardianVerificationStatus.VERIFIED },
      create: {
        schoolId: cvmhsId,
        guardianUserId: parentUser.id,
        studentUserId: student1.id,
        relationship: 'Mother',
        verificationStatus: GuardianVerificationStatus.VERIFIED,
        isPrimary: true,
        consentGrantedAt: new Date('2026-06-02T10:00:00Z'),
        verifiedById: schoolAdminUser.id,
        verifiedAt: new Date('2026-06-02T11:00:00Z'),
      },
    });
    await prisma.guardianLink.upsert({
      where: { guardianUserId_studentUserId: { guardianUserId: parentUser.id, studentUserId: student3.id } },
      update: { verificationStatus: GuardianVerificationStatus.VERIFIED },
      create: {
        schoolId: cstiId,
        guardianUserId: parentUser.id,
        studentUserId: student3.id,
        relationship: 'Mother',
        verificationStatus: GuardianVerificationStatus.VERIFIED,
        isPrimary: true,
        consentGrantedAt: new Date('2026-06-05T10:00:00Z'),
        verifiedAt: new Date('2026-06-05T11:00:00Z'),
      },
    });

    const existingConsent = await prisma.consentRecord.findFirst({
      where: { schoolId: cvmhsId, userId: student1.id, consentType: ConsentType.GUARDIAN_ACCESS },
    });
    if (!existingConsent) {
      await prisma.consentRecord.create({
        data: {
          schoolId: cvmhsId,
          userId: student1.id,
          guardianUserId: parentUser.id,
          consentType: ConsentType.GUARDIAN_ACCESS,
          granted: true,
          policyVersion: 'privacy-2026-v1',
        },
      });
    }

    // 9. Seed Sections
    const sec12A = await prisma.section.upsert({
      where: {
        schoolId_campusId_academicYearId_boardId_classId_name: {
          schoolId: cvmhsId,
          campusId: cvmhsCampusId,
          academicYearId: cvmhsYearId,
          boardId: tnBoardId,
          classId: class12Id,
          name: 'A',
        },
      },
      update: {},
      create: {
        schoolId: cvmhsId,
        campusId: cvmhsCampusId,
        academicYearId: cvmhsYearId,
        boardId: tnBoardId,
        classId: class12Id,
        streamId: bioMathsId,
        name: 'A',
        roomNumber: 'Room 204',
        capacity: 40,
        classTeacherId: teacher1.id,
      },
    });

    const sec9B = await prisma.section.upsert({
      where: {
        schoolId_campusId_academicYearId_boardId_classId_name: {
          schoolId: cstiId,
          campusId: cstiCampusId,
          academicYearId: cstiYearId,
          boardId: icseBoardId,
          classId: class9Id,
          name: 'B',
        },
      },
      update: {},
      create: {
        schoolId: cstiId,
        campusId: cstiCampusId,
        academicYearId: cstiYearId,
        boardId: icseBoardId,
        classId: class9Id,
        name: 'B',
        roomNumber: 'Block B-12',
        capacity: 35,
      },
    });

    // 10. Seed Subjects, Units, Chapters, Topics & Learning Outcomes across all 4 boards
    const upsertSubject = (spec: {
      syllabusVersionId: string;
      boardId: string;
      classId: string;
      code: string;
      name: string;
      nameTa?: string;
      order: number;
    }) =>
      prisma.subject.upsert({
        where: {
          syllabusVersionId_classId_code: {
            syllabusVersionId: spec.syllabusVersionId,
            classId: spec.classId,
            code: spec.code,
          },
        },
        update: { name: spec.name, nameTa: spec.nameTa },
        create: {
          syllabusVersionId: spec.syllabusVersionId,
          boardId: spec.boardId,
          classId: spec.classId,
          streamId: spec.classId === class12Id ? bioMathsId : null,
          code: spec.code,
          name: spec.name,
          nameTa: spec.nameTa,
          subjectType: SubjectType.COMPULSORY,
          medium: spec.boardId === tnBoardId ? PreferredLanguage.BILINGUAL : PreferredLanguage.EN,
          displayOrder: spec.order,
        },
      });

    const tnPhy12 = await upsertSubject({ syllabusVersionId: tnSyllabusId, boardId: tnBoardId, classId: class12Id, code: 'PHY-12', name: 'Physics', nameTa: 'இயற்பியல்', order: 1 });
    const tnChe12 = await upsertSubject({ syllabusVersionId: tnSyllabusId, boardId: tnBoardId, classId: class12Id, code: 'CHE-12', name: 'Chemistry', nameTa: 'வேதியியல்', order: 2 });
    const tnMat12 = await upsertSubject({ syllabusVersionId: tnSyllabusId, boardId: tnBoardId, classId: class12Id, code: 'MAT-12', name: 'Mathematics', nameTa: 'கணிதம்', order: 3 });
    await upsertSubject({ syllabusVersionId: cbseSyllabusId, boardId: cbseBoardId, classId: class12Id, code: 'PHY-12', name: 'Physics (NCERT)', order: 1 });
    await upsertSubject({ syllabusVersionId: icseSyllabusId, boardId: icseBoardId, classId: class9Id, code: 'PHY-9', name: 'Physics (ICSE)', order: 1 });
    await upsertSubject({ syllabusVersionId: icseSyllabusId, boardId: icseBoardId, classId: class10Id, code: 'PHY-10', name: 'Physics (ICSE)', order: 1 });
    await upsertSubject({ syllabusVersionId: iscSyllabusId, boardId: iscBoardId, classId: class12Id, code: 'CHE-12', name: 'Chemistry (ISC)', order: 1 });

    // Units, Chapters & Topics for TN Physics 12
    const phyUnit1 = await prisma.unit.upsert({
      where: { subjectId_unitNumber: { subjectId: tnPhy12.id, unitNumber: 1 } },
      update: {},
      create: { subjectId: tnPhy12.id, unitNumber: 1, code: 'U-PHY-1', title: 'Electricity & Magnetism', titleTa: 'மின்னியல் மற்றும் காந்தவியல்', displayOrder: 1 },
    });
    const phyCh1 = await prisma.chapter.upsert({
      where: { subjectId_chapterNumber: { subjectId: tnPhy12.id, chapterNumber: 1 } },
      update: {},
      create: { subjectId: tnPhy12.id, unitId: phyUnit1.id, chapterNumber: 1, code: 'CH-PHY-1', title: 'Electrostatics', titleTa: 'நிலைமின்னியல்', isFirstUnlocked: true, displayOrder: 1, estimatedMinutes: 120 },
    });
    const phyCh2 = await prisma.chapter.upsert({
      where: { subjectId_chapterNumber: { subjectId: tnPhy12.id, chapterNumber: 2 } },
      update: {},
      create: { subjectId: tnPhy12.id, unitId: phyUnit1.id, chapterNumber: 2, code: 'CH-PHY-2', title: 'Current Electricity', titleTa: 'மின்னோட்டவியல்', prerequisiteChapterId: phyCh1.id, displayOrder: 2, estimatedMinutes: 140 },
    });
    const phyCh3 = await prisma.chapter.upsert({
      where: { subjectId_chapterNumber: { subjectId: tnPhy12.id, chapterNumber: 3 } },
      update: {},
      create: { subjectId: tnPhy12.id, unitId: phyUnit1.id, chapterNumber: 3, code: 'CH-PHY-3', title: 'Magnetism & Magnetic Effects', titleTa: 'காந்தவியல் மற்றும் காந்த விளைவுகள்', prerequisiteChapterId: phyCh2.id, displayOrder: 3, estimatedMinutes: 130 },
    });

    const phyTp11 = await prisma.topic.upsert({
      where: { chapterId_topicNumber: { chapterId: phyCh1.id, topicNumber: 1 } },
      update: {},
      create: {
        chapterId: phyCh1.id,
        topicNumber: 1,
        code: 'TP-PHY-1-1',
        title: "Coulomb's Law & Superposition",
        titleTa: 'கூலும் விதி & மேற்பொருந்துதல்',
        summary: 'Electrostatic force between two point charges varies directly with product of charges and inversely with square of distance.',
        keyFormula: 'F = (1 / 4πε₀) · (q₁q₂ / r²) r̂',
        difficulty: DifficultyLevel.MEDIUM,
        estimatedMinutes: 24,
        displayOrder: 1,
      },
    });
    const phyTp21 = await prisma.topic.upsert({
      where: { chapterId_topicNumber: { chapterId: phyCh2.id, topicNumber: 1 } },
      update: {},
      create: {
        chapterId: phyCh2.id,
        topicNumber: 1,
        code: 'TP-PHY-2-1',
        title: "Ohm's Law & Drift Velocity",
        titleTa: 'ஓம் விதி & இழுப்புத் திசைவேகம்',
        summary: 'Drift velocity connects microscopic electron motion to macroscopic current (I = nAe v_d).',
        keyFormula: 'I = n · A · e · v_d | V = I · R',
        difficulty: DifficultyLevel.MEDIUM,
        estimatedMinutes: 22,
        displayOrder: 1,
      },
    });
    const phyTp22 = await prisma.topic.upsert({
      where: { chapterId_topicNumber: { chapterId: phyCh2.id, topicNumber: 2 } },
      update: {},
      create: {
        chapterId: phyCh2.id,
        topicNumber: 2,
        code: 'TP-PHY-2-2',
        title: "Kirchhoff's Rules & Wheatstone Bridge",
        titleTa: 'கிர்ச்ஹாஃப் விதிகள் & வீட்ஸ்டோன் சமனச்சுற்று',
        summary: 'Charge and energy conservation laws for solving multi-loop circuits and balanced bridges.',
        keyFormula: 'P / Q = R / S | ΣI = 0, ΣΔV = 0',
        difficulty: DifficultyLevel.HARD,
        estimatedMinutes: 31,
        displayOrder: 2,
      },
    });

    await prisma.learningOutcome.upsert({
      where: { topicId_code: { topicId: phyTp22.id, code: 'LO-PHY-2-2-A' } },
      update: {},
      create: {
        topicId: phyTp22.id,
        code: 'LO-PHY-2-2-A',
        statement: 'Derive the balance condition P/Q = R/S of a Wheatstone bridge using Kirchhoff’s laws.',
        cognitiveLevel: 'Apply',
      },
    });

    // Chapters for Chemistry & Math (supporting progression + override examples)
    const cheCh1 = await prisma.chapter.upsert({
      where: { subjectId_chapterNumber: { subjectId: tnChe12.id, chapterNumber: 1 } },
      update: {},
      create: { subjectId: tnChe12.id, chapterNumber: 1, code: 'CH-CHE-1', title: 'Metallurgy', titleTa: 'உலோகவியல்', isFirstUnlocked: true, displayOrder: 1 },
    });
    const cheCh2 = await prisma.chapter.upsert({
      where: { subjectId_chapterNumber: { subjectId: tnChe12.id, chapterNumber: 2 } },
      update: {},
      create: { subjectId: tnChe12.id, chapterNumber: 2, code: 'CH-CHE-2', title: 'p-Block Elements – I', titleTa: 'p-தொகுதி தனிமங்கள் – I', prerequisiteChapterId: cheCh1.id, displayOrder: 2 },
    });
    const matCh2 = await prisma.chapter.upsert({
      where: { subjectId_chapterNumber: { subjectId: tnMat12.id, chapterNumber: 2 } },
      update: {},
      create: { subjectId: tnMat12.id, chapterNumber: 2, code: 'CH-MAT-2', title: 'Complex Numbers', titleTa: 'கலப்பெண்கள்', displayOrder: 2 },
    });
    const matCh3 = await prisma.chapter.upsert({
      where: { subjectId_chapterNumber: { subjectId: tnMat12.id, chapterNumber: 3 } },
      update: {},
      create: { subjectId: tnMat12.id, chapterNumber: 3, code: 'CH-MAT-3', title: 'Theory of Equations', titleTa: 'சமன்பாட்டியல்', prerequisiteChapterId: matCh2.id, displayOrder: 3 },
    });

    // 11. Enrolments & Teacher Allocations
    await prisma.enrolment.upsert({
      where: { academicYearId_studentUserId: { academicYearId: cvmhsYearId, studentUserId: student1.id } },
      update: {},
      create: { schoolId: cvmhsId, academicYearId: cvmhsYearId, studentUserId: student1.id, boardId: tnBoardId, classId: class12Id, sectionId: sec12A.id, streamId: bioMathsId, syllabusVersionId: tnSyllabusId, status: EnrolmentStatus.ACTIVE },
    });
    await prisma.enrolment.upsert({
      where: { academicYearId_studentUserId: { academicYearId: cvmhsYearId, studentUserId: student2.id } },
      update: {},
      create: { schoolId: cvmhsId, academicYearId: cvmhsYearId, studentUserId: student2.id, boardId: tnBoardId, classId: class12Id, sectionId: sec12A.id, streamId: bioMathsId, syllabusVersionId: tnSyllabusId, status: EnrolmentStatus.ACTIVE },
    });
    await prisma.enrolment.upsert({
      where: { academicYearId_studentUserId: { academicYearId: cstiYearId, studentUserId: student3.id } },
      update: {},
      create: { schoolId: cstiId, academicYearId: cstiYearId, studentUserId: student3.id, boardId: icseBoardId, classId: class9Id, sectionId: sec9B.id, syllabusVersionId: icseSyllabusId, status: EnrolmentStatus.ACTIVE },
    });

    await prisma.teacherAllocation.upsert({
      where: { academicYearId_teacherUserId_sectionId_subjectId: { academicYearId: cvmhsYearId, teacherUserId: teacher1.id, sectionId: sec12A.id, subjectId: tnPhy12.id } },
      update: {},
      create: { schoolId: cvmhsId, academicYearId: cvmhsYearId, teacherUserId: teacher1.id, sectionId: sec12A.id, subjectId: tnPhy12.id },
    });
    await prisma.teacherAllocation.upsert({
      where: { academicYearId_teacherUserId_sectionId_subjectId: { academicYearId: cvmhsYearId, teacherUserId: teacher2.id, sectionId: sec12A.id, subjectId: tnMat12.id } },
      update: {},
      create: { schoolId: cvmhsId, academicYearId: cvmhsYearId, teacherUserId: teacher2.id, sectionId: sec12A.id, subjectId: tnMat12.id },
    });

    // 12. Digital Learning: Asset, Lesson, VideoLesson, Progress, Bookmark, Mistake Notebook
    const existingAsset = await prisma.contentAsset.findFirst({
      where: { schoolId: cvmhsId, title: "Kirchhoff's Rules Visual Notes (Bilingual)" },
    });
    const notesAsset = existingAsset ?? await prisma.contentAsset.create({
      data: {
        schoolId: cvmhsId,
        boardId: tnBoardId,
        classId: class12Id,
        subjectId: tnPhy12.id,
        chapterId: phyCh2.id,
        topicId: phyTp22.id,
        uploadedById: teacher1.id,
        title: "Kirchhoff's Rules Visual Notes (Bilingual)",
        contentType: ContentAssetType.NOTES,
        language: PreferredLanguage.BILINGUAL,
        version: 'v2.1',
        storageKey: 'synthetic/tn-12-phy/kirchhoff-notes-v2.1.pdf',
        scanStatus: ScanStatus.CLEAN,
        sourceVerified: true,
        tags: ['KVL', 'KCL', 'Bilingual'],
        lifecycle: ContentLifecycle.PUBLISHED,
        publishedAt: new Date('2026-12-20T09:00:00Z'),
      },
    });

    const existingLesson = await prisma.lesson.findFirst({
      where: { topicId: phyTp22.id, title: "Kirchhoff's Rules & Wheatstone Bridge" },
    });
    if (!existingLesson) {
      await prisma.lesson.create({
        data: {
          schoolId: cvmhsId,
          topicId: phyTp22.id,
          authorId: teacher1.id,
          title: "Kirchhoff's Rules & Wheatstone Bridge",
          lessonType: LessonType.CONCEPT,
          contentBody: { sections: ['KCR Junction Rule', 'KVR Loop Rule', 'Wheatstone Bridge Balance'] },
          durationMinutes: 30,
          lifecycle: ContentLifecycle.PUBLISHED,
          publishedAt: new Date('2026-12-18T09:00:00Z'),
        },
      });
    }

    const existingVideo = await prisma.videoLesson.findFirst({
      where: { topicId: phyTp22.id, title: 'Wheatstone Bridge Concept Explainer' },
    });
    if (!existingVideo) {
      await prisma.videoLesson.create({
        data: {
          schoolId: cvmhsId,
          topicId: phyTp22.id,
          assetId: notesAsset.id,
          title: 'Wheatstone Bridge Concept Explainer',
          language: PreferredLanguage.TA,
          durationSeconds: 480,
          transcriptText: 'Sample Tamil/English caption transcript placeholder for Wheatstone bridge derivation.',
          isAiGenerated: true,
          lifecycle: ContentLifecycle.REVIEW,
        },
      });
    }

    await prisma.topicProgress.upsert({
      where: { studentUserId_topicId: { studentUserId: student1.id, topicId: phyTp11.id } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, topicId: phyTp11.id, videoProgressPct: 100, notesCompleted: true, practiceCompleted: true, assessmentPassed: true, masteryPct: 90, status: LearningStatus.COMPLETED, completedAt: new Date('2026-12-05T15:20:00Z') },
    });
    await prisma.topicProgress.upsert({
      where: { studentUserId_topicId: { studentUserId: student1.id, topicId: phyTp21.id } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, topicId: phyTp21.id, videoProgressPct: 92, notesCompleted: true, practiceCompleted: true, assessmentPassed: false, masteryPct: 70, status: LearningStatus.IN_PROGRESS },
    });
    await prisma.chapterProgress.upsert({
      where: { studentUserId_chapterId: { studentUserId: student1.id, chapterId: phyCh1.id } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, chapterId: phyCh1.id, completedTopicsCount: 1, totalTopicsCount: 1, videoCompletionPct: 100, masteryPct: 86, status: LearningStatus.COMPLETED, completedAt: new Date('2026-12-05T15:20:00Z') },
    });
    await prisma.bookmark.upsert({
      where: { studentUserId_topicId: { studentUserId: student1.id, topicId: phyTp11.id } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, topicId: phyTp11.id, assetId: notesAsset.id, label: 'Key Vector Formula' },
    });
    const existingRevision = await prisma.revisionSchedule.findFirst({
      where: { schoolId: cvmhsId, studentUserId: student1.id, topicId: phyTp22.id },
    });
    if (!existingRevision) {
      await prisma.revisionSchedule.create({
        data: { schoolId: cvmhsId, studentUserId: student1.id, topicId: phyTp22.id, scheduledFor: new Date('2027-01-03T10:00:00Z'), intervalDays: 3, easeFactor: 2.3, status: RevisionStatus.DUE },
      });
    }
    const existingMistake = await prisma.mistakeNotebookEntry.findFirst({
      where: { schoolId: cvmhsId, studentUserId: student1.id, chapterId: phyCh2.id },
    });
    if (!existingMistake) {
      await prisma.mistakeNotebookEntry.create({
        data: {
          schoolId: cvmhsId,
          studentUserId: student1.id,
          subjectId: tnPhy12.id,
          chapterId: phyCh2.id,
          topicId: phyTp22.id,
          questionPrompt: 'Sign convention in closed KVR loop traversal',
          studentAnswer: '+IR when traversing along current direction',
          correctAnswer: '-IR (potential drop) when traversing along current direction',
          misconception: 'Reversed sign for potential drop across a resistor.',
          attemptCount: 2,
          resolved: false,
        },
      });
    }
    const existingActivity = await prisma.learningActivity.findFirst({
      where: { schoolId: cvmhsId, studentUserId: student1.id, topicId: phyTp21.id },
    });
    if (!existingActivity) {
      await prisma.learningActivity.create({
        data: { schoolId: cvmhsId, studentUserId: student1.id, chapterId: phyCh2.id, topicId: phyTp21.id, activityType: LearningActivityType.WATCH_VIDEO, durationSeconds: 900 },
      });
    }

    // 13. Progression Policy, Question Bank, Assessments, Strict >70% Evaluations & Override
    const policy = await prisma.progressionPolicy.upsert({
      where: { schoolId_versionNumber: { schoolId: cvmhsId, versionNumber: 1 } },
      update: {},
      create: {
        schoolId: cvmhsId,
        versionNumber: 1,
        thresholdPct: 70.00,
        comparisonOperator: 'GT',
        attemptPolicy: AttemptPolicy.LATEST,
        requireCoordinatorApproval: true,
        allowFirstChapterUnlocked: true,
        isActive: true,
        createdById: schoolAdminUser.id,
      },
    });

    const existingQ = await prisma.question.findFirst({ where: { code: 'Q-PHY-CH2-001' } });
    const q1 = existingQ ?? await prisma.question.create({
      data: {
        schoolId: cvmhsId,
        boardId: tnBoardId,
        syllabusVersionId: tnSyllabusId,
        classId: class12Id,
        subjectId: tnPhy12.id,
        chapterId: phyCh2.id,
        topicId: phyTp22.id,
        createdById: teacher1.id,
        code: 'Q-PHY-CH2-001',
        questionType: QuestionType.MCQ,
        difficulty: DifficultyLevel.MEDIUM,
        cognitiveSkill: 'Understand',
        defaultMarks: 2.0,
        lifecycle: QuestionLifecycle.ACTIVE,
      },
    });
    const qv1 = await prisma.questionVersion.upsert({
      where: { questionId_versionNumber: { questionId: q1.id, versionNumber: 1 } },
      update: {},
      create: {
        questionId: q1.id,
        versionNumber: 1,
        prompt: "Which conservation law forms the physical basis of Kirchhoff's Voltage Rule (KVR)?",
        correctAnswer: { optionKey: 'C' },
        explanation: 'KVR states ΣΔV = 0 around any closed loop, reflecting conservation of energy.',
        marks: 2.0,
        createdById: teacher1.id,
      },
    });
    for (const [idx, [key, text, correct]] of ([
      ['A', 'Conservation of linear momentum', false],
      ['B', 'Conservation of electric charge', false],
      ['C', 'Conservation of energy', true],
      ['D', 'Conservation of angular momentum', false],
    ] as const).entries()) {
      await prisma.questionOption.upsert({
        where: { questionVersionId_optionKey: { questionVersionId: qv1.id, optionKey: key } },
        update: {},
        create: { questionVersionId: qv1.id, optionKey: key, text, isCorrect: correct, displayOrder: idx + 1 },
      });
    }

    const upsertAssessment = async (title: string, subjectId: string, chapterId: string, totalMarks: number, type: AssessmentType) => {
      const existing = await prisma.assessment.findFirst({ where: { schoolId: cvmhsId, title } });
      return existing ?? prisma.assessment.create({
        data: {
          schoolId: cvmhsId,
          academicYearId: cvmhsYearId,
          boardId: tnBoardId,
          syllabusVersionId: tnSyllabusId,
          classId: class12Id,
          subjectId,
          chapterId,
          createdById: teacher1.id,
          title,
          assessmentType: type,
          durationMinutes: 25,
          totalMarks,
          passThresholdPct: 70.00,
          attemptPolicy: AttemptPolicy.LATEST,
          isGraded: true,
          isProgressionGate: type === AssessmentType.CHAPTER_GATE,
          aiRestricted: true,
          lifecycle: ContentLifecycle.PUBLISHED,
        },
      });
    };

    const asmPhyCh1 = await upsertAssessment('Chapter 1 Gate: Electrostatics', tnPhy12.id, phyCh1.id, 100, AssessmentType.CHAPTER_GATE);
    const asmPhyCh2 = await upsertAssessment('Chapter 2 Gate: Current Electricity', tnPhy12.id, phyCh2.id, 100, AssessmentType.CHAPTER_GATE);
    const asmMatCh2 = await upsertAssessment('Chapter 2 Gate: Complex Numbers', tnMat12.id, matCh2.id, 100, AssessmentType.CHAPTER_GATE);

    await prisma.assessmentItem.upsert({
      where: { assessmentId_questionVersionId: { assessmentId: asmPhyCh2.id, questionVersionId: qv1.id } },
      update: {},
      create: { assessmentId: asmPhyCh2.id, questionVersionId: qv1.id, itemOrder: 1, marks: 2.0 },
    });

    // Attempt 1: Student 1 passes Electrostatics with 86% (>70%) -> unlocks Ch 2 automatically
    const attPass = await prisma.attempt.upsert({
      where: { idempotencyKey: 'seed-att-s1-phy-ch1-pass' },
      update: {},
      create: {
        schoolId: cvmhsId,
        assessmentId: asmPhyCh1.id,
        studentUserId: student1.id,
        attemptNumber: 1,
        idempotencyKey: 'seed-att-s1-phy-ch1-pass',
        status: AttemptStatus.FINALIZED,
        startedAt: new Date('2026-12-05T14:40:00Z'),
        serverCutoffAt: new Date('2026-12-05T15:10:00Z'),
        submittedAt: new Date('2026-12-05T15:05:00Z'),
        finalizedAt: new Date('2026-12-05T15:20:00Z'),
        durationSeconds: 1500,
      },
    });
    const scorePass = await prisma.score.upsert({
      where: { attemptId: attPass.id },
      update: {},
      create: {
        schoolId: cvmhsId,
        attemptId: attPass.id,
        assessmentId: asmPhyCh1.id,
        studentUserId: student1.id,
        earnedMarks: 86.0000,
        maxMarks: 100.0000,
        rawPercentage: 86.000000,
        isProvisional: false,
        isFinalized: true,
        finalizedAt: new Date('2026-12-05T15:20:00Z'),
      },
    });
    const existingEvalPass = await prisma.progressionEvaluation.findFirst({ where: { attemptId: attPass.id } });
    const evalPass = existingEvalPass ?? await prisma.progressionEvaluation.create({
      data: {
        schoolId: cvmhsId,
        studentUserId: student1.id,
        chapterId: phyCh1.id,
        targetChapterId: phyCh2.id,
        assessmentId: asmPhyCh1.id,
        attemptId: attPass.id,
        scoreId: scorePass.id,
        policyId: policy.id,
        syllabusVersionId: tnSyllabusId,
        earnedMarks: 86.0000,
        maxMarks: 100.0000,
        thresholdPct: 70.00,
        comparisonOperator: 'GT',
        attemptPolicy: AttemptPolicy.LATEST,
        resultState: ProgressionState.UNLOCKED,
        passedStrictRule: true,
        reason: '8600 > 7000 (strictly greater than 70%). Automatic unlock granted.',
      },
    });
    await prisma.chapterUnlock.upsert({
      where: { studentUserId_chapterId_syllabusVersionId: { studentUserId: student1.id, chapterId: phyCh1.id, syllabusVersionId: tnSyllabusId } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, chapterId: phyCh1.id, syllabusVersionId: tnSyllabusId, unlockSource: UnlockSource.FIRST_CHAPTER, state: ProgressionState.UNLOCKED },
    });
    await prisma.chapterUnlock.upsert({
      where: { studentUserId_chapterId_syllabusVersionId: { studentUserId: student1.id, chapterId: phyCh2.id, syllabusVersionId: tnSyllabusId } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, chapterId: phyCh2.id, syllabusVersionId: tnSyllabusId, unlockSource: UnlockSource.AUTO_SCORE, state: ProgressionState.UNLOCKED, evaluationId: evalPass.id },
    });

    // Attempt 2: Student 1 exact 70.00% boundary in Current Electricity -> STAYS LOCKED!
    const att70 = await prisma.attempt.upsert({
      where: { idempotencyKey: 'seed-att-s1-phy-ch2-exact70' },
      update: {},
      create: {
        schoolId: cvmhsId,
        assessmentId: asmPhyCh2.id,
        studentUserId: student1.id,
        attemptNumber: 1,
        idempotencyKey: 'seed-att-s1-phy-ch2-exact70',
        status: AttemptStatus.FINALIZED,
        startedAt: new Date('2026-12-22T16:10:00Z'),
        serverCutoffAt: new Date('2026-12-22T16:40:00Z'),
        submittedAt: new Date('2026-12-22T16:35:00Z'),
        finalizedAt: new Date('2026-12-22T16:45:00Z'),
      },
    });
    const score70 = await prisma.score.upsert({
      where: { attemptId: att70.id },
      update: {},
      create: {
        schoolId: cvmhsId,
        attemptId: att70.id,
        assessmentId: asmPhyCh2.id,
        studentUserId: student1.id,
        earnedMarks: 70.0000,
        maxMarks: 100.0000,
        rawPercentage: 70.000000,
        isProvisional: false,
        isFinalized: true,
        finalizedAt: new Date('2026-12-22T16:45:00Z'),
      },
    });
    const existingEval70 = await prisma.progressionEvaluation.findFirst({ where: { attemptId: att70.id } });
    if (!existingEval70) {
      await prisma.progressionEvaluation.create({
        data: {
          schoolId: cvmhsId,
          studentUserId: student1.id,
          chapterId: phyCh2.id,
          targetChapterId: phyCh3.id,
          assessmentId: asmPhyCh2.id,
          attemptId: att70.id,
          scoreId: score70.id,
          policyId: policy.id,
          syllabusVersionId: tnSyllabusId,
          earnedMarks: 70.0000,
          maxMarks: 100.0000,
          thresholdPct: 70.00,
          comparisonOperator: 'GT',
          attemptPolicy: AttemptPolicy.LATEST,
          resultState: ProgressionState.LOCKED,
          passedStrictRule: false,
          reason: '7000 is NOT strictly greater than 7000. Chapter 3 remains LOCKED.',
        },
      });
    }

    // Attempt 3: Student 1 Math Ch 2 scored 68% -> Approved FacultyOverride (score stays 68%!)
    const attMath68 = await prisma.attempt.upsert({
      where: { idempotencyKey: 'seed-att-s1-mat-ch2-68' },
      update: {},
      create: {
        schoolId: cvmhsId,
        assessmentId: asmMatCh2.id,
        studentUserId: student1.id,
        attemptNumber: 1,
        idempotencyKey: 'seed-att-s1-mat-ch2-68',
        status: AttemptStatus.FINALIZED,
        startedAt: new Date('2026-12-08T12:40:00Z'),
        serverCutoffAt: new Date('2026-12-08T13:10:00Z'),
        submittedAt: new Date('2026-12-08T13:05:00Z'),
        finalizedAt: new Date('2026-12-08T13:15:00Z'),
      },
    });
    await prisma.score.upsert({
      where: { attemptId: attMath68.id },
      update: {},
      create: {
        schoolId: cvmhsId,
        attemptId: attMath68.id,
        assessmentId: asmMatCh2.id,
        studentUserId: student1.id,
        earnedMarks: 68.0000,
        maxMarks: 100.0000,
        rawPercentage: 68.000000,
        isProvisional: false,
        isFinalized: true,
        finalizedAt: new Date('2026-12-08T13:15:00Z'),
      },
    });
    const existingOvr = await prisma.facultyOverride.findFirst({
      where: { studentUserId: student1.id, targetChapterId: matCh3.id, syllabusVersionId: tnSyllabusId },
    });
    const approvedOvr = existingOvr ?? await prisma.facultyOverride.create({
      data: {
        schoolId: cvmhsId,
        studentUserId: student1.id,
        sourceChapterId: matCh2.id,
        targetChapterId: matCh3.id,
        assessmentId: asmMatCh2.id,
        attemptId: attMath68.id,
        syllabusVersionId: tnSyllabusId,
        originalScorePct: 68.000000,
        requiredThresholdPct: 70.00,
        requestedById: teacher2.id,
        reasonCode: 'VIVA_COMPETENCY',
        reasonText: 'Consistent mastery shown in tutorial worksheets and viva verification.',
        supportingEvidence: 'Worksheet Set B (18/20), Viva Verification #12.',
        status: OverrideStatus.APPROVED,
        resolvedAt: new Date('2026-12-11T16:00:00Z'),
      },
    });
    const existingApproval = await prisma.overrideApproval.findFirst({ where: { overrideId: approvedOvr.id } });
    if (!existingApproval) {
      await prisma.overrideApproval.create({
        data: {
          schoolId: cvmhsId,
          overrideId: approvedOvr.id,
          approverId: coordinatorUser.id,
          decision: OverrideStatus.APPROVED,
          comments: 'Evidence satisfies competency criteria. Original score preserved as 68%.',
        },
      });
    }
    await prisma.chapterUnlock.upsert({
      where: { studentUserId_chapterId_syllabusVersionId: { studentUserId: student1.id, chapterId: matCh3.id, syllabusVersionId: tnSyllabusId } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, chapterId: matCh3.id, syllabusVersionId: tnSyllabusId, unlockSource: UnlockSource.FACULTY_OVERRIDE, state: ProgressionState.UNLOCKED, overrideId: approvedOvr.id },
    });

    // 14. Treasure Hunt Seed (5 Gemstone Keys, 7 Adventure Maps, Checkpoints, Quizzes, Inventory & Rewards)
    const gemByKey = new Map<GemKeyId, string>();
    for (const gem of GEM_CATALOG) {
      const saved = await prisma.treasureKey.upsert({
        where: { gemId: gem.gemId },
        update: { name: gem.name, colorHex: gem.colorHex, description: gem.description },
        create: gem,
      });
      gemByKey.set(gem.gemId, saved.id);
    }

    const mapByCode = new Map<string, string>();
    for (const m of TREASURE_MAPS_SEED) {
      const savedMap = await prisma.treasureMap.upsert({
        where: { mapKey: m.mapKey },
        update: { name: m.name, themeName: m.themeName, tagline: m.tagline, trophyTitle: m.trophyTitle },
        create: {
          mapKey: m.mapKey,
          subjectCode: m.subjectCode,
          name: m.name,
          themeName: m.themeName,
          tagline: m.tagline,
          iconKey: m.iconKey,
          primaryHex: m.primaryHex,
          secondaryHex: m.secondaryHex,
          trophyTitle: m.trophyTitle,
          totalCheckpoints: m.totalCheckpoints,
          displayOrder: m.displayOrder,
        },
      });
      mapByCode.set(m.subjectCode, savedMap.id);

      await prisma.treasureChestReward.upsert({
        where: { mapId: savedMap.id },
        update: {},
        create: {
          mapId: savedMap.id,
          badgeCode: m.badgeCode,
          title: m.trophyTitle,
          description: `Awarded upon collecting all ${String(m.totalCheckpoints)} gemstone keys in ${m.name}.`,
          requiredKeysCount: m.totalCheckpoints,
        },
      });
    }

    // Chemistry Unit 1 & Unit 2 checkpoints (matching frontend src/data/treasureHuntData.ts)
    const chemMapId = mapByCode.get('chemistry')!;
    const chemU1 = await prisma.treasureCheckpoint.upsert({
      where: { checkpointCode: 'chem-u1' },
      update: {},
      create: {
        mapId: chemMapId,
        chapterId: cheCh1.id,
        checkpointCode: 'chem-u1',
        unitNumber: 1,
        chapterCode: 'CH 01',
        title: 'Metallurgy & Extraction',
        shortTitle: 'Metallurgy',
        description: 'Ore concentration, Ellingham diagrams, smelting & refining vaults.',
        durationMin: 8,
        gemId: GemKeyId.RUBY,
        treasureKeyId: gemByKey.get(GemKeyId.RUBY)!,
        keyLabel: 'Ruby Key',
        passThresholdPct: 70.00,
        displayOrder: 1,
      },
    });
    const chemU2 = await prisma.treasureCheckpoint.upsert({
      where: { checkpointCode: 'chem-u2' },
      update: {},
      create: {
        mapId: chemMapId,
        chapterId: cheCh2.id,
        checkpointCode: 'chem-u2',
        unitNumber: 2,
        chapterCode: 'CH 02',
        title: 'p-Block Elements – I',
        shortTitle: 'p-Block I',
        description: 'Boron crystals, diborane bridges and allotropes of carbon.',
        durationMin: 8,
        gemId: GemKeyId.SAPPHIRE,
        treasureKeyId: gemByKey.get(GemKeyId.SAPPHIRE)!,
        keyLabel: 'Sapphire Key',
        passThresholdPct: 70.00,
        displayOrder: 2,
      },
    });
    const chemQ1Quiz = await prisma.treasureQuiz.upsert({
      where: { checkpointId: chemU1.id },
      update: {},
      create: { checkpointId: chemU1.id, title: 'Metallurgy & Extraction Vault Quiz', durationMin: 8, passThresholdPct: 70.00 },
    });
    await prisma.treasureQuizQuestion.upsert({
      where: { externalKey: 'chem-u1-q1' },
      update: {},
      create: {
        quizId: chemQ1Quiz.id,
        externalKey: 'chem-u1-q1',
        questionText: 'Which method best concentrates sulphide ores like PbS and ZnS?',
        options: ['Hydraulic washing', 'Froth flotation', 'Magnetic separation', 'Leaching'],
        correctIndex: 1,
        explanation: 'Pine oil wets sulphide ores preferentially, carrying them to the surface froth.',
        topicTag: 'Metallurgy',
        questionOrder: 1,
      },
    });
    await prisma.treasureQuizQuestion.upsert({
      where: { externalKey: 'chem-u1-q2' },
      update: {},
      create: {
        quizId: chemQ1Quiz.id,
        externalKey: 'chem-u1-q2',
        questionText: 'Limestone (CaCO₃) is added to a blast furnace primarily to act as a:',
        options: ['Flux removing silica as slag', 'Reducing agent', 'Oxidizing agent', 'Catalyst'],
        correctIndex: 0,
        explanation: 'CaO combines with SiO₂ to form molten CaSiO₃ slag.',
        topicTag: 'Metallurgy',
        questionOrder: 2,
      },
    });

    // Seed Student 1 Treasure Hunt Chemistry progress (Unit 1 completed + Ruby Key earned, Unit 2 available)
    await prisma.treasureStudentProgress.upsert({
      where: { studentUserId_mapId: { studentUserId: student1.id, mapId: chemMapId } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, mapId: chemMapId, started: true, completedCheckpointsCount: 1, keysCollectedCount: 1, treasureOpened: false, lastPlayedAt: new Date('2026-12-20T18:00:00Z') },
    });
    await prisma.treasureCheckpointProgress.upsert({
      where: { studentUserId_checkpointId: { studentUserId: student1.id, checkpointId: chemU1.id } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, checkpointId: chemU1.id, status: CheckpointStatus.COMPLETED, learningCompleted: true, bestScorePct: 100.00, lastScorePct: 100.00, attemptCount: 1, keyCollected: true, completedAt: new Date('2026-12-20T18:00:00Z') },
    });
    await prisma.treasureCheckpointProgress.upsert({
      where: { studentUserId_checkpointId: { studentUserId: student1.id, checkpointId: chemU2.id } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, checkpointId: chemU2.id, status: CheckpointStatus.AVAILABLE, learningCompleted: true, unlockedAt: new Date('2026-12-20T18:00:00Z') },
    });
    const chemAttempt = await prisma.treasureQuizAttempt.upsert({
      where: { idempotencyKey: 'seed-th-s1-chem-u1-a1' },
      update: {},
      create: {
        schoolId: cvmhsId,
        studentUserId: student1.id,
        quizId: chemQ1Quiz.id,
        checkpointId: chemU1.id,
        attemptNumber: 1,
        idempotencyKey: 'seed-th-s1-chem-u1-a1',
        answers: { 'chem-u1-q1': 1, 'chem-u1-q2': 0 },
        correctCount: 2,
        incorrectCount: 0,
        totalQuestions: 2,
        scorePct: 100.00,
        passed: true,
        isFirstKey: true,
      },
    });
    await prisma.treasureKeyInventory.upsert({
      where: { studentUserId_checkpointId: { studentUserId: student1.id, checkpointId: chemU1.id } },
      update: {},
      create: {
        schoolId: cvmhsId,
        studentUserId: student1.id,
        checkpointId: chemU1.id,
        treasureKeyId: gemByKey.get(GemKeyId.RUBY)!,
        awardedAttemptId: chemAttempt.id,
      },
    });

    // Physics Unit 1 checkpoint
    const phyMapId = mapByCode.get('physics')!;
    const phyU1 = await prisma.treasureCheckpoint.upsert({
      where: { checkpointCode: 'phy-u1' },
      update: {},
      create: {
        mapId: phyMapId,
        unitId: phyUnit1.id,
        chapterId: phyCh1.id,
        checkpointCode: 'phy-u1',
        unitNumber: 1,
        chapterCode: 'CH 01',
        title: 'Electrostatics Orbit',
        shortTitle: 'Electrostatics',
        description: "Gauss's law, electric flux and planetary capacitance fields.",
        durationMin: 7,
        gemId: GemKeyId.SAPPHIRE,
        treasureKeyId: gemByKey.get(GemKeyId.SAPPHIRE)!,
        keyLabel: 'Sapphire Key',
        passThresholdPct: 70.00,
        displayOrder: 1,
      },
    });
    await prisma.treasureQuiz.upsert({
      where: { checkpointId: phyU1.id },
      update: {},
      create: { checkpointId: phyU1.id, title: 'Electrostatics Orbit Quiz', durationMin: 7, passThresholdPct: 70.00 },
    });

    // 15. Attendance, Timetable, Calendar, Assignments, Live Class, Notifications, Support, AI Review & Billing
    const attSession = await prisma.attendanceSession.upsert({
      where: { schoolId_sectionId_sessionDate_periodNumber: { schoolId: cvmhsId, sectionId: sec12A.id, sessionDate: new Date('2026-12-30'), periodNumber: 1 } },
      update: {},
      create: { schoolId: cvmhsId, academicYearId: cvmhsYearId, sectionId: sec12A.id, subjectId: tnPhy12.id, teacherUserId: teacher1.id, sessionDate: new Date('2026-12-30'), periodNumber: 1 },
    });
    await prisma.attendanceRecord.upsert({
      where: { sessionId_studentUserId: { sessionId: attSession.id, studentUserId: student1.id } },
      update: {},
      create: { schoolId: cvmhsId, sessionId: attSession.id, studentUserId: student1.id, status: AttendanceStatus.PRESENT, markedById: teacher1.id },
    });
    await prisma.attendanceRecord.upsert({
      where: { sessionId_studentUserId: { sessionId: attSession.id, studentUserId: student2.id } },
      update: {},
      create: { schoolId: cvmhsId, sessionId: attSession.id, studentUserId: student2.id, status: AttendanceStatus.PRESENT, markedById: teacher1.id },
    });

    await prisma.timetableEntry.upsert({
      where: { schoolId_academicYearId_sectionId_dayOfWeek_periodNumber: { schoolId: cvmhsId, academicYearId: cvmhsYearId, sectionId: sec12A.id, dayOfWeek: 1, periodNumber: 2 } },
      update: {},
      create: { schoolId: cvmhsId, academicYearId: cvmhsYearId, sectionId: sec12A.id, subjectId: tnPhy12.id, teacherUserId: teacher1.id, dayOfWeek: 1, periodNumber: 2, startTime: '10:30', endTime: '11:20', room: 'Phy-Live-12A', isLive: true },
    });

    const existingCal = await prisma.calendarEvent.findFirst({ where: { schoolId: cvmhsId, title: 'Pongal Academic Holiday' } });
    if (!existingCal) {
      await prisma.calendarEvent.create({
        data: { schoolId: cvmhsId, academicYearId: cvmhsYearId, title: 'Pongal Academic Holiday', eventType: CalendarEventType.HOLIDAY, startsAt: new Date('2027-01-14T00:00:00Z'), endsAt: new Date('2027-01-16T23:59:59Z'), createdById: schoolAdminUser.id },
      });
    }

    const existingAsg = await prisma.assignment.findFirst({ where: { schoolId: cvmhsId, title: 'Wheatstone Bridge Numerical Problem Set' } });
    const asg1 = existingAsg ?? await prisma.assignment.create({
      data: {
        schoolId: cvmhsId,
        academicYearId: cvmhsYearId,
        sectionId: sec12A.id,
        subjectId: tnPhy12.id,
        chapterId: phyCh2.id,
        createdById: teacher1.id,
        title: 'Wheatstone Bridge Numerical Problem Set',
        assignmentType: AssignmentType.ASSIGNMENT,
        instructions: 'Solve problems 1–8 applying Kirchhoff’s rules with labeled circuit diagrams.',
        maxMarks: 20.00,
        dueAt: new Date('2027-01-05T18:29:00Z'),
        lifecycle: ContentLifecycle.PUBLISHED,
      },
    });
    await prisma.assignmentSubmission.upsert({
      where: { assignmentId_studentUserId: { assignmentId: asg1.id, studentUserId: student1.id } },
      update: {},
      create: { schoolId: cvmhsId, assignmentId: asg1.id, studentUserId: student1.id, status: SubmissionStatus.DRAFT, submissionText: 'Draft solution steps 1-4 completed.' },
    });

    await prisma.liveClass.upsert({
      where: { roomCode: 'PHY-LIVE-12A-2027' },
      update: {},
      create: {
        schoolId: cvmhsId,
        academicYearId: cvmhsYearId,
        sectionId: sec12A.id,
        subjectId: tnPhy12.id,
        chapterId: phyCh2.id,
        teacherUserId: teacher1.id,
        title: 'Kirchhoff’s Rules Problem-Solving Session',
        roomCode: 'PHY-LIVE-12A-2027',
        scheduledStartAt: new Date('2027-01-02T05:00:00Z'),
        scheduledEndAt: new Date('2027-01-02T05:50:00Z'),
        status: LiveClassStatus.SCHEDULED,
      },
    });

    await prisma.studentPerformanceSnapshot.upsert({
      where: { schoolId_studentUserId_subjectId_periodLabel: { schoolId: cvmhsId, studentUserId: student1.id, subjectId: tnPhy12.id, periodLabel: '2026-12' } },
      update: {},
      create: { schoolId: cvmhsId, studentUserId: student1.id, subjectId: tnPhy12.id, periodLabel: '2026-12', masteryPct: 78.00, videoCompletionPct: 92.00, attendancePct: 96.00, assignmentAvgPct: 90.00, assessmentAvgPct: 78.00, riskLevel: RiskLevel.LOW },
    });

    const existingInt = await prisma.interventionRecord.findFirst({ where: { schoolId: cvmhsId, studentUserId: student1.id, chapterId: phyCh2.id } });
    if (!existingInt) {
      await prisma.interventionRecord.create({
        data: {
          schoolId: cvmhsId,
          studentUserId: student1.id,
          ownerId: teacher1.id,
          subjectId: tnPhy12.id,
          chapterId: phyCh2.id,
          reason: 'Exact 70.00% score on Current Electricity gate assessment.',
          evidence: 'Score 70.00% does not meet strict >70% unlock rule; sign convention error in KVR.',
          recommendedAction: 'Assign targeted KVR loop practice sheet and optional reassessment.',
          status: InterventionStatus.OPEN,
        },
      });
    }

    const existingNotif = await prisma.notification.findFirst({ where: { recipientUserId: student1.id, category: NotificationCategory.CHAPTER_UNLOCKS } });
    if (!existingNotif) {
      await prisma.notification.create({
        data: {
          schoolId: cvmhsId,
          recipientUserId: student1.id,
          category: NotificationCategory.CHAPTER_UNLOCKS,
          title: 'Chapter 3 Remains Locked (Boundary: 70%)',
          message: 'A score strictly greater than 70% is required to unlock Magnetism & Magnetic Effects.',
          severity: NotificationSeverity.WARNING,
          channel: NotificationChannel.IN_APP,
          routeHint: 'subjects',
        },
      });
    }
    await prisma.notificationPreference.upsert({
      where: { userId_category: { userId: student1.id, category: NotificationCategory.CHAPTER_UNLOCKS } },
      update: {},
      create: { userId: student1.id, category: NotificationCategory.CHAPTER_UNLOCKS, inAppEnabled: true, emailEnabled: true, smsEnabled: false },
    });

    const existingAnnouncement = await prisma.announcement.findFirst({ where: { schoolId: cvmhsId, title: 'Welcome to Academic Session 2026–2027' } });
    if (!existingAnnouncement) {
      await prisma.announcement.create({
        data: {
          schoolId: cvmhsId,
          authorId: schoolAdminUser.id,
          title: 'Welcome to Academic Session 2026–2027',
          body: 'All multi-board syllabi and progression policies (>70% strict threshold) are live.',
          audienceScope: { roles: ['STUDENT', 'TEACHER', 'PARENT'] },
          priority: AnnouncementPriority.NORMAL,
          publishedAt: new Date('2026-06-01T08:00:00Z'),
        },
      });
    }

    // AI governance & human review gate example
    const promptVer = await prisma.promptVersion.upsert({
      where: { code_versionNumber: { code: 'CONCEPT_VIDEO_STORYBOARD', versionNumber: 1 } },
      update: {},
      create: {
        code: 'CONCEPT_VIDEO_STORYBOARD',
        versionNumber: 1,
        purpose: 'Generate topic-grounded animated concept video storyboards for human review.',
        systemPrompt: 'Generate syllabus-aligned educational storyboard scenes with citations.',
        modelProvider: 'mock-provider',
        modelName: 'lms-storyboard-v1',
        createdById: superAdminUser.id,
      },
    });
    const existingAiJob = await prisma.aIJob.findFirst({ where: { schoolId: cvmhsId, topicId: phyTp22.id, jobType: AIJobType.VIDEO_GENERATION } });
    const aiJob = existingAiJob ?? await prisma.aIJob.create({
      data: {
        schoolId: cvmhsId,
        requestedById: teacher1.id,
        topicId: phyTp22.id,
        promptVersionId: promptVer.id,
        jobType: AIJobType.VIDEO_GENERATION,
        status: AIJobStatus.REVIEW_REQUIRED,
        inputPayload: { board: 'TN_STATE', classLevel: 12, topic: "Kirchhoff's Rules & Wheatstone Bridge" },
        attempts: 1,
      },
    });
    const existingGen = await prisma.generatedAsset.findFirst({ where: { aiJobId: aiJob.id } });
    const genAsset = existingGen ?? await prisma.generatedAsset.create({
      data: {
        schoolId: cvmhsId,
        aiJobId: aiJob.id,
        topicId: phyTp22.id,
        assetType: GeneratedAssetType.STORYBOARD,
        title: 'Wheatstone Bridge Storyboard Draft',
        modelProvider: 'mock-provider',
        promptVersion: 'CONCEPT_VIDEO_STORYBOARD:v1',
        sourceRefs: [notesAsset.id],
        status: GeneratedAssetStatus.REVIEW_REQUIRED,
      },
    });
    const existingReview = await prisma.reviewDecision.findFirst({ where: { generatedAssetId: genAsset.id } });
    if (!existingReview) {
      await prisma.reviewDecision.create({
        data: {
          schoolId: cvmhsId,
          reviewerId: reviewerUser.id,
          generatedAssetId: genAsset.id,
          decision: ReviewDecisionType.CHANGES_REQUESTED,
          comments: 'Verify sign convention arrow overlay in Scene 3 before approving for publication.',
        },
      });
    }

    // Support ticket with masked PII
    await prisma.supportTicket.upsert({
      where: { ticketCode: 'TKT-4082' },
      update: {},
      create: {
        schoolId: cvmhsId,
        ticketCode: 'TKT-4082',
        requesterUserId: student1.id,
        requesterName: 'Kavya Subramanian (Demo)',
        maskedEmail: 'k***a@l***s.example.test',
        maskedPhone: '+91 ******0001',
        requesterRole: 'Student',
        assignedToId: supportUser.id,
        category: 'Progression Policy',
        subject: 'Chapter 3 unlock clarification after 70% score',
        description: 'Student scored 70.00% and seeks confirmation of strict >70% unlock policy.',
        priority: TicketPriority.MEDIUM,
        status: TicketStatus.OPEN,
        accessApproval: SupportAccessApproval.NOT_REQUESTED,
      },
    });

    // Billing plans, subscription & feature flags
    const schoolPlan = await prisma.subscriptionPlan.upsert({
      where: { code: 'SCHOOL_STANDARD_ANNUAL' },
      update: {},
      create: {
        code: 'SCHOOL_STANDARD_ANNUAL',
        name: 'School Standard Annual',
        tier: PlanTier.SCHOOL,
        priceInr: 49999.00,
        billingCycle: BillingCycle.YEARLY,
        maxSeats: 500,
        storageQuotaGb: 250,
        aiQuotaMonthly: 10000,
        features: { treasureHunt: true, aiTutor: true, videoStudio: true, multiBoard: true },
      },
    });
    const existingSub = await prisma.subscription.findFirst({ where: { schoolId: cvmhsId, planId: schoolPlan.id } });
    if (!existingSub) {
      await prisma.subscription.create({
        data: {
          schoolId: cvmhsId,
          planId: schoolPlan.id,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: new Date('2026-06-01T00:00:00Z'),
          currentPeriodEnd: new Date('2027-05-31T23:59:59Z'),
        },
      });
    }
    await prisma.featureFlag.upsert({
      where: { key: 'treasure_hunt_enabled' },
      update: {},
      create: { key: 'treasure_hunt_enabled', description: 'Enables the Treasure Hunt adventure quiz portal.', isEnabledGlobal: true },
    });
    await prisma.featureFlag.upsert({
      where: { key: 'ai_auto_publish_disabled' },
      update: {},
      create: { key: 'ai_auto_publish_disabled', description: 'Enforces mandatory human review before publishing AI outputs.', isEnabledGlobal: true },
    });

    // One append-only seed initialization AuditEvent (never mutated/deleted)
    const existingAudit = await prisma.auditEvent.findFirst({ where: { action: 'SEED_INITIALIZATION', entityId: 'lms-db-seed-v1' } });
    if (!existingAudit) {
      await prisma.auditEvent.create({
        data: {
          schoolId: null,
          actorRole: 'SYSTEM_SEED',
          action: 'SEED_INITIALIZATION',
          entityType: 'Database',
          entityId: 'lms-db-seed-v1',
          reason: 'Synthetic development dataset initialized across all 8 LMS portals.',
        },
      });
    }

    const counts = await Promise.all([
      prisma.role.count(),
      prisma.permission.count(),
      prisma.board.count(),
      prisma.class.count(),
      prisma.boardClass.count(),
      prisma.school.count(),
      prisma.user.count(),
      prisma.subject.count(),
      prisma.chapter.count(),
      prisma.treasureMap.count(),
      prisma.treasureCheckpoint.count(),
      prisma.treasureKeyInventory.count(),
      prisma.progressionEvaluation.count(),
      prisma.chapterUnlock.count(),
    ]);

    console.log(
      `Seed completed: roles=${counts[0]}, permissions=${counts[1]}, boards=${counts[2]}, classes=${counts[3]}, boardClasses=${counts[4]}, schools=${counts[5]}, users=${counts[6]}, subjects=${counts[7]}, chapters=${counts[8]}, treasureMaps=${counts[9]}, treasureCheckpoints=${counts[10]}, treasureKeysCollected=${counts[11]}, progressionEvals=${counts[12]}, chapterUnlocks=${counts[13]}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
});
