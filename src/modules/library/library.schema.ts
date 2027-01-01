import { openApiRegistry } from '../../shared/openapi/registry.js';

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/library/admin/overview',
  tags: ['Digital Library'],
  summary: 'School Admin digital study library overview metrics',
  responses: { 200: { description: 'Overview metrics' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/library/parent/{studentUserId}/summary',
  tags: ['Digital Library'],
  summary: 'Parent/Guardian reading summary for a linked child',
  responses: { 200: { description: 'Child reading summary' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/library/materials',
  tags: ['Digital Library'],
  summary: 'List authorized study materials',
  responses: { 200: { description: 'Materials list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/library/materials',
  tags: ['Digital Library'],
  summary: 'Create a study material entry (Faculty/Admin)',
  responses: { 201: { description: 'Material created' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/library/materials/{id}',
  tags: ['Digital Library'],
  summary: 'Get study material details',
  responses: { 200: { description: 'Material detail' } },
});

openApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/library/materials/{id}',
  tags: ['Digital Library'],
  summary: 'Update a study material (Faculty/Admin)',
  responses: { 200: { description: 'Material updated' } },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/library/materials/{id}',
  tags: ['Digital Library'],
  summary: 'Delete a study material (Faculty/Admin)',
  responses: { 200: { description: 'Material deleted' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/library/materials/{id}/upload',
  tags: ['Digital Library'],
  summary: 'Upload study material file (binary body)',
  responses: { 200: { description: 'Upload complete' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/library/materials/{id}/file',
  tags: ['Digital Library'],
  summary: 'Download or stream study material file',
  responses: { 200: { description: 'File content' } },
});

openApiRegistry.registerPath({
  method: 'put',
  path: '/api/v1/library/materials/{id}/progress',
  tags: ['Digital Library'],
  summary: 'Update reading progress for a study material',
  responses: { 200: { description: 'Progress saved' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/library/materials/{id}/bookmarks',
  tags: ['Digital Library'],
  summary: 'Bookmark a study material',
  responses: { 201: { description: 'Bookmark created' } },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/library/bookmarks/{bookmarkId}',
  tags: ['Digital Library'],
  summary: 'Delete a personal bookmark',
  responses: { 200: { description: 'Bookmark deleted' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/library/notes',
  tags: ['Digital Library'],
  summary: 'List personal study notes',
  responses: { 200: { description: 'Notes list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/library/notes',
  tags: ['Digital Library'],
  summary: 'Create a personal study note',
  responses: { 201: { description: 'Note created' } },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/library/notes/{noteId}',
  tags: ['Digital Library'],
  summary: 'Delete a personal study note',
  responses: { 200: { description: 'Note deleted' } },
});
