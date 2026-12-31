import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { UnauthorizedError } from '../errors/app-error.js';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
}

/**
 * Signs an access JWT carrying ONLY subject (user id) and session id.
 * Roles and user status are intentionally NOT stored in the token and are
 * loaded from PostgreSQL on every request.
 */
export function signAccessToken(
  payload: AccessTokenPayload,
  secret: string,
  expiresIn: string,
): string {
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: expiresIn as SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: payload.sub, sid: payload.sid }, secret, options);
}

export function verifyAccessToken(token: string, secret: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (
      typeof decoded !== 'object' ||
      typeof decoded.sub !== 'string' ||
      typeof (decoded as Record<string, unknown>)['sid'] !== 'string'
    ) {
      throw new UnauthorizedError('Invalid access token payload');
    }
    return {
      sub: decoded.sub,
      sid: (decoded as Record<string, unknown>)['sid'] as string,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      throw err;
    }
    throw new UnauthorizedError('Invalid or expired access token');
  }
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  return crypto.randomInt(0, max).toString().padStart(digits, '0');
}

/**
 * Hashes an OTP with HMAC-SHA256 using a dedicated server secret
 * separate from JWT_ACCESS_SECRET.
 */
export function hashOtp(otp: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(otp).digest('hex');
}

export function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}
