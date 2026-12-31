import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createRequireAuth, createRequireRecentReauth } from '../../shared/auth/middleware.js';
import {
  clearAuthCookies,
  computeSessionCsrfToken,
  CSRF_COOKIE,
  isAllowedOrigin,
  isCookieAuthMode,
  parseCookies,
  REFRESH_COOKIE,
  setAuthCookies,
} from '../../shared/auth/cookies.js';
import { verifyAccessToken } from '../../shared/auth/tokens.js';
import type { Env } from '../../shared/config/env.js';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/app-error.js';
import type { AuthMessageSender } from '../../shared/notifications/auth-message-sender.js';
import {
  AcceptInviteBodySchema,
  AssignRoleBodySchema,
  CreateGuardianLinkBodySchema,
  InviteUserBodySchema,
  LinkIdParamSchema,
  LoginBodySchema,
  OtpRequestBodySchema,
  OtpVerifyBodySchema,
  PaginationQuerySchema,
  PasswordResetConfirmBodySchema,
  PasswordResetRequestBodySchema,
  ReauthBodySchema,
  RefreshBodySchema,
  RegisterBodySchema,
  SessionIdParamSchema,
  SuspendUserBodySchema,
  UpsertConsentBodySchema,
  UserIdParamSchema,
  UserRoleIdParamSchema,
} from './identity.schema.js';
import { IdentityService, type RequestMeta } from './identity.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : (req.header('x-request-id') ?? null),
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

function getAuth(req: Request) {
  if (!req.auth) {
    throw new UnauthorizedError('Authentication required');
  }
  return req.auth;
}

export function createIdentityRouters(
  prisma: PrismaClient,
  env: Env,
  messageSender: AuthMessageSender,
) {
  const service = new IdentityService(prisma, env, messageSender);
  const requireAuth = createRequireAuth(prisma, env);
  const requireRecentReauth = createRequireRecentReauth(env);

  const authRouter = Router();
  const strictAuthLimiter = rateLimit({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    limit: env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
        details: null,
        requestId: 'rate-limit',
      },
    },
  });

  authRouter.get('/csrf', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const accessCookie = cookies.lms_access;
    if (accessCookie) {
      try {
        const payload = verifyAccessToken(accessCookie, env.JWT_ACCESS_SECRET);
        const csrfToken = computeSessionCsrfToken(payload.sid, env.OTP_HMAC_SECRET);
        res.cookie(CSRF_COOKIE, csrfToken, {
          httpOnly: false,
          sameSite: 'lax',
          secure: env.NODE_ENV === 'production',
          path: '/',
        });
        res.status(200).json({ csrfToken });
        return;
      } catch {
        // fall through to unauthenticated response
      }
    }
    res.status(200).json({ csrfToken: null });
  });

  authRouter.get('/signup-options', (_req, res) => {
    res.status(200).json({
      options: [
        {
          pathway: 'STUDENT',
          label: 'Continue as Student',
          description:
            'Requires a faculty invitation to join a school, class, and assigned subjects.',
          requiresInvitationForAccess: true,
        },
        {
          pathway: 'FACULTY',
          label: 'Continue as Faculty',
          description:
            'Requires a school administrator invitation to activate teaching access.',
          requiresInvitationForAccess: true,
        },
        {
          pathway: 'PARENT',
          label: 'Continue as Parent / Guardian',
          description:
            'Requires a student-linked invitation from faculty or school administration.',
          requiresInvitationForAccess: true,
        },
      ],
    });
  });

  authRouter.post('/register', strictAuthLimiter, async (req, res, next) => {
    try {
      const body = RegisterBodySchema.parse(req.body);
      const result = await service.register(body, getRequestMeta(req));
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/login', strictAuthLimiter, async (req, res, next) => {
    try {
      const cookieMode = isCookieAuthMode(req);
      if (cookieMode && !isAllowedOrigin(req, env)) {
        throw new ForbiddenError('Origin is not allowed', { code: 'INVALID_ORIGIN' });
      }
      const body = LoginBodySchema.parse(req.body);
      const result = await service.login(body.email, body.password, getRequestMeta(req));
      if ('mfaRequired' in result && result.mfaRequired) {
        // Never set auth cookies or issue tokens prior to MFA verification.
        res.status(200).json(result);
        return;
      }
      if (cookieMode) {
        const payload = verifyAccessToken(result.accessToken, env.JWT_ACCESS_SECRET);
        const csrfToken = setAuthCookies(res, env, {
          accessToken: result.accessToken,
          refreshToken: result.refreshToken,
          sessionId: payload.sid,
        });
        // In cookie mode, NEVER return tokens in the JSON response body
        res.status(200).json({ user: result.user, csrfToken });
        return;
      }
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/refresh', async (req, res, next) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const refreshCookie = cookies[REFRESH_COOKIE];
      // Treat ANY request carrying the refresh cookie as cookie mode, even if X-Auth-Mode is missing or altered.
      const cookieMode = isCookieAuthMode(req) || Boolean(refreshCookie);
      if (cookieMode) {
        if (!refreshCookie) {
          throw new UnauthorizedError('Missing refresh cookie');
        }
        const csrfHeader = req.header('x-csrf-token');
        const csrfCookie = cookies[CSRF_COOKIE];
        if (!csrfHeader || !csrfCookie || csrfHeader !== csrfCookie) {
          throw new ForbiddenError('Invalid or missing CSRF token', { code: 'INVALID_CSRF' });
        }
        const result = await service.refresh(refreshCookie, getRequestMeta(req));
        const payload = verifyAccessToken(result.accessToken, env.JWT_ACCESS_SECRET);
        const csrfToken = setAuthCookies(res, env, {
          accessToken: result.accessToken,
          refreshToken: result.refreshToken,
          sessionId: payload.sid,
        });
        // NEVER return tokens in JSON body when refresh cookie is present
        res.status(200).json({ refreshed: true, csrfToken });
        return;
      }
      const body = RefreshBodySchema.parse(req.body);
      const result = await service.refresh(body.refreshToken, getRequestMeta(req));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/accept-invite', async (req, res, next) => {
    try {
      const body = AcceptInviteBodySchema.parse(req.body);
      const user = await service.acceptInvite(body, getRequestMeta(req));
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/otp/request', strictAuthLimiter, async (req, res, next) => {
    try {
      const body = OtpRequestBodySchema.parse(req.body);
      await service.requestOtp(body.email);
      res.status(200).json({ message: 'If the account exists, an OTP has been sent.' });
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/otp/verify', strictAuthLimiter, async (req, res, next) => {
    try {
      const body = OtpVerifyBodySchema.parse(req.body);
      await service.verifyOtp(body.email, body.otp, getRequestMeta(req));
      res.status(200).json({ verified: true });
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/password-reset/request', strictAuthLimiter, async (req, res, next) => {
    try {
      const body = PasswordResetRequestBodySchema.parse(req.body);
      await service.requestPasswordReset(body.email);
      res.status(200).json({ message: 'If the account exists, a reset link has been sent.' });
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/password-reset/confirm', strictAuthLimiter, async (req, res, next) => {
    try {
      const body = PasswordResetConfirmBodySchema.parse(req.body);
      await service.confirmPasswordReset(body.token, body.newPassword, getRequestMeta(req));
      res.status(200).json({ reset: true });
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/logout', requireAuth, async (req, res, next) => {
    try {
      await service.logout(getAuth(req), getRequestMeta(req));
      clearAuthCookies(res, env);
      res.status(200).json({ loggedOut: true });
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/reauth', requireAuth, async (req, res, next) => {
    try {
      const body = ReauthBodySchema.parse(req.body);
      const result = await service.reauth(getAuth(req), body.password, getRequestMeta(req));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  authRouter.get('/sessions', requireAuth, async (req, res, next) => {
    try {
      const query = PaginationQuerySchema.parse(req.query);
      const result = await service.listOwnSessions(getAuth(req), query.page, query.pageSize);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  authRouter.post('/sessions/revoke-all', requireAuth, async (req, res, next) => {
    try {
      const revokedCount = await service.revokeAllSessions(getAuth(req), getRequestMeta(req));
      res.status(200).json({ revokedCount });
    } catch (err) {
      next(err);
    }
  });

  authRouter.delete('/sessions/:sessionId', requireAuth, async (req, res, next) => {
    try {
      const params = SessionIdParamSchema.parse(req.params);
      await service.revokeOwnSession(getAuth(req), params.sessionId, getRequestMeta(req));
      res.status(200).json({ revoked: true });
    } catch (err) {
      next(err);
    }
  });

  const usersRouter = Router();

  usersRouter.get('/me', requireAuth, async (req, res, next) => {
    try {
      const me = await service.getMe(getAuth(req));
      res.status(200).json(me);
    } catch (err) {
      next(err);
    }
  });

  usersRouter.post('/invite', requireAuth, async (req, res, next) => {
    try {
      const body = InviteUserBodySchema.parse(req.body);
      const user = await service.inviteUser(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ user });
    } catch (err) {
      next(err);
    }
  });

  usersRouter.get('/', requireAuth, async (req, res, next) => {
    try {
      const query = PaginationQuerySchema.parse(req.query);
      const result = await service.listUsers(getAuth(req), query.page, query.pageSize);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  usersRouter.get('/:userId', requireAuth, async (req, res, next) => {
    try {
      const params = UserIdParamSchema.parse(req.params);
      const user = await service.getUserById(getAuth(req), params.userId);
      res.status(200).json(user);
    } catch (err) {
      next(err);
    }
  });

  usersRouter.post('/:userId/suspend', requireAuth, async (req, res, next) => {
    try {
      const params = UserIdParamSchema.parse(req.params);
      const body = SuspendUserBodySchema.parse(req.body);
      const user = await service.suspendUser(
        getAuth(req),
        params.userId,
        body.reason,
        getRequestMeta(req),
      );
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  usersRouter.post('/:userId/reactivate', requireAuth, async (req, res, next) => {
    try {
      const params = UserIdParamSchema.parse(req.params);
      const user = await service.reactivateUser(getAuth(req), params.userId, getRequestMeta(req));
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  usersRouter.post('/:userId/roles', requireAuth, requireRecentReauth, async (req, res, next) => {
    try {
      const params = UserIdParamSchema.parse(req.params);
      const body = AssignRoleBodySchema.parse(req.body);
      const assignment = await service.assignRole(
        getAuth(req),
        params.userId,
        body,
        getRequestMeta(req),
      );
      res.status(201).json({ roleAssignment: assignment });
    } catch (err) {
      next(err);
    }
  });

  usersRouter.delete(
    '/:userId/roles/:userRoleId',
    requireAuth,
    requireRecentReauth,
    async (req, res, next) => {
      try {
        const params = UserRoleIdParamSchema.parse(req.params);
        await service.revokeRole(
          getAuth(req),
          params.userId,
          params.userRoleId,
          getRequestMeta(req),
        );
        res.status(200).json({ revoked: true });
      } catch (err) {
        next(err);
      }
    },
  );

  const guardianLinksRouter = Router();

  guardianLinksRouter.get('/learners', requireAuth, async (req, res, next) => {
    try {
      const result = await service.listConsentedLearners(getAuth(req));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  guardianLinksRouter.post('/', requireAuth, async (req, res, next) => {
    try {
      const body = CreateGuardianLinkBodySchema.parse(req.body);
      const link = await service.createGuardianLink(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ guardianLink: link });
    } catch (err) {
      next(err);
    }
  });

  guardianLinksRouter.post('/:linkId/approve', requireAuth, async (req, res, next) => {
    try {
      const params = LinkIdParamSchema.parse(req.params);
      const link = await service.setGuardianLinkStatus(
        getAuth(req),
        params.linkId,
        'APPROVED',
        getRequestMeta(req),
      );
      res.status(200).json({ guardianLink: link });
    } catch (err) {
      next(err);
    }
  });

  guardianLinksRouter.post('/:linkId/revoke', requireAuth, async (req, res, next) => {
    try {
      const params = LinkIdParamSchema.parse(req.params);
      const link = await service.setGuardianLinkStatus(
        getAuth(req),
        params.linkId,
        'REVOKED',
        getRequestMeta(req),
      );
      res.status(200).json({ guardianLink: link });
    } catch (err) {
      next(err);
    }
  });

  guardianLinksRouter.post('/:linkId/consents', requireAuth, async (req, res, next) => {
    try {
      const params = LinkIdParamSchema.parse(req.params);
      const body = UpsertConsentBodySchema.parse(req.body);
      const consent = await service.recordConsent(
        getAuth(req),
        params.linkId,
        body,
        getRequestMeta(req),
      );
      res.status(201).json({ consent });
    } catch (err) {
      next(err);
    }
  });

  return { authRouter, usersRouter, guardianLinksRouter };
}
