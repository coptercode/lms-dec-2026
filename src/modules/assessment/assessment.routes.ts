import { Router, type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createRequireAuth, createRequireRecentReauth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import type { RequestMeta } from '../identity/identity.service.js';
import {
  AddAssessmentItemBodySchema,
  AttemptIdParamSchema,
  AutosaveResponsesBodySchema,
  BulkUnlockConfirmBodySchema,
  BulkUnlockPreviewBodySchema,
  CreateAssessmentBodySchema,
  CreateOverrideBodySchema,
  CreateQuestionBodySchema,
  CreateQuestionVersionBodySchema,
  CreateRubricBodySchema,
  GradeAttemptBodySchema,
  IdParamSchema,
  OverrideDecisionBodySchema,
  OverrideIdParamSchema,
  ProgressionQuerySchema,
  RegradeRequestBodySchema,
  ResolveReviewBodySchema,
  SubmitAttemptBodySchema,
  UnlockIdParamSchema,
  UpsertPolicyBodySchema,
} from './assessment.schema.js';
import { AssessmentService } from './assessment.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : (req.header('x-request-id') ?? null),
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

function getAuth(req: Request) {
  if (!req.auth) throw new UnauthorizedError('Authentication required');
  return req.auth;
}

export function createAssessmentRouter(prisma: PrismaClient, env: Env): Router {
  const router = Router();
  const service = new AssessmentService(prisma);
  const requireAuth = createRequireAuth(prisma, env);
  const requireRecentReauth = createRequireRecentReauth(env);

  router.use(requireAuth);

  // Progression policies
  router.get('/policies', async (req, res, next) => {
    try {
      res.status(200).json(await service.listPolicies(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/policies', async (req, res, next) => {
    try {
      const body = UpsertPolicyBodySchema.parse(req.body);
      const policy = await service.createPolicy(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ policy });
    } catch (err) {
      next(err);
    }
  });

  // Questions & rubrics
  router.post('/rubrics', async (req, res, next) => {
    try {
      const body = CreateRubricBodySchema.parse(req.body);
      const rubric = await service.createRubric(getAuth(req), body);
      res.status(201).json({ rubric });
    } catch (err) {
      next(err);
    }
  });

  router.post('/questions', async (req, res, next) => {
    try {
      const body = CreateQuestionBodySchema.parse(req.body);
      const result = await service.createQuestion(getAuth(req), body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/questions/:id/versions', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = CreateQuestionVersionBodySchema.parse(req.body);
      const version = await service.createQuestionVersion(getAuth(req), params.id, body);
      res.status(201).json({ version });
    } catch (err) {
      next(err);
    }
  });

  // Assessments
  router.post('/assessments', async (req, res, next) => {
    try {
      const body = CreateAssessmentBodySchema.parse(req.body);
      const assessment = await service.createAssessment(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ assessment });
    } catch (err) {
      next(err);
    }
  });

  router.get('/assessments/:id', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      res.status(200).json(await service.getAssessment(getAuth(req), params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/assessments/:id/items', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = AddAssessmentItemBodySchema.parse(req.body);
      const item = await service.addAssessmentItem(getAuth(req), params.id, body);
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.post('/assessments/:id/publish', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const assessment = await service.publishAssessment(
        getAuth(req),
        params.id,
        getRequestMeta(req),
      );
      res.status(200).json({ assessment });
    } catch (err) {
      next(err);
    }
  });

  router.post('/assessments/:id/clone', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const assessment = await service.cloneAssessment(
        getAuth(req),
        params.id,
        getRequestMeta(req),
      );
      res.status(201).json({ assessment });
    } catch (err) {
      next(err);
    }
  });

  router.post('/assessments/:id/release-results', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const assessment = await service.releaseResults(
        getAuth(req),
        params.id,
        getRequestMeta(req),
      );
      res.status(200).json({ assessment });
    } catch (err) {
      next(err);
    }
  });

  // Attempts, autosave, submit
  router.post('/assessments/:id/attempts', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const attempt = await service.startAttempt(getAuth(req), params.id);
      res.status(201).json({ attempt });
    } catch (err) {
      next(err);
    }
  });

  router.put('/attempts/:attemptId/responses', async (req, res, next) => {
    try {
      const params = AttemptIdParamSchema.parse(req.params);
      const body = AutosaveResponsesBodySchema.parse(req.body);
      res.status(200).json(await service.autosaveResponses(getAuth(req), params.attemptId, body.responses));
    } catch (err) {
      next(err);
    }
  });

  router.post('/attempts/:attemptId/submit', async (req, res, next) => {
    try {
      const params = AttemptIdParamSchema.parse(req.params);
      const body = SubmitAttemptBodySchema.parse(req.body);
      res.status(200).json(
        await service.submitAttempt(
          getAuth(req),
          params.attemptId,
          body.idempotencyKey,
          body.responses,
          getRequestMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  // Grading & regrades
  router.post('/attempts/:attemptId/grade', async (req, res, next) => {
    try {
      const params = AttemptIdParamSchema.parse(req.params);
      const body = GradeAttemptBodySchema.parse(req.body);
      res.status(200).json(
        await service.gradeAttempt(getAuth(req), params.attemptId, body, getRequestMeta(req)),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/attempts/:attemptId/regrade', requireRecentReauth, async (req, res, next) => {
    try {
      const params = AttemptIdParamSchema.parse(req.params);
      const body = GradeAttemptBodySchema.parse(req.body);
      res.status(200).json(
        await service.regradeAttempt(getAuth(req), params.attemptId, body, getRequestMeta(req)),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/attempts/:attemptId/regrade-requests', async (req, res, next) => {
    try {
      const params = AttemptIdParamSchema.parse(req.params);
      const body = RegradeRequestBodySchema.parse(req.body);
      const regradeRequest = await service.requestRegrade(
        getAuth(req),
        params.attemptId,
        body.reason,
        getRequestMeta(req),
      );
      res.status(201).json({ regradeRequest });
    } catch (err) {
      next(err);
    }
  });

  router.get('/regrade-requests', async (req, res, next) => {
    try {
      res.status(200).json(await service.listRegradeRequests(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });

  // Progression, overrides, flagged-review resolution & bulk unlock
  router.get('/progression/chapters', async (req, res, next) => {
    try {
      const query = ProgressionQuerySchema.parse(req.query);
      res.status(200).json(
        await service.getChapterProgression(
          getAuth(req),
          query.syllabusVersionId,
          query.studentUserId,
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/progression/overrides', requireRecentReauth, async (req, res, next) => {
    try {
      const body = CreateOverrideBodySchema.parse(req.body);
      const result = await service.createOverride(getAuth(req), body, getRequestMeta(req));
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/progression/overrides/:overrideId/decision', async (req, res, next) => {
    try {
      const params = OverrideIdParamSchema.parse(req.params);
      const body = OverrideDecisionBodySchema.parse(req.body);
      const result = await service.decideOverride(
        getAuth(req),
        params.overrideId,
        body.decision,
        body.note,
        getRequestMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/progression/chapters/:unlockId/resolve-review',
    requireRecentReauth,
    async (req, res, next) => {
      try {
        const params = UnlockIdParamSchema.parse(req.params);
        const body = ResolveReviewBodySchema.parse(req.body);
        const unlock = await service.resolveFlaggedReview(
          getAuth(req),
          params.unlockId,
          body.decision,
          body.reason,
          getRequestMeta(req),
        );
        res.status(200).json({ unlock });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/progression/bulk-unlock/preview', async (req, res, next) => {
    try {
      const body = BulkUnlockPreviewBodySchema.parse(req.body);
      res.status(200).json(await service.previewBulkUnlock(getAuth(req), body));
    } catch (err) {
      next(err);
    }
  });

  router.post('/progression/bulk-unlock/confirm', async (req, res, next) => {
    try {
      const body = BulkUnlockConfirmBodySchema.parse(req.body);
      res.status(200).json(await service.confirmBulkUnlock(getAuth(req), body, getRequestMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  // Paginated list APIs for frontend v1 screens (never leak correct answers to students/parents)
  router.get('/questions', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const isStaff = auth.roles.some(
        (r) =>
          r.code === 'SUPER_ADMIN' ||
          r.code === 'SCHOOL_ADMIN' ||
          r.code === 'COORDINATOR' ||
          r.code === 'TEACHER',
      );
      if (!isStaff) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Staff access required' } });
        return;
      }
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const where = isSA ? {} : { schoolId: auth.schoolId ?? '' };
      const [items, total] = await Promise.all([
        prisma.question.findMany({
          where,
          include: {
            versions: {
              orderBy: { versionNumber: 'desc' },
              take: 1,
            },
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.question.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  router.get('/assessments', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      const isStaff = auth.roles.some(
        (r) => r.code === 'SCHOOL_ADMIN' || r.code === 'COORDINATOR' || r.code === 'TEACHER',
      );
      const where = isSA
        ? {}
        : isStaff
          ? { schoolId: auth.schoolId ?? '' }
          : { schoolId: auth.schoolId ?? '', status: 'PUBLISHED' as const };
      const [items, total] = await Promise.all([
        prisma.assessment.findMany({
          where,
          select: {
            id: true,
            schoolId: true,
            syllabusVersionId: true,
            chapterId: true,
            subjectId: true,
            topicKey: true,
            title: true,
            status: true,
            isRequiredForProgression: true,
            durationMinutes: true,
            maxAttempts: true,
            resultsReleased: true,
            versionNumber: true,
            createdById: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.assessment.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  router.get('/attempts', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      const isAdmin = auth.roles.some((r) => r.code === 'SCHOOL_ADMIN' || r.code === 'COORDINATOR');
      const isTeacher = auth.roles.some((r) => r.code === 'TEACHER');
      if (!isSA && !isAdmin && !isTeacher) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Staff access required' } });
        return;
      }
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const where = isSA ? {} : { schoolId: auth.schoolId ?? '' };
      const [items, total] = await Promise.all([
        prisma.attempt.findMany({
          where,
          select: {
            id: true,
            schoolId: true,
            assessmentId: true,
            studentUserId: true,
            attemptNumber: true,
            status: true,
            submittedAt: true,
            finalizedAt: true,
            scores: { orderBy: { versionNumber: 'desc' }, take: 1 },
          },
          orderBy: { startedAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.attempt.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  // Grouped student assessments & attempt history (1 row per assessment, never flat duplicate rows)
  router.get('/student/summary', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = auth.schoolId ?? '';
      if (!schoolId) {
        res.status(200).json({ items: [], total: 0, limit: 20, offset: 0 });
        return;
      }

      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const includeArchived = req.query.includeArchived === 'true';
      const hideSamples = env.NODE_ENV === 'production';
      const now = new Date();

      const [assessments, attempts] = await Promise.all([
        prisma.assessment.findMany({
          where: {
            schoolId,
            ...(includeArchived ? {} : { status: 'PUBLISHED' }),
            ...(hideSamples ? { NOT: { title: { startsWith: '[SAMPLE]' } } } : {}),
          },
          select: {
            id: true,
            title: true,
            subjectId: true,
            chapterId: true,
            durationMinutes: true,
            maxAttempts: true,
            availableFrom: true,
            availableUntil: true,
            isRequiredForProgression: true,
            resultsReleased: true,
            status: true,
            items: { select: { marks: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.attempt.findMany({
          where: {
            schoolId,
            studentUserId: auth.userId,
            ...(hideSamples ? { assessment: { NOT: { title: { startsWith: '[SAMPLE]' } } } } : {}),
          },
          select: {
            id: true,
            assessmentId: true,
            attemptNumber: true,
            status: true,
            startedAt: true,
            expiresAt: true,
            submittedAt: true,
            finalizedAt: true,
            scores: { orderBy: { versionNumber: 'desc' }, take: 1 },
          },
          orderBy: [{ attemptNumber: 'desc' }],
        }),
      ]);

      const attemptsByAssessment = new Map<string, typeof attempts>();
      for (const att of attempts) {
        const list = attemptsByAssessment.get(att.assessmentId) ?? [];
        list.push(att);
        attemptsByAssessment.set(att.assessmentId, list);
      }

      const deriveAttemptStatus = (
        att: (typeof attempts)[number],
        resultsReleased: boolean,
        assessmentStatus: string,
      ): string => {
        if (assessmentStatus === 'ARCHIVED') return 'CANCELLED';
        const latestScore = att.scores[0];
        if (att.status === 'IN_PROGRESS') {
          return att.expiresAt < now ? 'EXPIRED' : 'IN_PROGRESS';
        }
        if (att.status === 'PENDING_GRADING' || latestScore?.hasUngradedSubjective) return 'PENDING_REVIEW';
        if (att.status === 'INVALID') return 'CANCELLED';
        if (att.status === 'SUBMITTED') return latestScore ? 'PENDING_REVIEW' : 'SUBMITTED';
        return resultsReleased ? 'RESULT_PUBLISHED' : 'FINALIZED';
      };

      const grouped = assessments
        .map((a) => {
          const attList = attemptsByAssessment.get(a.id) ?? [];
          const totalMarks = a.items.reduce((sum, it) => sum + Number(it.marks), 0);
          const mappedAttempts = attList.map((att) => {
            const derivedStatus = deriveAttemptStatus(att, a.resultsReleased, a.status);
            const rawScore = att.scores[0];
            const canShowScore = a.resultsReleased && att.status === 'FINALIZED' && rawScore && !rawScore.hasUngradedSubjective;
            const earned = canShowScore ? Number(rawScore.earnedMarks) : null;
            const max = canShowScore ? Number(rawScore.maxMarks) : null;
            return {
              attemptNumber: att.attemptNumber,
              status: derivedStatus,
              startedAt: att.startedAt,
              submittedAt: att.submittedAt,
              finalizedAt: att.finalizedAt,
              score:
                canShowScore && earned !== null && max !== null
                  ? {
                      earnedMarks: rawScore.earnedMarks.toString(),
                      maxMarks: rawScore.maxMarks.toString(),
                      percentage: max > 0 ? ((earned / max) * 100).toFixed(2) : '0.00',
                    }
                  : null,
              resultPublished: Boolean(canShowScore),
            };
          });

          const latest = mappedAttempts[0] ?? null;
          let overallStatus = 'NOT_STARTED';
          if (a.status === 'ARCHIVED') overallStatus = 'CANCELLED';
          else if (latest) overallStatus = latest.status;
          else if (a.availableUntil && a.availableUntil < now) overallStatus = 'EXPIRED';

          const isUpcoming = Boolean(a.availableFrom && a.availableFrom > now);
          const latestPublished = mappedAttempts.find((m) => m.resultPublished && m.score !== null) ?? null;

          return {
            assessmentId: a.id,
            title: a.title,
            subjectId: a.subjectId,
            chapterId: a.chapterId,
            totalMarks,
            durationMinutes: a.durationMinutes,
            maxAttempts: a.maxAttempts,
            availableFrom: a.availableFrom,
            availableUntil: a.availableUntil,
            isRequiredForProgression: a.isRequiredForProgression,
            resultsReleased: a.resultsReleased,
            isUpcoming,
            attemptsUsed: mappedAttempts.length,
            latestAttemptNumber: latest?.attemptNumber ?? null,
            status: overallStatus,
            latestPublishedScore: latestPublished?.score ?? null,
            attempts: mappedAttempts,
          };
        })
        .filter((row) => (statusFilter ? row.status === statusFilter : true))
        .filter((row) => (search ? row.title.toLowerCase().includes(search) : true));

      const page = grouped.slice(offset, offset + limit);
      res.status(200).json({
        items: page,
        total: grouped.length,
        limit,
        offset,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/attempts/mine', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const where = { studentUserId: auth.userId, schoolId: auth.schoolId ?? '' };
      const [items, total] = await Promise.all([
        prisma.attempt.findMany({
          where,
          select: {
            id: true,
            assessmentId: true,
            attemptNumber: true,
            status: true,
            submittedAt: true,
            finalizedAt: true,
            assessment: { select: { title: true, resultsReleased: true } },
            scores: { orderBy: { versionNumber: 'desc' }, take: 1 },
          },
          orderBy: { startedAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.attempt.count({ where }),
      ]);
      const sanitized = items.map((a) => ({
        ...a,
        scores: a.assessment.resultsReleased ? a.scores : [],
      }));
      res.status(200).json({ items: sanitized, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  router.get('/progression/overrides', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      const isAdmin = auth.roles.some((r) => r.code === 'SCHOOL_ADMIN' || r.code === 'COORDINATOR');
      const isTeacher = auth.roles.some((r) => r.code === 'TEACHER');
      const where = isSA
        ? {}
        : isAdmin
          ? { schoolId: auth.schoolId ?? '' }
          : isTeacher
            ? { schoolId: auth.schoolId ?? '', requestedById: auth.userId }
            : { schoolId: auth.schoolId ?? '', studentUserId: auth.userId };
      const [items, total] = await Promise.all([
        prisma.facultyOverride.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.facultyOverride.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
