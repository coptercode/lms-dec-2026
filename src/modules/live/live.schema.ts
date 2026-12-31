import { z } from 'zod';
import { openApiRegistry } from '../../shared/openapi/registry.js';

export const createLiveClassSchema = z.object({
  sectionId: z.uuid(),
  subjectId: z.uuid(),
  title: z.string().min(3).max(160),
  agenda: z.string().max(1000).optional(),
  scheduledStartAt: z.iso.datetime(),
  scheduledEndAt: z.iso.datetime(),
});

export const liveChatPostSchema = z.object({
  body: z.string().min(1).max(1000),
});

export const moderateChatSchema = z.object({
  action: z.enum(['APPROVE', 'HIDE', 'REMOVE']),
  note: z.string().max(500).optional(),
});

export const muteParticipantSchema = z.object({
  userId: z.uuid(),
  muted: z.boolean(),
});

export const removeParticipantSchema = z.object({
  userId: z.uuid(),
});

export const lockLiveClassSchema = z.object({
  locked: z.boolean(),
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/live/classes',
  summary: 'Schedule a live class for an allocated section and subject',
  tags: ['Live Classes'],
  request: { body: { content: { 'application/json': { schema: createLiveClassSchema } } } },
  responses: { 201: { description: 'Live class scheduled' } },
});
