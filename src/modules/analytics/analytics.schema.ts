import { z } from 'zod';
import {
  ExportFormat,
  ExportReportType,
  InterventionStatus,
  PortfolioItemType,
  PortfolioVisibility,
} from '../../generated/prisma/client.js';
import { ErrorResponseSchema, openApiRegistry } from '../../shared/openapi/registry.js';

const decimalStringSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v), {
    error: 'Marks must be a non-negative decimal with up to 4 decimal places',
  });

export const CreateExportBodySchema = z
  .object({
    reportType: z.enum(ExportReportType),
    format: z.enum(ExportFormat),
    subjectId: z.uuid().optional(),
    studentUserId: z.uuid().optional(),
    expiresInMinutes: z.number().int().min(1).max(1440).default(30),
  })
  .openapi('CreateExportRequest');

export const CreateInterventionBodySchema = z
  .object({
    studentUserId: z.uuid(),
    sectionId: z.uuid().nullable().optional(),
    subjectId: z.uuid().nullable().optional(),
    topicKey: z.uuid().nullable().optional(),
    ownerUserId: z.uuid(),
    reason: z.string().min(3).max(500),
    evidence: z.string().min(3).max(2000),
    internalNotes: z.string().max(2000).optional(),
    dueAt: z.iso.datetime(),
  })
  .openapi('CreateInterventionRequest');

export const UpdateInterventionBodySchema = z
  .object({
    status: z.enum(InterventionStatus).optional(),
    outcome: z.string().max(2000).optional(),
    internalNotes: z.string().max(2000).optional(),
    dueAt: z.iso.datetime().optional(),
  })
  .openapi('UpdateInterventionRequest');

export const CreatePracticalBodySchema = z
  .object({
    sectionId: z.uuid(),
    subjectId: z.uuid(),
    studentUserId: z.uuid(),
    title: z.string().min(2).max(200),
    experimentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Use YYYY-MM-DD' }),
    objective: z.string().min(2).max(2000),
    apparatus: z.string().min(2).max(2000),
    procedure: z.string().min(2).max(5000),
    observations: z.string().min(2).max(5000),
    result: z.string().min(2).max(2000),
    maxMarks: decimalStringSchema,
  })
  .openapi('CreatePracticalRequest');

export const GradePracticalBodySchema = z
  .object({
    earnedMarks: decimalStringSchema,
    vivaMarks: decimalStringSchema.optional(),
    vivaNotes: z.string().max(2000).optional(),
    verify: z.boolean().default(false),
  })
  .openapi('GradePracticalRequest');

export const CreatePortfolioBodySchema = z
  .object({
    studentUserId: z.uuid().optional(),
    subjectId: z.uuid().nullable().optional(),
    topicKey: z.uuid().nullable().optional(),
    title: z.string().min(2).max(200),
    description: z.string().max(2000).optional(),
    itemType: z.enum(PortfolioItemType),
    milestones: z
      .array(
        z.object({
          title: z.string().min(1).max(200),
          completed: z.boolean().default(false),
        }),
      )
      .optional(),
    visibility: z.enum(PortfolioVisibility).default(PortfolioVisibility.PRIVATE),
  })
  .openapi('CreatePortfolioRequest');

export const PortfolioFeedbackBodySchema = z
  .object({
    feedback: z.string().min(2).max(2000),
  })
  .openapi('PortfolioFeedbackRequest');

export const UploadUrlRequestBodySchema = z.object({
  mimeType: z.string().min(3).max(120),
  sizeBytes: z.number().int().positive(),
});

export const AnalyticsQuerySchema = z.object({
  syllabusVersionId: z.uuid(),
  subjectId: z.uuid().optional(),
});

export const PerformanceAnalyticsQuerySchema = z.object({
  schoolId: z.uuid().optional(),
  syllabusVersionId: z.uuid().optional(),
  subjectId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
  studentUserId: z.uuid().optional(),
});

export const IdParamSchema = z.object({ id: z.uuid() });
export const StudentIdParamSchema = z.object({ studentUserId: z.uuid() });
export const TokenParamSchema = z.object({ token: z.string().min(10) });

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
  method: 'get',
  path: '/api/v1/dashboards/parent/{studentUserId}',
  tags: ['Dashboards & Analytics'],
  summary: 'Factual parent dashboard (requires approved consented link; no predictions)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Parent dashboard' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/dashboards/teacher',
  tags: ['Dashboards & Analytics'],
  summary: 'Factual teacher dashboard scoped to allocated sections and subjects',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Teacher dashboard' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/analytics/summary',
  tags: ['Dashboards & Analytics'],
  summary: 'Analytics summary following school attempt policy (video completion is not mastery)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Analytics summary' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/analytics/performance',
  tags: ['Dashboards & Analytics'],
  summary: 'Comprehensive teacher/coordinator performance analytics (marks, attendance, learning progress, weak topics, draft revision suggestions, gated prediction)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Performance analytics dashboard payload' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/exports',
  tags: ['Exports'],
  summary: 'Generate permission-scoped CSV, XLSX or PDF export (requires step-up reauth)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateExportBodySchema) } },
  responses: { 201: { description: 'Export created' }, ...errorResponses },
});
