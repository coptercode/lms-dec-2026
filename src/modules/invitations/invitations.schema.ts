import { openApiRegistry } from '../../shared/openapi/registry.js';

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/faculty',
  tags: ['Invitations'],
  summary: 'Invite a faculty member (SCHOOL_ADMIN or SUPER_ADMIN)',
  responses: { 201: { description: 'Faculty invitation sent' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/student',
  tags: ['Invitations'],
  summary: 'Invite a student into an authorized allocation (allocated TEACHER or SCHOOL_ADMIN)',
  responses: { 201: { description: 'Student invitation sent' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/invitations',
  tags: ['Invitations'],
  summary: 'List tenant-scoped invitations',
  responses: { 200: { description: 'Invitation list' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/invitations/faculty/options',
  tags: ['Invitations'],
  summary: 'List active academic allocations available to the signed-in faculty member',
  responses: { 200: { description: 'Authorized allocation options' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/invitations/verify',
  tags: ['Invitations'],
  summary: 'Verify an invitation token before acceptance (public)',
  responses: { 200: { description: 'Valid invitation summary' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/accept',
  tags: ['Invitations'],
  summary: 'Accept a single-use invitation, set password, complete profile, and activate account',
  responses: { 200: { description: 'Invitation accepted and account activated' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/reject',
  tags: ['Invitations'],
  summary: 'Reject a pending invitation via token',
  responses: { 200: { description: 'Invitation rejected' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/{id}/resend',
  tags: ['Invitations'],
  summary: 'Rotate token and resend an active invitation',
  responses: { 200: { description: 'Invitation resent' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/{id}/revoke',
  tags: ['Invitations'],
  summary: 'Revoke a pending or sent invitation',
  responses: { 200: { description: 'Invitation revoked' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/student/bulk',
  tags: ['Invitations'],
  summary: 'Bulk invite multiple students into authorized allocations',
  responses: { 200: { description: 'Per-row bulk invite results' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/parent',
  tags: ['Invitations'],
  summary: 'Invite a parent/guardian linked to an authorized student',
  responses: { 201: { description: 'Parent/guardian invitation sent' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/invitations/faculty/students',
  tags: ['Invitations'],
  summary: 'List active students enrolled in the signed-in faculty member classes',
  responses: { 200: { description: 'Authorized student list' } },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/invitations/parent-links',
  tags: ['Invitations'],
  summary: 'List student-parent links visible to the signed-in faculty/admin',
  responses: { 200: { description: 'Guardian link list' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/{id}/cancel',
  tags: ['Invitations'],
  summary: 'Cancel an active invitation',
  responses: { 200: { description: 'Invitation cancelled' } },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/invitations/expire-stale',
  tags: ['Invitations'],
  summary: 'Mark expired invitations EXPIRED and record events (admin/worker)',
  responses: { 200: { description: 'Count of expired invitations' } },
});
