import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

extendZodWithOpenApi(z);

export const openApiRegistry = new OpenAPIRegistry();

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      details: z.unknown().nullable(),
      requestId: z.string(),
    }),
  })
  .openapi('ErrorResponse');

openApiRegistry.register('ErrorResponse', ErrorResponseSchema);

export function generateOpenApiDocument() {
  const generator = new OpenApiGeneratorV3(openApiRegistry.definitions);
  return generator.generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Multi-Board School LMS Backend API',
      version: '0.1.0',
      description:
        'REST API for Tamil Nadu State Board, CBSE, ICSE and ISC (Classes 9-12). Phase 1: Foundation.',
    },
    servers: [{ url: '/', description: 'Current server' }],
  });
}
