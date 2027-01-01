import { openApiRegistry } from '../../shared/openapi/registry.js';

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/examinations/admin/overview',
  tags: ['Examinations'],
  summary: 'School Admin examinations overview metrics',
  responses: { 200: { description: 'Overview metrics' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/examinations/parent/{studentUserId}/summary',
  tags: ['Examinations'],
  summary: 'Parent/Guardian examination summary for a linked child',
  responses: { 200: { description: 'Child exam summary' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/examinations/questions',
  tags: ['Examinations'],
  summary: 'List examination question bank items (Faculty/Admin)',
  responses: { 200: { description: 'Questions list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/examinations/questions',
  tags: ['Examinations'],
  summary: 'Create an examination question (Faculty/Admin)',
  responses: { 201: { description: 'Question created' } },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/examinations/questions/{id}',
  tags: ['Examinations'],
  summary: 'Delete an examination question (Faculty/Admin)',
  responses: { 200: { description: 'Question deleted' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/examinations/exams',
  tags: ['Examinations'],
  summary: 'List authorized examinations',
  responses: { 200: { description: 'Examinations list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/examinations/exams',
  tags: ['Examinations'],
  summary: 'Create an examination (Faculty/Admin)',
  responses: { 201: { description: 'Examination created' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/examinations/exams/auto-generate',
  tags: ['Examinations'],
  summary: 'Auto-generate an examination from the question bank (Faculty/Admin)',
  responses: { 201: { description: 'Examination generated' } },
});

openApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/examinations/exams/{id}',
  tags: ['Examinations'],
  summary: 'Update an examination (Faculty/Admin)',
  responses: { 200: { description: 'Examination updated' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/examinations/exams/{id}/pdf',
  tags: ['Examinations'],
  summary: 'Download examination paper as PDF (Faculty/Admin)',
  responses: { 200: { description: 'PDF paper' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/examinations/exams/{id}/monitor',
  tags: ['Examinations'],
  summary: 'Monitor active examination sessions (Faculty/Admin)',
  responses: { 200: { description: 'Monitoring payload' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/examinations/sessions/mine',
  tags: ['Examinations'],
  summary: 'List current student examination sessions',
  responses: { 200: { description: 'Sessions list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/examinations/exams/{id}/start',
  tags: ['Examinations'],
  summary: 'Start a timed examination session (Student)',
  responses: { 201: { description: 'Session started' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/examinations/sessions/{sessionId}',
  tags: ['Examinations'],
  summary: 'Get examination session details',
  responses: { 200: { description: 'Session detail' } },
});

openApiRegistry.registerPath({
  method: 'put',
  path: '/api/v1/examinations/sessions/{sessionId}/answers',
  tags: ['Examinations'],
  summary: 'Save answers for an in-progress examination session (Student)',
  responses: { 200: { description: 'Answers saved' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/examinations/sessions/{sessionId}/submit',
  tags: ['Examinations'],
  summary: 'Submit an examination session (Student)',
  responses: { 200: { description: 'Session submitted' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/examinations/sessions/{sessionId}/grade',
  tags: ['Examinations'],
  summary: 'Grade an examination session (Faculty/Admin)',
  responses: { 200: { description: 'Session graded' } },
});
