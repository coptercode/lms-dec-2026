import { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  type AuthContext,
  createRequireAuth,
  createRequireRecentReauth,
} from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError, UnauthorizedError } from '../../shared/errors/app-error.js';
import type { StorageAdapter } from '../../shared/storage/storage.js';
import {
  approveSupportAccessSchema,
  assignSupportAgentSchema,
  auditSearchQuerySchema,
  createDataRequestSchema,
  createSupportTicketSchema,
  featureFlagSchema,
  onboardSchoolSchema,
  previewUserImportSchema,
  reviewDataRequestSchema,
  suspendSchoolSchema,
} from './platform.schema.js';
import { PlatformService, type RequestMeta } from './platform.service.js';

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : undefined,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

function getAuth(req: Request): AuthContext {
  if (!req.auth) throw new UnauthorizedError('Authentication required');
  return req.auth;
}

function getParam(req: Request, name: string): string {
  const val = req.params[name];
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new BadRequestError(`Missing path parameter: ${name}`);
  }
  return val;
}

export function createPlatformRouters(
  prisma: PrismaClient,
  env: Env,
  storage: StorageAdapter,
) {
  const service = new PlatformService(prisma, env, storage);
  const requireAuth = createRequireAuth(prisma, env);
  const requireReauth = createRequireRecentReauth(env);

  const platformRouter = Router();
  platformRouter.use(requireAuth);

  platformRouter.post('/schools', async (req, res, next) => {
    try {
      const parsed = onboardSchoolSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      const result = await service.onboardSchool(getAuth(req), parsed.data, getMeta(req));
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.get('/schools', async (req, res, next) => {
    try {
      const schools = await service.listSchools(getAuth(req));
      res.status(200).json({ schools });
    } catch (err) {
      next(err);
    }
  });

  platformRouter.get('/schools/:schoolId', async (req, res, next) => {
    try {
      const school = await service.getSchool(getAuth(req), getParam(req, 'schoolId'));
      res.status(200).json(school);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.post('/schools/:schoolId/suspend', requireReauth, async (req, res, next) => {
    try {
      const parsed = suspendSchoolSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      const result = await service.suspendSchool(
        getAuth(req),
        getParam(req, 'schoolId'),
        parsed.data.reason,
        getMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.post('/schools/:schoolId/activate', requireReauth, async (req, res, next) => {
    try {
      const result = await service.activateSchool(
        getAuth(req),
        getParam(req, 'schoolId'),
        getMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.put('/schools/:schoolId/flags/:key', async (req, res, next) => {
    try {
      const parsed = featureFlagSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      const flag = await service.setFeatureFlag(
        getAuth(req),
        getParam(req, 'schoolId'),
        getParam(req, 'key'),
        parsed.data.enabled,
        getMeta(req),
      );
      res.status(200).json(flag);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.get('/audit-events', async (req, res, next) => {
    try {
      const parsed = auditSearchQuerySchema.safeParse(req.query);
      if (!parsed.success) throw new BadRequestError('Invalid query parameters', z.treeifyError(parsed.error));
      const result = await service.searchAuditEvents(getAuth(req), parsed.data);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.get('/health', async (req, res, next) => {
    try {
      const result = await service.getPlatformHealth(getAuth(req));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.get('/imports/users/template', (_req, res) => {
    res.status(200).json(service.getUserImportTemplate());
  });

  platformRouter.post('/imports/users/preview', async (req, res, next) => {
    try {
      const parsed = previewUserImportSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      const result = await service.previewUserImport(getAuth(req), parsed.data, getMeta(req));
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.post('/imports/users/:importId/approve', async (req, res, next) => {
    try {
      const result = await service.approveUserImport(
        getAuth(req),
        getParam(req, 'importId'),
        getMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  platformRouter.post('/imports/users/:importId/rollback', async (req, res, next) => {
    try {
      const result = await service.rollbackUserImport(
        getAuth(req),
        getParam(req, 'importId'),
        getMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Data requests (DSR: export, correction, deletion)
  const dataRequestsRouter = Router();
  dataRequestsRouter.use(requireAuth);

  dataRequestsRouter.post('/', async (req, res, next) => {
    try {
      const parsed = createDataRequestSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      if (parsed.data.type === 'DELETION' || parsed.data.type === 'EXPORT') {
        await new Promise<void>((resolve, reject) => {
          requireReauth(req, res, (err?: unknown) => {
            if (err) reject(err instanceof Error ? err : new Error('Reauth required'));
            else resolve();
          });
        });
      }
      const created = await service.createDataRequest(getAuth(req), parsed.data, getMeta(req));
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  dataRequestsRouter.get('/', async (req, res, next) => {
    try {
      const items = await service.listDataRequests(getAuth(req));
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  dataRequestsRouter.get('/:id', async (req, res, next) => {
    try {
      const item = await service.getDataRequest(getAuth(req), getParam(req, 'id'));
      res.status(200).json(item);
    } catch (err) {
      next(err);
    }
  });

  dataRequestsRouter.post('/:id/review', requireReauth, async (req, res, next) => {
    try {
      const parsed = reviewDataRequestSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      const result = await service.reviewDataRequest(
        getAuth(req),
        getParam(req, 'id'),
        parsed.data.decision,
        parsed.data.reviewNote,
        getMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Support tickets (linked records only, SUPER_ADMIN assigns, school approves)
  const supportRouter = Router();
  supportRouter.use(requireAuth);

  supportRouter.post('/tickets', async (req, res, next) => {
    try {
      const parsed = createSupportTicketSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      const ticket = await service.createSupportTicket(getAuth(req), parsed.data, getMeta(req));
      res.status(201).json(ticket);
    } catch (err) {
      next(err);
    }
  });

  supportRouter.get('/tickets', async (req, res, next) => {
    try {
      const tickets = await service.listSupportTickets(getAuth(req));
      res.status(200).json({ tickets });
    } catch (err) {
      next(err);
    }
  });

  supportRouter.post('/tickets/:id/assign', async (req, res, next) => {
    try {
      const parsed = assignSupportAgentSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      const ticket = await service.assignSupportAgent(
        getAuth(req),
        getParam(req, 'id'),
        parsed.data.supportUserId,
        getMeta(req),
      );
      res.status(200).json(ticket);
    } catch (err) {
      next(err);
    }
  });

  supportRouter.post('/tickets/:id/approve-access', async (req, res, next) => {
    try {
      const parsed = approveSupportAccessSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      const ticket = await service.approveSupportAccess(
        getAuth(req),
        getParam(req, 'id'),
        parsed.data.durationMinutes,
        getMeta(req),
      );
      res.status(200).json(ticket);
    } catch (err) {
      next(err);
    }
  });

  supportRouter.post('/tickets/:id/revoke-access', async (req, res, next) => {
    try {
      const ticket = await service.revokeSupportAccess(
        getAuth(req),
        getParam(req, 'id'),
        getMeta(req),
      );
      res.status(200).json(ticket);
    } catch (err) {
      next(err);
    }
  });

  supportRouter.get('/tickets/:id/linked-records', async (req, res, next) => {
    try {
      const result = await service.getTicketLinkedRecords(
        getAuth(req),
        getParam(req, 'id'),
        getMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return { platformRouter, dataRequestsRouter, supportRouter };
}
