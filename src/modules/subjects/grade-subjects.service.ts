import {
  EnrolmentStatus,
  RoleCode,
  VideoLectureStatus,
  type PrismaClient,
} from '../../generated/prisma/client.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { isSchoolAdminFor, isSuperAdmin } from '../../shared/rbac/policies.js';

export type GradeLevel = 9 | 10 | 11 | 12;

export interface DefaultSubjectRule {
  subjectCode: string;
  subjectName: string;
  description: string;
  displayOrder: number;
}

/**
 * Canonical Grade-wise Subject Allocation Rules (Single Source of Truth):
 * - Grades 9 & 10: Mathematics, Physics, Chemistry, Biology, Social Science, English
 * - Grades 11 & 12: Physics, Chemistry, Biology, Mathematics, Computer Science, English
 *
 * Strictly enforced:
 * - Social Science is ONLY allowed for Grades 9 & 10.
 * - Computer Science is ONLY allowed for Grades 11 & 12.
 */
export const GRADE_SUBJECT_RULES: Record<GradeLevel, ReadonlyArray<DefaultSubjectRule>> = {
  9: [
    { subjectCode: 'MATHEMATICS', subjectName: 'Mathematics', description: 'Algebra, geometry, number systems, and statistics.', displayOrder: 1 },
    { subjectCode: 'PHYSICS', subjectName: 'Physics', description: 'Motion, force, gravitation, work, energy, and sound.', displayOrder: 2 },
    { subjectCode: 'CHEMISTRY', subjectName: 'Chemistry', description: 'Matter, atoms, molecules, and atomic structure.', displayOrder: 3 },
    { subjectCode: 'BIOLOGY', subjectName: 'Biology', description: 'Cell structure, tissues, diversity, and health.', displayOrder: 4 },
    { subjectCode: 'SOCIAL_SCIENCE', subjectName: 'Social Science', description: 'History, geography, civics, and economics.', displayOrder: 5 },
    { subjectCode: 'ENGLISH', subjectName: 'English', description: 'Grammar, comprehension, composition, and literature.', displayOrder: 6 },
  ],
  10: [
    { subjectCode: 'MATHEMATICS', subjectName: 'Mathematics', description: 'Polynomials, trigonometry, quadratics, and probability.', displayOrder: 1 },
    { subjectCode: 'PHYSICS', subjectName: 'Physics', description: 'Light, optics, electricity, and magnetism.', displayOrder: 2 },
    { subjectCode: 'CHEMISTRY', subjectName: 'Chemistry', description: 'Chemical reactions, acids, metals, and carbon compounds.', displayOrder: 3 },
    { subjectCode: 'BIOLOGY', subjectName: 'Biology', description: 'Life processes, control, reproduction, and heredity.', displayOrder: 4 },
    { subjectCode: 'SOCIAL_SCIENCE', subjectName: 'Social Science', description: 'Modern history, democratic politics, and economy.', displayOrder: 5 },
    { subjectCode: 'ENGLISH', subjectName: 'English', description: 'Advanced grammar, writing skills, and prose/poetry.', displayOrder: 6 },
  ],
  11: [
    { subjectCode: 'PHYSICS', subjectName: 'Physics', description: 'Kinematics, laws of motion, thermodynamics, and waves.', displayOrder: 1 },
    { subjectCode: 'CHEMISTRY', subjectName: 'Chemistry', description: 'Chemical bonding, equilibrium, and organic basics.', displayOrder: 2 },
    { subjectCode: 'BIOLOGY', subjectName: 'Biology', description: 'Living world, plant & human physiology.', displayOrder: 3 },
    { subjectCode: 'MATHEMATICS', subjectName: 'Mathematics', description: 'Sets, calculus basics, limits, and coordinate geometry.', displayOrder: 4 },
    { subjectCode: 'COMPUTER_SCIENCE', subjectName: 'Computer Science', description: 'Python programming, logic, algorithms, and data.', displayOrder: 5 },
    { subjectCode: 'ENGLISH', subjectName: 'English', description: 'Academic reading, analytical writing, and literature.', displayOrder: 6 },
  ],
  12: [
    { subjectCode: 'PHYSICS', subjectName: 'Physics', description: 'Electrostatics, optics, modern physics, and semiconductors.', displayOrder: 1 },
    { subjectCode: 'CHEMISTRY', subjectName: 'Chemistry', description: 'Electrochemistry, kinetics, coordination, and biomolecules.', displayOrder: 2 },
    { subjectCode: 'BIOLOGY', subjectName: 'Biology', description: 'Genetics, biotechnology, and ecology.', displayOrder: 3 },
    { subjectCode: 'MATHEMATICS', subjectName: 'Mathematics', description: 'Matrices, calculus, differential equations, and vectors.', displayOrder: 4 },
    { subjectCode: 'COMPUTER_SCIENCE', subjectName: 'Computer Science', description: 'Data structures, SQL databases, networks, and Python.', displayOrder: 5 },
    { subjectCode: 'ENGLISH', subjectName: 'English', description: 'Board-level literature, composition, and comprehension.', displayOrder: 6 },
  ],
};

export function normalizeSubjectCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function assertSubjectAllowedForGrade(gradeLevel: number, subjectCode: string, subjectName = ''): void {
  if (![9, 10, 11, 12].includes(gradeLevel)) {
    throw new BadRequestError('Grade level must be 9, 10, 11, or 12');
  }
  const code = normalizeSubjectCode(subjectCode);
  const nameLower = subjectName.trim().toLowerCase();

  const isSocialScience =
    code === 'SOCIAL_SCIENCE' || code === 'SOCIAL' || nameLower === 'social science';
  const isComputerScience =
    code === 'COMPUTER_SCIENCE' || code === 'CS' || code === 'COMP_SCI' || nameLower === 'computer science';

  if (isSocialScience && (gradeLevel === 11 || gradeLevel === 12)) {
    throw new BadRequestError(
      'Social Science is only permitted for Grades 9 and 10, not Grades 11 or 12.',
      { code: 'INVALID_GRADE_SUBJECT_RULE' },
    );
  }
  if (isComputerScience && (gradeLevel === 9 || gradeLevel === 10)) {
    throw new BadRequestError(
      'Computer Science is only permitted for Grades 11 and 12, not Grades 9 or 10.',
      { code: 'INVALID_GRADE_SUBJECT_RULE' },
    );
  }
}

export class GradeSubjectsService {
  constructor(private readonly prisma: PrismaClient) {}

  private resolveSchoolId(auth: AuthContext, requested?: string): string {
    if (isSuperAdmin(auth)) {
      const sid = requested ?? auth.schoolId;
      if (!sid) throw new BadRequestError('schoolId is required');
      return sid;
    }
    if (!auth.schoolId) {
      throw new ForbiddenError('School membership is required');
    }
    if (requested && requested !== auth.schoolId) {
      throw new ForbiddenError('Cross-school subject access is forbidden', {
        code: 'CROSS_TENANT_FORBIDDEN',
      });
    }
    return auth.schoolId;
  }

  async ensureDefaultMappingsForSchool(schoolId: string): Promise<number> {
    let createdOrEnsured = 0;
    for (const grade of [9, 10, 11, 12] as GradeLevel[]) {
      for (const rule of GRADE_SUBJECT_RULES[grade]) {
        await this.prisma.gradeSubjectMapping.upsert({
          where: {
            schoolId_gradeLevel_subjectCode: {
              schoolId,
              gradeLevel: grade,
              subjectCode: rule.subjectCode,
            },
          },
          update: {},
          create: {
            schoolId,
            gradeLevel: grade,
            subjectCode: rule.subjectCode,
            subjectName: rule.subjectName,
            description: rule.description,
            isCore: true,
            isDefault: true,
            isActive: true,
            displayOrder: rule.displayOrder,
          },
        });
        createdOrEnsured += 1;
      }
    }
    return createdOrEnsured;
  }

  getCanonicalRules() {
    return {
      rules: GRADE_SUBJECT_RULES,
      constraints: {
        socialScienceGrades: [9, 10],
        computerScienceGrades: [11, 12],
        commonSubjects: ['MATHEMATICS', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'ENGLISH'],
      },
    };
  }

  async listMappings(auth: AuthContext, gradeLevel?: number, requestedSchoolId?: string) {
    const schoolId = this.resolveSchoolId(auth, requestedSchoolId);
    await this.ensureDefaultMappingsForSchool(schoolId);

    const where = {
      schoolId,
      ...(gradeLevel ? { gradeLevel } : {}),
    };

    const items = await this.prisma.gradeSubjectMapping.findMany({
      where,
      orderBy: [{ gradeLevel: 'asc' }, { displayOrder: 'asc' }, { subjectName: 'asc' }],
    });

    // Defense-in-depth filter so grade rules can never be violated even if DB rows were altered manually
    const filtered = items.filter((item) => {
      try {
        assertSubjectAllowedForGrade(item.gradeLevel, item.subjectCode, item.subjectName);
        return true;
      } catch {
        return false;
      }
    });

    return { items: filtered };
  }

  async addCustomMapping(
    auth: AuthContext,
    input: {
      schoolId?: string;
      gradeLevel: number;
      subjectCode: string;
      subjectName: string;
      description?: string;
      isCore?: boolean;
    },
  ) {
    const schoolId = this.resolveSchoolId(auth, input.schoolId);
    if (!isSuperAdmin(auth) && !isSchoolAdminFor(auth, schoolId)) {
      throw new ForbiddenError('Only school administrators can configure grade subjects');
    }

    const code = normalizeSubjectCode(input.subjectCode);
    assertSubjectAllowedForGrade(input.gradeLevel, code, input.subjectName);

    const count = await this.prisma.gradeSubjectMapping.count({
      where: { schoolId, gradeLevel: input.gradeLevel },
    });

    const item = await this.prisma.gradeSubjectMapping.upsert({
      where: {
        schoolId_gradeLevel_subjectCode: {
          schoolId,
          gradeLevel: input.gradeLevel,
          subjectCode: code,
        },
      },
      update: {
        subjectName: input.subjectName.trim(),
        description: input.description?.trim() ?? '',
        isCore: input.isCore ?? false,
        isActive: true,
      },
      create: {
        schoolId,
        gradeLevel: input.gradeLevel,
        subjectCode: code,
        subjectName: input.subjectName.trim(),
        description: input.description?.trim() ?? '',
        isCore: input.isCore ?? false,
        isDefault: false,
        isActive: true,
        displayOrder: count + 1,
      },
    });

    return { item };
  }

  async toggleMapping(auth: AuthContext, id: string, isActive: boolean) {
    const existing = await this.prisma.gradeSubjectMapping.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Grade subject mapping not found');
    const schoolId = this.resolveSchoolId(auth, existing.schoolId);
    if (!isSuperAdmin(auth) && !isSchoolAdminFor(auth, schoolId)) {
      throw new ForbiddenError('Only school administrators can update grade subjects');
    }

    const updated = await this.prisma.gradeSubjectMapping.update({
      where: { id },
      data: { isActive },
    });
    return { item: updated };
  }

  async getStats(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = this.resolveSchoolId(auth, requestedSchoolId);
    await this.ensureDefaultMappingsForSchool(schoolId);

    const [mappings, lectureCount] = await Promise.all([
      this.prisma.gradeSubjectMapping.findMany({ where: { schoolId } }),
      this.prisma.videoLecture.count({ where: { schoolId, status: VideoLectureStatus.PUBLISHED } }),
    ]);

    const byGrade = ([9, 10, 11, 12] as GradeLevel[]).map((grade) => {
      const rows = mappings.filter((m) => m.gradeLevel === grade);
      return {
        gradeLevel: grade,
        totalSubjects: rows.length,
        activeSubjects: rows.filter((r) => r.isActive).length,
        inactiveSubjects: rows.filter((r) => !r.isActive).length,
        defaultSubjects: rows.filter((r) => r.isDefault).length,
        customSubjects: rows.filter((r) => !r.isDefault).length,
      };
    });

    return { byGrade, publishedVideoLectures: lectureCount };
  }

  /**
   * Backend-controlled automatic subject resolution for the authenticated student.
   * Students CANNOT pass a gradeLevel or select unauthorized subjects.
   */
  async getStudentGradeSubjects(auth: AuthContext) {
    const schoolId = this.resolveSchoolId(auth);
    await this.ensureDefaultMappingsForSchool(schoolId);

    const enrolment = await this.prisma.enrolment.findFirst({
      where: {
        schoolId,
        studentUserId: auth.userId,
        status: EnrolmentStatus.ACTIVE,
      },
      include: {
        section: {
          include: {
            class: { select: { id: true, level: true, code: true, name: true } },
            board: { select: { id: true, code: true, name: true } },
          },
        },
        academicYear: { select: { id: true, label: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!enrolment) {
      return {
        enrolled: false,
        gradeLevel: null,
        className: null,
        sectionName: null,
        academicYearLabel: null,
        subjects: [],
      };
    }

    const gradeLevel = enrolment.section.class.level;
    const [mappings, lectures, progressRows] = await Promise.all([
      this.prisma.gradeSubjectMapping.findMany({
        where: { schoolId, gradeLevel, isActive: true },
        orderBy: [{ displayOrder: 'asc' }, { subjectName: 'asc' }],
      }),
      this.prisma.videoLecture.findMany({
        where: { schoolId, status: VideoLectureStatus.PUBLISHED },
        include: { subject: { select: { name: true, code: true } }, creator: { select: { fullName: true } } },
      }),
      this.prisma.videoProgress.findMany({
        where: { schoolId, studentUserId: auth.userId },
      }),
    ]);

    const progressMap = new Map(progressRows.map((p) => [p.lectureId, p]));

    const subjects = mappings
      .filter((m) => {
        try {
          assertSubjectAllowedForGrade(gradeLevel, m.subjectCode, m.subjectName);
          return true;
        } catch {
          return false;
        }
      })
      .map((m) => {
        const nameLower = m.subjectName.toLowerCase();
        const relatedLectures = lectures.filter(
          (l) =>
            (l.subject?.name.toLowerCase().includes(nameLower) ?? false) ||
            l.unitTitle.toLowerCase().includes(nameLower) ||
            l.title.toLowerCase().includes(nameLower),
        );
        const completedLectures = relatedLectures.filter((l) => progressMap.get(l.id)?.isCompleted).length;
        const avgProgress =
          relatedLectures.length > 0
            ? Math.round(
                relatedLectures.reduce((sum, l) => sum + (progressMap.get(l.id)?.completionPercent ?? 0), 0) /
                  relatedLectures.length,
              )
            : 0;
        const facultyNames = [...new Set(relatedLectures.map((l) => l.creator.fullName))];

        return {
          id: m.id,
          gradeLevel: m.gradeLevel,
          subjectCode: m.subjectCode,
          subjectName: m.subjectName,
          description: m.description,
          isCore: m.isCore,
          isDefault: m.isDefault,
          totalLectures: relatedLectures.length,
          completedLectures,
          progressPercent: avgProgress,
          assignedFaculty: facultyNames,
        };
      });

    return {
      enrolled: true,
      gradeLevel,
      className: enrolment.section.class.name,
      sectionName: enrolment.section.name,
      boardName: enrolment.section.board.name,
      academicYearLabel: enrolment.academicYear.label,
      subjects,
    };
  }
}

export function isStaffRole(auth: AuthContext): boolean {
  const allowed: RoleCode[] = [
    RoleCode.SUPER_ADMIN,
    RoleCode.SCHOOL_ADMIN,
    RoleCode.COORDINATOR,
    RoleCode.TEACHER,
  ];
  return auth.roles.some((r) => allowed.includes(r.code));
}
