import { openApiRegistry } from '../../shared/openapi/registry.js';

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/video-learning/dashboard',
  tags: ['Video Learning'],
  summary: 'Student interactive video learning dashboard (continue learning, recommended, streak, live)',
  responses: { 200: { description: 'Dashboard payload' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/video-learning/lectures',
  tags: ['Video Learning'],
  summary: 'List authorized video lectures',
  responses: { 200: { description: 'Lecture list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/video-learning/lectures',
  tags: ['Video Learning'],
  summary: 'Create a video lecture (Faculty/Admin)',
  responses: { 201: { description: 'Lecture created' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/video-learning/lectures/{id}',
  tags: ['Video Learning'],
  summary: 'Get video lecture details, markers, resources, interactive questions, progress, notes, bookmarks, doubts',
  responses: { 200: { description: 'Lecture detail' } },
});

openApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/video-learning/lectures/{id}',
  tags: ['Video Learning'],
  summary: 'Update a video lecture (Faculty/Admin)',
  responses: { 200: { description: 'Lecture updated' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/video-learning/lectures/{id}/upload',
  tags: ['Video Learning'],
  summary: 'Upload video media file to object storage (binary body)',
  responses: { 200: { description: 'Upload complete' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/video-learning/stream/{id}',
  tags: ['Video Learning'],
  summary: 'Stream authorized video with HTTP Range support',
  responses: { 200: { description: 'Video stream' }, 206: { description: 'Partial video stream' } },
});

openApiRegistry.registerPath({
  method: 'put',
  path: '/api/v1/video-learning/lectures/{id}/progress',
  tags: ['Video Learning'],
  summary: 'Auto-save student playback progress and evaluate completion criteria',
  responses: { 200: { description: 'Progress saved' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/video-learning/lectures/{id}/questions',
  tags: ['Video Learning'],
  summary: 'Add timestamped interactive question to lecture (Faculty/Admin)',
  responses: { 201: { description: 'Question created' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/video-learning/lectures/{id}/questions/{questionId}/answer',
  tags: ['Video Learning'],
  summary: 'Submit answer to timestamped interactive question',
  responses: { 200: { description: 'Result with explanation' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/video-learning/parent/{studentUserId}/summary',
  tags: ['Video Learning'],
  summary: 'Parent/Guardian monitoring summary for a verified linked child',
  responses: { 200: { description: 'Child video-learning progress summary' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/video-learning/admin/overview',
  tags: ['Video Learning'],
  summary: 'School Admin content & learning activity overview',
  responses: { 200: { description: 'Overview metrics' } },
});
