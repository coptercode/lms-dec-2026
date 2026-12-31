import { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { type AuthContext, createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError, UnauthorizedError } from '../../shared/errors/app-error.js';
import type { LiveClassProvider } from '../../shared/live/live-provider.js';
import {
  createLiveClassSchema,
  liveChatPostSchema,
  lockLiveClassSchema,
  moderateChatSchema,
  muteParticipantSchema,
  removeParticipantSchema,
} from './live.schema.js';
import { LiveClassService, type RequestMeta } from './live.service.js';

function getAuth(req: Request): AuthContext {
  if (!req.auth) throw new UnauthorizedError('Authentication required');
  return req.auth;
}

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : undefined,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

function getParam(req: Request, name: string): string {
  const val = req.params[name];
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new BadRequestError(`Missing path parameter: ${name}`);
  }
  return val;
}

export function createLiveRouter(
  prisma: PrismaClient,
  env: Env,
  provider: LiveClassProvider,
) {
  const service = new LiveClassService(prisma, provider);
  const requireAuth = createRequireAuth(prisma, env);
  const router = Router();
  router.use(requireAuth);

  router.post('/classes', async (req, res, next) => {
    try {
      const parsed = createLiveClassSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.createLiveClass(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/classes/:id/join', async (req, res, next) => {
    try {
      res.status(200).json(await service.joinLiveClass(getAuth(req), getParam(req, 'id'), getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/classes/:id/recording/start', async (req, res, next) => {
    try {
      res.status(201).json(await service.startRecording(getAuth(req), getParam(req, 'id'), getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/classes/:id/recordings', async (req, res, next) => {
    try {
      res.status(200).json({ recordings: await service.getRecordings(getAuth(req), getParam(req, 'id')) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/classes/:id/chat', async (req, res, next) => {
    try {
      const parsed = liveChatPostSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.postChatMessage(getAuth(req), getParam(req, 'id'), parsed.data.body));
    } catch (err) {
      next(err);
    }
  });

  router.get('/classes/:id/chat', async (req, res, next) => {
    try {
      res.status(200).json({ messages: await service.listChatMessages(getAuth(req), getParam(req, 'id')) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/classes/:id/chat/:messageId/moderate', async (req, res, next) => {
    try {
      const parsed = moderateChatSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.moderateChatMessage(
          getAuth(req),
          getParam(req, 'id'),
          getParam(req, 'messageId'),
          parsed.data.action,
          parsed.data.note,
          getMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/classes/:id/mute', async (req, res, next) => {
    try {
      const parsed = muteParticipantSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.setParticipantMuted(
          getAuth(req),
          getParam(req, 'id'),
          parsed.data.userId,
          parsed.data.muted,
          getMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/classes/:id/remove', async (req, res, next) => {
    try {
      const parsed = removeParticipantSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.removeParticipant(
          getAuth(req),
          getParam(req, 'id'),
          parsed.data.userId,
          getMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/classes/:id/lock', async (req, res, next) => {
    try {
      const parsed = lockLiveClassSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.setLocked(getAuth(req), getParam(req, 'id'), parsed.data.locked, getMeta(req)),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/classes/:id/end', async (req, res, next) => {
    try {
      res.status(200).json(await service.endLiveClass(getAuth(req), getParam(req, 'id'), getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
