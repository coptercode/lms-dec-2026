import { Router } from 'express';
import { ServiceUnavailableError } from '../../shared/errors/app-error.js';
import {
  HealthLiveResponseSchema,
  HealthReadyResponseSchema,
} from './health.schema.js';

export type ReadinessCheck = () => Promise<void>;

export function createHealthRouter(checkReady: ReadinessCheck): Router {
  const router = Router();

  router.get('/live', (_req, res) => {
    const payload = HealthLiveResponseSchema.parse({
      status: 'ok',
      uptimeSeconds: process.uptime(),
      timestamp: new Date().toISOString(),
    });
    res.status(200).json(payload);
  });

  router.get('/ready', async (_req, res, next) => {
    try {
      await checkReady();
      const payload = HealthReadyResponseSchema.parse({
        status: 'ok',
        database: 'up',
        timestamp: new Date().toISOString(),
      });
      res.status(200).json(payload);
    } catch {
      next(new ServiceUnavailableError('Database is not ready'));
    }
  });

  return router;
}
