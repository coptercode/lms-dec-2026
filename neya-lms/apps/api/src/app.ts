import express, { type Express } from 'express';
import { GoogleGenAI } from '@google/genai';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { AppEnv } from './config/env.js';
import type { DatabaseService } from './db/pool.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import {
  createCorsMiddleware,
  createRateLimitMiddleware,
  createSecurityHeadersMiddleware,
} from './middleware/security.js';
import { validateRequest } from './middleware/validate.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/v1/health.js';

const tutorBodySchema = z
  .object({
    message: z.string().trim().min(1).max(1200),
    topicContext: z
      .object({
        subject: z.string().trim().max(100).optional(),
        chapterTitle: z.string().trim().max(140).optional(),
        chapterSummary: z.string().trim().max(400).optional(),
        keyConcepts: z.array(z.string().trim().max(80)).max(6).optional(),
        gradeLevel: z.string().trim().max(40).optional(),
      })
      .strict()
      .optional(),
    history: z
      .array(
        z
          .object({
            role: z.enum(['student', 'tutor']),
            text: z.string().trim().max(600),
          })
          .strict()
      )
      .max(8)
      .optional(),
  })
  .strict();

export interface CreateAppOptions {
  env: AppEnv;
  logger: Logger;
  db: DatabaseService;
  extraRoutes?: (app: Express) => void;
}

export function createApp({ env, logger, db, extraRoutes }: CreateAppOptions): Express {
  const app = express();
  app.disable('x-powered-by');

  let aiClient: GoogleGenAI | null = null;
  function getAiClient(): GoogleGenAI | null {
    if (!env.ENABLE_AI_TUTOR || !env.GEMINI_API_KEY) {
      return null;
    }
    if (!aiClient) {
      aiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    }
    return aiClient;
  }

  app.use(requestIdMiddleware);
  app.use(createSecurityHeadersMiddleware());
  app.use(createCorsMiddleware(env.WEB_ORIGIN));
  app.use(express.json({ limit: '1mb' }));

  // Health endpoints mounted before general rate limiter so probes are never throttled
  app.use('/api/v1/health', createHealthRouter(db));

  // Legacy prototype health endpoint preserved for current frontend compatibility
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'lms-api',
      aiTutorEnabled: env.ENABLE_AI_TUTOR,
    });
  });

  app.use(
    createRateLimitMiddleware({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX,
    })
  );

  // Legacy prototype AI Tutor endpoint — strictly disabled unless ENABLE_AI_TUTOR=true
  app.post('/api/tutor', validateRequest({ body: tutorBodySchema }), async (req, res) => {
    if (!env.ENABLE_AI_TUTOR) {
      res.status(503).json({
        error:
          'External AI Tutor calls are disabled during local baseline testing. You can still inspect the drawer interface, context selector, and suggested questions.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'The AI Personal Tutor is not configured yet.',
      });
      return;
    }

    const body = req.body as z.infer<typeof tutorBodySchema>;
    const subject = body.topicContext?.subject || 'General Studies';
    const chapterTitle = body.topicContext?.chapterTitle || 'Study Overview';
    const chapterSummary = body.topicContext?.chapterSummary || '';
    const gradeLevel = body.topicContext?.gradeLevel || 'Grade 9';
    const keyConcepts = body.topicContext?.keyConcepts || [];
    const recentHistory = (body.history || []).filter((item) => item.text.length > 0);

    const systemInstruction = [
      'You are Pip, the friendly, encouraging AI Personal Tutor.',
      `You are helping a ${gradeLevel} school student study "${subject}" — "${chapterTitle}".`,
      chapterSummary ? `Chapter context: ${chapterSummary}` : '',
      keyConcepts.length > 0 ? `Key concepts: ${keyConcepts.join(', ')}.` : '',
      'Respond concisely matching the requested JSON schema.',
    ]
      .filter(Boolean)
      .join('\n');

    const transcriptText =
      recentHistory.length > 0
        ? [
            'Recent conversation:',
            ...recentHistory.map((h) => `${h.role === 'student' ? 'Student' : 'Tutor'}: ${h.text}`),
            `Student: ${body.message}`,
          ].join('\n')
        : body.message;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: transcriptText,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              citations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    section: { type: 'string' },
                    pageRange: { type: 'string' },
                  },
                  required: ['title', 'section', 'pageRange'],
                },
              },
              followUpQuestions: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['reply', 'citations', 'followUpQuestions'],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw) as {
        reply?: string;
        citations?: Array<{ title: string; section: string; pageRange: string }>;
        followUpQuestions?: string[];
      };

      res.json({
        reply:
          typeof parsed.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim()
            : 'I could not form a complete answer for that question.',
        citations: Array.isArray(parsed.citations) ? parsed.citations.slice(0, 3) : [],
        followUpQuestions: Array.isArray(parsed.followUpQuestions)
          ? parsed.followUpQuestions.slice(0, 3)
          : [],
      });
    } catch (error: unknown) {
      const errObj = error as { status?: number };
      const statusCode =
        errObj?.status && errObj.status >= 400 && errObj.status < 600 ? errObj.status : 500;
      logger.error({ requestId: req.requestId, statusCode }, 'AI Tutor upstream call failed');
      res.status(statusCode).json({
        error: 'The AI Tutor ran into a temporary issue. Please try again later.',
      });
    }
  });

  if (extraRoutes) {
    extraRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
