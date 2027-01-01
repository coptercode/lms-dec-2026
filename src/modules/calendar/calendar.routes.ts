import { Router, type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createRequireAuth, getAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError } from '../../shared/errors/app-error.js';
import {
  createLiveClassBodySchema,
  updateLiveClassStatusBodySchema,
} from './calendar.schema.js';
import { CalendarService } from './calendar.service.js';

export function createCalendarRouter(prisma: PrismaClient, env: Env): Router {
  const router = Router();
  const requireAuth = createRequireAuth(prisma, env);
  const service = new CalendarService(prisma);
  router.use(requireAuth);

  router.get('/events', async (req: Request, res) => {
    res.status(200).json(await service.listEvents(getAuth(req)));
  });

  router.get('/live-classes', async (req: Request, res) => {
    res.status(200).json(await service.listLiveClasses(getAuth(req)));
  });

  router.post('/live-classes', async (req: Request, res) => {
    const parsed = createLiveClassBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid live class payload', { issues: parsed.error.issues });
    }
    res.status(201).json(await service.createLiveClass(getAuth(req), parsed.data));
  });

  router.patch('/live-classes/:id', async (req: Request, res) => {
    const rawId = req.params['id'];
    const id = typeof rawId === 'string' ? rawId : '';
    if (!id) throw new BadRequestError('id is required');
    const parsed = updateLiveClassStatusBodySchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid status');
    res.status(200).json(await service.updateLiveClassStatus(getAuth(req), id, parsed.data.status));
  });

  return router;
}
