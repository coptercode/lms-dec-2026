import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import {
  AIJobState,
  AIJobType,
  AttemptStatus,
  ContentStatus,
  EnrolmentStatus,
  GeneratedAssetStatus,
  GeneratedAssetType,
  type ReviewDecisionType,
  RoleCode,
  ScanStatus,
  SelectionStatus,
  SyllabusStatus,
} from '../../generated/prisma/client.js';
import {
  checkContentSafety,
  stripPiiForAI,
  type AIProvider,
  type GroundedSnippet,
  type VideoProvider,
} from '../../shared/ai/ai-providers.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import {
  AppError,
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
import { isChapterUnlockedForStudent } from '../assessment/assessment.service.js';
import type { RequestMeta } from '../identity/identity.service.js';

interface Citation {
  sourceType: 'LESSON' | 'RESOURCE';
  sourceId: string;
  title: string;
}

export class AIService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
    private readonly aiProvider: AIProvider,
    private readonly videoProvider: VideoProvider,
  ) {}

  private startOfUtcDay(): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  private async gatherPublishedSnippets(
    schoolId: string | null,
    topicKey: string,
  ): Promise<GroundedSnippet[]> {
    const scopeFilter = schoolId ? [{ schoolId: null }, { schoolId }] : [{ schoolId: null }];
    const [lessons, resources] = await Promise.all([
      this.prisma.lesson.findMany({
        where: { topicKey, status: ContentStatus.PUBLISHED, OR: scopeFilter },
        orderBy: { publishedAt: 'desc' },
        take: 5,
      }),
      this.prisma.resource.findMany({
        where: {
          topicKey,
          status: ContentStatus.PUBLISHED,
          OR: scopeFilter,
          AND: [{ OR: [{ resourceType: 'LINK' }, { scanStatus: ScanStatus.CLEAN }] }],
        },
        take: 5,
      }),
    ]);

    const snippets: GroundedSnippet[] = [];
    for (const l of lessons) {
      snippets.push({
        sourceType: 'LESSON',
        sourceId: l.id,
        title: l.title,
        excerpt: l.body.slice(0, 300),
      });
    }
    for (const r of resources) {
      snippets.push({
        sourceType: 'RESOURCE',
        sourceId: r.id,
        title: r.title,
        excerpt: `${r.resourceType} resource: ${r.title}`,
      });
    }
    return snippets;
  }

  private async verifyCitationsStillPublished(citations: Citation[]): Promise<boolean> {
    for (const c of citations) {
      if (c.sourceType === 'LESSON') {
        const l = await this.prisma.lesson.findUnique({
          where: { id: c.sourceId },
          select: { status: true },
        });
        if (!l || l.status !== ContentStatus.PUBLISHED) return false;
      } else {
        const r = await this.prisma.resource.findUnique({
          where: { id: c.sourceId },
          select: { status: true },
        });
        if (!r || r.status !== ContentStatus.PUBLISHED) return false;
      }
    }
    return true;
  }

  private async assertCanReviewOrPublish(
    actor: AuthContext,
    asset: { schoolId: string | null; boardId: string },
  ): Promise<void> {
    if (asset.schoolId === null) {
      if (actor.schoolId !== null) {
        throw new ForbiddenError('Only platform reviewers may review global AI assets');
      }
      if (isSuperAdmin(actor)) return;
      if (isContentReviewer(actor)) {
        const assigned = await this.prisma.reviewerBoardAssignment.findUnique({
          where: { userId_boardId: { userId: actor.userId, boardId: asset.boardId } },
        });
        if (assigned) return;
      }
      throw new ForbiddenError('Not assigned to review this board');
    }
    if (
      isSuperAdmin(actor) ||
      isSchoolAdminFor(actor, asset.schoolId) ||
      isCoordinatorFor(actor, asset.schoolId)
    ) {
      return;
    }
    throw new ForbiddenError(
      'Only same-school COORDINATOR or SCHOOL_ADMIN may review school AI assets',
    );
  }

  // ---- AI Tutor ----

  async askTutor(
    actor: AuthContext,
    input: { topicKey: string; question: string },
    meta: RequestMeta,
  ) {
    if (!actor.schoolId || !hasRole(actor, RoleCode.STUDENT)) {
      throw new ForbiddenError('Only enrolled students may use the AI tutor');
    }
    const schoolId = actor.schoolId;

    // Rule 1a: Block tutor during ANY open graded test
    const openAttempt = await this.prisma.attempt.findFirst({
      where: {
        studentUserId: actor.userId,
        schoolId,
        status: AttemptStatus.IN_PROGRESS,
      },
      select: { id: true },
    });
    if (openAttempt) {
      throw new ForbiddenError('AI tutor is disabled while you have an open graded test');
    }

    // Rule 1b: Check active enrolment + selected subject + unlocked chapter
    const enrolments = await this.prisma.enrolment.findMany({
      where: { studentUserId: actor.userId, schoolId, status: EnrolmentStatus.ACTIVE },
      include: {
        section: true,
        academicYear: true,
        subjectSelections: {
          where: { status: SelectionStatus.ACTIVE },
          select: { subjectId: true },
        },
      },
    });
    let matchedTopic: { chapterId: string; syllabusVersionId: string } | null = null;
    for (const enr of enrolments) {
      const subjectIds = enr.subjectSelections.map((s) => s.subjectId);
      if (subjectIds.length === 0) continue;
      const t = await this.prisma.topic.findFirst({
        where: {
          topicKey: input.topicKey,
          syllabusVersion: {
            status: SyllabusStatus.PUBLISHED,
            boardId: enr.section.boardId,
            classId: enr.section.classId,
            streamId: enr.section.streamId,
            medium: enr.section.medium,
            academicYearLabel: enr.academicYear.label,
            subjectId: { in: subjectIds },
          },
        },
        select: { chapterId: true, syllabusVersionId: true },
      });
      if (t) {
        matchedTopic = t;
        break;
      }
    }
    if (!matchedTopic) {
      throw new ForbiddenError('Topic is not in your enrolled, selected subjects');
    }

    const unlocked = await isChapterUnlockedForStudent(
      this.prisma,
      schoolId,
      actor.userId,
      matchedTopic.syllabusVersionId,
      matchedTopic.chapterId,
    );
    if (!unlocked) {
      throw new ForbiddenError('AI tutor is locked for LOCKED chapters');
    }

    // Rule 4: Daily limits per student and school (serialized via advisory lock for concurrency)
    const dayStart = this.startOfUtcDay();
    const safety = checkContentSafety(input.question);

    // Fetch student's own name & email so we can redact them if typed in the question
    const studentUser = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: { fullName: true, email: true },
    });
    const redactStudentIdentity = (text: string): string => {
      let out = stripPiiForAI(text);
      if (studentUser?.fullName && studentUser.fullName.trim().length >= 2) {
        const escaped = studentUser.fullName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(escaped, 'gi'), '[NAME_REDACTED]');
      }
      if (studentUser?.email) {
        const escapedEmail = studentUser.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(escapedEmail, 'gi'), '[EMAIL_REDACTED]');
      }
      return out;
    };

    // Reserve a slot under school-scoped advisory lock so simultaneous requests cannot exceed daily limits
    const reserved = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai-limit:${schoolId}`}))`;

      const [studentCount, schoolCount] = await Promise.all([
        tx.tutorMessage.count({
          where: { studentUserId: actor.userId, createdAt: { gte: dayStart } },
        }),
        tx.tutorMessage.count({
          where: { schoolId, createdAt: { gte: dayStart } },
        }),
      ]);
      if (studentCount >= this.env.AI_DAILY_LIMIT_PER_STUDENT) {
        throw new AppError(429, 'RATE_LIMITED', 'Daily AI tutor limit reached for student');
      }
      if (schoolCount >= this.env.AI_DAILY_LIMIT_PER_SCHOOL) {
        throw new AppError(429, 'RATE_LIMITED', 'Daily AI tutor limit reached for school');
      }

      const sanitized = redactStudentIdentity(input.question);
      return tx.tutorMessage.create({
        data: {
          schoolId,
          studentUserId: actor.userId,
          topicKey: input.topicKey,
          question: sanitized,
          reply: safety.safe
            ? ''
            : 'Your message could not be processed due to safety or policy rules. Please ask a curriculum-related question or escalate to your teacher.',
          uncertain: false,
          citationsJson: [],
          blockedReason: safety.safe ? null : (safety.reason ?? 'MODERATION_BLOCKED'),
        },
      });
    });

    if (!safety.safe) {
      await writeAuditEvent(this.prisma, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'AI_TUTOR_MESSAGE_BLOCKED',
        entityType: 'TutorMessage',
        entityId: reserved.id,
        reason: safety.reason ?? 'MODERATION_BLOCKED',
        requestId: meta.requestId,
      });
      return reserved;
    }

    // Rule 2: Filter out any grounded snippet containing prompt injection / unsafe content
    const rawSnippets = await this.gatherPublishedSnippets(schoolId, input.topicKey);
    const snippets = rawSnippets.filter((s) => checkContentSafety(`${s.title} ${s.excerpt}`).safe);

    const reply = await this.aiProvider.generateTutorReply({
      sanitizedQuestion: reserved.question,
      groundedSnippets: snippets,
      topicKey: input.topicKey,
    });

    // Rule 2: Output moderation check
    const outputSafety = checkContentSafety(reply.reply);
    if (!outputSafety.safe) {
      const blockedOut = await this.prisma.tutorMessage.update({
        where: { id: reserved.id },
        data: {
          reply: 'The generated answer was blocked by safety moderation. Please ask your teacher.',
          blockedReason: 'OUTPUT_MODERATION_BLOCKED',
          citationsJson: [],
          provider: reply.usage.provider,
          model: reply.usage.model,
          inputTokens: reply.usage.inputTokens,
          outputTokens: reply.usage.outputTokens,
          costUsd: new Prisma.Decimal(reply.usage.costUsd),
        },
      });
      await writeAuditEvent(this.prisma, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'AI_TUTOR_OUTPUT_BLOCKED',
        entityType: 'TutorMessage',
        entityId: blockedOut.id,
        reason: outputSafety.reason ?? 'OUTPUT_MODERATION_BLOCKED',
        requestId: meta.requestId,
      });
      return blockedOut;
    }

    // Rule 5: Citations strictly point to retrieved PUBLISHED content actually used
    const usedSet = new Set(reply.usedSourceIds);
    const citations: Citation[] = snippets
      .filter((s) => usedSet.has(s.sourceId))
      .map((s) => ({ sourceType: s.sourceType, sourceId: s.sourceId, title: s.title }));

    return this.prisma.tutorMessage.update({
      where: { id: reserved.id },
      data: {
        reply: reply.reply,
        uncertain: reply.uncertain,
        citationsJson: citations as unknown as Prisma.InputJsonValue,
        provider: reply.usage.provider,
        model: reply.usage.model,
        inputTokens: reply.usage.inputTokens,
        outputTokens: reply.usage.outputTokens,
        costUsd: new Prisma.Decimal(reply.usage.costUsd),
      },
    });
  }

  async getTutorMessage(actor: AuthContext, messageId: string) {
    const msg = await this.prisma.tutorMessage.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundError('Tutor message not found');
    if (msg.studentUserId !== actor.userId) {
      throw new ForbiddenError('Tutor conversations are strictly private to the student');
    }
    return msg;
  }

  async reportTutorMessage(
    actor: AuthContext,
    messageId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    const msg = await this.prisma.tutorMessage.findUnique({ where: { id: messageId } });
    if (!msg || msg.studentUserId !== actor.userId)
      throw new NotFoundError('Tutor message not found');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.tutorMessage.update({
        where: { id: messageId },
        data: { reportedAt: new Date(), reportReason: reason },
      });
      await writeAuditEvent(tx, {
        schoolId: msg.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'AI_TUTOR_ANSWER_REPORTED',
        entityType: 'TutorMessage',
        entityId: messageId,
        reason,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async escalateTutorMessage(
    actor: AuthContext,
    messageId: string,
    note: string,
    meta: RequestMeta,
  ) {
    const msg = await this.prisma.tutorMessage.findUnique({ where: { id: messageId } });
    if (!msg || msg.studentUserId !== actor.userId)
      throw new NotFoundError('Tutor message not found');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.tutorMessage.update({
        where: { id: messageId },
        data: { escalatedAt: new Date(), escalatedNote: note },
      });
      await writeAuditEvent(tx, {
        schoolId: msg.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'AI_TUTOR_ESCALATED_TO_TEACHER',
        entityType: 'TutorMessage',
        entityId: messageId,
        reason: note,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  /**
   * Lists escalated tutor doubts strictly for allocated teachers (or school admin/coordinator).
   */
  async listEscalations(actor: AuthContext) {
    if (!actor.schoolId) throw new ForbiddenError('School scope required');
    const schoolId = actor.schoolId;

    if (
      isSuperAdmin(actor) ||
      isSchoolAdminFor(actor, schoolId) ||
      isCoordinatorFor(actor, schoolId)
    ) {
      const items = await this.prisma.tutorMessage.findMany({
        where: { schoolId, escalatedAt: { not: null } },
        orderBy: { escalatedAt: 'desc' },
      });
      return { items };
    }

    if (!hasRole(actor, RoleCode.TEACHER)) {
      throw new ForbiddenError('Only allocated teachers or school staff may view escalations');
    }

    const allocs = await this.prisma.teacherAllocation.findMany({
      where: { schoolId, teacherUserId: actor.userId, status: 'ACTIVE' },
      select: { sectionId: true, subjectId: true },
    });
    if (allocs.length === 0) return { items: [] };

    const enrolments = await this.prisma.enrolment.findMany({
      where: {
        schoolId,
        status: EnrolmentStatus.ACTIVE,
        OR: allocs.map((a) => ({
          sectionId: a.sectionId,
          subjectSelections: { some: { subjectId: a.subjectId, status: SelectionStatus.ACTIVE } },
        })),
      },
      select: { studentUserId: true },
    });
    const studentIds = enrolments.map((e) => e.studentUserId);
    if (studentIds.length === 0) return { items: [] };

    const items = await this.prisma.tutorMessage.findMany({
      where: {
        schoolId,
        escalatedAt: { not: null },
        studentUserId: { in: studentIds },
      },
      orderBy: { escalatedAt: 'desc' },
    });
    return { items };
  }

  private async assertCanManageJob(
    actor: AuthContext,
    job: {
      schoolId: string | null;
      boardId: string;
      createdById: string;
    },
  ): Promise<void> {
    if (job.schoolId === null) {
      await this.assertCanReviewOrPublish(actor, job);
      return;
    }

    if (
      isSuperAdmin(actor) ||
      isSchoolAdminFor(actor, job.schoolId) ||
      isCoordinatorFor(actor, job.schoolId)
    ) {
      return;
    }

    if (
      actor.schoolId === job.schoolId &&
      hasRole(actor, RoleCode.TEACHER) &&
      actor.userId === job.createdById
    ) {
      return;
    }

    throw new ForbiddenError('Not authorized to manage this AI job');
  }

  // ---- AI & Video Jobs (idempotent, retry-safe) ----

  async createJob(
    actor: AuthContext,
    input: {
      boardId: string;
      topicKey: string;
      scope: 'GLOBAL' | 'SCHOOL';
      jobType: AIJobType;
      idempotencyKey: string;
      learningOutcomeCode?: string;
      maxAttempts: number;
    },
    meta: RequestMeta,
  ) {
    let schoolId: string | null = null;

    if (input.scope === 'GLOBAL') {
      if (actor.schoolId !== null || (!isSuperAdmin(actor) && !isContentReviewer(actor))) {
        throw new ForbiddenError('Only platform users may queue global AI jobs');
      }
    } else {
      if (!actor.schoolId) throw new ForbiddenError('School scope required');
      schoolId = actor.schoolId;
    }

    await this.assertCanManageJob(actor, {
      schoolId,
      boardId: input.boardId,
      createdById: actor.userId,
    });

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.aIJob.createMany({
        data: [
          {
            schoolId,
            boardId: input.boardId,
            topicKey: input.topicKey,
            jobType: input.jobType,
            state: AIJobState.QUEUED,
            inputJson: {
              learningOutcomeCode: input.learningOutcomeCode ?? null,
            },
            maxAttempts: input.maxAttempts,
            idempotencyKey: input.idempotencyKey,
            createdById: actor.userId,
          },
        ],
        skipDuplicates: true,
      });

      const job = await tx.aIJob.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { generatedAsset: true },
      });

      if (!job) {
        throw new ConflictError('Unable to resolve AI job');
      }

      if (job.schoolId !== schoolId || job.createdById !== actor.userId) {
        throw new ConflictError('Idempotency key is unavailable');
      }

      const existingInput = job.inputJson as {
        learningOutcomeCode?: string | null;
      };

      if (
        job.boardId !== input.boardId ||
        job.topicKey !== input.topicKey ||
        job.jobType !== input.jobType ||
        job.maxAttempts !== input.maxAttempts ||
        (existingInput.learningOutcomeCode ?? null) !== (input.learningOutcomeCode ?? null)
      ) {
        throw new ConflictError('Idempotency key was used for a different request');
      }

      if (created.count === 1) {
        await writeAuditEvent(tx, {
          schoolId,
          actorId: actor.userId,
          actorRole: primaryRoleCode(actor),
          action: 'AI_JOB_CREATED',
          entityType: 'AIJob',
          entityId: job.id,
          requestId: meta.requestId,
        });
      }

      return job;
    });
  }

  /**
   * Executes a QUEUED or RETRYING AI job safely (never duplicates GeneratedAsset).
   */
  async processJob(actor: AuthContext, jobId: string) {
    const job = await this.prisma.aIJob.findUnique({
      where: { id: jobId },
      include: { generatedAsset: true },
    });
    if (!job) throw new NotFoundError('AI job not found');
    await this.assertCanManageJob(actor, job);
    if (job.generatedAsset) {
      return { job, asset: job.generatedAsset };
    }
    if (job.state !== AIJobState.QUEUED && job.state !== AIJobState.RETRYING) {
      return { job, asset: null };
    }

    const claimed = await this.prisma.aIJob.updateMany({
      where: {
        id: jobId,
        state: { in: [AIJobState.QUEUED, AIJobState.RETRYING] },
        attempts: job.attempts,
        maxAttempts: { gt: job.attempts },
      },
      data: {
        state: AIJobState.RUNNING,
        attempts: { increment: 1 },
      },
    });

    if (claimed.count !== 1) {
      const current = await this.prisma.aIJob.findUnique({
        where: { id: jobId },
        include: { generatedAsset: true },
      });

      if (!current) throw new NotFoundError('AI job not found');

      await this.assertCanManageJob(actor, current);

      return {
        job: current,
        asset: current.generatedAsset,
      };
    }

    try {
      const snippets = await this.gatherPublishedSnippets(job.schoolId, job.topicKey);

      const citations: Citation[] = snippets.map((s) => ({
        sourceType: s.sourceType,
        sourceId: s.sourceId,
        title: s.title,
      }));

      let assetType: GeneratedAssetType;
      let contentJson: Prisma.InputJsonValue;
      let license: string | null = null;
      let isDuplicate = false;
      let usage: {
        provider: string;
        model: string;
        inputTokens: number;
        outputTokens: number;
        costUsd: string;
      };

      if (job.jobType === AIJobType.VIDEO_STORYBOARD) {
        const res = await this.aiProvider.generateStoryboard(job.topicKey, snippets);
        assetType = GeneratedAssetType.STORYBOARD;
        contentJson = { scenes: res.scenes };
        usage = res.usage;
      } else if (job.jobType === AIJobType.VIDEO_RENDER) {
        const sb = await this.aiProvider.generateStoryboard(job.topicKey, snippets);
        const vid = await this.videoProvider.renderConceptVideo(job.topicKey, {
          scenes: sb.scenes,
        });
        assetType = GeneratedAssetType.CONCEPT_VIDEO;
        contentJson = {
          assetUrl: vid.assetUrl,
          durationSeconds: vid.durationSeconds,
          captions: vid.captions,
          transcript: vid.transcript,
        };
        license = vid.license;
        usage = vid.usage;
      } else {
        const loCode =
          (job.inputJson as { learningOutcomeCode?: string | null }).learningOutcomeCode ?? 'LO1';
        const res = await this.aiProvider.generateQuestionDraft(job.topicKey, loCode, snippets);
        assetType = GeneratedAssetType.QUESTION_DRAFT;
        contentJson = res.question as unknown as Prisma.InputJsonValue;
        usage = res.usage;

        // Rule 8: duplicate check against existing question prompts for this topic
        const dup = await this.prisma.questionVersion.findFirst({
          where: {
            prompt: res.question.prompt,
            question: {
              topicKey: job.topicKey,
              ...(job.schoolId ? { schoolId: job.schoolId } : {}),
            },
          },
          select: { id: true },
        });
        isDuplicate = dup !== null;
      }

      return await this.prisma.$transaction(async (tx) => {
        const asset = await tx.generatedAsset.upsert({
          where: { aiJobId: job.id },
          update: {},
          create: {
            schoolId: job.schoolId,
            boardId: job.boardId,
            topicKey: job.topicKey,
            aiJobId: job.id,
            assetType,
            contentJson,
            citationsJson: citations as unknown as Prisma.InputJsonValue,
            license,
            isDuplicate,
            status: GeneratedAssetStatus.REVIEW_REQUIRED,
            createdById: job.createdById,
          },
        });
        const updatedJob = await tx.aIJob.update({
          where: { id: job.id },
          data: {
            state: AIJobState.REVIEW_REQUIRED,
            outputJson: contentJson,
            provider: usage.provider,
            model: usage.model,
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            costUsd: new Prisma.Decimal(usage.costUsd),
            errorMessage: null,
          },
        });
        return { job: updatedJob, asset };
      });
    } catch (err) {
      const attemptNum = job.attempts + 1;
      const exhausted = attemptNum >= job.maxAttempts;
      const updatedJob = await this.prisma.aIJob.update({
        where: { id: job.id },
        data: {
          state: exhausted ? AIJobState.FAILED : AIJobState.RETRYING,
          errorMessage: err instanceof Error ? err.message : String(err),
        },
      });
      return { job: updatedJob, asset: null };
    }
  }

  // ---- Human Review, Edit-Resets-Review, and Publish ----

  async reviewAsset(
    actor: AuthContext,
    assetId: string,
    decision: ReviewDecisionType,
    note: string | undefined,
    meta: RequestMeta,
  ) {
    const asset = await this.prisma.generatedAsset.findUnique({ where: { id: assetId } });
    if (!asset) throw new NotFoundError('Generated asset not found');
    await this.assertCanReviewOrPublish(actor, asset);

    if (asset.createdById === actor.userId) {
      throw new ForbiddenError('The requester/creator cannot approve their own AI-generated asset');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.reviewDecision.create({
        data: {
          generatedAssetId: assetId,
          reviewerUserId: actor.userId,
          decision,
          note: note ?? null,
        },
      });
      const updated = await tx.generatedAsset.update({
        where: { id: assetId },
        data: {
          status:
            decision === 'APPROVED' ? GeneratedAssetStatus.APPROVED : GeneratedAssetStatus.REJECTED,
          approvedAt: decision === 'APPROVED' ? new Date() : null,
        },
      });
      await tx.aIJob.update({
        where: { id: asset.aiJobId },
        data: { state: decision === 'APPROVED' ? AIJobState.COMPLETED : AIJobState.FAILED },
      });
      await writeAuditEvent(tx, {
        schoolId: asset.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: decision === 'APPROVED' ? 'AI_ASSET_APPROVED' : 'AI_ASSET_REJECTED',
        entityType: 'GeneratedAsset',
        entityId: assetId,
        reason: note ?? null,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  /**
   * Rule 6: Editing an APPROVED (or any) asset resets status to REVIEW_REQUIRED.
   */
  async editAsset(
    actor: AuthContext,
    assetId: string,
    input: { contentJson: Record<string, unknown>; license?: string },
    meta: RequestMeta,
  ) {
    const asset = await this.prisma.generatedAsset.findUnique({ where: { id: assetId } });
    if (!asset) throw new NotFoundError('Generated asset not found');
    if (asset.schoolId !== null && asset.schoolId !== actor.schoolId && !isSuperAdmin(actor)) {
      throw new ForbiddenError('Cannot edit another school asset');
    }
    if (asset.status === GeneratedAssetStatus.PUBLISHED) {
      throw new ConflictError('Published assets cannot be edited directly');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.generatedAsset.update({
        where: { id: assetId },
        data: {
          contentJson: input.contentJson as Prisma.InputJsonValue,
          ...(input.license !== undefined ? { license: input.license } : {}),
          status: GeneratedAssetStatus.REVIEW_REQUIRED,
          approvedAt: null,
        },
      });
      await tx.aIJob.update({
        where: { id: asset.aiJobId },
        data: { state: AIJobState.REVIEW_REQUIRED },
      });
      await writeAuditEvent(tx, {
        schoolId: asset.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'AI_ASSET_EDITED_REVIEW_RESET',
        entityType: 'GeneratedAsset',
        entityId: assetId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async publishAsset(actor: AuthContext, assetId: string, meta: RequestMeta) {
    const asset = await this.prisma.generatedAsset.findUnique({ where: { id: assetId } });
    if (!asset) throw new NotFoundError('Generated asset not found');
    await this.assertCanReviewOrPublish(actor, asset);

    if (asset.status !== GeneratedAssetStatus.APPROVED) {
      throw new ConflictError('AI-generated asset cannot be published without human approval');
    }

    // Rule 5: Recheck that all citations are still PUBLISHED
    const citations = asset.citationsJson as unknown as Citation[];
    const stillPublished = await this.verifyCitationsStillPublished(citations);
    if (!stillPublished) {
      throw new ConflictError('One or more cited sources are no longer PUBLISHED');
    }

    // Rule 7: Videos require captions, transcript, and license before publishing
    if (asset.assetType === GeneratedAssetType.CONCEPT_VIDEO) {
      const content = asset.contentJson as { captions?: string; transcript?: string };
      if (!content.captions?.trim() || !content.transcript?.trim() || !asset.license?.trim()) {
        throw new BadRequestError(
          'CONCEPT_VIDEO assets require captions, transcript, and license before publishing',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.generatedAsset.update({
        where: { id: assetId },
        data: { status: GeneratedAssetStatus.PUBLISHED, publishedAt: new Date() },
      });
      await tx.aIJob.update({
        where: { id: asset.aiJobId },
        data: { state: AIJobState.PUBLISHED },
      });
      await writeAuditEvent(tx, {
        schoolId: asset.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'AI_ASSET_PUBLISHED',
        entityType: 'GeneratedAsset',
        entityId: assetId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }
}
