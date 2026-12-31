import { z } from 'zod';
import { ErrorResponseSchema, openApiRegistry } from '../../shared/openapi/registry.js';

export const HealthLiveResponseSchema = z
  .object({
    status: z.literal('ok'),
    uptimeSeconds: z.number(),
    timestamp: z.iso.datetime(),
  })
  .openapi('HealthLiveResponse');

export const HealthReadyResponseSchema = z
  .object({
    status: z.literal('ok'),
    database: z.literal('up'),
    timestamp: z.iso.datetime(),
  })
  .openapi('HealthReadyResponse');

openApiRegistry.register('HealthLiveResponse', HealthLiveResponseSchema);
openApiRegistry.register('HealthReadyResponse', HealthReadyResponseSchema);

openApiRegistry.registerPath({
  method: 'get',
  path: '/health/live',
  tags: ['Health'],
  summary: 'Liveness probe',
  description: 'Returns 200 when the HTTP process is alive.',
  responses: {
    200: {
      description: 'Service is alive',
      content: {
        'application/json': {
          schema: HealthLiveResponseSchema,
        },
      },
    },
  },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/health/ready',
  tags: ['Health'],
  summary: 'Readiness probe',
  description: 'Executes SELECT 1 against PostgreSQL and returns 200 when ready or 503 otherwise.',
  responses: {
    200: {
      description: 'Service and database are ready',
      content: {
        'application/json': {
          schema: HealthReadyResponseSchema,
        },
      },
    },
    503: {
      description: 'Database is unavailable',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
  },
});
