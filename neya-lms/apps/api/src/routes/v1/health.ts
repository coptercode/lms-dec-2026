import { Router } from 'express';
import type { DatabaseService } from '../../db/pool.js';

export function createHealthRouter(db: DatabaseService): Router {
  const router = Router();

  router.get('/live', (_req, res) => {
    res.status(200).json({
      data: {
        status: 'ok',
        service: 'lms-api',
      },
    });
  });

  router.get('/ready', async (_req, res) => {
    const ready = await db.checkReadiness();
    if (!ready) {
      res.status(503).json({
        data: {
          status: 'unavailable',
          service: 'lms-api',
          database: 'unavailable',
        },
      });
      return;
    }

    res.status(200).json({
      data: {
        status: 'ok',
        service: 'lms-api',
        database: 'ok',
      },
    });
  });

  return router;
}
