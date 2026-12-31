import { z } from 'zod';
import { openApiRegistry } from '../../shared/openapi/registry.js';

export const createChannelSchema = z.object({
  channelType: z.enum(['CLASS_ANNOUNCEMENT', 'SUBJECT_QA', 'TEACHER_PARENT']),
  sectionId: z.uuid(),
  subjectId: z.uuid(),
  title: z.string().min(3).max(160),
});

export const postMessageSchema = z.object({
  body: z.string().min(1).max(2000),
});

export const moderateMessageSchema = z.object({
  action: z.enum(['APPROVE', 'HIDE', 'REMOVE']),
  reason: z.string().max(500).optional(),
});

export const reportMessageSchema = z.object({
  reason: z.string().min(3).max(500),
});

export const channelMuteSchema = z.object({
  userId: z.uuid(),
  muted: z.boolean(),
  reason: z.string().max(500).optional(),
});

export const channelLockSchema = z.object({
  locked: z.boolean(),
});

export const createMeetingRequestSchema = z.object({
  teacherUserId: z.uuid(),
  studentUserId: z.uuid(),
  proposedStartAt: z.iso.datetime(),
  topic: z.string().min(3).max(300),
});

export const meetingDecisionSchema = z.object({
  decision: z.enum(['CONFIRM', 'DECLINE', 'CANCEL']),
  teacherNote: z.string().max(500).optional(),
});

export const createNoticeSchema = z.object({
  title: z.string().min(3).max(160),
  body: z.string().min(5).max(4000),
  targetSectionId: z.uuid().optional(),
});

export const createConcernSchema = z.object({
  studentUserId: z.uuid(),
  category: z.string().min(2).max(80),
  subject: z.string().min(3).max(160),
  description: z.string().min(5).max(2000),
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/communication/channels',
  summary: 'Create an approved moderated messaging channel',
  tags: ['Communication'],
  request: { body: { content: { 'application/json': { schema: createChannelSchema } } } },
  responses: { 201: { description: 'Channel created' } },
});
