import { z } from 'zod';
import { AttemptPolicy, QuestionType } from '../../generated/prisma/client.js';
import { ErrorResponseSchema, openApiRegistry } from '../../shared/openapi/registry.js';

export const QuestionTypeSchema = z.enum(QuestionType);
export const AttemptPolicySchema = z.enum(AttemptPolicy);

const decimalStringSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^-?\d+(\.\d{1,4})?$/.test(v), {
    error: 'Marks must be a valid decimal with up to 4 decimal places',
  });

export const UpsertPolicyBodySchema = z
  .object({
    thresholdPercent: decimalStringSchema.default('70.0000'),
    attemptPolicy: AttemptPolicySchema.default(AttemptPolicy.LATEST),
    firstChapterStartsUnlocked: z.boolean().default(true),
    requireAllRequiredTopics: z.boolean().default(true),
    zeroRequiredTestsBlocksAutoUnlock: z.boolean().default(true),
    keepUnlockOnLowerRetake: z.boolean().default(true),
    requireCoordinatorApprovalForOverride: z.boolean().default(true),
  })
  .openapi('UpsertProgressionPolicyRequest');

export const CreateQuestionBodySchema = z
  .object({
    boardId: z.uuid(),
    subjectId: z.uuid(),
    topicKey: z.uuid(),
    questionType: QuestionTypeSchema,
    prompt: z.string().min(2).max(5000),
    options: z.array(z.string().min(1)).optional(),
    correctAnswer: z.unknown(),
    maxMarks: decimalStringSchema,
    rubricId: z.uuid().nullable().optional(),
  })
  .openapi('CreateQuestionRequest');

export const CreateQuestionVersionBodySchema = z
  .object({
    questionType: QuestionTypeSchema,
    prompt: z.string().min(2).max(5000),
    options: z.array(z.string().min(1)).optional(),
    correctAnswer: z.unknown(),
    maxMarks: decimalStringSchema,
    rubricId: z.uuid().nullable().optional(),
  })
  .openapi('CreateQuestionVersionRequest');

export const CreateRubricBodySchema = z
  .object({
    title: z.string().min(2).max(200),
    criteria: z
      .array(
        z.object({
          id: z.string().min(1),
          label: z.string().min(1),
          maxMarks: decimalStringSchema,
        }),
      )
      .min(1),
  })
  .openapi('CreateRubricRequest');

export const CreateAssessmentBodySchema = z
  .object({
    boardId: z.uuid(),
    syllabusVersionId: z.uuid(),
    chapterId: z.uuid(),
    subjectId: z.uuid(),
    topicKey: z.uuid(),
    title: z.string().min(2).max(200),
    isRequiredForProgression: z.boolean().default(false),
    attemptPolicyOverride: AttemptPolicySchema.nullable().optional(),
    maxAttempts: z.number().int().min(1).max(20).default(3),
    durationMinutes: z.number().int().min(1).max(300).default(30),
    availableFrom: z.iso.datetime().nullable().optional(),
    availableUntil: z.iso.datetime().nullable().optional(),
  })
  .openapi('CreateAssessmentRequest');

export const AddAssessmentItemBodySchema = z
  .object({
    questionVersionId: z.uuid(),
    sequenceOrder: z.number().int().min(1),
    marks: decimalStringSchema,
  })
  .openapi('AddAssessmentItemRequest');

export const AutosaveResponsesBodySchema = z
  .object({
    responses: z
      .array(
        z.object({
          assessmentItemId: z.uuid(),
          answer: z.unknown(),
        }),
      )
      .min(1),
  })
  .openapi('AutosaveResponsesRequest');

export const SubmitAttemptBodySchema = z
  .object({
    idempotencyKey: z.string().min(4).max(120),
    responses: z
      .array(
        z.object({
          assessmentItemId: z.uuid(),
          answer: z.unknown(),
        }),
      )
      .optional(),
  })
  .openapi('SubmitAttemptRequest');

export const GradeAttemptBodySchema = z
  .object({
    items: z
      .array(
        z.object({
          assessmentItemId: z.uuid(),
          awardedMarks: decimalStringSchema,
          rubricScores: z.record(z.string(), z.unknown()).optional(),
        }),
      )
      .min(1),
    reason: z.string().min(3).max(500).optional(),
    markSelectedForProgression: z.boolean().optional(),
  })
  .openapi('GradeAttemptRequest');

export const RegradeRequestBodySchema = z
  .object({
    reason: z.string().min(3).max(1000),
  })
  .openapi('RegradeRequestBody');

export const CreateOverrideBodySchema = z
  .object({
    studentUserId: z.uuid(),
    sourceChapterId: z.uuid(),
    targetChapterId: z.uuid(),
    assessmentId: z.uuid().nullable().optional(),
    attemptId: z.uuid().nullable().optional(),
    reasonCode: z.string().min(2).max(80),
    writtenEvidence: z.string().min(10).max(2000),
  })
  .openapi('CreateOverrideRequest');

export const OverrideDecisionBodySchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    note: z.string().min(3).max(1000).optional(),
  })
  .openapi('OverrideDecisionRequest');

export const ResolveReviewBodySchema = z
  .object({
    decision: z.enum(['KEEP', 'REVOKE']),
    reason: z.string().min(3).max(1000),
  })
  .openapi('ResolveReviewRequest');

export const BulkUnlockPreviewBodySchema = z
  .object({
    syllabusVersionId: z.uuid(),
    targetChapterId: z.uuid(),
    studentUserIds: z.array(z.uuid()).min(1).max(200),
    reason: z.string().min(5).max(1000),
  })
  .openapi('BulkUnlockPreviewRequest');

export const BulkUnlockConfirmBodySchema = BulkUnlockPreviewBodySchema.extend({
  confirmed: z.literal(true),
}).openapi('BulkUnlockConfirmRequest');

export const IdParamSchema = z.object({ id: z.uuid() });
export const AttemptIdParamSchema = z.object({ attemptId: z.uuid() });
export const OverrideIdParamSchema = z.object({ overrideId: z.uuid() });
export const UnlockIdParamSchema = z.object({ unlockId: z.uuid() });
export const ProgressionQuerySchema = z.object({
  syllabusVersionId: z.uuid(),
  studentUserId: z.uuid().optional(),
});

const jsonContent = (schema: z.ZodType) => ({ 'application/json': { schema } });
const errorResponses = {
  400: { description: 'Bad request', content: jsonContent(ErrorResponseSchema) },
  401: { description: 'Unauthorized', content: jsonContent(ErrorResponseSchema) },
  403: { description: 'Forbidden', content: jsonContent(ErrorResponseSchema) },
  404: { description: 'Not found', content: jsonContent(ErrorResponseSchema) },
  409: { description: 'Conflict', content: jsonContent(ErrorResponseSchema) },
  422: { description: 'Validation error', content: jsonContent(ErrorResponseSchema) },
};

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/assessment/policies',
  tags: ['Assessment & Progression'],
  summary: 'Create a new versioned progression policy (strictly > threshold)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(UpsertPolicyBodySchema) } },
  responses: { 201: { description: 'Policy created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/assessment/assessments/{id}/attempts',
  tags: ['Assessment & Progression'],
  summary: 'Start an attempt (checks chapter unlock, attempt limit, captures policy snapshot)',
  security: [{ bearerAuth: [] }],
  responses: { 201: { description: 'Attempt started' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/assessment/attempts/{attemptId}/submit',
  tags: ['Assessment & Progression'],
  summary: 'Idempotent atomic finalize, evaluate and unlock in one transaction',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(SubmitAttemptBodySchema) } },
  responses: { 200: { description: 'Attempt finalized' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/assessment/progression/overrides',
  tags: ['Assessment & Progression'],
  summary: 'Request faculty override (requires step-up reauth, never alters score)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateOverrideBodySchema) } },
  responses: { 201: { description: 'Override recorded' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/assessment/progression/chapters/{unlockId}/resolve-review',
  tags: ['Assessment & Progression'],
  summary: 'Coordinator resolves flagged regrade review (KEEP or REVOKE)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(ResolveReviewBodySchema) } },
  responses: { 200: { description: 'Review resolved' }, ...errorResponses },
});
