import { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { type AuthContext, createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError, UnauthorizedError } from '../../shared/errors/app-error.js';
import {
  channelLockSchema,
  channelMuteSchema,
  createChannelSchema,
  createConcernSchema,
  createMeetingRequestSchema,
  createNoticeSchema,
  meetingDecisionSchema,
  moderateMessageSchema,
  postMessageSchema,
  reportMessageSchema,
} from './communication.schema.js';
import { CommunicationService, type RequestMeta } from './communication.service.js';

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

export function createCommunicationRouter(prisma: PrismaClient, env: Env) {
  const service = new CommunicationService(prisma);
  const requireAuth = createRequireAuth(prisma, env);
  const router = Router();
  router.use(requireAuth);

  router.post('/channels', async (req, res, next) => {
    try {
      const parsed = createChannelSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.createChannel(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/channels', async (req, res, next) => {
    try {
      res.status(200).json({ channels: await service.listChannels(getAuth(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/channels/:id/messages', async (req, res, next) => {
    try {
      const parsed = postMessageSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.postMessage(getAuth(req), getParam(req, 'id'), parsed.data.body));
    } catch (err) {
      next(err);
    }
  });

  router.get('/channels/:id/messages', async (req, res, next) => {
    try {
      res.status(200).json({ messages: await service.listMessages(getAuth(req), getParam(req, 'id')) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/channels/:id/mute', async (req, res, next) => {
    try {
      const parsed = channelMuteSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.setChannelMute(
          getAuth(req),
          getParam(req, 'id'),
          parsed.data.userId,
          parsed.data.muted,
          parsed.data.reason,
          getMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/channels/:id/lock', async (req, res, next) => {
    try {
      const parsed = channelLockSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.setChannelLock(getAuth(req), getParam(req, 'id'), parsed.data.locked, getMeta(req)),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/messages/:messageId/moderate', async (req, res, next) => {
    try {
      const parsed = moderateMessageSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.moderateMessage(
          getAuth(req),
          getParam(req, 'messageId'),
          parsed.data.action,
          parsed.data.reason,
          getMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/messages/:messageId/report', async (req, res, next) => {
    try {
      const parsed = reportMessageSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.reportMessage(
          getAuth(req),
          getParam(req, 'messageId'),
          parsed.data.reason,
          getMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/meetings', async (req, res, next) => {
    try {
      const parsed = createMeetingRequestSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.createMeetingRequest(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/meetings/:id/decision', async (req, res, next) => {
    try {
      const parsed = meetingDecisionSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.decideMeetingRequest(
          getAuth(req),
          getParam(req, 'id'),
          parsed.data.decision,
          parsed.data.teacherNote,
          getMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/notices', async (req, res, next) => {
    try {
      const parsed = createNoticeSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.createNotice(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/notices/:id/acknowledge', async (req, res, next) => {
    try {
      res.status(200).json(await service.acknowledgeNotice(getAuth(req), getParam(req, 'id')));
    } catch (err) {
      next(err);
    }
  });

  router.post('/concerns', async (req, res, next) => {
    try {
      const parsed = createConcernSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.createConcern(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/concerns', async (req, res, next) => {
    try {
      res.status(200).json({ concerns: await service.listConcerns(getAuth(req)) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
