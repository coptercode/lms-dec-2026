import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { RoleCode, UserStatus, type PrismaClient } from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import { isAllowedOrigin, isCookieAuthMode, setAuthCookies } from '../../shared/auth/cookies.js';
import {
  type AuthContext,
  createRequireAuth,
  createRequireRecentReauth,
} from '../../shared/auth/middleware.js';
import {
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from '../../shared/auth/mfa.js';
import { generateOpaqueToken, hashOpaqueToken, signAccessToken } from '../../shared/auth/tokens.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/errors/app-error.js';
import { isSuperAdmin } from '../../shared/rbac/policies.js';

const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
const challengeVerifySchema = z.object({
  challengeToken: z.string().min(10),
  code: z.string().regex(/^\d{6}$/),
});
const recoverSchema = z.object({
  recoveryCode: z.string().min(6).max(32),
});
const adminResetSchema = z.object({
  reason: z.string().min(5).max(500),
});

function getAuth(req: Request): AuthContext {
  if (!req.auth) throw new UnauthorizedError('Authentication required');
  return req.auth;
}

function getMfaKey(env: Env): string {
  if (env.MFA_ENCRYPTION_KEY) return env.MFA_ENCRYPTION_KEY;
  if (env.NODE_ENV === 'production') {
    throw new ForbiddenError('MFA_ENCRYPTION_KEY is not configured');
  }
  return env.OTP_HMAC_SECRET;
}

export function createMfaRouters(prisma: PrismaClient, env: Env) {
  const requireAuth = createRequireAuth(prisma, env);
  const requireReauth = createRequireRecentReauth(env);
  const mfaKey = getMfaKey(env);

  const mfaRouter = Router();

  // Issue a short-lived, single-use MFA login challenge (called by tests/clients after primary auth)
  mfaRouter.post('/challenge', requireAuth, async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const user = await prisma.user.findUnique({ where: { id: auth.userId } });
      if (!user?.mfaEnabled) {
        throw new ConflictError('MFA is not enabled on this account');
      }
      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashOpaqueToken(rawToken);
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
      await prisma.mfaChallenge.create({
        data: {
          userId: auth.userId,
          tokenHash,
          purpose: 'LOGIN',
          attempts: 0,
          maxAttempts: 5,
          expiresAt,
        },
      });
      res.status(201).json({ challengeToken: rawToken, expiresAt });
    } catch (err) {
      next(err);
    }
  });

  // Verify a single-use MFA challenge (atomic consume, attempt limit, expiry, replay guard)
  mfaRouter.post('/verify', async (req, res, next) => {
    try {
      const parsed = challengeVerifySchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));

      const tokenHash = hashOpaqueToken(parsed.data.challengeToken);
      const now = new Date();
      const challenge = await prisma.mfaChallenge.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (!challenge || challenge.consumedAt !== null || challenge.expiresAt <= now) {
        throw new UnauthorizedError('MFA challenge is invalid, expired, or already used');
      }
      if (challenge.attempts >= challenge.maxAttempts) {
        throw new ForbiddenError('MFA challenge locked after maximum attempts');
      }
      if (!challenge.user.mfaSecretEncrypted) {
        throw new ConflictError('MFA secret missing');
      }

      const secret = decryptMfaSecret(challenge.user.mfaSecretEncrypted, mfaKey);
      const check = verifyTotpCode(secret, parsed.data.code, challenge.user.lastTotpStep, now.getTime());
      if (!check.valid || check.step === null) {
        await prisma.mfaChallenge.update({
          where: { id: challenge.id },
          data: { attempts: { increment: 1 } },
        });
        throw new UnauthorizedError('Invalid or replayed MFA code');
      }

      const cookieMode = isCookieAuthMode(req);
      if (cookieMode && !isAllowedOrigin(req, env)) {
        throw new ForbiddenError('Origin is not allowed', { code: 'INVALID_ORIGIN' });
      }

      const issued = await prisma.$transaction(async (tx) => {
        const updated = await tx.mfaChallenge.updateMany({
          where: {
            id: challenge.id,
            consumedAt: null,
            expiresAt: { gt: now },
            attempts: { lt: challenge.maxAttempts },
          },
          data: { consumedAt: now },
        });
        if (updated.count !== 1) return null;

        const user = await tx.user.update({
          where: { id: challenge.userId },
          data: { lastTotpStep: check.step, lastLoginAt: now },
          include: {
            userRoles: {
              where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
              include: { role: true },
            },
          },
        });
        if (user.status !== UserStatus.ACTIVE) {
          throw new ForbiddenError('Account is not active');
        }

        const familyId = crypto.randomUUID();
        const rawRefreshToken = generateOpaqueToken(32);
        const refreshTokenHash = hashOpaqueToken(rawRefreshToken);
        const sessionExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
        const session = await tx.session.create({
          data: {
            userId: user.id,
            familyId,
            refreshTokenHash,
            expiresAt: sessionExpiresAt,
            ipAddress: req.ip ?? null,
            userAgent: req.header('user-agent') ?? null,
          },
        });
        const accessToken = signAccessToken(
          { sub: user.id, sid: session.id },
          env.JWT_ACCESS_SECRET,
          env.JWT_ACCESS_EXPIRES_IN,
        );

        await writeAuditEvent(tx, {
          schoolId: user.schoolId,
          actorId: user.id,
          actorRole: user.userRoles[0]?.role.code ?? 'USER',
          action: 'MFA_CHALLENGE_VERIFIED',
          entityType: 'User',
          entityId: user.id,
        });

        return {
          accessToken,
          refreshToken: rawRefreshToken,
          sessionId: session.id,
          expiresAt: sessionExpiresAt.toISOString(),
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            schoolId: user.schoolId,
            campusId: user.campusId,
            status: user.status,
            roles: user.userRoles.map((ur) => ur.role.code),
          },
        };
      });

      if (!issued) {
        throw new ConflictError('MFA challenge was already consumed');
      }

      if (cookieMode) {
        const csrfToken = setAuthCookies(res, env, {
          accessToken: issued.accessToken,
          refreshToken: issued.refreshToken,
          sessionId: issued.sessionId,
        });
        // In cookie mode, NEVER return tokens in the JSON response body.
        res.status(200).json({
          verified: true,
          userId: challenge.userId,
          user: issued.user,
          csrfToken,
        });
        return;
      }

      res.status(200).json({
        verified: true,
        userId: challenge.userId,
        accessToken: issued.accessToken,
        refreshToken: issued.refreshToken,
        expiresAt: issued.expiresAt,
        user: issued.user,
      });
    } catch (err) {
      next(err);
    }
  });

  // Enroll TOTP secret (returns secret + recovery codes once)
  mfaRouter.post('/enroll', requireAuth, async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const secret = generateTotpSecret();
      const recoveryCodes = generateRecoveryCodes(8);
      const encrypted = encryptMfaSecret(secret, mfaKey);
      const recoveryHashes = recoveryCodes.map((c) => hashRecoveryCode(c, mfaKey));

      await prisma.user.update({
        where: { id: auth.userId },
        data: {
          mfaSecretEncrypted: encrypted,
          mfaRecoveryCodesHashJson: recoveryHashes,
          mfaEnabled: false,
        },
      });
      res.status(201).json({ secret, recoveryCodes });
    } catch (err) {
      next(err);
    }
  });

  // Confirm enrollment with a valid TOTP code
  mfaRouter.post('/confirm', requireAuth, async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const parsed = codeSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));

      const user = await prisma.user.findUnique({ where: { id: auth.userId } });
      if (!user?.mfaSecretEncrypted) {
        throw new BadRequestError('Call /enroll before /confirm');
      }
      const secret = decryptMfaSecret(user.mfaSecretEncrypted, mfaKey);
      const check = verifyTotpCode(secret, parsed.data.code, user.lastTotpStep);
      if (!check.valid || check.step === null) {
        throw new UnauthorizedError('Invalid MFA code');
      }

      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: auth.userId },
          data: { mfaEnabled: true, mfaEnrolledAt: new Date(), lastTotpStep: check.step },
        });
        await writeAuditEvent(tx, {
          schoolId: auth.schoolId,
          actorId: auth.userId,
          actorRole: auth.roles[0]?.code ?? 'USER',
          action: 'MFA_ENROLLED',
          entityType: 'User',
          entityId: auth.userId,
        });
      });
      res.status(200).json({ mfaEnabled: true });
    } catch (err) {
      next(err);
    }
  });

  // Audited self-recovery for lost MFA device using a one-time recovery code
  mfaRouter.post('/recover', requireAuth, async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const parsed = recoverSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));

      const user = await prisma.user.findUnique({ where: { id: auth.userId } });
      if (!user?.mfaEnabled) {
        throw new ConflictError('MFA is not enabled on this account');
      }

      const providedHash = hashRecoveryCode(parsed.data.recoveryCode, mfaKey);
      const hashes = (user.mfaRecoveryCodesHashJson as string[] | null) ?? [];
      if (!hashes.includes(providedHash)) {
        throw new UnauthorizedError('Invalid recovery code');
      }

      const remaining = hashes.filter((h) => h !== providedHash);
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: auth.userId },
          data: {
            mfaEnabled: false,
            mfaSecretEncrypted: null,
            mfaRecoveryCodesHashJson: remaining,
            lastTotpStep: null,
          },
        });
        await tx.session.updateMany({
          where: { userId: auth.userId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'MFA_DEVICE_RECOVERED' },
        });
        await writeAuditEvent(tx, {
          schoolId: auth.schoolId,
          actorId: auth.userId,
          actorRole: auth.roles[0]?.code ?? 'USER',
          action: 'MFA_DEVICE_RECOVERED_BY_CODE',
          entityType: 'User',
          entityId: auth.userId,
          metadata: { remainingRecoveryCodes: remaining.length },
        });
      });
      res.status(200).json({ recovered: true, mfaEnabled: false, sessionsRevoked: true });
    } catch (err) {
      next(err);
    }
  });

  // Disable MFA (requires recent step-up reauth + valid TOTP code)
  mfaRouter.post('/disable', requireAuth, requireReauth, async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const parsed = codeSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));

      const user = await prisma.user.findUnique({ where: { id: auth.userId } });
      if (!user?.mfaEnabled || !user.mfaSecretEncrypted) {
        throw new ConflictError('MFA is not enabled');
      }
      const secret = decryptMfaSecret(user.mfaSecretEncrypted, mfaKey);
      const check = verifyTotpCode(secret, parsed.data.code, user.lastTotpStep);
      if (!check.valid) throw new UnauthorizedError('Invalid MFA code');

      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: auth.userId },
          data: {
            mfaEnabled: false,
            mfaSecretEncrypted: null,
            mfaRecoveryCodesHashJson: [],
            lastTotpStep: null,
          },
        });
        await writeAuditEvent(tx, {
          schoolId: auth.schoolId,
          actorId: auth.userId,
          actorRole: auth.roles[0]?.code ?? 'USER',
          action: 'MFA_DISABLED',
          entityType: 'User',
          entityId: auth.userId,
        });
      });
      res.status(200).json({ mfaEnabled: false });
    } catch (err) {
      next(err);
    }
  });

  // Audited admin recovery for lost MFA device (SUPER_ADMIN only, not self, requires reauth + reason)
  const adminMfaResetRouter = Router();
  adminMfaResetRouter.use(requireAuth, requireReauth);
  adminMfaResetRouter.post('/:userId/mfa-reset', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      if (!isSuperAdmin(auth)) {
        throw new ForbiddenError('Only SUPER_ADMIN may reset another user MFA device');
      }
      const targetUserId = req.params.userId;
      if (typeof targetUserId !== 'string' || targetUserId.trim().length === 0) {
        throw new BadRequestError('Missing userId parameter');
      }
      if (targetUserId === auth.userId) {
        throw new ForbiddenError('Use recovery codes to recover your own MFA device');
      }
      const parsed = adminResetSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));

      const target = await prisma.user.findUnique({ where: { id: targetUserId } });
      if (!target) throw new NotFoundError('User not found');

      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: targetUserId },
          data: {
            mfaEnabled: false,
            mfaSecretEncrypted: null,
            mfaRecoveryCodesHashJson: [],
            lastTotpStep: null,
          },
        });
        await tx.session.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'MFA_RESET_BY_ADMIN' },
        });
        await writeAuditEvent(tx, {
          schoolId: target.schoolId,
          actorId: auth.userId,
          actorRole: RoleCode.SUPER_ADMIN,
          action: 'MFA_RESET_BY_ADMIN',
          entityType: 'User',
          entityId: targetUserId,
          reason: parsed.data.reason,
        });
      });
      res.status(200).json({ reset: true, targetUserId, sessionsRevoked: true });
    } catch (err) {
      next(err);
    }
  });

  return { mfaRouter, adminMfaResetRouter };
}
