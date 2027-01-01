import { openApiRegistry } from '../../shared/openapi/registry.js';

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/course-completion/my-courses',
  tags: ['Course Completion'],
  summary: 'List courses visible to the authenticated user with completion progress',
  responses: { 200: { description: 'Courses list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/course-completion/courses',
  tags: ['Course Completion'],
  summary: 'Create a course for course-completion tracking (Faculty/Admin)',
  responses: { 201: { description: 'Course created' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/course-completion/admin/analytics',
  tags: ['Course Completion'],
  summary: 'School-level course completion analytics (Admin)',
  responses: { 200: { description: 'Analytics payload' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/course-completion/parent/{studentUserId}/overview',
  tags: ['Course Completion'],
  summary: 'Parent/Guardian course completion overview for a linked child',
  responses: { 200: { description: 'Child course completion overview' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/course-completion/courses/{courseId}/tasks',
  tags: ['Course Completion'],
  summary: 'List tasks for a course',
  responses: { 200: { description: 'Tasks list' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/course-completion/courses/{courseId}/students',
  tags: ['Course Completion'],
  summary: 'List student progress for a course (Faculty/Admin)',
  responses: { 200: { description: 'Student progress list' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/course-completion/courses/{courseId}/notes-pdf',
  tags: ['Course Completion'],
  summary: 'Download consolidated course notes as PDF',
  responses: { 200: { description: 'PDF document' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/course-completion/courses/{courseId}/certificate',
  tags: ['Course Completion'],
  summary: 'Download course completion certificate as PDF',
  responses: { 200: { description: 'Certificate PDF' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/course-completion/tasks',
  tags: ['Course Completion'],
  summary: 'Create a course completion task (Faculty/Admin)',
  responses: { 201: { description: 'Task created' } },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/course-completion/tasks/{taskId}',
  tags: ['Course Completion'],
  summary: 'Delete a course completion task (Faculty/Admin)',
  responses: { 200: { description: 'Task deleted' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/course-completion/tasks/{taskId}/complete',
  tags: ['Course Completion'],
  summary: 'Mark a task as completed (Student)',
  responses: { 200: { description: 'Task marked complete' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/course-completion/tasks/{taskId}/submit',
  tags: ['Course Completion'],
  summary: 'Submit work for a course task (Student)',
  responses: { 200: { description: 'Task submitted' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/course-completion/progress/{progressId}/grade',
  tags: ['Course Completion'],
  summary: 'Grade a student task submission (Faculty/Admin)',
  responses: { 200: { description: 'Submission graded' } },
});
