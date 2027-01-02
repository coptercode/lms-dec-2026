import { Router, type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { AIProvider, VideoProvider } from '../../shared/ai/ai-providers.js';
import { createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import type { RequestMeta } from '../identity/identity.service.js';
import {
  CreateAIJobBodySchema,
  EditAssetBodySchema,
  IdParamSchema,
  MessageIdParamSchema,
  ReviewAssetBodySchema,
  TutorAskBodySchema,
  TutorEscalateBodySchema,
  TutorReportBodySchema,
} from './ai.schema.js';
import { AIService } from './ai.service.js';
import { createTutorAssistantRouter } from './tutor-assistant.routes.js';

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

export function createAIRouter(
  prisma: PrismaClient,
  env: Env,
  aiProvider: AIProvider,
  videoProvider: VideoProvider,
): Router {
  const router = Router();
  const service = new AIService(prisma, env, aiProvider, videoProvider);
  const requireAuth = createRequireAuth(prisma, env);

  router.use(requireAuth);
  router.use('/assistant', createTutorAssistantRouter(prisma));

  router.post('/tutor/ask', async (req, res, next) => {
    try {
      const body = TutorAskBodySchema.parse(req.body);
      res.status(200).json({ message: await service.askTutor(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/tutor/messages/:messageId', async (req, res, next) => {
    try {
      const params = MessageIdParamSchema.parse(req.params);
      res.status(200).json({ message: await service.getTutorMessage(getAuth(req), params.messageId) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/tutor/messages/:messageId/report', async (req, res, next) => {
    try {
      const params = MessageIdParamSchema.parse(req.params);
      const body = TutorReportBodySchema.parse(req.body);
      res.status(200).json({ message: await service.reportTutorMessage(getAuth(req), params.messageId, body.reason, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/tutor/messages/:messageId/escalate', async (req, res, next) => {
    try {
      const params = MessageIdParamSchema.parse(req.params);
      const body = TutorEscalateBodySchema.parse(req.body);
      res.status(200).json({ message: await service.escalateTutorMessage(getAuth(req), params.messageId, body.note, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/tutor/escalations', async (req, res, next) => {
    try {
      res.status(200).json(await service.listEscalations(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/jobs', async (req, res, next) => {
    try {
      const body = CreateAIJobBodySchema.parse(req.body);
      res.status(201).json({ job: await service.createJob(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/jobs/:id/run', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      res.status(200).json(await service.processJob(getAuth(req), params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/assets/:id/review', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = ReviewAssetBodySchema.parse(req.body);
      res.status(200).json({ asset: await service.reviewAsset(getAuth(req), params.id, body.decision, body.note, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/assets/:id', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = EditAssetBodySchema.parse(req.body);
      res.status(200).json({ asset: await service.editAsset(getAuth(req), params.id, body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/assets/:id/publish', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      res.status(200).json({ asset: await service.publishAsset(getAuth(req), params.id, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
