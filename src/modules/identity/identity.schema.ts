import { z } from 'zod';
import { ConsentMethod, RoleCode } from '../../generated/prisma/client.js';
import { ErrorResponseSchema, openApiRegistry } from '../../shared/openapi/registry.js';

export const RoleCodeSchema = z.enum(RoleCode);

export const LoginBodySchema = z
  .object({
    email: z.email().transform((v) => v.trim().toLowerCase()),
    password: z.string().min(1),
  })
  .openapi('LoginRequest');

export const RegisterBodySchema = z
  .object({
    pathway: z.enum(['STUDENT', 'FACULTY', 'PARENT']),
    fullName: z.string().min(2).max(120),
    email: z.email().transform((v) => v.trim().toLowerCase()),
    password: z.string().min(10, 'Password must be at least 10 characters').max(200),
    phone: z.string().min(6).max(30).optional(),
  })
  .openapi('RegisterRequest');

export const RefreshBodySchema = z
  .object({
    refreshToken: z.string().min(1),
  })
  .openapi('RefreshRequest');

export const ReauthBodySchema = z
  .object({
    password: z.string().min(1),
  })
  .openapi('ReauthRequest');

export const AcceptInviteBodySchema = z
  .object({
    token: z.string().min(1),
    password: z.string().min(10, 'Password must be at least 10 characters'),
    fullName: z.string().min(2).max(120).optional(),
  })
  .openapi('AcceptInviteRequest');

export const OtpRequestBodySchema = z
  .object({
    email: z.email().transform((v) => v.trim().toLowerCase()),
  })
  .openapi('OtpRequest');

export const OtpVerifyBodySchema = z
  .object({
    email: z.email().transform((v) => v.trim().toLowerCase()),
    otp: z.string().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  })
  .openapi('OtpVerifyRequest');

export const PasswordResetRequestBodySchema = z
  .object({
    email: z.email().transform((v) => v.trim().toLowerCase()),
  })
  .openapi('PasswordResetRequest');

export const PasswordResetConfirmBodySchema = z
  .object({
    token: z.string().min(1),
    newPassword: z.string().min(10, 'Password must be at least 10 characters'),
  })
  .openapi('PasswordResetConfirmRequest');

export const InviteUserBodySchema = z
  .object({
    email: z.email().transform((v) => v.trim().toLowerCase()),
    fullName: z.string().min(2).max(120),
    role: RoleCodeSchema,
    schoolId: z.uuid().nullable().optional(),
    campusId: z.uuid().nullable().optional(),
    phone: z.string().min(6).max(20).optional(),
    expiresAt: z.iso.datetime().optional(),
    reason: z.string().min(3).max(500).optional(),
  })
  .openapi('InviteUserRequest');

export const AssignRoleBodySchema = z
  .object({
    role: RoleCodeSchema,
    campusId: z.uuid().nullable().optional(),
    expiresAt: z.iso.datetime().optional(),
    reason: z.string().min(3).max(500).optional(),
  })
  .openapi('AssignRoleRequest');

export const SuspendUserBodySchema = z
  .object({
    reason: z.string().min(3).max(500),
  })
  .openapi('SuspendUserRequest');

export const CreateGuardianLinkBodySchema = z
  .object({
    guardianUserId: z.uuid(),
    studentUserId: z.uuid(),
    relationship: z.string().min(2).max(60),
  })
  .openapi('CreateGuardianLinkRequest');

export const ConsentMethodSchema = z.enum(ConsentMethod);

export const UpsertConsentBodySchema = z
  .object({
    purpose: z.string().min(2).max(100),
    policyVersion: z.string().min(1).max(30),
    granted: z.boolean(),
    method: ConsentMethodSchema.optional(),
    evidenceRef: z.string().min(3).max(255).optional(),
  })
  .openapi('UpsertConsentRequest');

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const SessionIdParamSchema = z.object({
  sessionId: z.uuid(),
});

export const UserIdParamSchema = z.object({
  userId: z.uuid(),
});

export const UserRoleIdParamSchema = z.object({
  userId: z.uuid(),
  userRoleId: z.uuid(),
});

export const LinkIdParamSchema = z.object({
  linkId: z.uuid(),
});

export const AuthTokenResponseSchema = z
  .object({
    accessToken: z.string(),
    refreshToken: z.string(),
    sessionId: z.uuid(),
    expiresAt: z.iso.datetime(),
    user: z.object({
      id: z.uuid(),
      email: z.email(),
      fullName: z.string(),
      schoolId: z.uuid().nullable(),
      campusId: z.uuid().nullable(),
      status: z.string(),
      roles: z.array(RoleCodeSchema),
    }),
  })
  .openapi('AuthTokenResponse');

openApiRegistry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

const jsonContent = (schema: z.ZodType) => ({
  'application/json': { schema },
});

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
  path: '/api/v1/auth/login',
  tags: ['Auth'],
  summary: 'Login with email and password',
  request: { body: { content: jsonContent(LoginBodySchema) } },
  responses: {
    200: { description: 'Authenticated', content: jsonContent(AuthTokenResponseSchema) },
    ...errorResponses,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/refresh',
  tags: ['Auth'],
  summary: 'Atomically rotate refresh token',
  request: { body: { content: jsonContent(RefreshBodySchema) } },
  responses: {
    200: { description: 'Rotated tokens', content: jsonContent(AuthTokenResponseSchema) },
    ...errorResponses,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout',
  tags: ['Auth'],
  summary: 'Revoke current session',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Logged out' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/reauth',
  tags: ['Auth'],
  summary: 'Step-up re-authentication',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(ReauthBodySchema) } },
  responses: { 200: { description: 'Re-authenticated' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/accept-invite',
  tags: ['Auth'],
  summary: 'Accept invitation and activate account',
  request: { body: { content: jsonContent(AcceptInviteBodySchema) } },
  responses: { 200: { description: 'Account activated' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/otp/request',
  tags: ['Auth'],
  summary: 'Request OTP verification code',
  request: { body: { content: jsonContent(OtpRequestBodySchema) } },
  responses: { 200: { description: 'Generic accepted response' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/otp/verify',
  tags: ['Auth'],
  summary: 'Verify OTP code (HMAC-SHA256)',
  request: { body: { content: jsonContent(OtpVerifyBodySchema) } },
  responses: { 200: { description: 'OTP verified' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/password-reset/request',
  tags: ['Auth'],
  summary: 'Request password reset token',
  request: { body: { content: jsonContent(PasswordResetRequestBodySchema) } },
  responses: { 200: { description: 'Generic accepted response' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/password-reset/confirm',
  tags: ['Auth'],
  summary: 'Confirm password reset and revoke all sessions',
  request: { body: { content: jsonContent(PasswordResetConfirmBodySchema) } },
  responses: { 200: { description: 'Password reset' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/auth/sessions',
  tags: ['Auth'],
  summary: 'List current user active sessions',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Paginated sessions' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/sessions/revoke-all',
  tags: ['Auth'],
  summary: 'Revoke all active sessions for current user',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'All sessions revoked' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/auth/sessions/{sessionId}',
  tags: ['Auth'],
  summary: 'Revoke a specific own session',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Session revoked' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/users/me',
  tags: ['Users'],
  summary: 'Get current user profile and active roles',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Current user profile' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/users/invite',
  tags: ['Users'],
  summary: 'Invite a new user (no public registration)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(InviteUserBodySchema) } },
  responses: { 201: { description: 'User invited' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/users',
  tags: ['Users'],
  summary: 'List users scoped by tenant',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Paginated users' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/users/{userId}',
  tags: ['Users'],
  summary: 'Get a user profile (strictly scoped)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'User profile' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/users/{userId}/suspend',
  tags: ['Users'],
  summary: 'Suspend user and revoke all sessions',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(SuspendUserBodySchema) } },
  responses: { 200: { description: 'User suspended' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/users/{userId}/roles',
  tags: ['Users'],
  summary: 'Assign a role (requires step-up re-auth)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(AssignRoleBodySchema) } },
  responses: { 201: { description: 'Role assigned' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/users/{userId}/roles/{userRoleId}',
  tags: ['Users'],
  summary: 'Revoke a role (requires step-up re-auth)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Role revoked' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/guardian-links',
  tags: ['Guardian Links'],
  summary: 'Create a pending parent-student link',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateGuardianLinkBodySchema) } },
  responses: { 201: { description: 'Guardian link created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/guardian-links/{linkId}/approve',
  tags: ['Guardian Links'],
  summary: 'Approve a guardian link',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Guardian link approved' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/guardian-links/{linkId}/revoke',
  tags: ['Guardian Links'],
  summary: 'Revoke a guardian link',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Guardian link revoked' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/guardian-links/{linkId}/consents',
  tags: ['Guardian Links'],
  summary: 'Grant or revoke consent on a guardian link',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(UpsertConsentBodySchema) } },
  responses: { 201: { description: 'Consent recorded' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/guardian-links/learners',
  tags: ['Guardian Links'],
  summary: 'List approved, consented learners for the authenticated parent',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Linked consented learners' }, ...errorResponses },
});

const MfaCodeSchema = z.object({ code: z.string().regex(/^\d{6}$/) }).openapi('MfaCodeRequest');
const MfaVerifySchema = z
  .object({
    challengeToken: z.string().min(10),
    code: z.string().regex(/^\d{6}$/),
  })
  .openapi('MfaVerifyRequest');
const MfaRecoverSchema = z
  .object({ recoveryCode: z.string().min(6).max(32) })
  .openapi('MfaRecoverRequest');

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/mfa/challenge',
  tags: ['MFA'],
  summary: 'Issue a short-lived single-use MFA login challenge',
  security: [{ bearerAuth: [] }],
  responses: { 201: { description: 'MFA challenge issued' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/mfa/verify',
  tags: ['MFA'],
  summary: 'Verify a single-use MFA challenge and issue session tokens (or cookies in cookie mode)',
  request: { body: { content: jsonContent(MfaVerifySchema) } },
  responses: { 200: { description: 'MFA verified and session issued' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/mfa/enroll',
  tags: ['MFA'],
  summary: 'Enroll authenticator TOTP secret and generate recovery codes',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'MFA enrollment secret and recovery codes' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/mfa/confirm',
  tags: ['MFA'],
  summary: 'Confirm TOTP enrollment with a 6-digit code',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(MfaCodeSchema) } },
  responses: { 200: { description: 'MFA enabled' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/mfa/recover',
  tags: ['MFA'],
  summary: 'Recover a lost MFA device using a one-time recovery code',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(MfaRecoverSchema) } },
  responses: { 200: { description: 'MFA reset and sessions revoked' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/mfa/disable',
  tags: ['MFA'],
  summary: 'Disable MFA on the current account (requires recent re-authentication)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(MfaCodeSchema) } },
  responses: { 200: { description: 'MFA disabled' }, ...errorResponses },
});
