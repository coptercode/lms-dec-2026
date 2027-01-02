import express, { Router, type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createRequireAuth, createRequireRecentReauth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import type { MalwareScanner } from '../../shared/scanning/malware-scanner.js';
import type { StorageAdapter } from '../../shared/storage/storage.js';
import type { RequestMeta } from '../identity/identity.service.js';
import {
  AnalyticsQuerySchema,
  CreateExportBodySchema,
  CreateInterventionBodySchema,
  CreatePortfolioBodySchema,
  CreatePracticalBodySchema,
  GradePracticalBodySchema,
  IdParamSchema,
  PerformanceAnalyticsQuerySchema,
  PortfolioFeedbackBodySchema,
  StudentIdParamSchema,
  TokenParamSchema,
  UpdateInterventionBodySchema,
  UploadUrlRequestBodySchema,
} from './analytics.schema.js';
import { AnalyticsService } from './analytics.service.js';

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

export function createAnalyticsRouters(
  prisma: PrismaClient,
  env: Env,
  storage: StorageAdapter,
  scanner: MalwareScanner,
) {
  const service = new AnalyticsService(prisma, env, storage, scanner);
  const requireAuth = createRequireAuth(prisma, env);
  const requireRecentReauth = createRequireRecentReauth(env);

  const dashboardsRouter = Router();
  dashboardsRouter.use(requireAuth);
  dashboardsRouter.get('/parent/:studentUserId', async (req, res, next) => {
    try {
      const params = StudentIdParamSchema.parse(req.params);
      res.status(200).json(await service.getParentDashboard(getAuth(req), params.studentUserId));
    } catch (err) {
      next(err);
    }
  });
  dashboardsRouter.get('/teacher', async (req, res, next) => {
    try {
      res.status(200).json(await service.getTeacherDashboard(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });

  const analyticsRouter = Router();
  analyticsRouter.use(requireAuth);
  analyticsRouter.get('/summary', async (req, res, next) => {
    try {
      const query = AnalyticsQuerySchema.parse(req.query);
      res.status(200).json(
        await service.getAnalyticsSummary(getAuth(req), query.syllabusVersionId, query.subjectId),
      );
    } catch (err) {
      next(err);
    }
  });
  analyticsRouter.get('/performance', async (req, res, next) => {
    try {
      const query = PerformanceAnalyticsQuerySchema.parse(req.query);
      res.status(200).json(await service.getPerformanceAnalytics(getAuth(req), query));
    } catch (err) {
      next(err);
    }
  });

  const exportsRouter = Router();
  exportsRouter.get('/downloads/:token', async (req, res, next) => {
    try {
      const params = TokenParamSchema.parse(req.params);
      const result = await service.streamExportDownload(params.token);
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(result.data);
    } catch (err) {
      next(err);
    }
  });
  exportsRouter.use(requireAuth);
  exportsRouter.post('/', requireRecentReauth, async (req, res, next) => {
    try {
      const body = CreateExportBodySchema.parse(req.body);
      res.status(201).json({ exportRequest: await service.createExport(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  exportsRouter.get('/:id/download-url', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      res.status(200).json(await service.getExportDownloadUrl(getAuth(req), params.id, getRequestMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  const interventionsRouter = Router();
  interventionsRouter.use(requireAuth);
  interventionsRouter.post('/', async (req, res, next) => {
    try {
      const body = CreateInterventionBodySchema.parse(req.body);
      res.status(201).json({ intervention: await service.createIntervention(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  interventionsRouter.get('/:id', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      res.status(200).json({ intervention: await service.getInterventionById(getAuth(req), params.id) });
    } catch (err) {
      next(err);
    }
  });
  interventionsRouter.patch('/:id', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = UpdateInterventionBodySchema.parse(req.body);
      res.status(200).json({ intervention: await service.updateIntervention(getAuth(req), params.id, body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  const practicalsRouter = Router();
  practicalsRouter.use(requireAuth);
  practicalsRouter.post('/', async (req, res, next) => {
    try {
      const body = CreatePracticalBodySchema.parse(req.body);
      res.status(201).json({ practical: await service.createPractical(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  practicalsRouter.post('/:id/grade', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = GradePracticalBodySchema.parse(req.body);
      res.status(200).json({ practical: await service.gradePractical(getAuth(req), params.id, body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  const portfoliosRouter = Router();
  portfoliosRouter.put(
    '/uploads/:token',
    express.raw({ type: '*/*', limit: env.MAX_UPLOAD_BYTES }),
    async (req, res, next) => {
      try {
        const params = TokenParamSchema.parse(req.params);
        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        res.status(200).json(await service.handlePortfolioUpload(params.token, body));
      } catch (err) {
        next(err);
      }
    },
  );
  portfoliosRouter.use(requireAuth);
  portfoliosRouter.post('/', async (req, res, next) => {
    try {
      const body = CreatePortfolioBodySchema.parse(req.body);
      res.status(201).json({ portfolioItem: await service.createPortfolioItem(getAuth(req), body) });
    } catch (err) {
      next(err);
    }
  });
  portfoliosRouter.get('/students/:studentUserId', async (req, res, next) => {
    try {
      const params = StudentIdParamSchema.parse(req.params);
      res.status(200).json(await service.listStudentPortfolio(getAuth(req), params.studentUserId));
    } catch (err) {
      next(err);
    }
  });
  portfoliosRouter.post('/:id/feedback', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = PortfolioFeedbackBodySchema.parse(req.body);
      res.status(200).json({ portfolioItem: await service.addPortfolioFeedback(getAuth(req), params.id, body.feedback) });
    } catch (err) {
      next(err);
    }
  });
  portfoliosRouter.post('/:id/upload-url', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = UploadUrlRequestBodySchema.parse(req.body);
      res.status(200).json(await service.requestPortfolioUploadUrl(getAuth(req), params.id, body));
    } catch (err) {
      next(err);
    }
  });

  return {
    dashboardsRouter,
    analyticsRouter,
    exportsRouter,
    interventionsRouter,
    practicalsRouter,
    portfoliosRouter,
  };
}
