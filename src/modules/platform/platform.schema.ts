import { z } from 'zod';
import { openApiRegistry } from '../../shared/openapi/registry.js';

export const onboardSchoolSchema = z.object({
  code: z.string().min(2).max(32),
  name: z.string().min(2).max(160),
  campusCode: z.string().min(1).max(32).default('MAIN'),
  campusName: z.string().min(2).max(120).default('Main Campus'),
  academicYearLabel: z.string().min(4).max(32),
  academicYearStartsAt: z.iso.datetime(),
  academicYearEndsAt: z.iso.datetime(),
  adminEmail: z.email(),
  adminFullName: z.string().min(2).max(120),
});

export const suspendSchoolSchema = z.object({
  reason: z.string().min(5).max(500),
});

export const featureFlagSchema = z.object({
  enabled: z.boolean(),
});

export const auditSearchQuerySchema = z.object({
  schoolId: z.uuid().optional(),
  actorId: z.uuid().optional(),
  action: z.string().min(1).max(100).optional(),
  entityType: z.string().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const ALLOWED_IMPORT_ROLES = [
  'STUDENT',
  'PARENT',
  'TEACHER',
  'COORDINATOR',
  'SCHOOL_ADMIN',
] as const;

export const userImportRowSchema = z.object({
  email: z.email(),
  fullName: z.string().min(2).max(120),
  role: z.string().min(2).max(40),
  campusId: z.uuid().optional(),
  phone: z.string().min(6).max(32).optional(),
});

export const previewUserImportSchema = z.object({
  schoolId: z.uuid().optional(),
  rows: z.array(userImportRowSchema).min(1).max(500),
  retentionDays: z.number().int().min(1).max(90).default(30),
});

export const createDataRequestSchema = z.object({
  targetUserId: z.uuid().optional(),
  type: z.enum(['EXPORT', 'CORRECTION', 'DELETION']),
  reason: z.string().min(5).max(500),
  correctionPayload: z
    .object({
      fullName: z.string().min(2).max(120).optional(),
      phone: z.string().min(6).max(32).optional(),
    })
    .optional(),
});

export const reviewDataRequestSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reviewNote: z.string().min(3).max(500).optional(),
});

export const linkedRecordRefSchema = z.object({
  type: z.enum([
    'USER',
    'ASSESSMENT',
    'ATTEMPT',
    'SUBMISSION',
    'RESOURCE',
    'ENROLMENT',
    'DATA_REQUEST',
  ]),
  id: z.uuid(),
});

export const createSupportTicketSchema = z.object({
  subject: z.string().min(3).max(160),
  description: z.string().min(5).max(2000),
  linkedRecords: z.array(linkedRecordRefSchema).min(1).max(20),
});

export const assignSupportAgentSchema = z.object({
  supportUserId: z.uuid(),
});

export const approveSupportAccessSchema = z.object({
  durationMinutes: z.number().int().min(5).max(1440).default(60),
});

// Minimal OpenAPI registration for Phase 8A endpoints
openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/platform/schools',
  summary: 'Onboard a new school with campus, academic year, and first SCHOOL_ADMIN invite',
  tags: ['Platform'],
  request: { body: { content: { 'application/json': { schema: onboardSchoolSchema } } } },
  responses: { 201: { description: 'School onboarded' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/platform/imports/users/preview',
  summary: 'Validate and preview bulk user import (blocks platform/reviewer roles)',
  tags: ['Platform'],
  request: { body: { content: { 'application/json': { schema: previewUserImportSchema } } } },
  responses: { 201: { description: 'Import previewed' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/data-requests',
  summary: 'Create data export, correction, or deletion request',
  tags: ['Privacy'],
  request: { body: { content: { 'application/json': { schema: createDataRequestSchema } } } },
  responses: { 201: { description: 'Data request created' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/support/tickets',
  summary: 'Open a support ticket with explicitly linked records',
  tags: ['Support'],
  request: { body: { content: { 'application/json': { schema: createSupportTicketSchema } } } },
  responses: { 201: { description: 'Support ticket created' } },
});
