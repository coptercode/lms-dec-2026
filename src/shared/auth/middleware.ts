import type { NextFunction, Request, Response } from 'express';
import type { PrismaClient, RoleCode } from '../../generated/prisma/client.js';
import type { Env } from '../config/env.js';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error.js';
import {
  ACCESS_COOKIE,
  CSRF_COOKIE,
  CSRF_HEADER,
  parseCookies,
  verifySessionCsrfToken,
} from './cookies.js';
import { verifyAccessToken } from './tokens.js';

export interface ActiveRoleGrant {
  id: string;
  code: RoleCode;
  schoolId: string | null;
  campusId: string | null;
  expiresAt: Date | null;
}

export interface AuthContext {
  userId: string;
  sessionId: string;
  email: string;
  schoolId: string | null;
  campusId: string | null;
  roles: ActiveRoleGrant[];
  lastReauthAt: Date | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function createRequireAuth(prisma: PrismaClient, env: Env) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.header('authorization');
      const cookies = parseCookies(req.headers.cookie);
      let rawToken = '';
      let usedCookieAuth = false;

      if (header?.startsWith('Bearer ')) {
        rawToken = header.slice('Bearer '.length).trim();
      } else if (cookies[ACCESS_COOKIE]) {
        rawToken = cookies[ACCESS_COOKIE];
        usedCookieAuth = true;
      }

      if (!rawToken) {
        throw new UnauthorizedError('Missing authentication token');
      }

      const payload = verifyAccessToken(rawToken, env.JWT_ACCESS_SECRET);
      const now = new Date();

      const session = await prisma.session.findUnique({
        where: { id: payload.sid },
        include: {
          user: {
            include: {
              school: { select: { status: true } },
              userRoles: {
                where: {
                  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
                },
                include: { role: true },
              },
            },
          },
        },
      });

      if (
        !session ||
        session.userId !== payload.sub ||
        session.revokedAt !== null ||
        session.expiresAt <= now
      ) {
        throw new UnauthorizedError('Session is invalid or revoked');
      }

      if (session.user.status !== 'ACTIVE') {
        throw new UnauthorizedError('User account is not active');
      }

      // Enforce session-bound CSRF token on cookie-authenticated state-changing requests
      if (
        usedCookieAuth &&
        req.method !== 'GET' &&
        req.method !== 'HEAD' &&
        req.method !== 'OPTIONS'
      ) {
        const csrfOk = verifySessionCsrfToken(
          req.header(CSRF_HEADER),
          cookies[CSRF_COOKIE],
          session.id,
          env.OTP_HMAC_SECRET,
        );
        if (!csrfOk) {
          throw new ForbiddenError('Invalid or missing CSRF token', { code: 'INVALID_CSRF' });
        }
      }

      if (session.user.school && session.user.school.status === 'SUSPENDED') {
        throw new ForbiddenError('School is suspended', { code: 'SCHOOL_SUSPENDED' });
      }

      // In production, SUPER_ADMIN, SCHOOL_ADMIN and SUPPORT MUST enrol in MFA before using other endpoints.
      if (env.NODE_ENV === 'production' && !session.user.mfaEnabled) {
        const needsMfa = session.user.userRoles.some(
          (ur) =>
            ur.role.code === 'SUPER_ADMIN' ||
            ur.role.code === 'SCHOOL_ADMIN' ||
            ur.role.code === 'SUPPORT',
        );
        const path = req.originalUrl.split('?')[0] ?? '';
        const allowedBeforeMfa =
          path.startsWith('/api/v1/auth/mfa') ||
          path === '/api/v1/auth/logout' ||
          path === '/api/v1/auth/reauth' ||
          path === '/api/v1/users/me';
        if (needsMfa && !allowedBeforeMfa) {
          throw new ForbiddenError(
            'Privileged accounts must enrol in MFA before accessing this resource',
            { code: 'MFA_ENROLLMENT_REQUIRED' },
          );
        }
      }

      req.auth = {
        userId: session.user.id,
        sessionId: session.id,
        email: session.user.email,
        schoolId: session.user.schoolId,
        campusId: session.user.campusId,
        lastReauthAt: session.lastReauthAt,
        roles: session.user.userRoles.map((ur) => ({
          id: ur.id,
          code: ur.role.code,
          schoolId: ur.schoolId,
          campusId: ur.campusId,
          expiresAt: ur.expiresAt,
        })),
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}

export function createRequireRecentReauth(env: Env) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    const ttlMs = env.STEP_UP_TTL_MINUTES * 60 * 1000;
    const isFresh =
      auth.lastReauthAt !== null && Date.now() - auth.lastReauthAt.getTime() <= ttlMs;

    if (!isFresh) {
      next(
        new ForbiddenError('Step-up re-authentication is required for this action', {
          code: 'REAUTH_REQUIRED',
        }),
      );
      return;
    }

    next();
  };
}

export function getAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new UnauthorizedError('Authentication required');
  }
  return req.auth;
}
