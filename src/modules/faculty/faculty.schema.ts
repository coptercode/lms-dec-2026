import { openApiRegistry } from '../../shared/openapi/registry.js';

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/faculty/departments',
  tags: ['Faculty Management'],
  summary: 'List tenant departments',
  responses: { 200: { description: 'Department list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/faculty/departments',
  tags: ['Faculty Management'],
  summary: 'Create a tenant department',
  responses: { 201: { description: 'Department created' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/faculty/courses',
  tags: ['Faculty Management'],
  summary: 'List tenant courses',
  responses: { 200: { description: 'Course list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/faculty/courses',
  tags: ['Faculty Management'],
  summary: 'Create a tenant course',
  responses: { 201: { description: 'Course created' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/faculty/invitations/bulk',
  tags: ['Faculty Management'],
  summary: 'Bulk invite multiple faculty members',
  responses: { 200: { description: 'Per-row bulk invite results' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/faculty/workload',
  tags: ['Faculty Management'],
  summary: 'View faculty workload across active allocations',
  responses: { 200: { description: 'Workload metrics per faculty' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/faculty/allocations',
  tags: ['Faculty Management'],
  summary: 'Assign faculty to a section/subject/course allocation',
  responses: { 201: { description: 'Allocation created' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/faculty/allocations/history',
  tags: ['Faculty Management'],
  summary: 'View active and ended allocation history',
  responses: { 200: { description: 'Allocation history list' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/faculty',
  tags: ['Faculty Management'],
  summary: 'List faculty directory with profiles, expertise, and active allocations',
  responses: { 200: { description: 'Faculty directory' } },
});

openApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/faculty/{userId}',
  tags: ['Faculty Management'],
  summary: 'Update faculty profile details',
  responses: { 200: { description: 'Profile updated' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/faculty/{userId}/expertise',
  tags: ['Faculty Management'],
  summary: 'Add separate faculty expertise record',
  responses: { 201: { description: 'Expertise added' } },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/faculty/{userId}/expertise/{expertiseId}',
  tags: ['Faculty Management'],
  summary: 'Remove faculty expertise record',
  responses: { 200: { description: 'Expertise removed' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/faculty/my-students',
  tags: ['Faculty Management'],
  summary: 'View accepted students and pending invitations for the signed-in faculty member',
  responses: { 200: { description: 'Faculty students and invitations' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/faculty/enrolments/{enrolmentId}/approval',
  tags: ['Faculty Management'],
  summary: 'Approve or reject a student enrolment (SCHOOL_ADMIN / SUPER_ADMIN)',
  responses: { 200: { description: 'Enrolment decision recorded' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/faculty/enrolments/{enrolmentId}/transfer',
  tags: ['Faculty Management'],
  summary: 'Transfer a student between authorized sections preserving history',
  responses: { 200: { description: 'Student transferred' } },
});
