import { z } from 'zod';
import { AIJobType, ReviewDecisionType } from '../../generated/prisma/client.js';
import { ErrorResponseSchema, openApiRegistry } from '../../shared/openapi/registry.js';

export const TutorAskBodySchema = z
  .object({
    topicKey: z.uuid(),
    question: z.string().min(2).max(2000),
  })
  .openapi('TutorAskRequest');

export const TutorReportBodySchema = z
  .object({
    reason: z.string().min(3).max(1000),
  })
  .openapi('TutorReportRequest');

export const TutorEscalateBodySchema = z
  .object({
    note: z.string().min(3).max(1000),
  })
  .openapi('TutorEscalateRequest');

export const CreateAIJobBodySchema = z
  .object({
    boardId: z.uuid(),
    topicKey: z.uuid(),
    scope: z.enum(['GLOBAL', 'SCHOOL']).default('SCHOOL'),
    jobType: z.enum(AIJobType),
    idempotencyKey: z.string().min(4).max(120),
    learningOutcomeCode: z.string().min(1).max(60).optional(),
    maxAttempts: z.number().int().min(1).max(5).default(3),
  })
  .openapi('CreateAIJobRequest');

export const ReviewAssetBodySchema = z
  .object({
    decision: z.enum(ReviewDecisionType),
    note: z.string().max(1000).optional(),
  })
  .openapi('ReviewAssetRequest');

export const EditAssetBodySchema = z
  .object({
    contentJson: z.record(z.string(), z.unknown()),
    license: z.string().min(2).max(120).optional(),
  })
  .openapi('EditAssetRequest');

export const IdParamSchema = z.object({ id: z.uuid() });
export const MessageIdParamSchema = z.object({ messageId: z.uuid() });

const jsonContent = (schema: z.ZodType) => ({ 'application/json': { schema } });
const errorResponses = {
  400: { description: 'Bad request', content: jsonContent(ErrorResponseSchema) },
  401: { description: 'Unauthorized', content: jsonContent(ErrorResponseSchema) },
  403: { description: 'Forbidden', content: jsonContent(ErrorResponseSchema) },
  404: { description: 'Not found', content: jsonContent(ErrorResponseSchema) },
  409: { description: 'Conflict', content: jsonContent(ErrorResponseSchema) },
  422: { description: 'Validation error', content: jsonContent(ErrorResponseSchema) },
  429: { description: 'Daily AI limit exceeded', content: jsonContent(ErrorResponseSchema) },
};

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/ai/tutor/ask',
  tags: ['AI & Video'],
  summary: 'Ask AI tutor (blocked on locked chapters & open tests, PII stripped, grounded citations)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(TutorAskBodySchema) } },
  responses: { 200: { description: 'Tutor reply' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/ai/jobs',
  tags: ['AI & Video'],
  summary: 'Create idempotent AI/video generation job',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateAIJobBodySchema) } },
  responses: { 201: { description: 'Job queued' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/ai/assets/{id}/review',
  tags: ['AI & Video'],
  summary: 'Human review decision for generated asset (creator cannot approve)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(ReviewAssetBodySchema) } },
  responses: { 200: { description: 'Review recorded' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/ai/assets/{id}/publish',
  tags: ['AI & Video'],
  summary: 'Publish approved asset (rechecks citations, requires video captions/transcript/license)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Asset published' }, ...errorResponses },
});
