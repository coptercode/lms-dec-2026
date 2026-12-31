import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  CurriculumImportStatus,
  EnrolmentStatus,
  type Medium,
  type PaperComponentType,
  RoleCode,
  SelectionStatus,
  type SubjectType,
  SyllabusStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import {
  hasRole,
  isContentReviewer,
  isCoordinatorFor,
  isSchoolAdminFor,
  isSuperAdmin,
  primaryRoleCode,
} from '../../shared/rbac/policies.js';
import type { RequestMeta } from '../identity/identity.service.js';
import { IMPORT_LIMITS, type ImportPreviewPayload } from './curriculum.schema.js';

interface ValidationIssue {
  code: string;
  message: string;
  path?: string;
}

export class CurriculumService {
  constructor(private readonly prisma: PrismaClient) {}

  private async assertCanEditGlobalBoard(actor: AuthContext, boardId: string): Promise<void> {
    if (actor.schoolId !== null) {
      throw new ForbiddenError('Only platform-level users may edit global curriculum');
    }
    if (isSuperAdmin(actor)) {
      return;
    }
    if (isContentReviewer(actor)) {
      const assignment = await this.prisma.reviewerBoardAssignment.findUnique({
        where: { userId_boardId: { userId: actor.userId, boardId } },
      });
      if (assignment) {
        return;
      }
      throw new ForbiddenError('CONTENT_REVIEWER is not assigned to this board');
    }
    throw new ForbiddenError('Only SUPER_ADMIN or assigned CONTENT_REVIEWER may edit global curriculum');
  }

  private assertSuperAdmin(actor: AuthContext): void {
    if (!isSuperAdmin(actor) || actor.schoolId !== null) {
      throw new ForbiddenError('Only platform SUPER_ADMIN may perform this action');
    }
  }

  private async assertBoardClassAllowed(boardId: string, classId: string): Promise<void> {
    const mapping = await this.prisma.boardClass.findUnique({
      where: { boardId_classId: { boardId, classId } },
    });
    if (!mapping) {
      throw new BadRequestError('Selected class is not supported by this board');
    }
  }

  private async assertSubjectMatchesBoard(subjectId: string, boardId: string): Promise<void> {
    const subject = await this.prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject) {
      throw new NotFoundError('Subject not found');
    }
    if (subject.boardId !== boardId) {
      throw new BadRequestError('Subject does not belong to the selected board');
    }
  }

  private async getEditableDraftSyllabus(versionId: string, actor: AuthContext) {
    const version = await this.prisma.syllabusVersion.findUnique({ where: { id: versionId } });
    if (!version) {
      throw new NotFoundError('Syllabus version not found');
    }
    await this.assertCanEditGlobalBoard(actor, version.boardId);
    if (version.status !== SyllabusStatus.DRAFT) {
      throw new ConflictError(
        `Syllabus version in status ${version.status} is immutable and cannot be edited`,
      );
    }
    return version;
  }

  async assignReviewerBoard(
    actor: AuthContext,
    input: { userId: string; boardId: string },
    meta: RequestMeta,
  ) {
    this.assertSuperAdmin(actor);

    const [user, board] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: input.userId },
        include: { userRoles: { include: { role: true } } },
      }),
      this.prisma.board.findUnique({ where: { id: input.boardId } }),
    ]);
    if (!user || !board) {
      throw new NotFoundError('User or board not found');
    }
    if (user.schoolId !== null) {
      throw new BadRequestError('Board reviewer must be a platform-level user (schoolId null)');
    }
    if (!user.userRoles.some((ur) => ur.role.code === RoleCode.CONTENT_REVIEWER)) {
      throw new BadRequestError('User must have CONTENT_REVIEWER role');
    }

    const assignment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reviewerBoardAssignment.upsert({
        where: { userId_boardId: { userId: input.userId, boardId: input.boardId } },
        update: {},
        create: {
          userId: input.userId,
          boardId: input.boardId,
          assignedById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'REVIEWER_BOARD_ASSIGNED',
        entityType: 'ReviewerBoardAssignment',
        entityId: created.id,
        metadata: { userId: input.userId, boardId: input.boardId },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      return created;
    });

    return assignment;
  }

  async listBoards() {
    const boards = await this.prisma.board.findMany({
      orderBy: { code: 'asc' },
      include: {
        boardClasses: {
          include: { class: true },
          orderBy: { class: { level: 'asc' } },
        },
      },
    });
    return {
      items: boards.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        jurisdiction: b.jurisdiction,
        description: b.description,
        classes: b.boardClasses.map((bc) => ({
          id: bc.class.id,
          level: bc.class.level,
          code: bc.class.code,
          name: bc.class.name,
        })),
      })),
    };
  }

  async listStreams() {
    const items = await this.prisma.stream.findMany({ orderBy: { code: 'asc' } });
    return { items };
  }

  async createStream(
    actor: AuthContext,
    input: { code: string; name: string; description?: string },
    meta: RequestMeta,
  ) {
    this.assertSuperAdmin(actor);
    const stream = await this.prisma.$transaction(async (tx) => {
      const created = await tx.stream.create({
        data: {
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
          description: input.description ?? null,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'STREAM_CREATED',
        entityType: 'Stream',
        entityId: created.id,
        requestId: meta.requestId,
      });
      return created;
    });
    return stream;
  }

  async listSubjects(boardId?: string) {
    const items = await this.prisma.subject.findMany({
      where: boardId ? { boardId } : {},
      orderBy: [{ boardId: 'asc' }, { code: 'asc' }],
    });
    return { items };
  }

  async createSubject(
    actor: AuthContext,
    input: { boardId: string; code: string; name: string; subjectType: SubjectType },
    meta: RequestMeta,
  ) {
    await this.assertCanEditGlobalBoard(actor, input.boardId);
    const board = await this.prisma.board.findUnique({ where: { id: input.boardId } });
    if (!board) {
      throw new NotFoundError('Board not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.subject.create({
        data: {
          boardId: input.boardId,
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
          subjectType: input.subjectType,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'SUBJECT_CREATED',
        entityType: 'Subject',
        entityId: created.id,
        metadata: { boardId: input.boardId, code: created.code },
        requestId: meta.requestId,
      });
      return created;
    });
  }

  async createSyllabus(
    actor: AuthContext,
    input: {
      boardId: string;
      classId: string;
      streamId?: string | null;
      subjectId: string;
      medium: Medium;
      academicYearLabel: string;
      paperCode?: string | null;
      title: string;
      isSample: boolean;
    },
    meta: RequestMeta,
  ) {
    await this.assertCanEditGlobalBoard(actor, input.boardId);
    await this.assertBoardClassAllowed(input.boardId, input.classId);
    await this.assertSubjectMatchesBoard(input.subjectId, input.boardId);

    const normalizedPaper = input.paperCode?.trim() || null;

    const existingMax = await this.prisma.syllabusVersion.aggregate({
      where: {
        boardId: input.boardId,
        classId: input.classId,
        streamId: input.streamId ?? null,
        subjectId: input.subjectId,
        medium: input.medium,
        academicYearLabel: input.academicYearLabel,
        paperCode: normalizedPaper,
      },
      _max: { versionNumber: true },
    });

    const nextVersion = (existingMax._max.versionNumber ?? 0) + 1;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.syllabusVersion.create({
        data: {
          boardId: input.boardId,
          classId: input.classId,
          streamId: input.streamId ?? null,
          subjectId: input.subjectId,
          medium: input.medium,
          academicYearLabel: input.academicYearLabel,
          paperCode: normalizedPaper,
          versionNumber: nextVersion,
          title: input.title,
          status: SyllabusStatus.DRAFT,
          isSample: input.isSample,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'SYLLABUS_CREATED',
        entityType: 'SyllabusVersion',
        entityId: created.id,
        metadata: { boardId: input.boardId, versionNumber: nextVersion, medium: input.medium },
        requestId: meta.requestId,
      });
      return created;
    });
  }

  async addPaperComponent(
    actor: AuthContext,
    versionId: string,
    input: { code: string; title: string; componentType: PaperComponentType; sequenceOrder: number },
  ) {
    await this.getEditableDraftSyllabus(versionId, actor);
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.paperComponent.create({
        data: {
          syllabusVersionId: versionId,
          code: input.code.trim().toUpperCase(),
          title: input.title.trim(),
          componentType: input.componentType,
          sequenceOrder: input.sequenceOrder,
        },
      });
      await tx.syllabusVersion.update({
        where: { id: versionId },
        data: { editedAfterImport: true },
      });
      return created;
    });
  }

  async addUnit(
    actor: AuthContext,
    versionId: string,
    input: {
      paperComponentId?: string | null;
      code: string;
      title: string;
      sequenceOrder: number;
    },
  ) {
    await this.getEditableDraftSyllabus(versionId, actor);

    if (input.paperComponentId) {
      const paper = await this.prisma.paperComponent.findUnique({
        where: { id: input.paperComponentId },
      });
      if (!paper || paper.syllabusVersionId !== versionId) {
        throw new BadRequestError('Paper component does not belong to this syllabus version');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.unit.create({
        data: {
          syllabusVersionId: versionId,
          paperComponentId: input.paperComponentId ?? null,
          code: input.code.trim().toUpperCase(),
          title: input.title.trim(),
          sequenceOrder: input.sequenceOrder,
        },
      });
      await tx.syllabusVersion.update({
        where: { id: versionId },
        data: { editedAfterImport: true },
      });
      return created;
    });
  }

  async addChapter(
    actor: AuthContext,
    versionId: string,
    input: {
      unitId: string;
      code: string;
      title: string;
      sequenceOrder: number;
      estimatedHours?: number;
    },
  ) {
    await this.getEditableDraftSyllabus(versionId, actor);
    const unit = await this.prisma.unit.findUnique({ where: { id: input.unitId } });
    if (!unit || unit.syllabusVersionId !== versionId) {
      throw new BadRequestError('Unit does not belong to this syllabus version');
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.chapter.create({
        data: {
          syllabusVersionId: versionId,
          unitId: input.unitId,
          code: input.code.trim().toUpperCase(),
          title: input.title.trim(),
          sequenceOrder: input.sequenceOrder,
          estimatedHours: input.estimatedHours ?? null,
        },
      });
      await tx.syllabusVersion.update({
        where: { id: versionId },
        data: { editedAfterImport: true },
      });
      return created;
    });
  }

  async addTopic(
    actor: AuthContext,
    versionId: string,
    input: {
      chapterId: string;
      code: string;
      title: string;
      sequenceOrder: number;
      objectives?: string;
      prerequisites?: string;
      difficulty?: string;
      estimatedMinutes?: number;
    },
  ) {
    await this.getEditableDraftSyllabus(versionId, actor);
    const chapter = await this.prisma.chapter.findUnique({ where: { id: input.chapterId } });
    if (!chapter || chapter.syllabusVersionId !== versionId) {
      throw new BadRequestError('Chapter does not belong to this syllabus version');
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.topic.create({
        data: {
          syllabusVersionId: versionId,
          chapterId: input.chapterId,
          code: input.code.trim().toUpperCase(),
          title: input.title.trim(),
          sequenceOrder: input.sequenceOrder,
          objectives: input.objectives ?? null,
          prerequisites: input.prerequisites ?? null,
          difficulty: input.difficulty ?? null,
          estimatedMinutes: input.estimatedMinutes ?? null,
        },
      });
      await tx.syllabusVersion.update({
        where: { id: versionId },
        data: { editedAfterImport: true },
      });
      return created;
    });
  }

  async addOutcome(
    actor: AuthContext,
    versionId: string,
    input: { topicId: string; code: string; statement: string; bloomLevel?: string },
  ) {
    await this.getEditableDraftSyllabus(versionId, actor);
    const topic = await this.prisma.topic.findUnique({ where: { id: input.topicId } });
    if (!topic || topic.syllabusVersionId !== versionId) {
      throw new BadRequestError('Topic does not belong to this syllabus version');
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.learningOutcome.create({
        data: {
          syllabusVersionId: versionId,
          topicId: input.topicId,
          code: input.code.trim().toUpperCase(),
          statement: input.statement.trim(),
          bloomLevel: input.bloomLevel ?? null,
        },
      });
      await tx.syllabusVersion.update({
        where: { id: versionId },
        data: { editedAfterImport: true },
      });
      return created;
    });
  }

  /**
   * Clones a syllabus version into a new DRAFT, preserving stable `topicKey` on every Topic.
   */
  async cloneSyllabus(actor: AuthContext, versionId: string, meta: RequestMeta) {
    const source = await this.prisma.syllabusVersion.findUnique({
      where: { id: versionId },
      include: {
        paperComponents: { orderBy: { sequenceOrder: 'asc' } },
        units: { orderBy: { sequenceOrder: 'asc' } },
        chapters: { orderBy: { sequenceOrder: 'asc' } },
        topics: { orderBy: { sequenceOrder: 'asc' } },
        outcomes: true,
      },
    });
    if (!source) {
      throw new NotFoundError('Syllabus version not found');
    }
    await this.assertCanEditGlobalBoard(actor, source.boardId);

    const maxRow = await this.prisma.syllabusVersion.aggregate({
      where: {
        boardId: source.boardId,
        classId: source.classId,
        streamId: source.streamId,
        subjectId: source.subjectId,
        medium: source.medium,
        academicYearLabel: source.academicYearLabel,
        paperCode: source.paperCode,
      },
      _max: { versionNumber: true },
    });
    const nextVersion = (maxRow._max.versionNumber ?? 0) + 1;

    return this.prisma.$transaction(async (tx) => {
      const clone = await tx.syllabusVersion.create({
        data: {
          boardId: source.boardId,
          classId: source.classId,
          streamId: source.streamId,
          subjectId: source.subjectId,
          medium: source.medium,
          academicYearLabel: source.academicYearLabel,
          paperCode: source.paperCode,
          versionNumber: nextVersion,
          title: source.title,
          status: SyllabusStatus.DRAFT,
          isSample: source.isSample,
          previousVersionId: source.id,
          createdById: actor.userId,
        },
      });

      const paperMap = new Map<string, string>();
      for (const p of source.paperComponents) {
        const created = await tx.paperComponent.create({
          data: {
            syllabusVersionId: clone.id,
            code: p.code,
            title: p.title,
            componentType: p.componentType,
            sequenceOrder: p.sequenceOrder,
          },
        });
        paperMap.set(p.id, created.id);
      }

      const unitMap = new Map<string, string>();
      for (const u of source.units) {
        const created = await tx.unit.create({
          data: {
            syllabusVersionId: clone.id,
            paperComponentId: u.paperComponentId ? (paperMap.get(u.paperComponentId) ?? null) : null,
            code: u.code,
            title: u.title,
            sequenceOrder: u.sequenceOrder,
          },
        });
        unitMap.set(u.id, created.id);
      }

      const chapterMap = new Map<string, string>();
      for (const c of source.chapters) {
        const newUnitId = unitMap.get(c.unitId);
        if (!newUnitId) continue;
        const created = await tx.chapter.create({
          data: {
            syllabusVersionId: clone.id,
            unitId: newUnitId,
            code: c.code,
            title: c.title,
            sequenceOrder: c.sequenceOrder,
            estimatedHours: c.estimatedHours,
          },
        });
        chapterMap.set(c.id, created.id);
      }

      const topicMap = new Map<string, string>();
      for (const t of source.topics) {
        const newChapterId = chapterMap.get(t.chapterId);
        if (!newChapterId) continue;
        const created = await tx.topic.create({
          data: {
            topicKey: t.topicKey, // Preserves stable identifier across cloned versions
            syllabusVersionId: clone.id,
            chapterId: newChapterId,
            code: t.code,
            title: t.title,
            sequenceOrder: t.sequenceOrder,
            objectives: t.objectives,
            prerequisites: t.prerequisites,
            difficulty: t.difficulty,
            estimatedMinutes: t.estimatedMinutes,
          },
        });
        topicMap.set(t.id, created.id);
      }

      for (const o of source.outcomes) {
        const newTopicId = topicMap.get(o.topicId);
        if (!newTopicId) continue;
        await tx.learningOutcome.create({
          data: {
            syllabusVersionId: clone.id,
            topicId: newTopicId,
            code: o.code,
            statement: o.statement,
            bloomLevel: o.bloomLevel,
          },
        });
      }

      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'SYLLABUS_CLONED',
        entityType: 'SyllabusVersion',
        entityId: clone.id,
        metadata: { sourceVersionId: source.id, versionNumber: nextVersion },
        requestId: meta.requestId,
      });

      return clone;
    });
  }

  /**
   * Approves a DRAFT syllabus. Separation of duties: creator/importer cannot approve it.
   */
  async approveSyllabus(actor: AuthContext, versionId: string, meta: RequestMeta) {
    const version = await this.prisma.syllabusVersion.findUnique({ where: { id: versionId } });
    if (!version) {
      throw new NotFoundError('Syllabus version not found');
    }
    await this.assertCanEditGlobalBoard(actor, version.boardId);

    if (version.status !== SyllabusStatus.DRAFT) {
      throw new ConflictError(`Only DRAFT syllabi can be approved (current: ${version.status})`);
    }
    if (version.createdById === actor.userId) {
      throw new ForbiddenError('The creator or importer of a syllabus cannot approve it');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.syllabusVersion.update({
        where: { id: versionId },
        data: {
          status: SyllabusStatus.APPROVED,
          approvedById: actor.userId,
          approvedAt: new Date(),
        },
      });
      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'SYLLABUS_APPROVED',
        entityType: 'SyllabusVersion',
        entityId: updated.id,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  /**
   * Publishes an APPROVED syllabus and atomically archives any previously PUBLISHED version
   * for the same (board, class, stream, subject, medium, academicYearLabel, paperCode).
   */
  async publishSyllabus(actor: AuthContext, versionId: string, meta: RequestMeta) {
    const version = await this.prisma.syllabusVersion.findUnique({ where: { id: versionId } });
    if (!version) {
      throw new NotFoundError('Syllabus version not found');
    }
    await this.assertCanEditGlobalBoard(actor, version.boardId);

    if (version.status !== SyllabusStatus.APPROVED) {
      throw new ConflictError(`Only APPROVED syllabi can be published (current: ${version.status})`);
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const archived = await tx.syllabusVersion.updateMany({
        where: {
          id: { not: version.id },
          boardId: version.boardId,
          classId: version.classId,
          streamId: version.streamId,
          subjectId: version.subjectId,
          medium: version.medium,
          academicYearLabel: version.academicYearLabel,
          paperCode: version.paperCode,
          status: SyllabusStatus.PUBLISHED,
        },
        data: {
          status: SyllabusStatus.ARCHIVED,
          archivedAt: now,
        },
      });

      const published = await tx.syllabusVersion.update({
        where: { id: version.id },
        data: {
          status: SyllabusStatus.PUBLISHED,
          publishedById: actor.userId,
          publishedAt: now,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'SYLLABUS_PUBLISHED',
        entityType: 'SyllabusVersion',
        entityId: published.id,
        metadata: { archivedPriorCount: archived.count },
        requestId: meta.requestId,
      });

      return published;
    });
  }

  private async getStudentAllowedFilters(studentUserId: string) {
    const enrolments = await this.prisma.enrolment.findMany({
      where: { studentUserId, status: EnrolmentStatus.ACTIVE },
      include: {
        section: true,
        academicYear: true,
        subjectSelections: {
          where: { status: SelectionStatus.ACTIVE },
          select: { subjectId: true },
        },
      },
    });

    const filters: Prisma.SyllabusVersionWhereInput[] = [];
    for (const enr of enrolments) {
      for (const sel of enr.subjectSelections) {
        filters.push({
          status: SyllabusStatus.PUBLISHED,
          boardId: enr.section.boardId,
          classId: enr.section.classId,
          streamId: enr.section.streamId,
          medium: enr.section.medium,
          academicYearLabel: enr.academicYear.label,
          subjectId: sel.subjectId,
        });
      }
    }
    return filters;
  }

  private isPlatformCurriculumReader(auth: AuthContext): boolean {
    return (isSuperAdmin(auth) || isContentReviewer(auth)) && auth.schoolId === null;
  }

  async listSyllabi(
    auth: AuthContext,
    query: {
      boardId?: string;
      classId?: string;
      subjectId?: string;
      medium?: Medium;
      status?: SyllabusStatus;
      academicYearLabel?: string;
      page: number;
      pageSize: number;
    },
  ) {
    const where: Prisma.SyllabusVersionWhereInput = {};
    if (query.boardId) where.boardId = query.boardId;
    if (query.classId) where.classId = query.classId;
    if (query.subjectId) where.subjectId = query.subjectId;
    if (query.medium) where.medium = query.medium;
    if (query.academicYearLabel) where.academicYearLabel = query.academicYearLabel;

    const isStudentOnly =
      hasRole(auth, RoleCode.STUDENT) && !this.isPlatformCurriculumReader(auth);

    if (isStudentOnly) {
      const allowed = await this.getStudentAllowedFilters(auth.userId);
      if (allowed.length === 0) {
        return { items: [], page: query.page, pageSize: query.pageSize, total: 0 };
      }
      where.AND = [{ OR: allowed }];
    } else if (this.isPlatformCurriculumReader(auth)) {
      if (query.status) where.status = query.status;
    } else {
      // School-level users see only PUBLISHED syllabi
      where.status = SyllabusStatus.PUBLISHED;
    }

    const [items, total] = await Promise.all([
      this.prisma.syllabusVersion.findMany({
        where,
        orderBy: [{ academicYearLabel: 'desc' }, { versionNumber: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { board: true, class: true, subject: true, stream: true },
      }),
      this.prisma.syllabusVersion.count({ where }),
    ]);

    return { items, page: query.page, pageSize: query.pageSize, total };
  }

  async getSyllabusById(auth: AuthContext, versionId: string) {
    const syllabus = await this.prisma.syllabusVersion.findUnique({
      where: { id: versionId },
      include: {
        board: true,
        class: true,
        stream: true,
        subject: true,
        paperComponents: { orderBy: { sequenceOrder: 'asc' } },
        units: {
          orderBy: { sequenceOrder: 'asc' },
          include: {
            chapters: {
              orderBy: { sequenceOrder: 'asc' },
              include: {
                topics: {
                  orderBy: { sequenceOrder: 'asc' },
                  include: { outcomes: true },
                },
              },
            },
          },
        },
      },
    });

    if (!syllabus) {
      throw new NotFoundError('Syllabus version not found');
    }

    if (!this.isPlatformCurriculumReader(auth)) {
      if (syllabus.status !== SyllabusStatus.PUBLISHED) {
        throw new ForbiddenError('Only PUBLISHED syllabi are visible to non-reviewer users');
      }

      if (hasRole(auth, RoleCode.STUDENT)) {
        const match = await this.prisma.enrolment.findFirst({
          where: {
            studentUserId: auth.userId,
            status: EnrolmentStatus.ACTIVE,
            academicYear: { label: syllabus.academicYearLabel },
            section: {
              boardId: syllabus.boardId,
              classId: syllabus.classId,
              streamId: syllabus.streamId,
              medium: syllabus.medium,
            },
            subjectSelections: {
              some: {
                subjectId: syllabus.subjectId,
                status: SelectionStatus.ACTIVE,
              },
            },
          },
          select: { id: true },
        });
        if (!match) {
          throw new ForbiddenError('This syllabus does not match your active enrolment');
        }
      }
    }

    return syllabus;
  }

  getImportTemplate() {
    return {
      notice:
        'SAMPLE TEMPLATE ONLY. Replace with verified official board publications before publishing.',
      limits: IMPORT_LIMITS,
      sample: {
        boardId: '00000000-0000-0000-0000-000000000001',
        classId: '00000000-0000-0000-0000-000000000002',
        subjectId: '00000000-0000-0000-0000-000000000003',
        medium: 'ENGLISH',
        academicYearLabel: '2026-2027',
        paperCode: 'PAPER_1',
        title: '[SAMPLE] Placeholder Syllabus Title',
        isSample: true,
        paperComponents: [
          {
            code: 'P1_THEORY',
            title: '[SAMPLE] Paper 1 Theory',
            componentType: 'THEORY',
            sequenceOrder: 1,
          },
        ],
        units: [
          {
            paperComponentCode: 'P1_THEORY',
            code: 'U1',
            title: '[SAMPLE] Unit 1',
            sequenceOrder: 1,
            chapters: [
              {
                code: 'CH1',
                title: '[SAMPLE] Chapter 1',
                sequenceOrder: 1,
                estimatedHours: 6,
                topics: [
                  {
                    code: 'T1',
                    title: '[SAMPLE] Topic 1',
                    sequenceOrder: 1,
                    objectives: '[SAMPLE] Objective placeholder',
                    outcomes: [
                      {
                        code: 'LO1',
                        statement: '[SAMPLE] Learning outcome placeholder',
                        bloomLevel: 'UNDERSTAND',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    };
  }

  async previewImport(actor: AuthContext, payload: ImportPreviewPayload, meta: RequestMeta) {
    await this.assertCanEditGlobalBoard(actor, payload.boardId);

    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    const boardClass = await this.prisma.boardClass.findUnique({
      where: { boardId_classId: { boardId: payload.boardId, classId: payload.classId } },
    });
    if (!boardClass) {
      errors.push({
        code: 'INVALID_BOARD_CLASS',
        message: 'Selected class is not supported by this board',
      });
    }

    const subject = await this.prisma.subject.findUnique({ where: { id: payload.subjectId } });
    if (!subject) {
      errors.push({ code: 'SUBJECT_NOT_FOUND', message: 'Subject does not exist' });
    } else if (subject.boardId !== payload.boardId) {
      errors.push({
        code: 'CROSS_BOARD_SUBJECT',
        message: 'Subject does not belong to the selected board',
      });
    }

    const paperCodes = new Set<string>();
    for (const p of payload.paperComponents) {
      const code = p.code.trim().toUpperCase();
      if (paperCodes.has(code)) {
        errors.push({ code: 'DUPLICATE_PAPER_CODE', message: `Duplicate paper code: ${code}` });
      }
      paperCodes.add(code);
    }

    const unitCodes = new Set<string>();
    const chapterCodes = new Set<string>();
    const topicCodes = new Set<string>();
    const outcomeCodes = new Set<string>();

    let chapterCount = 0;
    let topicCount = 0;
    let outcomeCount = 0;

    for (const u of payload.units) {
      const uCode = u.code.trim().toUpperCase();
      if (unitCodes.has(uCode)) {
        errors.push({ code: 'DUPLICATE_UNIT_CODE', message: `Duplicate unit code: ${uCode}` });
      }
      unitCodes.add(uCode);

      if (u.paperComponentCode && !paperCodes.has(u.paperComponentCode.trim().toUpperCase())) {
        errors.push({
          code: 'UNKNOWN_PAPER_COMPONENT',
          message: `Unit ${uCode} references unknown paper component ${u.paperComponentCode}`,
        });
      }

      for (const c of u.chapters) {
        chapterCount += 1;
        const cCode = c.code.trim().toUpperCase();
        if (chapterCodes.has(cCode)) {
          errors.push({
            code: 'DUPLICATE_CHAPTER_CODE',
            message: `Duplicate chapter code: ${cCode}`,
          });
        }
        chapterCodes.add(cCode);

        for (const t of c.topics) {
          topicCount += 1;
          const tCode = t.code.trim().toUpperCase();
          if (topicCodes.has(tCode)) {
            errors.push({ code: 'DUPLICATE_TOPIC_CODE', message: `Duplicate topic code: ${tCode}` });
          }
          topicCodes.add(tCode);

          for (const o of t.outcomes) {
            outcomeCount += 1;
            const oCode = o.code.trim().toUpperCase();
            if (outcomeCodes.has(oCode)) {
              errors.push({
                code: 'DUPLICATE_OUTCOME_CODE',
                message: `Duplicate outcome code: ${oCode}`,
              });
            }
            outcomeCodes.add(oCode);
          }
        }
      }
    }

    if (payload.units.length > IMPORT_LIMITS.MAX_TOTAL_UNITS) {
      errors.push({ code: 'IMPORT_LIMIT_EXCEEDED', message: 'Too many units in import' });
    }
    if (chapterCount > IMPORT_LIMITS.MAX_TOTAL_CHAPTERS) {
      errors.push({ code: 'IMPORT_LIMIT_EXCEEDED', message: 'Too many chapters in import' });
    }
    if (topicCount > IMPORT_LIMITS.MAX_TOTAL_TOPICS) {
      errors.push({ code: 'IMPORT_LIMIT_EXCEEDED', message: 'Too many topics in import' });
    }
    if (outcomeCount > IMPORT_LIMITS.MAX_TOTAL_OUTCOMES) {
      errors.push({ code: 'IMPORT_LIMIT_EXCEEDED', message: 'Too many outcomes in import' });
    }

    const existingVersionCount = await this.prisma.syllabusVersion.count({
      where: {
        boardId: payload.boardId,
        classId: payload.classId,
        streamId: payload.streamId ?? null,
        subjectId: payload.subjectId,
        medium: payload.medium,
        academicYearLabel: payload.academicYearLabel,
        paperCode: payload.paperCode?.trim() || null,
      },
    });
    if (existingVersionCount > 0) {
      warnings.push({
        code: 'EXISTING_VERSION_PRESENT',
        message: `${String(existingVersionCount)} version(s) already exist for this syllabus scope; approving will create a new DRAFT version.`,
      });
    }

    const validationReport = {
      valid: errors.length === 0,
      errors,
      warnings,
      counts: {
        paperComponents: payload.paperComponents.length,
        units: payload.units.length,
        chapters: chapterCount,
        topics: topicCount,
        outcomes: outcomeCount,
      },
    };

    const record = await this.prisma.$transaction(async (tx) => {
      const created = await tx.curriculumImport.create({
        data: {
          boardId: payload.boardId,
          classId: payload.classId,
          streamId: payload.streamId ?? null,
          subjectId: payload.subjectId,
          medium: payload.medium,
          academicYearLabel: payload.academicYearLabel,
          paperCode: payload.paperCode?.trim() || null,
          title: payload.title,
          isSample: payload.isSample,
          status: CurriculumImportStatus.PREVIEWED,
          payloadJson: payload,
          validationReportJson: validationReport as unknown as Prisma.InputJsonValue,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'CURRICULUM_IMPORT_PREVIEWED',
        entityType: 'CurriculumImport',
        entityId: created.id,
        metadata: { valid: validationReport.valid, errorCount: errors.length },
        requestId: meta.requestId,
      });
      return created;
    });

    return { importRecord: record, validationReport };
  }

  /**
   * Approves and atomically applies a PREVIEWED import into a new DRAFT SyllabusVersion.
   * Separation of duties: the creator of the import cannot approve it.
   */
  async approveImport(actor: AuthContext, importId: string, meta: RequestMeta) {
    const record = await this.prisma.curriculumImport.findUnique({ where: { id: importId } });
    if (!record) {
      throw new NotFoundError('Curriculum import not found');
    }
    await this.assertCanEditGlobalBoard(actor, record.boardId);

    if (record.status !== CurriculumImportStatus.PREVIEWED) {
      throw new ConflictError(`Import in status ${record.status} cannot be approved`);
    }
    if (record.createdById === actor.userId) {
      throw new ForbiddenError('The user who created an import cannot approve it');
    }

    const report = record.validationReportJson as { valid?: boolean };
    if (!report.valid) {
      throw new BadRequestError('Cannot approve an import that has validation errors');
    }

    const payload = record.payloadJson as unknown as ImportPreviewPayload;

    return this.prisma.$transaction(async (tx) => {
      const maxRow = await tx.syllabusVersion.aggregate({
        where: {
          boardId: record.boardId,
          classId: record.classId,
          streamId: record.streamId,
          subjectId: record.subjectId,
          medium: record.medium,
          academicYearLabel: record.academicYearLabel,
          paperCode: record.paperCode,
        },
        _max: { versionNumber: true },
      });
      const nextVersion = (maxRow._max.versionNumber ?? 0) + 1;

      // createdById is set to record.createdById so the importer ALSO cannot approve the syllabus version.
      const syllabus = await tx.syllabusVersion.create({
        data: {
          boardId: record.boardId,
          classId: record.classId,
          streamId: record.streamId,
          subjectId: record.subjectId,
          medium: record.medium,
          academicYearLabel: record.academicYearLabel,
          paperCode: record.paperCode,
          versionNumber: nextVersion,
          title: record.title,
          status: SyllabusStatus.DRAFT,
          isSample: record.isSample,
          editedAfterImport: false,
          createdById: record.createdById,
        },
      });

      const paperIdByCode = new Map<string, string>();
      for (const p of payload.paperComponents) {
        const createdPaper = await tx.paperComponent.create({
          data: {
            syllabusVersionId: syllabus.id,
            code: p.code.trim().toUpperCase(),
            title: p.title.trim(),
            componentType: p.componentType,
            sequenceOrder: p.sequenceOrder,
          },
        });
        paperIdByCode.set(createdPaper.code, createdPaper.id);
      }

      for (const u of payload.units) {
        const paperComponentId = u.paperComponentCode
          ? (paperIdByCode.get(u.paperComponentCode.trim().toUpperCase()) ?? null)
          : null;
        const createdUnit = await tx.unit.create({
          data: {
            syllabusVersionId: syllabus.id,
            paperComponentId,
            code: u.code.trim().toUpperCase(),
            title: u.title.trim(),
            sequenceOrder: u.sequenceOrder,
          },
        });

        for (const c of u.chapters) {
          const createdChapter = await tx.chapter.create({
            data: {
              syllabusVersionId: syllabus.id,
              unitId: createdUnit.id,
              code: c.code.trim().toUpperCase(),
              title: c.title.trim(),
              sequenceOrder: c.sequenceOrder,
              estimatedHours: c.estimatedHours ?? null,
            },
          });

          for (const t of c.topics) {
            const createdTopic = await tx.topic.create({
              data: {
                syllabusVersionId: syllabus.id,
                chapterId: createdChapter.id,
                code: t.code.trim().toUpperCase(),
                title: t.title.trim(),
                sequenceOrder: t.sequenceOrder,
                objectives: t.objectives ?? null,
              },
            });

            for (const o of t.outcomes) {
              await tx.learningOutcome.create({
                data: {
                  syllabusVersionId: syllabus.id,
                  topicId: createdTopic.id,
                  code: o.code.trim().toUpperCase(),
                  statement: o.statement.trim(),
                  bloomLevel: o.bloomLevel ?? null,
                },
              });
            }
          }
        }
      }

      const updatedImport = await tx.curriculumImport.update({
        where: { id: record.id },
        data: {
          status: CurriculumImportStatus.APPLIED,
          appliedSyllabusVersionId: syllabus.id,
          approvedById: actor.userId,
          approvedAt: new Date(),
        },
      });

      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'CURRICULUM_IMPORT_APPROVED',
        entityType: 'CurriculumImport',
        entityId: record.id,
        metadata: { appliedSyllabusVersionId: syllabus.id },
        requestId: meta.requestId,
      });

      return { importRecord: updatedImport, syllabusVersion: syllabus };
    });
  }

  /**
   * Rolls back an applied import ONLY if the resulting SyllabusVersion is still DRAFT,
   * has not been edited after import, and has not been cloned.
   */
  async rollbackImport(actor: AuthContext, importId: string, meta: RequestMeta) {
    const record = await this.prisma.curriculumImport.findUnique({ where: { id: importId } });
    if (!record) {
      throw new NotFoundError('Curriculum import not found');
    }
    await this.assertCanEditGlobalBoard(actor, record.boardId);

    if (record.status !== CurriculumImportStatus.APPLIED || !record.appliedSyllabusVersionId) {
      throw new ConflictError('Only an APPLIED import can be rolled back');
    }

    const versionId = record.appliedSyllabusVersionId;
    const version = await this.prisma.syllabusVersion.findUnique({
      where: { id: versionId },
      include: { _count: { select: { clonedVersions: true } } },
    });

    if (!version) {
      throw new NotFoundError('Applied syllabus version not found');
    }
    if (version.status !== SyllabusStatus.DRAFT) {
      throw new ConflictError(
        `Cannot roll back import: syllabus version is ${version.status}, not DRAFT`,
      );
    }
    if (version.editedAfterImport) {
      throw new ConflictError('Cannot roll back import: the draft syllabus was edited after import');
    }
    if (version._count.clonedVersions > 0) {
      throw new ConflictError('Cannot roll back import: the draft syllabus has been cloned');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.curriculumImport.update({
        where: { id: record.id },
        data: {
          status: CurriculumImportStatus.ROLLED_BACK,
          appliedSyllabusVersionId: null,
          rolledBackById: actor.userId,
          rolledBackAt: new Date(),
        },
      });

      await tx.syllabusVersion.delete({ where: { id: versionId } });

      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'CURRICULUM_IMPORT_ROLLED_BACK',
        entityType: 'CurriculumImport',
        entityId: record.id,
        metadata: { deletedDraftVersionId: versionId },
        requestId: meta.requestId,
      });

      return updated;
    });
  }

  private resolveSchoolAdminScope(actor: AuthContext, targetSchoolId: string): void {
    if (isSuperAdmin(actor)) return;
    if (isSchoolAdminFor(actor, targetSchoolId) || isCoordinatorFor(actor, targetSchoolId)) return;
    throw new ForbiddenError('Insufficient permissions for this school');
  }

  async createSection(
    actor: AuthContext,
    input: {
      academicYearId: string;
      campusId?: string | null;
      boardId: string;
      classId: string;
      streamId?: string | null;
      medium: Medium;
      code: string;
      name: string;
    },
    meta: RequestMeta,
  ) {
    if (!actor.schoolId || !isSchoolAdminFor(actor, actor.schoolId)) {
      throw new ForbiddenError('Only SCHOOL_ADMIN may create sections within their own school');
    }
    const schoolId = actor.schoolId;

    const year = await this.prisma.academicYear.findUnique({ where: { id: input.academicYearId } });
    if (!year || year.schoolId !== schoolId) {
      throw new BadRequestError('Academic year does not belong to your school');
    }

    await this.assertBoardClassAllowed(input.boardId, input.classId);

    return this.prisma.$transaction(async (tx) => {
      const section = await tx.section.create({
        data: {
          schoolId,
          campusId: input.campusId ?? null,
          academicYearId: input.academicYearId,
          boardId: input.boardId,
          classId: input.classId,
          streamId: input.streamId ?? null,
          medium: input.medium,
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'SECTION_CREATED',
        entityType: 'Section',
        entityId: section.id,
        requestId: meta.requestId,
      });
      return section;
    });
  }

  async listSections(actor: AuthContext) {
    if (!actor.schoolId) {
      if (isSuperAdmin(actor)) {
        const items = await this.prisma.section.findMany({ orderBy: { createdAt: 'desc' } });
        return { items };
      }
      throw new ForbiddenError('Insufficient permissions to list sections');
    }
    this.resolveSchoolAdminScope(actor, actor.schoolId);
    const items = await this.prisma.section.findMany({
      where: { schoolId: actor.schoolId },
      orderBy: { code: 'asc' },
    });
    return { items };
  }

  async enrolStudent(
    actor: AuthContext,
    input: {
      academicYearId: string;
      sectionId: string;
      studentUserId: string;
      subjectIds: string[];
    },
    meta: RequestMeta,
  ) {
    if (!actor.schoolId || !isSchoolAdminFor(actor, actor.schoolId)) {
      throw new ForbiddenError('Only SCHOOL_ADMIN may enrol students in their own school');
    }
    const schoolId = actor.schoolId;

    const [section, student] = await Promise.all([
      this.prisma.section.findUnique({ where: { id: input.sectionId } }),
      this.prisma.user.findUnique({ where: { id: input.studentUserId } }),
    ]);
    if (!section || section.schoolId !== schoolId) {
      throw new ForbiddenError('Section does not belong to your school');
    }
    if (section.academicYearId !== input.academicYearId) {
      throw new BadRequestError('Section does not match the specified academic year');
    }
    if (!student || student.schoolId !== schoolId) {
      throw new ForbiddenError('Student does not belong to your school');
    }

    for (const subjectId of input.subjectIds) {
      await this.assertSubjectMatchesBoard(subjectId, section.boardId);
    }

    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.enrolment.create({
        data: {
          schoolId,
          academicYearId: input.academicYearId,
          sectionId: input.sectionId,
          studentUserId: input.studentUserId,
          status: EnrolmentStatus.ACTIVE,
        },
      });

      const uniqueSubjects = Array.from(new Set(input.subjectIds));
      for (const subjectId of uniqueSubjects) {
        await tx.studentSubjectSelection.create({
          data: {
            schoolId,
            enrolmentId: enrolment.id,
            subjectId,
            status: SelectionStatus.ACTIVE,
          },
        });
      }

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'STUDENT_ENROLLED',
        entityType: 'Enrolment',
        entityId: enrolment.id,
        metadata: { studentUserId: input.studentUserId, sectionId: input.sectionId },
        requestId: meta.requestId,
      });

      return enrolment;
    });
  }

  async withdrawEnrolment(actor: AuthContext, enrolmentId: string, meta: RequestMeta) {
    const enrolment = await this.prisma.enrolment.findUnique({ where: { id: enrolmentId } });
    if (!enrolment) {
      throw new NotFoundError('Enrolment not found');
    }
    if (!actor.schoolId || enrolment.schoolId !== actor.schoolId || !isSchoolAdminFor(actor, actor.schoolId)) {
      throw new ForbiddenError('Only SCHOOL_ADMIN of the same school may withdraw an enrolment');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.enrolment.update({
        where: { id: enrolmentId },
        data: { status: EnrolmentStatus.WITHDRAWN, endedAt: new Date() },
      });
      await writeAuditEvent(tx, {
        schoolId: enrolment.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'STUDENT_WITHDRAWN',
        entityType: 'Enrolment',
        entityId: enrolmentId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async setStudentSubjects(
    actor: AuthContext,
    enrolmentId: string,
    subjectIds: string[],
    meta: RequestMeta,
  ) {
    const enrolment = await this.prisma.enrolment.findUnique({
      where: { id: enrolmentId },
      include: { section: true },
    });
    if (!enrolment) {
      throw new NotFoundError('Enrolment not found');
    }
    if (!actor.schoolId || enrolment.schoolId !== actor.schoolId || !isSchoolAdminFor(actor, actor.schoolId)) {
      throw new ForbiddenError('Only SCHOOL_ADMIN of the same school may update subject selections');
    }

    const uniqueIds = Array.from(new Set(subjectIds));
    for (const subjectId of uniqueIds) {
      await this.assertSubjectMatchesBoard(subjectId, enrolment.section.boardId);
    }

    return this.prisma.$transaction(async (tx) => {
      // Mark removed subjects as DROPPED, keep/upsert requested ones as ACTIVE
      await tx.studentSubjectSelection.updateMany({
        where: { enrolmentId, subjectId: { notIn: uniqueIds }, status: SelectionStatus.ACTIVE },
        data: { status: SelectionStatus.DROPPED },
      });

      const selections = [];
      for (const subjectId of uniqueIds) {
        selections.push(
          await tx.studentSubjectSelection.upsert({
            where: { enrolmentId_subjectId: { enrolmentId, subjectId } },
            update: { status: SelectionStatus.ACTIVE },
            create: {
              schoolId: enrolment.schoolId,
              enrolmentId,
              subjectId,
              status: SelectionStatus.ACTIVE,
            },
          }),
        );
      }

      await writeAuditEvent(tx, {
        schoolId: enrolment.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'STUDENT_SUBJECTS_UPDATED',
        entityType: 'Enrolment',
        entityId: enrolmentId,
        metadata: { subjectCount: uniqueIds.length },
        requestId: meta.requestId,
      });

      return { items: selections };
    });
  }

  async allocateTeacher(
    actor: AuthContext,
    input: {
      academicYearId: string;
      sectionId: string;
      subjectId: string;
      teacherUserId: string;
    },
    meta: RequestMeta,
  ) {
    if (!actor.schoolId) {
      throw new ForbiddenError('School scope required');
    }
    this.resolveSchoolAdminScope(actor, actor.schoolId);
    const schoolId = actor.schoolId;

    const [section, teacher] = await Promise.all([
      this.prisma.section.findUnique({ where: { id: input.sectionId } }),
      this.prisma.user.findUnique({ where: { id: input.teacherUserId } }),
    ]);
    if (!section || section.schoolId !== schoolId) {
      throw new ForbiddenError('Section does not belong to your school');
    }
    if (!teacher || teacher.schoolId !== schoolId) {
      throw new ForbiddenError('Teacher does not belong to your school');
    }
    await this.assertSubjectMatchesBoard(input.subjectId, section.boardId);

    return this.prisma.$transaction(async (tx) => {
      const allocation = await tx.teacherAllocation.create({
        data: {
          schoolId,
          academicYearId: input.academicYearId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
          teacherUserId: input.teacherUserId,
          status: AllocationStatus.ACTIVE,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'TEACHER_ALLOCATED',
        entityType: 'TeacherAllocation',
        entityId: allocation.id,
        metadata: {
          teacherUserId: input.teacherUserId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
        },
        requestId: meta.requestId,
      });
      return allocation;
    });
  }

  async endTeacherAllocation(actor: AuthContext, allocationId: string, meta: RequestMeta) {
    const allocation = await this.prisma.teacherAllocation.findUnique({
      where: { id: allocationId },
    });
    if (!allocation) {
      throw new NotFoundError('Teacher allocation not found');
    }
    if (!actor.schoolId || allocation.schoolId !== actor.schoolId) {
      throw new ForbiddenError('Cannot end allocation outside your school');
    }
    this.resolveSchoolAdminScope(actor, allocation.schoolId);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.teacherAllocation.update({
        where: { id: allocationId },
        data: { status: AllocationStatus.ENDED, endedAt: new Date() },
      });
      await writeAuditEvent(tx, {
        schoolId: allocation.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'TEACHER_ALLOCATION_ENDED',
        entityType: 'TeacherAllocation',
        entityId: allocationId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  /**
   * Returns ONLY students actively enrolled in a section allocated to this teacher
   * AND actively taking the allocated subject.
   */
  async listMyStudents(auth: AuthContext) {
    if (!auth.schoolId || !hasRole(auth, RoleCode.TEACHER)) {
      throw new ForbiddenError('Only school teachers can view allocated students');
    }

    const allocations = await this.prisma.teacherAllocation.findMany({
      where: {
        schoolId: auth.schoolId,
        teacherUserId: auth.userId,
        status: AllocationStatus.ACTIVE,
      },
      select: { sectionId: true, subjectId: true },
    });

    if (allocations.length === 0) {
      return { items: [] };
    }

    const enrolments = await this.prisma.enrolment.findMany({
      where: {
        schoolId: auth.schoolId,
        status: EnrolmentStatus.ACTIVE,
        OR: allocations.map((alloc) => ({
          sectionId: alloc.sectionId,
          subjectSelections: {
            some: {
              subjectId: alloc.subjectId,
              status: SelectionStatus.ACTIVE,
            },
          },
        })),
      },
      include: {
        student: {
          select: {
            id: true,
            email: true,
            fullName: true,
            schoolId: true,
            campusId: true,
            status: true,
          },
        },
        section: {
          select: { id: true, code: true, name: true, medium: true },
        },
      },
    });

    return {
      items: enrolments.map((e) => ({
        enrolmentId: e.id,
        section: e.section,
        student: e.student,
      })),
    };
  }
}
