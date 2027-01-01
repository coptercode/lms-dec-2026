import { z } from 'zod';
import { LiveClassStatus } from '../../generated/prisma/client.js';
import { openApiRegistry } from '../../shared/openapi/registry.js';

export const createLiveClassBodySchema = z.object({
  title: z.string().min(2).max(200),
  agenda: z.string().max(1000).optional(),
  sectionId: z.string().uuid(),
  subjectId: z.string().uuid(),
  scheduledStartAt: z.string(),
  scheduledEndAt: z.string(),
  meetingUrl: z
    .string()
    .url('Enter a valid meeting URL (https://...)')
    .refine(
      (v) => v.startsWith('https://') || v.startsWith('http://'),
      'Meeting URL must use http(s)',
    ),
});

export const updateLiveClassStatusBodySchema = z.object({
  status: z.nativeEnum(LiveClassStatus),
});

export type CreateLiveClassInput = z.infer<typeof createLiveClassBodySchema>;
export type UpdateLiveClassStatusInput = z.infer<typeof updateLiveClassStatusBodySchema>;

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/calendar/events',
  tags: ['Calendar'],
  summary: 'Unified synchronized academic calendar events (live classes, deadlines, exams)',
  responses: { 200: { description: 'Calendar events list' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/calendar/live-classes',
  tags: ['Calendar'],
  summary: 'List scheduled live classes along with sections and subjects for scheduling',
  responses: { 200: { description: 'Live classes and scheduling options' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/calendar/live-classes',
  tags: ['Calendar'],
  summary: 'Schedule a live class with external meeting URL (Teacher/Admin)',
  responses: { 201: { description: 'Live class created' } },
});

openApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/calendar/live-classes/{id}',
  tags: ['Calendar'],
  summary: 'Update scheduled live class status (Host Teacher/Admin)',
  responses: { 200: { description: 'Live class updated' } },
});
