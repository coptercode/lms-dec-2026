import crypto from 'node:crypto';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { Env } from './shared/config/env.js';
import { errorHandler, notFoundHandler } from './shared/errors/error-handler.js';
import { createLogger } from './shared/logging/logger.js';
import { generateOpenApiDocument } from './shared/openapi/registry.js';
import {
  createHealthRouter,
  type ReadinessCheck,
} from './modules/health/health.routes.js';
// Side-effect import ensures health routes are registered in the OpenAPI registry.
import './modules/health/health.schema.js';

export interface AppDependencies {
  env: Env;
  checkReady: ReadinessCheck;
}

export function createApp({ env, checkReady }: AppDependencies): Express {
  const app = express();
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV);

  app.disable('x-powered-by');
  app.use(helmet());

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.CORS_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && incoming.trim().length > 0
            ? incoming.trim()
            : crypto.randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
    }),
  );

  app.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      limit: env.RATE_LIMIT_MAX,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: (req) => req.path.startsWith('/health/'),
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  app.use('/health', createHealthRouter(checkReady));

  const openApiDocument = generateOpenApiDocument();
  app.get('/api/docs.json', (_req, res) => {
    res.status(200).json(openApiDocument);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));

  const v1Router = Router();
  v1Router.get('/', (_req, res) => {
    res.status(200).json({
      name: 'Multi-Board School LMS API',
      version: 'v1',
      status: 'foundation',
    });
  });
  app.use('/api/v1', v1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
