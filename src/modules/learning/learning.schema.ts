import { z } from 'zod';
import { ContentStatus, ResourceType, ScanStatus } from '../../generated/prisma/client.js';
import { ErrorResponseSchema, openApiRegistry } from '../../shared/openapi/registry.js';

export const ContentStatusSchema = z.enum(ContentStatus);
export const ResourceTypeSchema = z.enum(ResourceType);
export const ScanStatusSchema = z.enum(ScanStatus);

const httpsUrlSchema = z.url('Must be a valid URL').refine(
  (value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  },
  { error: 'LINK resources accept https:// URLs only' },
);

export const CreateLessonBodySchema = z
  .object({
    boardId: z.uuid(),
    topicKey: z.uuid(),
    scope: z.enum(['GLOBAL', 'SCHOOL']).default('SCHOOL'),
    title: z.string().min(2).max(200),
    summary: z.string().max(1000).optional(),
    body: z.string().min(1).max(50000),
  })
  .openapi('CreateLessonRequest');

export const UpdateLessonBodySchema = z
  .object({
    title: z.string().min(2).max(200).optional(),
    summary: z.string().max(1000).optional(),
    body: z.string().min(1).max(50000).optional(),
  })
  .openapi('UpdateLessonRequest');

export const CreateResourceBodySchema = z
  .object({
    boardId: z.uuid(),
    topicKey: z.uuid(),
    lessonId: z.uuid().nullable().optional(),
    scope: z.enum(['GLOBAL', 'SCHOOL']).default('SCHOOL'),
    title: z.string().min(2).max(200),
    resourceType: ResourceTypeSchema,
    externalUrl: httpsUrlSchema.optional(),
    copyrightOwner: z.string().min(2).max(200),
    license: z.string().min(2).max(120),
    licenseRef: z.string().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.resourceType === ResourceType.LINK && !data.externalUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['externalUrl'],
        message: 'externalUrl (https://) is required for LINK resources',
      });
    }
    if (data.resourceType !== ResourceType.LINK && data.externalUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['externalUrl'],
        message: 'externalUrl is only valid for LINK resources',
      });
    }
  })
  .openapi('CreateResourceRequest');

export const UpdateResourceBodySchema = z
  .object({
    title: z.string().min(2).max(200).optional(),
    externalUrl: httpsUrlSchema.optional(),
    copyrightOwner: z.string().min(2).max(200).optional(),
    license: z.string().min(2).max(120).optional(),
    licenseRef: z.string().max(500).optional(),
  })
  .openapi('UpdateResourceRequest');

export const RequestUploadUrlBodySchema = z
  .object({
    mimeType: z.string().min(3).max(120),
    sizeBytes: z.number().int().positive(),
  })
  .openapi('RequestUploadUrlRequest');

export const SaveProgressBodySchema = z
  .object({
    videoPositionSeconds: z.number().int().min(0).default(0),
    videoDurationSeconds: z.number().int().positive().optional(),
    videoCompleted: z.boolean().default(false),
    notesViewed: z.boolean().default(false),
  })
  .openapi('SaveProgressRequest');

export const CreateBookmarkBodySchema = z
  .object({
    topicKey: z.uuid(),
    lessonId: z.uuid().nullable().optional(),
    resourceId: z.uuid().nullable().optional(),
    label: z.string().max(120).optional(),
  })
  .openapi('CreateBookmarkRequest');

export const CreateNoteBodySchema = z
  .object({
    topicKey: z.uuid(),
    lessonId: z.uuid().nullable().optional(),
    content: z.string().min(1).max(10000),
  })
  .openapi('CreateNoteRequest');

export const UpdateNoteBodySchema = z
  .object({
    content: z.string().min(1).max(10000),
  })
  .openapi('UpdateNoteRequest');

export const LessonIdParamSchema = z.object({ lessonId: z.uuid() });
export const ResourceIdParamSchema = z.object({ resourceId: z.uuid() });
export const TopicKeyParamSchema = z.object({ topicKey: z.uuid() });
export const BookmarkIdParamSchema = z.object({ bookmarkId: z.uuid() });
export const NoteIdParamSchema = z.object({ noteId: z.uuid() });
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
  method: 'post',
  path: '/api/v1/learning/lessons',
  tags: ['Learning'],
  summary: 'Create a DRAFT lesson linked to a stable topicKey',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateLessonBodySchema) } },
  responses: { 201: { description: 'Lesson created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/learning/lessons/{lessonId}/approve',
  tags: ['Learning'],
  summary: 'Approve lesson (author cannot approve)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Lesson approved' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/learning/lessons/{lessonId}/publish',
  tags: ['Learning'],
  summary: 'Publish lesson and archive prior published version in lineage',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Lesson published' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/learning/lessons/{lessonId}/revise',
  tags: ['Learning'],
  summary: 'Create a new DRAFT revision from a published lesson',
  security: [{ bearerAuth: [] }],
  responses: { 201: { description: 'Revision draft created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/learning/resources',
  tags: ['Learning'],
  summary: 'Create a DRAFT resource (copyrightOwner and license required; LINK accepts https only)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateResourceBodySchema) } },
  responses: { 201: { description: 'Resource created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/learning/resources/{resourceId}/upload-url',
  tags: ['Learning'],
  summary: 'Issue one-time short-lived upload URL (never overwrites CLEAN file)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(RequestUploadUrlBodySchema) } },
  responses: { 200: { description: 'Signed upload URL' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/learning/resources/{resourceId}/download-url',
  tags: ['Learning'],
  summary: 'Issue short-lived download URL (CLEAN files only)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Signed download URL' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/learning/topics/{topicKey}/package',
  tags: ['Learning'],
  summary: 'Get published topic learning package with own progress, bookmarks and private notes',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Topic package' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'put',
  path: '/api/v1/learning/progress/{topicKey}',
  tags: ['Learning'],
  summary: 'Save topic progress/resume position (video completion never unlocks chapters)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(SaveProgressBodySchema) } },
  responses: { 200: { description: 'Progress saved' }, ...errorResponses },
});
