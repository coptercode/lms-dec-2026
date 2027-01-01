import crypto from 'node:crypto';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { PrismaClient } from './generated/prisma/client.js';
import type { Env } from './shared/config/env.js';
import { errorHandler, notFoundHandler } from './shared/errors/error-handler.js';
import { createLogger } from './shared/logging/logger.js';
import type { AuthMessageSender } from './shared/notifications/auth-message-sender.js';
import type { MalwareScanner } from './shared/scanning/malware-scanner.js';
import type { StorageAdapter } from './shared/storage/storage.js';
import { generateOpenApiDocument } from './shared/openapi/registry.js';
import { createHealthRouter, type ReadinessCheck } from './modules/health/health.routes.js';
import { createCurriculumRouter } from './modules/curriculum/curriculum.routes.js';
import { createAssessmentRouter } from './modules/assessment/assessment.routes.js';
import { createIdentityRouters } from './modules/identity/identity.routes.js';
import { createLearningRouter } from './modules/learning/learning.routes.js';
import { createWorkflowRouters } from './modules/workflows/workflows.routes.js';
import { createAnalyticsRouters } from './modules/analytics/analytics.routes.js';
import { createAIRouter } from './modules/ai/ai.routes.js';
import { createPlatformRouters } from './modules/platform/platform.routes.js';
import { createLiveRouter } from './modules/live/live.routes.js';
import { createCommunicationRouter } from './modules/communication/communication.routes.js';
import { createBillingRouter } from './modules/billing/billing.routes.js';
import { createMfaRouters } from './modules/mfa/mfa.routes.js';
import { createSubjectsRouter } from './modules/subjects/subjects.routes.js';
import { createInvitationsRouter } from './modules/invitations/invitations.routes.js';
import { createFacultyRouter } from './modules/faculty/faculty.routes.js';
import { createVideoLearningRouter } from './modules/video-learning/video-learning.routes.js';
import { createCourseCompletionRouter } from './modules/course-completion/course-completion.routes.js';
import { createLibraryRouter } from './modules/library/library.routes.js';
import { createExaminationsRouter } from './modules/examinations/examinations.routes.js';
import { createCalendarRouter } from './modules/calendar/calendar.routes.js';
import type { AIProvider, VideoProvider } from './shared/ai/ai-providers.js';
import type { LiveClassProvider } from './shared/live/live-provider.js';
import type { PaymentProvider } from './shared/billing/payment-provider.js';
// Side-effect imports ensure routes are registered in the OpenAPI registry.
import './modules/health/health.schema.js';
import './modules/identity/identity.schema.js';
import './modules/curriculum/curriculum.schema.js';
import './modules/learning/learning.schema.js';
import './modules/assessment/assessment.schema.js';
import './modules/workflows/workflows.schema.js';
import './modules/analytics/analytics.schema.js';
import './modules/ai/ai.schema.js';
import './modules/platform/platform.schema.js';
import './modules/live/live.schema.js';
import './modules/communication/communication.schema.js';
import './modules/billing/billing.schema.js';
import './modules/invitations/invitations.schema.js';
import './modules/faculty/faculty.schema.js';
import './modules/video-learning/video-learning.schema.js';
import './modules/course-completion/course-completion.schema.js';
import './modules/library/library.schema.js';
import './modules/examinations/examinations.schema.js';
import './modules/calendar/calendar.schema.js';

export interface AppDependencies {
  env: Env;
  checkReady: ReadinessCheck;
  prisma?: PrismaClient;
  messageSender?: AuthMessageSender;
  storage?: StorageAdapter;
  scanner?: MalwareScanner;
  aiProvider?: AIProvider;
  videoProvider?: VideoProvider;
  liveProvider?: LiveClassProvider;
  paymentProvider?: PaymentProvider;
}

export function createApp({
  env,
  checkReady,
  prisma,
  messageSender,
  storage,
  scanner,
  aiProvider,
  videoProvider,
  liveProvider,
  paymentProvider,
}: AppDependencies): Express {
  const app = express();
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV);

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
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
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Auth-Mode', 'X-Request-Id'],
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

  // Mount billing webhooks before express.json() so raw HMAC bytes are preserved
  const v1Router = Router();
  if (prisma && paymentProvider) {
    app.use('/api/v1/billing/webhooks', express.raw({ type: 'application/json', limit: '256kb' }));
  }
  app.use(express.json({ limit: '1mb' }));

  app.use('/health', createHealthRouter(checkReady));

  if (env.ENABLE_API_DOCS) {
    const openApiDocument = generateOpenApiDocument();
    app.get('/api/docs.json', (_req, res) => {
      res.status(200).json(openApiDocument);
    });
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  }

  v1Router.get('/', (_req, res) => {
    res.status(200).json({
      name: 'Multi-Board School LMS API',
      version: 'v1',
      status: 'identity',
    });
  });

  if (prisma && messageSender) {
    const { authRouter, usersRouter, guardianLinksRouter } = createIdentityRouters(
      prisma,
      env,
      messageSender,
    );
    v1Router.use('/auth', authRouter);
    const { mfaRouter, adminMfaResetRouter } = createMfaRouters(prisma, env);
    v1Router.use('/auth/mfa', mfaRouter);
    v1Router.use('/platform/users', adminMfaResetRouter);
    v1Router.use('/users', usersRouter);
    v1Router.use('/guardian-links', guardianLinksRouter);
    v1Router.use('/curriculum', createCurriculumRouter(prisma, env));
    v1Router.use('/subjects', createSubjectsRouter(prisma, env));
    v1Router.use('/invitations', createInvitationsRouter(prisma, env, messageSender));
    v1Router.use('/faculty', createFacultyRouter(prisma, env, messageSender));
    v1Router.use('/assessment', createAssessmentRouter(prisma, env));
    if (storage && scanner) {
      v1Router.use('/learning', createLearningRouter(prisma, env, storage, scanner));
      v1Router.use('/video-learning', createVideoLearningRouter(prisma, env, storage));
      v1Router.use('/course-completion', createCourseCompletionRouter(prisma, env));
      v1Router.use('/library', createLibraryRouter(prisma, env, storage));
      v1Router.use('/examinations', createExaminationsRouter(prisma, env));
      v1Router.use('/calendar', createCalendarRouter(prisma, env));
      const { assignmentsRouter, timetableRouter, attendanceRouter, notificationsRouter } =
        createWorkflowRouters(prisma, env, storage, scanner);
      v1Router.use('/assignments', assignmentsRouter);
      v1Router.use('/timetable', timetableRouter);
      v1Router.use('/attendance', attendanceRouter);
      v1Router.use('/notifications', notificationsRouter);
      const {
        dashboardsRouter,
        analyticsRouter,
        exportsRouter,
        interventionsRouter,
        practicalsRouter,
        portfoliosRouter,
      } = createAnalyticsRouters(prisma, env, storage, scanner);
      v1Router.use('/dashboards', dashboardsRouter);
      v1Router.use('/analytics', analyticsRouter);
      v1Router.use('/exports', exportsRouter);
      v1Router.use('/interventions', interventionsRouter);
      v1Router.use('/practicals', practicalsRouter);
      v1Router.use('/portfolios', portfoliosRouter);
      const { platformRouter, dataRequestsRouter, supportRouter } = createPlatformRouters(
        prisma,
        env,
        storage,
      );
      v1Router.use('/platform', platformRouter);
      v1Router.use('/data-requests', dataRequestsRouter);
      v1Router.use('/support', supportRouter);
      v1Router.use('/communication', createCommunicationRouter(prisma, env));
      if (liveProvider) {
        v1Router.use('/live', createLiveRouter(prisma, env, liveProvider));
      }
      if (paymentProvider) {
        v1Router.use('/billing', createBillingRouter(prisma, env, paymentProvider));
      }
    }
    if (aiProvider && videoProvider) {
      v1Router.use('/ai', createAIRouter(prisma, env, aiProvider, videoProvider));
    }
  }

  app.use('/api/v1', v1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
