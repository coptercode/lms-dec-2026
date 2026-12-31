import crypto from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import type { Env } from '../config/env.js';

export const ACCESS_COOKIE = 'lms_access';
export const REFRESH_COOKIE = 'lms_refresh';
export const CSRF_COOKIE = 'lms_csrf';
export const CSRF_HEADER = 'x-csrf-token';
export const AUTH_MODE_HEADER = 'x-auth-mode';

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function isCookieAuthMode(req: Request): boolean {
  return req.header(AUTH_MODE_HEADER)?.toLowerCase() === 'cookie';
}

export function computeSessionCsrfToken(sessionId: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`csrf:${sessionId}`, 'utf8')
    .digest('base64url');
}

export function verifySessionCsrfToken(
  providedHeader: string | undefined,
  providedCookie: string | undefined,
  sessionId: string,
  secret: string,
): boolean {
  if (!providedHeader || !providedCookie) return false;
  const expected = computeSessionCsrfToken(sessionId, secret);
  const a = Buffer.from(providedHeader, 'utf8');
  const b = Buffer.from(providedCookie, 'utf8');
  const c = Buffer.from(expected, 'utf8');
  if (a.length !== c.length || b.length !== c.length) return false;
  return crypto.timingSafeEqual(a, c) && crypto.timingSafeEqual(b, c);
}

export function setAuthCookies(
  res: Response,
  env: Env,
  params: { accessToken: string; refreshToken: string; sessionId: string },
): string {
  const secure = env.NODE_ENV === 'production';
  const baseOpts: CookieOptions = {
    sameSite: 'lax',
    secure,
  };
  const csrfToken = computeSessionCsrfToken(params.sessionId, env.OTP_HMAC_SECRET);

  res.cookie(ACCESS_COOKIE, params.accessToken, {
    ...baseOpts,
    httpOnly: true,
    path: '/',
    maxAge: 15 * 60 * 1000,
  });
  res.cookie(REFRESH_COOKIE, params.refreshToken, {
    ...baseOpts,
    httpOnly: true,
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
  res.cookie(CSRF_COOKIE, csrfToken, {
    ...baseOpts,
    httpOnly: false,
    path: '/',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });

  return csrfToken;
}

export function clearAuthCookies(res: Response, env: Env): void {
  const secure = env.NODE_ENV === 'production';
  res.clearCookie(ACCESS_COOKIE, { path: '/', sameSite: 'lax', secure });
  res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth', sameSite: 'lax', secure });
  res.clearCookie(CSRF_COOKIE, { path: '/', sameSite: 'lax', secure });
}

export function isAllowedOrigin(req: Request, env: Env): boolean {
  const origin = req.header('origin');
  if (!origin) return true; // non-browser / same-origin CLI requests without Origin
  return env.CORS_ORIGINS.includes(origin);
}
