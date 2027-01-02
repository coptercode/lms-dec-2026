import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  AssessmentStatus,
  type AttemptPolicy,
  AttemptStatus,
  EnrolmentStatus,
  EvaluationResultCode,
  OverrideStatus,
  ProgressionState,
  type QuestionType,
  RegradeRequestStatus,
  RoleCode,
  SelectionStatus,
  SyllabusStatus,
  UnlockSource,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import { queueNotificationTx } from '../../shared/notifications/notification.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import {
  hasRole,
  isCoordinatorFor,
  isSchoolAdminFor,
  isSuperAdmin,
  primaryRoleCode,
} from '../../shared/rbac/policies.js';
import type { RequestMeta } from '../identity/identity.service.js';
import {
  comparePercentRatios,
  gradeObjectiveAnswer,
  isStrictlyAboveThreshold,
  isSubjectiveQuestionType,
} from './progression.helpers.js';

type Tx = Prisma.TransactionClient;

/**
 * Acquires a transaction-scoped PostgreSQL advisory lock per student so
 * simultaneous attempt starts, submits, grades, or overrides serialize safely.
 */
async function lockStudent(tx: Tx, studentUserId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${studentUserId}))`;
}

/**
 * Returns chapters in deterministic order across units:
 * (unit.sequenceOrder ASC, chapter.sequenceOrder ASC).
 */
async function getOrderedChapters(client: PrismaClient | Tx, syllabusVersionId: string) {
  return client.chapter.findMany({
    where: { syllabusVersionId },
    include: { unit: { select: { sequenceOrder: true } } },
    orderBy: [{ unit: { sequenceOrder: 'asc' } }, { sequenceOrder: 'asc' }],
  });
}

async function getActivePolicy(client: PrismaClient | Tx, schoolId: string) {
  const existing = await client.progressionPolicy.findFirst({
    where: { schoolId, isActive: true },
    orderBy: { versionNumber: 'desc' },
  });
  if (existing) return existing;

  // Concurrent requests may initialize the same default policy.
  // PostgreSQL skips conflicting inserts without aborting the transaction.
  await client.progressionPolicy.createMany({
    data: [{
      schoolId,
      versionNumber: 1,
      isActive: true,
      thresholdPercent: new Prisma.Decimal('70.0000'),
      operator: 'GT',
      attemptPolicy: 'LATEST',
      firstChapterStartsUnlocked: true,
      requireAllRequiredTopics: true,
      zeroRequiredTestsBlocksAutoUnlock: true,
      keepUnlockOnLowerRetake: true,
      requireCoordinatorApprovalForOverride: true,
    }],
    skipDuplicates: true,
  });

  const active = await client.progressionPolicy.findFirst({
    where: { schoolId, isActive: true },
    orderBy: { versionNumber: 'desc' },
  });

  if (!active) {
    throw new ConflictError('No active progression policy is configured');
  }

  return active;
}

/**
 * Checks if a specific chapter is unlocked for a student inside a syllabus version.
 * First chapter starts unlocked if policy.firstChapterStartsUnlocked is true.
 * Never carries unlocks across different syllabusVersionIds.
 */
export async function isChapterUnlockedForStudent(
  client: PrismaClient | Tx,
  schoolId: string,
  studentUserId: string,
  syllabusVersionId: string,
  chapterId: string,
): Promise<boolean> {
  const explicit = await client.chapterUnlock.findUnique({
    where: { studentUserId_chapterId: { studentUserId, chapterId } },
  });
  if (explicit) {
    return explicit.state === ProgressionState.UNLOCKED;
  }

  const policy = await getActivePolicy(client, schoolId);
  if (!policy.firstChapterStartsUnlocked) return false;

  const ordered = await getOrderedChapters(client, syllabusVersionId);
  return ordered[0]?.id === chapterId;
}

export class AssessmentService {
  constructor(private readonly prisma: PrismaClient) {}

  private requireSchoolScope(actor: AuthContext): string {
    if (!actor.schoolId) {
      throw new ForbiddenError('School scope is required');
    }
    return actor.schoolId;
  }

  private assertAdminOrCoordinator(actor: AuthContext, schoolId: string): void {
    if (isSuperAdmin(actor)) return;
    if (isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) return;
    throw new ForbiddenError('Only SCHOOL_ADMIN or COORDINATOR may perform this action');
  }

  private async assertTeacherAllocatedToSubject(
    actor: AuthContext,
    schoolId: string,
    subjectId: string,
  ): Promise<void> {
    if (isSuperAdmin(actor) || isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) {
      return;
    }
    if (hasRole(actor, RoleCode.TEACHER)) {
      const alloc = await this.prisma.teacherAllocation.findFirst({
        where: {
          schoolId,
          teacherUserId: actor.userId,
          subjectId,
          status: AllocationStatus.ACTIVE,
        },
        select: { id: true },
      });
      if (alloc) return;
      throw new ForbiddenError('Teacher is not currently allocated to this subject');
    }
    throw new ForbiddenError('Insufficient permissions for this subject');
  }

  private async assertTeacherAllocatedToStudentAndSubject(
    actor: AuthContext,
    schoolId: string,
    studentUserId: string,
    subjectId: string,
  ): Promise<void> {
    if (isSuperAdmin(actor) || isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) {
      return;
    }
    if (!hasRole(actor, RoleCode.TEACHER)) {
      throw new ForbiddenError('Insufficient permissions');
    }
    const allocations = await this.prisma.teacherAllocation.findMany({
      where: {
        schoolId,
        teacherUserId: actor.userId,
        subjectId,
        status: AllocationStatus.ACTIVE,
      },
      select: { sectionId: true },
    });
    if (allocations.length === 0) {
      throw new ForbiddenError('Teacher is not allocated to this subject');
    }
    const match = await this.prisma.enrolment.findFirst({
      where: {
        schoolId,
        studentUserId,
        status: EnrolmentStatus.ACTIVE,
        sectionId: { in: allocations.map((a) => a.sectionId) },
        subjectSelections: {
          some: { subjectId, status: SelectionStatus.ACTIVE },
        },
      },
      select: { id: true },
    });
    if (!match) {
      throw new ForbiddenError('Teacher is not allocated to this student for this subject');
    }
  }

  private async assertStudentCanAccessAssessment(
    studentUserId: string,
    schoolId: string,
    assessment: { schoolId: string; syllabusVersionId: string; subjectId: string; chapterId: string; status: AssessmentStatus },
  ): Promise<void> {
    if (assessment.schoolId !== schoolId) {
      throw new ForbiddenError('Cannot access assessment from another school');
    }
    if (assessment.status !== AssessmentStatus.PUBLISHED) {
      throw new ForbiddenError('Assessment is not published');
    }
    const syllabus = await this.prisma.syllabusVersion.findUnique({
      where: { id: assessment.syllabusVersionId },
    });
    if (!syllabus || syllabus.status !== SyllabusStatus.PUBLISHED) {
      throw new ForbiddenError('Syllabus is not published');
    }
    const enrolment = await this.prisma.enrolment.findFirst({
      where: {
        schoolId,
        studentUserId,
        status: EnrolmentStatus.ACTIVE,
        academicYear: { label: syllabus.academicYearLabel },
        section: {
          boardId: syllabus.boardId,
          classId: syllabus.classId,
          streamId: syllabus.streamId,
          medium: syllabus.medium,
        },
        subjectSelections: {
          some: { subjectId: assessment.subjectId, status: SelectionStatus.ACTIVE },
        },
      },
      select: { id: true },
    });
    if (!enrolment) {
      throw new ForbiddenError('Assessment is not in your enrolled, selected subjects');
    }

    const unlocked = await isChapterUnlockedForStudent(
      this.prisma,
      schoolId,
      studentUserId,
      assessment.syllabusVersionId,
      assessment.chapterId,
    );
    if (!unlocked) {
      throw new ForbiddenError('This chapter is LOCKED');
    }
  }

  // ---- Policies ----

  async listPolicies(actor: AuthContext) {
    const schoolId = this.requireSchoolScope(actor);
    const items = await this.prisma.progressionPolicy.findMany({
      where: { schoolId },
      orderBy: { versionNumber: 'desc' },
    });
    return { items };
  }

  async createPolicy(
    actor: AuthContext,
    input: {
      thresholdPercent: string;
      attemptPolicy: AttemptPolicy;
      firstChapterStartsUnlocked: boolean;
      requireAllRequiredTopics: boolean;
      zeroRequiredTestsBlocksAutoUnlock: boolean;
      keepUnlockOnLowerRetake: boolean;
      requireCoordinatorApprovalForOverride: boolean;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    this.assertAdminOrCoordinator(actor, schoolId);

    const threshold = new Prisma.Decimal(input.thresholdPercent);
    if (threshold.lt(0) || threshold.gte(100)) {
      throw new BadRequestError('thresholdPercent must be >= 0 and < 100');
    }

    return this.prisma.$transaction(async (tx) => {
      const maxRow = await tx.progressionPolicy.aggregate({
        where: { schoolId },
        _max: { versionNumber: true },
      });
      const nextVersion = (maxRow._max.versionNumber ?? 0) + 1;

      await tx.progressionPolicy.updateMany({
        where: { schoolId, isActive: true },
        data: { isActive: false },
      });

      const created = await tx.progressionPolicy.create({
        data: {
          schoolId,
          versionNumber: nextVersion,
          isActive: true,
          thresholdPercent: threshold,
          operator: 'GT',
          attemptPolicy: input.attemptPolicy,
          firstChapterStartsUnlocked: input.firstChapterStartsUnlocked,
          requireAllRequiredTopics: input.requireAllRequiredTopics,
          zeroRequiredTestsBlocksAutoUnlock: input.zeroRequiredTestsBlocksAutoUnlock,
          keepUnlockOnLowerRetake: input.keepUnlockOnLowerRetake,
          requireCoordinatorApprovalForOverride: input.requireCoordinatorApprovalForOverride,
          createdById: actor.userId,
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'PROGRESSION_POLICY_CREATED',
        entityType: 'ProgressionPolicy',
        entityId: created.id,
        metadata: {
          versionNumber: nextVersion,
          thresholdPercent: input.thresholdPercent,
          attemptPolicy: input.attemptPolicy,
        },
        requestId: meta.requestId,
      });

      return created;
    });
  }

  // ---- Rubrics & Questions ----

  async createRubric(
    actor: AuthContext,
    input: { title: string; criteria: Array<{ id: string; label: string; maxMarks: string }> },
  ) {
    const schoolId = this.requireSchoolScope(actor);
    return this.prisma.rubric.create({
      data: {
        schoolId,
        title: input.title,
        criteriaJson: input.criteria,
      },
    });
  }

  async createQuestion(
    actor: AuthContext,
    input: {
      boardId: string;
      subjectId: string;
      topicKey: string;
      questionType: QuestionType;
      prompt: string;
      options?: string[];
      correctAnswer: unknown;
      maxMarks: string;
      rubricId?: string | null;
    },
  ) {
    const schoolId = this.requireSchoolScope(actor);
    await this.assertTeacherAllocatedToSubject(actor, schoolId, input.subjectId);

    const maxMarks = new Prisma.Decimal(input.maxMarks);
    if (maxMarks.lt(0)) {
      throw new BadRequestError('maxMarks cannot be negative');
    }

    return this.prisma.$transaction(async (tx) => {
      const question = await tx.question.create({
        data: {
          schoolId,
          boardId: input.boardId,
          subjectId: input.subjectId,
          topicKey: input.topicKey,
          createdById: actor.userId,
        },
      });
      const version = await tx.questionVersion.create({
        data: {
          questionId: question.id,
          versionNumber: 1,
          questionType: input.questionType,
          prompt: input.prompt,
          optionsJson: input.options ?? Prisma.JsonNull,
          correctAnswerJson: input.correctAnswer as Prisma.InputJsonValue,
          maxMarks,
          rubricId: input.rubricId ?? null,
          status: AssessmentStatus.DRAFT,
        },
      });
      return { question, version };
    });
  }

  async createQuestionVersion(
    actor: AuthContext,
    questionId: string,
    input: {
      questionType: QuestionType;
      prompt: string;
      options?: string[];
      correctAnswer: unknown;
      maxMarks: string;
      rubricId?: string | null;
    },
  ) {
    const schoolId = this.requireSchoolScope(actor);
    const question = await this.prisma.question.findUnique({ where: { id: questionId } });
    if (!question || question.schoolId !== schoolId) {
      throw new NotFoundError('Question not found');
    }
    await this.assertTeacherAllocatedToSubject(actor, schoolId, question.subjectId);

    const maxMarks = new Prisma.Decimal(input.maxMarks);
    if (maxMarks.lt(0)) {
      throw new BadRequestError('maxMarks cannot be negative');
    }

    const maxRow = await this.prisma.questionVersion.aggregate({
      where: { questionId },
      _max: { versionNumber: true },
    });

    return this.prisma.questionVersion.create({
      data: {
        questionId,
        versionNumber: (maxRow._max.versionNumber ?? 0) + 1,
        questionType: input.questionType,
        prompt: input.prompt,
        optionsJson: input.options ?? Prisma.JsonNull,
        correctAnswerJson: input.correctAnswer as Prisma.InputJsonValue,
        maxMarks,
        rubricId: input.rubricId ?? null,
        status: AssessmentStatus.DRAFT,
      },
    });
  }

  // ---- Assessments ----

  async createAssessment(
    actor: AuthContext,
    input: {
      boardId: string;
      syllabusVersionId: string;
      chapterId: string;
      subjectId: string;
      topicKey: string;
      title: string;
      isRequiredForProgression: boolean;
      attemptPolicyOverride?: AttemptPolicy | null;
      maxAttempts: number;
      durationMinutes: number;
      availableFrom?: string | null;
      availableUntil?: string | null;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    await this.assertTeacherAllocatedToSubject(actor, schoolId, input.subjectId);

    const chapter = await this.prisma.chapter.findUnique({ where: { id: input.chapterId } });
    if (!chapter || chapter.syllabusVersionId !== input.syllabusVersionId) {
      throw new BadRequestError('Chapter does not belong to the selected syllabus version');
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.assessment.create({
        data: {
          schoolId,
          boardId: input.boardId,
          syllabusVersionId: input.syllabusVersionId,
          chapterId: input.chapterId,
          subjectId: input.subjectId,
          topicKey: input.topicKey,
          title: input.title,
          isRequiredForProgression: input.isRequiredForProgression,
          attemptPolicyOverride: input.attemptPolicyOverride ?? null,
          maxAttempts: input.maxAttempts,
          durationMinutes: input.durationMinutes,
          availableFrom: input.availableFrom ? new Date(input.availableFrom) : null,
          availableUntil: input.availableUntil ? new Date(input.availableUntil) : null,
          status: AssessmentStatus.DRAFT,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ASSESSMENT_CREATED',
        entityType: 'Assessment',
        entityId: created.id,
        requestId: meta.requestId,
      });
      return created;
    });
  }

  async addAssessmentItem(
    actor: AuthContext,
    assessmentId: string,
    input: { questionVersionId: string; sequenceOrder: number; marks: string },
  ) {
    const schoolId = this.requireSchoolScope(actor);
    const assessment = await this.prisma.assessment.findUnique({ where: { id: assessmentId } });
    if (!assessment || assessment.schoolId !== schoolId) {
      throw new NotFoundError('Assessment not found');
    }
    if (assessment.status !== AssessmentStatus.DRAFT) {
      throw new ConflictError('Published or archived assessments cannot be edited; clone instead');
    }
    await this.assertTeacherAllocatedToSubject(actor, schoolId, assessment.subjectId);

    const marks = new Prisma.Decimal(input.marks);
    if (marks.lt(0)) {
      throw new BadRequestError('Item marks cannot be negative');
    }

    const qv = await this.prisma.questionVersion.findUnique({
      where: { id: input.questionVersionId },
      include: { question: true },
    });
    if (!qv || (qv.question.schoolId !== null && qv.question.schoolId !== schoolId)) {
      throw new NotFoundError('Question version not found');
    }

    return this.prisma.assessmentItem.create({
      data: {
        assessmentId,
        questionVersionId: qv.id,
        sequenceOrder: input.sequenceOrder,
        marks,
      },
    });
  }

  async publishAssessment(actor: AuthContext, assessmentId: string, meta: RequestMeta) {
    const schoolId = this.requireSchoolScope(actor);
    const assessment = await this.prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: { items: true },
    });
    if (!assessment || assessment.schoolId !== schoolId) {
      throw new NotFoundError('Assessment not found');
    }
    if (assessment.status !== AssessmentStatus.DRAFT) {
      throw new ConflictError(`Assessment is already ${assessment.status}`);
    }

    if (assessment.isRequiredForProgression) {
      // Required progression tests MUST be published by a COORDINATOR or SCHOOL_ADMIN who is NOT the author
      this.assertAdminOrCoordinator(actor, schoolId);
      if (assessment.createdById === actor.userId) {
        throw new ForbiddenError(
          'A required progression test must be published by a coordinator or school admin who is not its author',
        );
      }
    } else {
      await this.assertTeacherAllocatedToSubject(actor, schoolId, assessment.subjectId);
    }

    return this.prisma.$transaction(async (tx) => {
      // Lock all included question versions so they can never be mutated
      if (assessment.items.length > 0) {
        await tx.questionVersion.updateMany({
          where: { id: { in: assessment.items.map((i) => i.questionVersionId) } },
          data: { isLocked: true, status: AssessmentStatus.PUBLISHED },
        });
      }

      const published = await tx.assessment.update({
        where: { id: assessmentId },
        data: {
          status: AssessmentStatus.PUBLISHED,
          publishedById: actor.userId,
          publishedAt: new Date(),
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ASSESSMENT_PUBLISHED',
        entityType: 'Assessment',
        entityId: assessmentId,
        metadata: { isRequiredForProgression: assessment.isRequiredForProgression },
        requestId: meta.requestId,
      });

      return published;
    });
  }

  async cloneAssessment(actor: AuthContext, assessmentId: string, meta: RequestMeta) {
    const schoolId = this.requireSchoolScope(actor);
    const source = await this.prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: { items: { orderBy: { sequenceOrder: 'asc' } } },
    });
    if (!source || source.schoolId !== schoolId) {
      throw new NotFoundError('Assessment not found');
    }
    await this.assertTeacherAllocatedToSubject(actor, schoolId, source.subjectId);

    const maxRow = await this.prisma.assessment.aggregate({
      where: { lineageId: source.lineageId },
      _max: { versionNumber: true },
    });

    return this.prisma.$transaction(async (tx) => {
      const clone = await tx.assessment.create({
        data: {
          lineageId: source.lineageId,
          versionNumber: (maxRow._max.versionNumber ?? 0) + 1,
          previousVersionId: source.id,
          schoolId,
          boardId: source.boardId,
          syllabusVersionId: source.syllabusVersionId,
          chapterId: source.chapterId,
          subjectId: source.subjectId,
          topicKey: source.topicKey,
          title: source.title,
          isRequiredForProgression: source.isRequiredForProgression,
          attemptPolicyOverride: source.attemptPolicyOverride,
          maxAttempts: source.maxAttempts,
          durationMinutes: source.durationMinutes,
          availableFrom: source.availableFrom,
          availableUntil: source.availableUntil,
          status: AssessmentStatus.DRAFT,
          createdById: actor.userId,
        },
      });

      for (const item of source.items) {
        await tx.assessmentItem.create({
          data: {
            assessmentId: clone.id,
            questionVersionId: item.questionVersionId,
            sequenceOrder: item.sequenceOrder,
            marks: item.marks,
          },
        });
      }

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ASSESSMENT_CLONED',
        entityType: 'Assessment',
        entityId: clone.id,
        metadata: { sourceVersionId: source.id },
        requestId: meta.requestId,
      });

      return clone;
    });
  }

  async releaseResults(actor: AuthContext, assessmentId: string, meta: RequestMeta) {
    const schoolId = this.requireSchoolScope(actor);
    const assessment = await this.prisma.assessment.findUnique({ where: { id: assessmentId } });
    if (!assessment || assessment.schoolId !== schoolId) {
      throw new NotFoundError('Assessment not found');
    }
    this.assertAdminOrCoordinator(actor, schoolId);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.assessment.update({
        where: { id: assessmentId },
        data: { resultsReleased: true, resultsReleasedAt: new Date() },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'ASSESSMENT_RESULTS_RELEASED',
        entityType: 'Assessment',
        entityId: assessmentId,
        requestId: meta.requestId,
      });

      const attemptedStudents = await tx.attempt.findMany({
        where: { schoolId, assessmentId },
        select: { studentUserId: true },
        distinct: ['studentUserId'],
      });
      for (const row of attemptedStudents) {
        await queueNotificationTx(tx, {
          schoolId,
          recipientUserId: row.studentUserId,
          templateKey: 'RESULT_RELEASED',
          idempotencyKey: `result-rel:${assessmentId}:${row.studentUserId}`,
        });
      }
      return updated;
    });
  }

  /**
   * Returns assessment view. Students NEVER receive correctAnswerJson if:
   * - results are not released, OR
   * - the student has an IN_PROGRESS attempt, OR
   * - the student still has remaining attempts while the test is available.
   */
  async getAssessment(actor: AuthContext, assessmentId: string) {
    const schoolId = this.requireSchoolScope(actor);
    const assessment = await this.prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: {
        items: {
          orderBy: { sequenceOrder: 'asc' },
          include: { questionVersion: true },
        },
      },
    });
    if (!assessment || assessment.schoolId !== schoolId) {
      throw new NotFoundError('Assessment not found');
    }

    const activePolicy = await getActivePolicy(this.prisma, schoolId);
    const effectiveAttemptPolicy = assessment.attemptPolicyOverride ?? activePolicy.attemptPolicy;

    let revealAnswers = true;
    if (hasRole(actor, RoleCode.STUDENT) && !isSuperAdmin(actor)) {
      await this.finalizeExpiredAttempts(new Date(), actor.userId);
      await this.assertStudentCanAccessAssessment(actor.userId, schoolId, assessment);
      const now = new Date();
      const attempts = await this.prisma.attempt.findMany({
        where: { assessmentId, studentUserId: actor.userId },
        select: { status: true },
      });
      const hasOpen = attempts.some((a) => a.status === AttemptStatus.IN_PROGRESS);
      const stillAvailable = !assessment.availableUntil || assessment.availableUntil > now;
      const hasRemaining = attempts.length < assessment.maxAttempts && stillAvailable;
      revealAnswers = assessment.resultsReleased && !hasOpen && !hasRemaining;
    }

    return {
      assessment: {
        id: assessment.id,
        title: assessment.title,
        status: assessment.status,
        isRequiredForProgression: assessment.isRequiredForProgression,
        attemptPolicy: effectiveAttemptPolicy,
        attemptPolicySource: assessment.attemptPolicyOverride ? 'ASSESSMENT' : 'SCHOOL_POLICY',
        thresholdPercent: activePolicy.thresholdPercent.toString(),
        operator: 'GT',
        maxAttempts: assessment.maxAttempts,
        durationMinutes: assessment.durationMinutes,
        availableFrom: assessment.availableFrom,
        availableUntil: assessment.availableUntil,
        resultsReleased: assessment.resultsReleased,
      },
      items: assessment.items.map((item) => ({
        id: item.id,
        sequenceOrder: item.sequenceOrder,
        marks: item.marks.toString(),
        questionType: item.questionVersion.questionType,
        prompt: item.questionVersion.prompt,
        options: item.questionVersion.optionsJson,
        ...(revealAnswers ? { correctAnswer: item.questionVersion.correctAnswerJson } : {}),
      })),
    };
  }

  // ---- Attempts, Autosave, Finalize & Progression ----

  async startAttempt(actor: AuthContext, assessmentId: string) {
    const schoolId = this.requireSchoolScope(actor);
    if (!hasRole(actor, RoleCode.STUDENT)) {
      throw new ForbiddenError('Only students can start attempts');
    }

    // Lazily finalize any expired attempts for this student first
    await this.finalizeExpiredAttempts(new Date(), actor.userId);

    const assessment = await this.prisma.assessment.findUnique({ where: { id: assessmentId } });
    if (!assessment) throw new NotFoundError('Assessment not found');
    await this.assertStudentCanAccessAssessment(actor.userId, schoolId, assessment);

    const now = new Date();
    if (assessment.availableFrom && assessment.availableFrom > now) {
      throw new BadRequestError('Assessment is not yet available');
    }
    if (assessment.availableUntil && assessment.availableUntil <= now) {
      throw new BadRequestError('Assessment availability window has closed');
    }

    return this.prisma.$transaction(async (tx) => {
      await lockStudent(tx, actor.userId);

      const usedCount = await tx.attempt.count({
        where: { assessmentId, studentUserId: actor.userId },
      });
      if (usedCount >= assessment.maxAttempts) {
        throw new ConflictError('Maximum attempt limit reached');
      }

      const policy = await getActivePolicy(tx, schoolId);
      // Assessment override wins over school policy; captured at start time.
      const effectiveAttemptPolicy = assessment.attemptPolicyOverride ?? policy.attemptPolicy;

      const durationCutoff = new Date(now.getTime() + assessment.durationMinutes * 60_000);
      const expiresAt =
        assessment.availableUntil && assessment.availableUntil < durationCutoff
          ? assessment.availableUntil
          : durationCutoff;

      return tx.attempt.create({
        data: {
          schoolId,
          assessmentId,
          studentUserId: actor.userId,
          attemptNumber: usedCount + 1,
          status: AttemptStatus.IN_PROGRESS,
          policyId: policy.id,
          policyVersionNumber: policy.versionNumber,
          thresholdPercent: policy.thresholdPercent,
          attemptPolicy: effectiveAttemptPolicy,
          startedAt: now,
          expiresAt,
        },
      });
    });
  }

  async autosaveResponses(
    actor: AuthContext,
    attemptId: string,
    responses: Array<{ assessmentItemId: string; answer: unknown }>,
  ) {
    const attempt = await this.prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || attempt.studentUserId !== actor.userId) {
      throw new NotFoundError('Attempt not found');
    }
    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      throw new ConflictError('Attempt is no longer in progress');
    }
    const now = new Date();
    if (attempt.expiresAt <= now) {
      await this.finalizeExpiredAttempts(now, actor.userId);
      throw new ConflictError('Attempt time has expired and it has been finalized by the server');
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      const results = [];
      for (const r of responses) {
        results.push(
          await tx.response.upsert({
            where: {
              attemptId_assessmentItemId: { attemptId, assessmentItemId: r.assessmentItemId },
            },
            update: {
              answerJson: r.answer as Prisma.InputJsonValue,
              autosavedAt: now,
            },
            create: {
              attemptId,
              assessmentItemId: r.assessmentItemId,
              answerJson: r.answer as Prisma.InputJsonValue,
              autosavedAt: now,
            },
          }),
        );
      }
      return results;
    });

    return { savedCount: saved.length };
  }

  private async evaluateChapterProgressionTx(
    tx: Tx,
    schoolId: string,
    studentUserId: string,
    assessment: {
      id: string;
      lineageId: string;
      syllabusVersionId: string;
      chapterId: string;
      isRequiredForProgression: boolean;
    },
    triggerAttemptId: string,
    earned: Prisma.Decimal,
    max: Prisma.Decimal,
    hasUngradedSubjective: boolean,
    isInvalid: boolean,
    policy: {
      id: string;
      versionNumber: number;
      thresholdPercent: Prisma.Decimal;
      attemptPolicy: AttemptPolicy;
      zeroRequiredTestsBlocksAutoUnlock: boolean;
      keepUnlockOnLowerRetake: boolean;
    },
    effectiveAttemptPolicy: AttemptPolicy,
    isRegrade: boolean,
    meta: RequestMeta,
  ) {
    const orderedChapters = await getOrderedChapters(tx, assessment.syllabusVersionId);
    const currentIndex = orderedChapters.findIndex((c) => c.id === assessment.chapterId);
    const nextChapter =
      currentIndex >= 0 && currentIndex + 1 < orderedChapters.length
        ? orderedChapters[currentIndex + 1]
        : null;

    let resultCode: EvaluationResultCode = EvaluationResultCode.BELOW_THRESHOLD;
    let passed = false;

    if (isInvalid) {
      resultCode = EvaluationResultCode.INVALID_ATTEMPT;
    } else if (hasUngradedSubjective) {
      resultCode = EvaluationResultCode.PENDING_GRADING;
    } else if (max.lte(0)) {
      resultCode = EvaluationResultCode.MAX_ZERO;
    } else if (isStrictlyAboveThreshold(earned, max, policy.thresholdPercent)) {
      resultCode = EvaluationResultCode.PASSED;
      passed = true;
    }

    const evaluation = await tx.evaluation.create({
      data: {
        schoolId,
        studentUserId,
        assessmentId: assessment.id,
        attemptId: triggerAttemptId,
        targetChapterId: nextChapter?.id ?? null,
        policyId: policy.id,
        policyVersionNumber: policy.versionNumber,
        thresholdPercent: policy.thresholdPercent,
        operator: 'GT',
        attemptPolicy: effectiveAttemptPolicy,
        earnedMarks: earned,
        maxMarks: max,
        passed,
        resultCode,
      },
    });

    if (!nextChapter) {
      return { evaluation, nextChapterId: null, chapterUnlock: null };
    }

    // Check existing unlock for next chapter
    const existingUnlock = await tx.chapterUnlock.findUnique({
      where: { studentUserId_chapterId: { studentUserId, chapterId: nextChapter.id } },
    });

    // Gather all required assessment lineages in the current chapter
    const requiredAssessments = await tx.assessment.findMany({
      where: {
        schoolId,
        chapterId: assessment.chapterId,
        isRequiredForProgression: true,
        status: AssessmentStatus.PUBLISHED,
      },
      select: { id: true, lineageId: true, attemptPolicyOverride: true },
    });

    const distinctLineages = Array.from(new Set(requiredAssessments.map((a) => a.lineageId)));

    if (distinctLineages.length === 0) {
      // Chapter with NO required test must NOT unlock the next chapter automatically.
      return { evaluation, nextChapterId: nextChapter.id, chapterUnlock: existingUnlock };
    }

    let allRequiredPassed = true;
    for (const lineageId of distinctLineages) {
      const versionsInLineage = await tx.assessment.findMany({
        where: { schoolId, lineageId },
        select: { id: true, attemptPolicyOverride: true },
      });
      const versionIds = versionsInLineage.map((v) => v.id);

      const finalizedAttempts = await tx.attempt.findMany({
        where: {
          schoolId,
          studentUserId,
          assessmentId: { in: versionIds },
          status: AttemptStatus.FINALIZED,
        },
        include: {
          scores: {
            where: { isFinal: true },
            orderBy: { versionNumber: 'desc' },
            take: 1,
          },
        },
        orderBy: { finalizedAt: 'desc' },
      });

      const validScored = finalizedAttempts
        .map((a) => ({ attempt: a, score: a.scores[0] }))
        .filter((x): x is { attempt: (typeof finalizedAttempts)[number]; score: NonNullable<(typeof x)['score']> } => Boolean(x.score));

      if (validScored.length === 0) {
        allRequiredPassed = false;
        continue;
      }

      // Use the policy recorded on the latest attempt or active school policy
      const lineagePolicy = validScored[0]?.attempt.attemptPolicy ?? effectiveAttemptPolicy;

      let chosen = validScored[0];
      if (lineagePolicy === 'HIGHEST') {
        for (const candidate of validScored) {
          if (
            chosen &&
            comparePercentRatios(
              candidate.score.earnedMarks,
              candidate.score.maxMarks,
              chosen.score.earnedMarks,
              chosen.score.maxMarks,
            ) > 0
          ) {
            chosen = candidate;
          }
        }
      } else if (lineagePolicy === 'TEACHER_SELECTED') {
        chosen = validScored.find((x) => x.attempt.selectedByTeacher);
      }

      const lineagePassed =
        chosen !== undefined &&
        chosen.score.maxMarks.gt(0) &&
        isStrictlyAboveThreshold(
          chosen.score.earnedMarks,
          chosen.score.maxMarks,
          policy.thresholdPercent,
        );

      // Rule 8: A new test version must NOT ignore passes on an old version in the same lineage.
      const anyOlderVersionPassed =
        !lineagePassed &&
        lineagePolicy !== 'TEACHER_SELECTED' &&
        (await tx.evaluation.findFirst({
          where: {
            schoolId,
            studentUserId,
            assessmentId: { in: versionIds },
            passed: true,
          },
          select: { id: true },
        })) !== null;

      if (!lineagePassed && !(versionsInLineage.length > 1 && anyOlderVersionPassed)) {
        allRequiredPassed = false;
      }
    }

    let chapterUnlock = existingUnlock;
    if (allRequiredPassed) {
      if (!existingUnlock || existingUnlock.state !== ProgressionState.UNLOCKED) {
        chapterUnlock = await tx.chapterUnlock.upsert({
          where: { studentUserId_chapterId: { studentUserId, chapterId: nextChapter.id } },
          update: {
            state: ProgressionState.UNLOCKED,
            unlockSource: UnlockSource.AUTO_SCORE,
            evaluationId: evaluation.id,
            reviewRequired: false,
            reviewReason: null,
            unlockedAt: new Date(),
          },
          create: {
            schoolId,
            studentUserId,
            syllabusVersionId: assessment.syllabusVersionId,
            chapterId: nextChapter.id,
            state: ProgressionState.UNLOCKED,
            unlockSource: UnlockSource.AUTO_SCORE,
            evaluationId: evaluation.id,
            unlockedAt: new Date(),
          },
        });

        await writeAuditEvent(tx, {
          schoolId,
          actorId: studentUserId,
          actorRole: RoleCode.STUDENT,
          action: 'CHAPTER_UNLOCKED_AUTO',
          entityType: 'ChapterUnlock',
          entityId: chapterUnlock.id,
          metadata: { chapterId: nextChapter.id, evaluationId: evaluation.id },
          requestId: meta.requestId,
        });

        await queueNotificationTx(tx, {
          schoolId,
          recipientUserId: studentUserId,
          templateKey: 'CHAPTER_UNLOCKED',
          idempotencyKey: `chap-unlock:${studentUserId}:${nextChapter.id}`,
        });
      }
    } else if (
      isRegrade &&
      existingUnlock &&
      existingUnlock.state === ProgressionState.UNLOCKED &&
      existingUnlock.unlockSource === UnlockSource.AUTO_SCORE
    ) {
      // Regrade dropped below threshold -> keep unlock for now, flag for coordinator review!
      chapterUnlock = await tx.chapterUnlock.update({
        where: { id: existingUnlock.id },
        data: {
          reviewRequired: true,
          reviewReason: 'REGRADE_DROPPED_BELOW_THRESHOLD',
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: null,
        actorRole: 'SYSTEM',
        action: 'CHAPTER_UNLOCK_FLAGGED_FOR_REVIEW',
        entityType: 'ChapterUnlock',
        entityId: existingUnlock.id,
        metadata: { evaluationId: evaluation.id, reason: 'REGRADE_DROPPED_BELOW_THRESHOLD' },
        requestId: meta.requestId,
      });
    }

    return { evaluation, nextChapterId: nextChapter.id, chapterUnlock };
  }

  private async finalizeAttemptTx(
    tx: Tx,
    attemptId: string,
    now: Date,
    meta: RequestMeta,
    idempotencyKey?: string,
  ) {
    const attempt = await tx.attempt.findUnique({
      where: { id: attemptId },
      include: {
        assessment: {
          include: {
            items: {
              orderBy: { sequenceOrder: 'asc' },
              include: { questionVersion: true },
            },
          },
        },
        responses: true,
        policy: true,
      },
    });
    if (!attempt) throw new NotFoundError('Attempt not found');

    const responseByItem = new Map(attempt.responses.map((r) => [r.assessmentItemId, r]));
    let earned = new Prisma.Decimal(0);
    let max = new Prisma.Decimal(0);
    let hasUngradedSubjective = false;

    for (const item of attempt.assessment.items) {
      max = max.add(item.marks);
      const resp = responseByItem.get(item.id);
      if (isSubjectiveQuestionType(item.questionVersion.questionType)) {
        if (resp?.awardedMarks != null) {
          earned = earned.add(resp.awardedMarks);
        } else {
          hasUngradedSubjective = true;
        }
      } else if (resp) {
        const graded = gradeObjectiveAnswer(
          item.questionVersion.questionType,
          item.questionVersion.correctAnswerJson,
          resp.answerJson,
          item.marks,
        );
        earned = earned.add(graded.awardedMarks);
        await tx.response.update({
          where: { id: resp.id },
          data: { isCorrect: graded.isCorrect, awardedMarks: graded.awardedMarks, gradedAt: now },
        });
      }
    }

    const nextStatus = hasUngradedSubjective
      ? AttemptStatus.PENDING_GRADING
      : AttemptStatus.FINALIZED;

    const updatedAttempt = await tx.attempt.update({
      where: { id: attempt.id },
      data: {
        status: nextStatus,
        submittedAt: attempt.submittedAt ?? now,
        finalizedAt: hasUngradedSubjective ? null : now,
        ...(idempotencyKey ? { submitIdempotencyKey: idempotencyKey } : {}),
      },
    });

    const score = await tx.score.create({
      data: {
        attemptId: attempt.id,
        versionNumber: 1,
        earnedMarks: earned,
        maxMarks: max,
        hasUngradedSubjective,
        isFinal: !hasUngradedSubjective,
        reason: 'Initial submission grading',
      },
    });

    const progression = await this.evaluateChapterProgressionTx(
      tx,
      attempt.schoolId,
      attempt.studentUserId,
      attempt.assessment,
      attempt.id,
      earned,
      max,
      hasUngradedSubjective,
      false,
      attempt.policy,
      attempt.attemptPolicy,
      false,
      meta,
    );

    return { attempt: updatedAttempt, score, ...progression };
  }

  /**
   * Idempotent atomic finalize + evaluate + unlock in ONE transaction.
   * Uses per-student advisory lock so concurrent submits yield exactly one unlock.
   */
  async submitAttempt(
    actor: AuthContext,
    attemptId: string,
    idempotencyKey: string,
    responses: Array<{ assessmentItemId: string; answer: unknown }> | undefined,
    meta: RequestMeta,
  ) {
    const existingById = await this.prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!existingById || existingById.studentUserId !== actor.userId) {
      throw new NotFoundError('Attempt not found');
    }

    return this.prisma.$transaction(async (tx) => {
      await lockStudent(tx, actor.userId);

      // Idempotency replay check under lock
      const fresh = await tx.attempt.findUnique({
        where: { id: attemptId },
        include: { scores: { orderBy: { versionNumber: 'desc' }, take: 1 } },
      });
      if (!fresh) throw new NotFoundError('Attempt not found');

      if (fresh.status !== AttemptStatus.IN_PROGRESS) {
        if (fresh.submitIdempotencyKey === idempotencyKey) {
          return { attempt: fresh, score: fresh.scores[0] ?? null, idempotentReplay: true };
        }
        throw new ConflictError(`Attempt is already ${fresh.status}`);
      }

      const now = new Date();
      if (responses && responses.length > 0 && fresh.expiresAt > now) {
        for (const r of responses) {
          await tx.response.upsert({
            where: {
              attemptId_assessmentItemId: { attemptId, assessmentItemId: r.assessmentItemId },
            },
            update: { answerJson: r.answer as Prisma.InputJsonValue, autosavedAt: now },
            create: {
              attemptId,
              assessmentItemId: r.assessmentItemId,
              answerJson: r.answer as Prisma.InputJsonValue,
              autosavedAt: now,
            },
          });
        }
      }

      return this.finalizeAttemptTx(tx, attemptId, now, meta, idempotencyKey);
    });
  }

  /**
   * Finalizes any IN_PROGRESS attempts whose server-side expiresAt has passed,
   * grading whatever answers were autosaved.
   */
  async finalizeExpiredAttempts(now = new Date(), studentUserId?: string): Promise<number> {
    const expired = await this.prisma.attempt.findMany({
      where: {
        status: AttemptStatus.IN_PROGRESS,
        expiresAt: { lte: now },
        ...(studentUserId ? { studentUserId } : {}),
      },
      select: { id: true, studentUserId: true, expiresAt: true },
    });

    let count = 0;
    for (const row of expired) {
      await this.prisma.$transaction(async (tx) => {
        await lockStudent(tx, row.studentUserId);
        const current = await tx.attempt.findUnique({ where: { id: row.id } });
        if (!current || current.status !== AttemptStatus.IN_PROGRESS) return;
        await this.finalizeAttemptTx(tx, row.id, row.expiresAt, { requestId: 'auto-cutoff' });
        count += 1;
      });
    }
    return count;
  }

  private async applyMarksAndRecalculate(
    actor: AuthContext,
    attemptId: string,
    input: {
      items: Array<{ assessmentItemId: string; awardedMarks: string; rubricScores?: Record<string, unknown> }>;
      reason?: string;
      markSelectedForProgression?: boolean;
    },
    isRegrade: boolean,
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    const attemptMeta = await this.prisma.attempt.findUnique({
      where: { id: attemptId },
      include: { assessment: true },
    });
    if (!attemptMeta || attemptMeta.schoolId !== schoolId) {
      throw new NotFoundError('Attempt not found');
    }
    await this.finalizeExpiredAttempts(new Date(), attemptMeta.studentUserId);

    await this.assertTeacherAllocatedToStudentAndSubject(
      actor,
      schoolId,
      attemptMeta.studentUserId,
      attemptMeta.assessment.subjectId,
    );

    return this.prisma.$transaction(async (tx) => {
      await lockStudent(tx, attemptMeta.studentUserId);

      const attempt = await tx.attempt.findUnique({
        where: { id: attemptId },
        include: {
          assessment: {
            include: { items: { include: { questionVersion: true } } },
          },
          responses: true,
          policy: true,
        },
      });
      if (!attempt) throw new NotFoundError('Attempt not found');

      const itemById = new Map(attempt.assessment.items.map((i) => [i.id, i]));
      const now = new Date();

      for (const gradeItem of input.items) {
        const assessmentItem = itemById.get(gradeItem.assessmentItemId);
        if (!assessmentItem) {
          throw new BadRequestError(`Unknown assessment item: ${gradeItem.assessmentItemId}`);
        }
        const awarded = new Prisma.Decimal(gradeItem.awardedMarks);
        if (awarded.lt(0) || awarded.gt(assessmentItem.marks)) {
          throw new BadRequestError(
            `Awarded marks must be between 0 and ${assessmentItem.marks.toString()}`,
          );
        }

        await tx.response.upsert({
          where: {
            attemptId_assessmentItemId: { attemptId, assessmentItemId: assessmentItem.id },
          },
          update: {
            awardedMarks: awarded,
            rubricScoresJson: gradeItem.rubricScores
              ? (gradeItem.rubricScores as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            gradedById: actor.userId,
            gradedAt: now,
          },
          create: {
            attemptId,
            assessmentItemId: assessmentItem.id,
            answerJson: {},
            awardedMarks: awarded,
            rubricScoresJson: gradeItem.rubricScores
              ? (gradeItem.rubricScores as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            gradedById: actor.userId,
            gradedAt: now,
          },
        });
      }

      const freshResponses = await tx.response.findMany({ where: { attemptId } });
      const respMap = new Map(freshResponses.map((r) => [r.assessmentItemId, r]));

      let earned = new Prisma.Decimal(0);
      let max = new Prisma.Decimal(0);
      let hasUngradedSubjective = false;

      for (const item of attempt.assessment.items) {
        max = max.add(item.marks);
        const resp = respMap.get(item.id);
        if (isSubjectiveQuestionType(item.questionVersion.questionType)) {
          if (resp?.awardedMarks != null) {
            earned = earned.add(resp.awardedMarks);
          } else {
            hasUngradedSubjective = true;
          }
        } else if (resp?.awardedMarks != null) {
          earned = earned.add(resp.awardedMarks);
        }
      }

      const maxScoreRow = await tx.score.aggregate({
        where: { attemptId },
        _max: { versionNumber: true },
      });

      const score = await tx.score.create({
        data: {
          attemptId,
          versionNumber: (maxScoreRow._max.versionNumber ?? 0) + 1,
          earnedMarks: earned,
          maxMarks: max,
          hasUngradedSubjective,
          isFinal: !hasUngradedSubjective,
          createdById: actor.userId,
          reason: input.reason ?? (isRegrade ? 'Regrade' : 'Teacher grading'),
        },
      });

      const updatedAttempt = await tx.attempt.update({
        where: { id: attemptId },
        data: {
          status: hasUngradedSubjective ? AttemptStatus.PENDING_GRADING : AttemptStatus.FINALIZED,
          finalizedAt: hasUngradedSubjective ? null : now,
          ...(input.markSelectedForProgression !== undefined
            ? { selectedByTeacher: input.markSelectedForProgression }
            : {}),
        },
      });

      const progression = await this.evaluateChapterProgressionTx(
        tx,
        schoolId,
        attempt.studentUserId,
        attempt.assessment,
        attempt.id,
        earned,
        max,
        hasUngradedSubjective,
        false,
        attempt.policy,
        attempt.attemptPolicy,
        isRegrade,
        meta,
      );

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: isRegrade ? 'ATTEMPT_REGRADED' : 'ATTEMPT_GRADED',
        entityType: 'Attempt',
        entityId: attemptId,
        reason: input.reason ?? null,
        metadata: { earnedMarks: earned.toString(), maxMarks: max.toString(), scoreVersion: score.versionNumber },
        requestId: meta.requestId,
      });

      return { attempt: updatedAttempt, score, ...progression };
    });
  }

  async gradeAttempt(
    actor: AuthContext,
    attemptId: string,
    input: {
      items: Array<{ assessmentItemId: string; awardedMarks: string; rubricScores?: Record<string, unknown> }>;
      reason?: string;
      markSelectedForProgression?: boolean;
    },
    meta: RequestMeta,
  ) {
    return this.applyMarksAndRecalculate(actor, attemptId, input, false, meta);
  }

  async regradeAttempt(
    actor: AuthContext,
    attemptId: string,
    input: {
      items: Array<{ assessmentItemId: string; awardedMarks: string; rubricScores?: Record<string, unknown> }>;
      reason?: string;
      markSelectedForProgression?: boolean;
    },
    meta: RequestMeta,
  ) {
    return this.applyMarksAndRecalculate(actor, attemptId, input, true, meta);
  }

  async requestRegrade(
    actor: AuthContext,
    attemptId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    const attempt = await this.prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || attempt.studentUserId !== actor.userId || attempt.schoolId !== schoolId) {
      throw new NotFoundError('Attempt not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const req = await tx.regradeRequest.create({
        data: {
          schoolId,
          attemptId,
          requestedById: actor.userId,
          reason,
          status: RegradeRequestStatus.PENDING,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'REGRADE_REQUESTED',
        entityType: 'RegradeRequest',
        entityId: req.id,
        reason,
        requestId: meta.requestId,
      });
      return req;
    });
  }

  async listRegradeRequests(actor: AuthContext) {
    const schoolId = this.requireSchoolScope(actor);
    if (hasRole(actor, RoleCode.STUDENT)) {
      const items = await this.prisma.regradeRequest.findMany({
        where: { schoolId, requestedById: actor.userId },
        orderBy: { createdAt: 'desc' },
      });
      return { items };
    }
    this.assertAdminOrCoordinator(actor, schoolId);
    const items = await this.prisma.regradeRequest.findMany({
      where: { schoolId },
      orderBy: { createdAt: 'desc' },
    });
    return { items };
  }

  // ---- Progression, Overrides, Flagged Review Resolution & Bulk Unlock ----

  async getChapterProgression(
    actor: AuthContext,
    syllabusVersionId: string,
    requestedStudentId?: string,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    const studentUserId = requestedStudentId ?? actor.userId;

    if (studentUserId !== actor.userId) {
      this.assertAdminOrCoordinator(actor, schoolId);
      const targetStudent = await this.prisma.user.findUnique({
        where: { id: studentUserId },
        select: { schoolId: true },
      });
      if (!targetStudent || targetStudent.schoolId !== schoolId) {
        throw new NotFoundError('Student not found');
      }
    }

    await this.finalizeExpiredAttempts(new Date(), studentUserId);

    const policy = await getActivePolicy(this.prisma, schoolId);
    const chapters = await getOrderedChapters(this.prisma, syllabusVersionId);
    const unlocks = await this.prisma.chapterUnlock.findMany({
      where: { schoolId, studentUserId, syllabusVersionId },
    });
    const unlockByChapter = new Map(unlocks.map((u) => [u.chapterId, u]));
    const chapterIds = chapters.map((ch) => ch.id);

    const [topicCounts, reqTestCounts, releasedAttempts] = await Promise.all([
      chapterIds.length > 0
        ? this.prisma.topic.groupBy({
            by: ['chapterId'],
            where: { chapterId: { in: chapterIds } },
            _count: { _all: true },
          })
        : [],
      chapterIds.length > 0
        ? this.prisma.assessment.groupBy({
            by: ['chapterId'],
            where: {
              schoolId,
              syllabusVersionId,
              chapterId: { in: chapterIds },
              isRequiredForProgression: true,
              status: AssessmentStatus.PUBLISHED,
            },
            _count: { _all: true },
          })
        : [],
      chapterIds.length > 0
        ? this.prisma.attempt.findMany({
            where: {
              schoolId,
              studentUserId,
              assessment: {
                schoolId,
                syllabusVersionId,
                chapterId: { in: chapterIds },
                // Never expose scores for unreleased assessments.
                resultsReleased: true,
              },
              scores: { some: {} },
            },
            select: {
              assessment: { select: { chapterId: true } },
              scores: {
                orderBy: { versionNumber: 'desc' },
                take: 1,
                select: { earnedMarks: true, maxMarks: true },
              },
            },
            orderBy: { finalizedAt: 'desc' },
          })
        : [],
    ]);

    const topicCountByChapter = new Map(topicCounts.map((t) => [t.chapterId, t._count._all]));
    const reqTestCountByChapter = new Map(reqTestCounts.map((t) => [t.chapterId, t._count._all]));
    const bestReleasedScoreByChapter = new Map<string, Prisma.Decimal>();
    for (const att of releasedAttempts) {
      const chId = att.assessment.chapterId;
      const latest = att.scores[0];
      if (!latest || latest.maxMarks.lte(0)) continue;
      const pct = latest.earnedMarks.mul(100).div(latest.maxMarks);
      const prev = bestReleasedScoreByChapter.get(chId);
      if (!prev || pct.gt(prev)) {
        bestReleasedScoreByChapter.set(chId, pct);
      }
    }

    return {
      policyVersion: policy.versionNumber,
      thresholdPercent: policy.thresholdPercent.toString(),
      operator: 'GT',
      attemptPolicy: policy.attemptPolicy,
      chapters: chapters.map((ch, index) => {
        const unlock = unlockByChapter.get(ch.id);
        const isFirst = index === 0 && policy.firstChapterStartsUnlocked;
        return {
          chapterId: ch.id,
          unitOrder: ch.unit.sequenceOrder,
          chapterOrder: ch.sequenceOrder,
          title: ch.title,
          topicCount: topicCountByChapter.get(ch.id) ?? 0,
          requiredTestCount: reqTestCountByChapter.get(ch.id) ?? 0,
          scorePercent: bestReleasedScoreByChapter.get(ch.id)?.toString() ?? null,
          state: unlock?.state ?? (isFirst ? ProgressionState.UNLOCKED : ProgressionState.LOCKED),
          unlockSource: unlock?.unlockSource ?? (isFirst ? UnlockSource.FIRST_CHAPTER : null),
          reviewRequired: unlock?.reviewRequired ?? false,
          reviewReason: unlock?.reviewReason ?? null,
          unlockId: unlock?.id ?? null,
        };
      }),
    };
  }

  async createOverride(
    actor: AuthContext,
    input: {
      studentUserId: string;
      sourceChapterId: string;
      targetChapterId: string;
      assessmentId?: string | null;
      attemptId?: string | null;
      reasonCode: string;
      writtenEvidence: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    const targetChapter = await this.prisma.chapter.findUnique({
      where: { id: input.targetChapterId },
    });
    if (!targetChapter) throw new NotFoundError('Target chapter not found');
    await this.finalizeExpiredAttempts(new Date(), input.studentUserId);

    if (input.assessmentId) {
      const assessment = await this.prisma.assessment.findUnique({
        where: { id: input.assessmentId },
      });
      if (!assessment || assessment.schoolId !== schoolId) {
        throw new NotFoundError('Assessment not found');
      }
      await this.assertTeacherAllocatedToStudentAndSubject(
        actor,
        schoolId,
        input.studentUserId,
        assessment.subjectId,
      );
    } else {
      this.assertAdminOrCoordinator(actor, schoolId);
    }

    return this.prisma.$transaction(async (tx) => {
      await lockStudent(tx, input.studentUserId);

      let originalEarned: Prisma.Decimal | null = null;
      let originalMax: Prisma.Decimal | null = null;
      if (input.attemptId) {
        const latestScore = await tx.score.findFirst({
          where: { attemptId: input.attemptId },
          orderBy: { versionNumber: 'desc' },
        });
        if (latestScore) {
          originalEarned = latestScore.earnedMarks;
          originalMax = latestScore.maxMarks;
        }
      }

      const policy = await getActivePolicy(tx, schoolId);
      const needsApproval = policy.requireCoordinatorApprovalForOverride;

      const override = await tx.facultyOverride.create({
        data: {
          schoolId,
          studentUserId: input.studentUserId,
          sourceChapterId: input.sourceChapterId,
          targetChapterId: input.targetChapterId,
          assessmentId: input.assessmentId ?? null,
          attemptId: input.attemptId ?? null,
          originalEarnedMarks: originalEarned,
          originalMaxMarks: originalMax,
          requestedById: actor.userId,
          reasonCode: input.reasonCode,
          writtenEvidence: input.writtenEvidence,
          status: needsApproval ? OverrideStatus.PENDING_APPROVAL : OverrideStatus.APPROVED,
          decidedAt: needsApproval ? null : new Date(),
        },
      });

      const unlock = await tx.chapterUnlock.upsert({
        where: {
          studentUserId_chapterId: {
            studentUserId: input.studentUserId,
            chapterId: input.targetChapterId,
          },
        },
        update: {
          state: needsApproval ? ProgressionState.OVERRIDE_PENDING : ProgressionState.UNLOCKED,
          unlockSource: needsApproval ? null : UnlockSource.FACULTY_OVERRIDE,
          overrideId: override.id,
          unlockedAt: needsApproval ? null : new Date(),
        },
        create: {
          schoolId,
          studentUserId: input.studentUserId,
          syllabusVersionId: targetChapter.syllabusVersionId,
          chapterId: input.targetChapterId,
          state: needsApproval ? ProgressionState.OVERRIDE_PENDING : ProgressionState.UNLOCKED,
          unlockSource: needsApproval ? null : UnlockSource.FACULTY_OVERRIDE,
          overrideId: override.id,
          unlockedAt: needsApproval ? null : new Date(),
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: needsApproval ? 'FACULTY_OVERRIDE_REQUESTED' : 'FACULTY_OVERRIDE_APPLIED',
        entityType: 'FacultyOverride',
        entityId: override.id,
        reason: input.reasonCode,
        metadata: {
          studentUserId: input.studentUserId,
          targetChapterId: input.targetChapterId,
          originalEarnedMarks: originalEarned?.toString() ?? null,
          originalMaxMarks: originalMax?.toString() ?? null,
        },
        requestId: meta.requestId,
      });

      return { override, chapterUnlock: unlock };
    });
  }

  async decideOverride(
    actor: AuthContext,
    overrideId: string,
    decision: 'APPROVED' | 'REJECTED',
    note: string | undefined,
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    this.assertAdminOrCoordinator(actor, schoolId);

    const existing = await this.prisma.facultyOverride.findUnique({ where: { id: overrideId } });
    if (!existing || existing.schoolId !== schoolId) {
      throw new NotFoundError('Override not found');
    }
    if (existing.requestedById === actor.userId) {
      throw new ForbiddenError('The requester of an override cannot approve or reject it');
    }
    if (existing.status !== OverrideStatus.PENDING_APPROVAL) {
      throw new ConflictError(`Override is already ${existing.status}`);
    }

    return this.prisma.$transaction(async (tx) => {
      await lockStudent(tx, existing.studentUserId);

      const now = new Date();
      const updated = await tx.facultyOverride.update({
        where: { id: overrideId },
        data: { status: decision, decidedAt: now },
      });

      await tx.overrideApproval.create({
        data: {
          overrideId,
          approverUserId: actor.userId,
          decision,
          note: note ?? null,
          decidedAt: now,
        },
      });

      const unlock = await tx.chapterUnlock.update({
        where: {
          studentUserId_chapterId: {
            studentUserId: existing.studentUserId,
            chapterId: existing.targetChapterId,
          },
        },
        data:
          decision === 'APPROVED'
            ? {
                state: ProgressionState.UNLOCKED,
                unlockSource: UnlockSource.FACULTY_OVERRIDE,
                overrideId,
                unlockedAt: now,
              }
            : {
                state: ProgressionState.LOCKED,
                unlockSource: null,
                unlockedAt: null,
              },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: decision === 'APPROVED' ? 'FACULTY_OVERRIDE_APPROVED' : 'FACULTY_OVERRIDE_REJECTED',
        entityType: 'FacultyOverride',
        entityId: overrideId,
        reason: note ?? null,
        requestId: meta.requestId,
      });

      await queueNotificationTx(tx, {
        schoolId,
        recipientUserId: existing.studentUserId,
        templateKey: decision === 'APPROVED' ? 'OVERRIDE_APPROVED' : 'OVERRIDE_REJECTED',
        idempotencyKey: `override:${overrideId}:${decision}:${existing.studentUserId}`,
      });

      return { override: updated, chapterUnlock: unlock };
    });
  }

  async resolveFlaggedReview(
    actor: AuthContext,
    unlockId: string,
    decision: 'KEEP' | 'REVOKE',
    reason: string,
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    this.assertAdminOrCoordinator(actor, schoolId);

    const existing = await this.prisma.chapterUnlock.findUnique({ where: { id: unlockId } });
    if (!existing || existing.schoolId !== schoolId) {
      throw new NotFoundError('Chapter unlock record not found');
    }

    return this.prisma.$transaction(async (tx) => {
      await lockStudent(tx, existing.studentUserId);

      const updated = await tx.chapterUnlock.update({
        where: { id: unlockId },
        data: {
          state: decision === 'KEEP' ? ProgressionState.UNLOCKED : ProgressionState.REVOKED,
          reviewRequired: false,
          reviewResolvedById: actor.userId,
          reviewResolvedAt: new Date(),
          reviewResolution: `${decision}: ${reason}`,
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: decision === 'KEEP' ? 'UNLOCK_REVIEW_KEPT' : 'UNLOCK_REVIEW_REVOKED',
        entityType: 'ChapterUnlock',
        entityId: unlockId,
        reason,
        requestId: meta.requestId,
      });

      return updated;
    });
  }

  async previewBulkUnlock(
    actor: AuthContext,
    input: {
      syllabusVersionId: string;
      targetChapterId: string;
      studentUserIds: string[];
      reason: string;
    },
  ) {
    const schoolId = this.requireSchoolScope(actor);
    this.assertAdminOrCoordinator(actor, schoolId);

    const students = await this.prisma.user.findMany({
      where: { id: { in: input.studentUserIds }, schoolId },
      select: { id: true, email: true, fullName: true },
    });

    return {
      targetChapterId: input.targetChapterId,
      reason: input.reason,
      eligibleCount: students.length,
      students,
    };
  }

  async confirmBulkUnlock(
    actor: AuthContext,
    input: {
      syllabusVersionId: string;
      targetChapterId: string;
      studentUserIds: string[];
      reason: string;
      confirmed: true;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchoolScope(actor);
    this.assertAdminOrCoordinator(actor, schoolId);

    const students = await this.prisma.user.findMany({
      where: { id: { in: input.studentUserIds }, schoolId },
      select: { id: true },
    });
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      let unlockedCount = 0;
      for (const stu of students) {
        await lockStudent(tx, stu.id);
        const unlock = await tx.chapterUnlock.upsert({
          where: {
            studentUserId_chapterId: { studentUserId: stu.id, chapterId: input.targetChapterId },
          },
          update: {
            state: ProgressionState.UNLOCKED,
            unlockSource: UnlockSource.BULK_UNLOCK,
            unlockedAt: now,
          },
          create: {
            schoolId,
            studentUserId: stu.id,
            syllabusVersionId: input.syllabusVersionId,
            chapterId: input.targetChapterId,
            state: ProgressionState.UNLOCKED,
            unlockSource: UnlockSource.BULK_UNLOCK,
            unlockedAt: now,
          },
        });
        await writeAuditEvent(tx, {
          schoolId,
          actorId: actor.userId,
          actorRole: primaryRoleCode(actor),
          action: 'CHAPTER_BULK_UNLOCKED',
          entityType: 'ChapterUnlock',
          entityId: unlock.id,
          reason: input.reason,
          metadata: { studentUserId: stu.id, chapterId: input.targetChapterId },
          requestId: meta.requestId,
        });
        unlockedCount += 1;
      }

      return { unlockedCount };
    });
  }
}
