import crypto from 'node:crypto';
import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  AuthTokenPurpose,
  type ConsentMethod,
  EnrolmentStatus,
  GuardianLinkStatus,
  RoleCode,
  SelectionStatus,
  UserStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import { assertSeatsAvailable } from '../billing/billing.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import { hashPassword, verifyPassword } from '../../shared/auth/password.js';
import {
  generateNumericOtp,
  generateOpaqueToken,
  hashOpaqueToken,
  hashOtp,
  signAccessToken,
  timingSafeHexEqual,
} from '../../shared/auth/tokens.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/errors/app-error.js';
import type { AuthMessageSender } from '../../shared/notifications/auth-message-sender.js';
import {
  isCoordinatorFor,
  isPlatformRole,
  isSchoolAdminFor,
  isSuperAdmin,
  primaryRoleCode,
} from '../../shared/rbac/policies.js';

export interface RequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function sanitizeUser(user: {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  schoolId: string | null;
  campusId: string | null;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    schoolId: user.schoolId,
    campusId: user.campusId,
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt,
    phoneVerifiedAt: user.phoneVerifiedAt,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export class IdentityService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
    private readonly messageSender: AuthMessageSender,
  ) {}

  private async issueSessionTokens(
    userId: string,
    familyId: string,
    meta: RequestMeta,
    tx?: PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0],
  ) {
    const client = tx ?? this.prisma;
    const rawRefreshToken = generateOpaqueToken(32);
    const refreshTokenHash = hashOpaqueToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * DAY_MS);

    const session = await client.session.create({
      data: {
        userId,
        familyId,
        refreshTokenHash,
        expiresAt,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
    });

    const accessToken = signAccessToken(
      { sub: userId, sid: session.id },
      this.env.JWT_ACCESS_SECRET,
      this.env.JWT_ACCESS_EXPIRES_IN,
    );

    return { accessToken, refreshToken: rawRefreshToken, sessionId: session.id, expiresAt };
  }

  async register(
    input: {
      pathway: 'STUDENT' | 'FACULTY' | 'PARENT';
      fullName: string;
      email: string;
      password: string;
      phone?: string;
    },
    meta: RequestMeta,
  ) {
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictError('An account with this email already exists', {
        code: 'EMAIL_EXISTS',
      });
    }

    const passwordHash = await hashPassword(input.password);
    // CRITICAL SECURITY: Public signup NEVER grants school membership, roles, or academic permissions.
    // Users remain unassociated (schoolId: null, zero UserRole rows) until they accept a verified invitation.
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          fullName: input.fullName.trim(),
          phone: input.phone?.trim() ?? null,
          passwordHash,
          schoolId: null,
          campusId: null,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: null,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: created.id,
        actorRole: null,
        action: 'PUBLIC_SIGNUP_CREATED',
        entityType: 'User',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: {
          requestedPathway: input.pathway,
          schoolMembershipActive: false,
        },
      });

      return created;
    });

    await this.requestOtp(user.email);

    return {
      user: {
        ...sanitizeUser(user),
        schoolMembershipActive: false,
        requestedPathway: input.pathway,
        roles: [],
      },
      message:
        'Account created in a restricted state. Please verify your email and accept a valid school invitation to activate membership.',
    };
  }

  async login(email: string, password: string, meta: RequestMeta) {
    const normalizedEmail = email.trim().toLowerCase();
    const now = new Date();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        school: { select: { status: true } },
        userRoles: {
          where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          include: { role: true },
        },
      },
    });

    if (!user?.passwordHash || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.school && user.school.status === 'SUSPENDED') {
      throw new ForbiddenError('School is suspended', { code: 'SCHOOL_SUSPENDED' });
    }

    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const roleCodes = user.userRoles.map((ur) => ur.role.code);
    if (roleCodes.length > 0 && roleCodes.every((rc) => rc === RoleCode.COORDINATOR)) {
      throw new ForbiddenError('Coordinator login has been disabled.', {
        code: 'COORDINATOR_DISABLED',
      });
    }

    // Never issue a session or tokens before MFA verification when MFA is enabled.
    if (user.mfaEnabled) {
      const challengeToken = generateOpaqueToken(32);
      const tokenHash = hashOpaqueToken(challengeToken);
      const challengeExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
      await this.prisma.$transaction(async (tx) => {
        await tx.mfaChallenge.create({
          data: {
            userId: user.id,
            tokenHash,
            purpose: 'LOGIN',
            attempts: 0,
            maxAttempts: 5,
            expiresAt: challengeExpiresAt,
          },
        });
        await writeAuditEvent(tx, {
          schoolId: user.schoolId,
          actorId: user.id,
          actorRole: user.userRoles[0]?.role.code ?? null,
          action: 'AUTH_MFA_CHALLENGE_ISSUED',
          entityType: 'User',
          entityId: user.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      });
      return {
        mfaRequired: true as const,
        challengeToken,
        expiresAt: challengeExpiresAt.toISOString(),
      };
    }

    const familyId = crypto.randomUUID();
    const tokens = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now },
      });

      const issued = await this.issueSessionTokens(user.id, familyId, meta, tx);

      await writeAuditEvent(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        actorRole: user.userRoles[0]?.role.code ?? null,
        action: 'AUTH_LOGIN',
        entityType: 'Session',
        entityId: issued.sessionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return issued;
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      sessionId: tokens.sessionId,
      expiresAt: tokens.expiresAt.toISOString(),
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
  }

  /**
   * Atomically rotates a refresh token. Two concurrent calls with the same token
   * cannot both succeed because only one conditional updateMany returns count === 1.
   * Reuse of an already-rotated token revokes the entire session family.
   */
  async refresh(rawRefreshToken: string, meta: RequestMeta) {
    const tokenHash = hashOpaqueToken(rawRefreshToken);
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.session.findUnique({
        where: { refreshTokenHash: tokenHash },
        include: {
          user: {
            include: {
              userRoles: {
                where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
                include: { role: true },
              },
            },
          },
        },
      });

      if (!existing) {
        return { kind: 'invalid' as const };
      }

      if (existing.revokedAt !== null) {
        // Reuse detection: revoke entire token family
        await tx.session.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'TOKEN_REUSE_DETECTED' },
        });
        await writeAuditEvent(tx, {
          schoolId: existing.user.schoolId,
          actorId: existing.userId,
          actorRole: null,
          action: 'AUTH_REFRESH_REUSE_DETECTED',
          entityType: 'Session',
          entityId: existing.id,
          metadata: { familyId: existing.familyId },
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
        return { kind: 'reuse' as const };
      }

      if (existing.expiresAt <= now || existing.user.status !== UserStatus.ACTIVE) {
        return { kind: 'invalid' as const };
      }

      // Atomic compare-and-revoke: only one concurrent caller can win this update.
      const revoked = await tx.session.updateMany({
        where: {
          id: existing.id,
          refreshTokenHash: tokenHash,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now, revokedReason: 'ROTATED' },
      });

      if (revoked.count !== 1) {
        await tx.session.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'TOKEN_REUSE_DETECTED' },
        });
        return { kind: 'reuse' as const };
      }

      const issued = await this.issueSessionTokens(existing.userId, existing.familyId, meta, tx);

      return {
        kind: 'ok' as const,
        accessToken: issued.accessToken,
        refreshToken: issued.refreshToken,
        sessionId: issued.sessionId,
        expiresAt: issued.expiresAt.toISOString(),
        user: {
          id: existing.user.id,
          email: existing.user.email,
          fullName: existing.user.fullName,
          schoolId: existing.user.schoolId,
          campusId: existing.user.campusId,
          status: existing.user.status,
          roles: existing.user.userRoles.map((ur) => ur.role.code),
        },
      };
    });

    if (result.kind === 'reuse') {
      throw new UnauthorizedError('Refresh token reuse detected; session family revoked');
    }
    if (result.kind === 'invalid') {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    return {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      sessionId: result.sessionId,
      expiresAt: result.expiresAt,
      user: result.user,
    };
  }

  async logout(auth: AuthContext, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.session.updateMany({
        where: { id: auth.sessionId, userId: auth.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
      });
      await writeAuditEvent(tx, {
        schoolId: auth.schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'AUTH_LOGOUT',
        entityType: 'Session',
        entityId: auth.sessionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });
  }

  async revokeAllSessions(auth: AuthContext, meta: RequestMeta): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.session.updateMany({
        where: { userId: auth.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'USER_REVOKE_ALL' },
      });
      await writeAuditEvent(tx, {
        schoolId: auth.schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'AUTH_SESSIONS_REVOKE_ALL',
        entityType: 'User',
        entityId: auth.userId,
        metadata: { revokedCount: result.count },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      return result.count;
    });
  }

  async listOwnSessions(auth: AuthContext, page: number, pageSize: number) {
    const where = {
      userId: auth.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    };

    const [items, total] = await Promise.all([
      this.prisma.session.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          familyId: true,
          expiresAt: true,
          lastReauthAt: true,
          ipAddress: true,
          userAgent: true,
          createdAt: true,
        },
      }),
      this.prisma.session.count({ where }),
    ]);

    return { items, page, pageSize, total };
  }

  async revokeOwnSession(auth: AuthContext, sessionId: string, meta: RequestMeta): Promise<void> {
    const result = await this.prisma.session.updateMany({
      where: { id: sessionId, userId: auth.userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'USER_REVOKE' },
    });

    if (result.count === 0) {
      throw new NotFoundError('Active session not found');
    }

    await writeAuditEvent(this.prisma, {
      schoolId: auth.schoolId,
      actorId: auth.userId,
      actorRole: primaryRoleCode(auth),
      action: 'AUTH_SESSION_REVOKED',
      entityType: 'Session',
      entityId: sessionId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  async reauth(auth: AuthContext, password: string, meta: RequestMeta) {
    const user = await this.prisma.user.findUnique({ where: { id: auth.userId } });
    if (!user?.passwordHash || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedError('Re-authentication failed');
    }

    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid) {
      throw new UnauthorizedError('Invalid password');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.session.update({
        where: { id: auth.sessionId },
        data: { lastReauthAt: now },
      });
      await writeAuditEvent(tx, {
        schoolId: auth.schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'AUTH_REAUTHENTICATED',
        entityType: 'Session',
        entityId: auth.sessionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });

    return { reauthenticatedAt: now.toISOString() };
  }

  async inviteUser(
    actor: AuthContext,
    input: {
      email: string;
      fullName: string;
      role: RoleCode;
      schoolId?: string | null;
      campusId?: string | null;
      phone?: string;
      expiresAt?: string;
      reason?: string;
    },
    meta: RequestMeta,
  ) {
    const targetIsPlatformRole = isPlatformRole(input.role);
    const targetSchoolId = targetIsPlatformRole ? null : (input.schoolId ?? actor.schoolId);

    // Authorization checks
    if (isSuperAdmin(actor)) {
      if (targetIsPlatformRole && input.schoolId != null) {
        throw new BadRequestError('Platform roles (SUPER_ADMIN, SUPPORT) cannot have a schoolId');
      }
      if (!targetIsPlatformRole && !targetSchoolId) {
        throw new BadRequestError('schoolId is required for school-scoped roles');
      }
    } else {
      if (targetIsPlatformRole) {
        throw new ForbiddenError('Only SUPER_ADMIN can invite platform roles');
      }
      if (!targetSchoolId || !isSchoolAdminFor(actor, targetSchoolId)) {
        throw new ForbiddenError('You can only invite users within your own school');
      }
    }

    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new ConflictError('A user with this email already exists');
    }

    const role = await this.prisma.role.findUnique({ where: { code: input.role } });
    if (!role) {
      throw new NotFoundError('Role not found');
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const tokenExpiresAt = new Date(Date.now() + this.env.INVITE_TTL_HOURS * HOUR_MS);

    const user = await this.prisma.$transaction(async (tx) => {
      if (targetSchoolId) {
        await assertSeatsAvailable(tx, targetSchoolId, 1);
      }
      const created = await tx.user.create({
        data: {
          email: input.email,
          fullName: input.fullName,
          phone: input.phone ?? null,
          schoolId: targetSchoolId,
          campusId: input.campusId ?? null,
          status: UserStatus.INVITED,
        },
      });

      await tx.userRole.create({
        data: {
          userId: created.id,
          roleId: role.id,
          schoolId: targetSchoolId,
          campusId: input.campusId ?? null,
          grantedById: actor.userId,
          reason: input.reason ?? 'Initial invitation',
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        },
      });

      await tx.authToken.create({
        data: {
          userId: created.id,
          purpose: AuthTokenPurpose.INVITE,
          tokenHash,
          expiresAt: tokenExpiresAt,
          maxAttempts: 1,
        },
      });

      await writeAuditEvent(tx, {
        schoolId: targetSchoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'USER_INVITED',
        entityType: 'User',
        entityId: created.id,
        reason: input.reason ?? null,
        metadata: { role: input.role, email: input.email },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return created;
    });

    await this.messageSender.send({
      to: user.email,
      purpose: 'INVITE',
      token: rawToken,
      expiresAt: tokenExpiresAt,
    });

    return sanitizeUser(user);
  }

  /**
   * Atomically consumes an INVITE token, sets argon2 password, and activates the user.
   */
  async acceptInvite(
    input: { token: string; password: string; fullName?: string },
    meta: RequestMeta,
  ) {
    const tokenHash = hashOpaqueToken(input.token);
    const now = new Date();
    const passwordHash = await hashPassword(input.password);

    const user = await this.prisma.$transaction(async (tx) => {
      const authToken = await tx.authToken.findFirst({
        where: {
          tokenHash,
          purpose: AuthTokenPurpose.INVITE,
          consumedAt: null,
          expiresAt: { gt: now },
        },
      });

      if (!authToken) {
        throw new BadRequestError('Invalid or expired invitation token');
      }

      const consumed = await tx.authToken.updateMany({
        where: {
          id: authToken.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now, attempts: { increment: 1 } },
      });

      if (consumed.count !== 1) {
        throw new BadRequestError('Invitation token has already been used');
      }

      const updated = await tx.user.update({
        where: { id: authToken.userId },
        data: {
          passwordHash,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: now,
          ...(input.fullName ? { fullName: input.fullName } : {}),
        },
      });

      await writeAuditEvent(tx, {
        schoolId: updated.schoolId,
        actorId: updated.id,
        actorRole: null,
        action: 'USER_INVITE_ACCEPTED',
        entityType: 'User',
        entityId: updated.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return updated;
    });

    return sanitizeUser(user);
  }

  async requestOtp(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== UserStatus.ACTIVE) {
      // Generic response prevents account enumeration
      return;
    }

    const otp = generateNumericOtp(6);
    const tokenHash = hashOtp(otp, this.env.OTP_HMAC_SECRET);
    const expiresAt = new Date(Date.now() + this.env.OTP_TTL_MINUTES * MINUTE_MS);

    await this.prisma.$transaction(async (tx) => {
      // Invalidate any prior unconsumed OTPs for this user
      await tx.authToken.updateMany({
        where: {
          userId: user.id,
          purpose: AuthTokenPurpose.OTP_VERIFY,
          consumedAt: null,
        },
        data: { consumedAt: new Date() },
      });

      await tx.authToken.create({
        data: {
          userId: user.id,
          purpose: AuthTokenPurpose.OTP_VERIFY,
          tokenHash,
          expiresAt,
          maxAttempts: 5,
        },
      });
    });

    await this.messageSender.send({
      to: user.email,
      purpose: 'OTP_VERIFY',
      token: otp,
      expiresAt,
    });
  }

  async verifyOtp(email: string, otp: string, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new BadRequestError('Invalid or expired OTP');
    }

    const now = new Date();
    const expectedHash = hashOtp(otp, this.env.OTP_HMAC_SECRET);

    const result = await this.prisma.$transaction(async (tx) => {
      const token = await tx.authToken.findFirst({
        where: {
          userId: user.id,
          purpose: AuthTokenPurpose.OTP_VERIFY,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (!token || token.attempts >= token.maxAttempts) {
        return { kind: 'invalid' as const };
      }

      if (!timingSafeHexEqual(token.tokenHash, expectedHash)) {
        // Return instead of throwing so the transaction commits the attempt increment.
        await tx.authToken.updateMany({
          where: { id: token.id, consumedAt: null },
          data: { attempts: { increment: 1 } },
        });
        return { kind: 'invalid' as const };
      }

      const consumed = await tx.authToken.updateMany({
        where: {
          id: token.id,
          consumedAt: null,
          expiresAt: { gt: now },
          attempts: { lt: token.maxAttempts },
        },
        data: { consumedAt: now, attempts: { increment: 1 } },
      });

      if (consumed.count !== 1) {
        return { kind: 'reused' as const };
      }

      await tx.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: now },
      });

      await writeAuditEvent(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        actorRole: null,
        action: 'AUTH_OTP_VERIFIED',
        entityType: 'User',
        entityId: user.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return { kind: 'ok' as const };
    });

    if (result.kind === 'reused') {
      throw new BadRequestError('OTP has already been used');
    }
    if (result.kind === 'invalid') {
      throw new BadRequestError('Invalid or expired OTP');
    }
  }

  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== UserStatus.ACTIVE) {
      return;
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + this.env.RESET_TOKEN_TTL_MINUTES * MINUTE_MS);

    await this.prisma.authToken.create({
      data: {
        userId: user.id,
        purpose: AuthTokenPurpose.PASSWORD_RESET,
        tokenHash,
        expiresAt,
        maxAttempts: 1,
      },
    });

    await this.messageSender.send({
      to: user.email,
      purpose: 'PASSWORD_RESET',
      token: rawToken,
      expiresAt,
    });
  }

  async confirmPasswordReset(token: string, newPassword: string, meta: RequestMeta): Promise<void> {
    const tokenHash = hashOpaqueToken(token);
    const now = new Date();
    const passwordHash = await hashPassword(newPassword);

    await this.prisma.$transaction(async (tx) => {
      const authToken = await tx.authToken.findFirst({
        where: {
          tokenHash,
          purpose: AuthTokenPurpose.PASSWORD_RESET,
          consumedAt: null,
          expiresAt: { gt: now },
        },
      });

      if (!authToken) {
        throw new BadRequestError('Invalid or expired password reset token');
      }

      const consumed = await tx.authToken.updateMany({
        where: { id: authToken.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now, attempts: { increment: 1 } },
      });

      if (consumed.count !== 1) {
        throw new BadRequestError('Password reset token has already been used');
      }

      const user = await tx.user.update({
        where: { id: authToken.userId },
        data: { passwordHash },
      });

      // Revoke all active sessions on password reset
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'PASSWORD_RESET' },
      });

      await writeAuditEvent(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        actorRole: null,
        action: 'AUTH_PASSWORD_RESET',
        entityType: 'User',
        entityId: user.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });
  }

  async getMe(auth: AuthContext) {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      include: { school: { select: { name: true } } },
    });
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return {
      ...sanitizeUser(user),
      schoolName: user.school?.name ?? null,
      roles: auth.roles,
    };
  }

  async listUsers(auth: AuthContext, page: number, pageSize: number) {
    // SUPPORT gets no access to school user data until ticket-scoped access exists.
    // Teachers cannot read student/school user lists until class allocations exist.
    let where: { schoolId?: string } | null = null;
    if (isSuperAdmin(auth)) {
      where = {};
    } else if (auth.schoolId && isSchoolAdminFor(auth, auth.schoolId)) {
      where = { schoolId: auth.schoolId };
    }

    if (!where) {
      throw new ForbiddenError('Insufficient permissions to list users');
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items: users.map(sanitizeUser), page, pageSize, total };
  }

  async getUserById(auth: AuthContext, targetUserId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      include: {
        userRoles: {
          where: { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
          include: { role: true },
        },
      },
    });

    if (!target) {
      throw new NotFoundError('User not found');
    }

    // Own record is always allowed
    if (auth.userId === target.id) {
      return {
        ...sanitizeUser(target),
        roles: target.userRoles.map((ur) => ({
          id: ur.id,
          code: ur.role.code,
          schoolId: ur.schoolId,
          campusId: ur.campusId,
          expiresAt: ur.expiresAt,
        })),
      };
    }

    // SUPER_ADMIN can view users globally
    if (isSuperAdmin(auth)) {
      return {
        ...sanitizeUser(target),
        roles: target.userRoles.map((ur) => ({
          id: ur.id,
          code: ur.role.code,
          schoolId: ur.schoolId,
          campusId: ur.campusId,
          expiresAt: ur.expiresAt,
        })),
      };
    }

    // SCHOOL_ADMIN can view users in their own school only
    if (target.schoolId && isSchoolAdminFor(auth, target.schoolId)) {
      return {
        ...sanitizeUser(target),
        roles: target.userRoles.map((ur) => ({
          id: ur.id,
          code: ur.role.code,
          schoolId: ur.schoolId,
          campusId: ur.campusId,
          expiresAt: ur.expiresAt,
        })),
      };
    }

    // PARENT can view ONLY approved, consented linked learners
    if (target.schoolId && auth.roles.some((r) => r.code === 'PARENT')) {
      const link = await this.prisma.guardianLink.findFirst({
        where: {
          guardianUserId: auth.userId,
          studentUserId: target.id,
          schoolId: target.schoolId,
          status: GuardianLinkStatus.APPROVED,
          consents: {
            some: {
              granted: true,
              revokedAt: null,
            },
          },
        },
      });
      if (link) {
        return sanitizeUser(target);
      }
    }

    // TEACHER can view ONLY students actively enrolled in their allocated section AND taking the allocated subject
    if (target.schoolId && auth.roles.some((r) => r.code === 'TEACHER')) {
      const allocations = await this.prisma.teacherAllocation.findMany({
        where: {
          schoolId: target.schoolId,
          teacherUserId: auth.userId,
          status: AllocationStatus.ACTIVE,
        },
        select: { sectionId: true, subjectId: true },
      });

      if (allocations.length > 0) {
        const match = await this.prisma.enrolment.findFirst({
          where: {
            schoolId: target.schoolId,
            studentUserId: target.id,
            status: EnrolmentStatus.ACTIVE,
            OR: allocations.map((alloc) => ({
              sectionId: alloc.sectionId,
              subjectSelections: {
                some: {
                  subjectId: alloc.subjectId,
                  status: SelectionStatus.ACTIVE,
                },
              },
            })),
          },
          select: { id: true },
        });
        if (match) {
          return sanitizeUser(target);
        }
      }
    }

    // SUPPORT (until ticket-scoped access exists) and unallocated TEACHERs are denied.
    throw new ForbiddenError('You do not have permission to view this user');
  }

  async suspendUser(
    actor: AuthContext,
    targetUserId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    if (actor.userId === targetUserId) {
      throw new ForbiddenError('You cannot suspend your own account');
    }

    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new NotFoundError('User not found');
    }

    if (!isSuperAdmin(actor)) {
      if (!target.schoolId || !isSchoolAdminFor(actor, target.schoolId)) {
        throw new ForbiddenError('You cannot suspend users outside your school');
      }
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: { status: UserStatus.SUSPENDED },
      });

      const revoked = await tx.session.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'USER_SUSPENDED' },
      });

      await writeAuditEvent(tx, {
        schoolId: target.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'USER_SUSPENDED',
        entityType: 'User',
        entityId: target.id,
        reason,
        metadata: { revokedSessions: revoked.count },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return user;
    });

    return sanitizeUser(updated);
  }

  async reactivateUser(actor: AuthContext, userId: string, meta: RequestMeta) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      throw new NotFoundError('User not found');
    }
    if (target.isAnonymized) {
      throw new ConflictError('Anonymized users cannot be reactivated');
    }
    const isAdminForSchool = actor.roles.some(
      (r) => r.code === RoleCode.SCHOOL_ADMIN && r.schoolId === target.schoolId,
    );
    if (!isSuperAdmin(actor) && !isAdminForSchool) {
      throw new ForbiddenError('Not authorized to reactivate this user');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (target.schoolId) {
        await assertSeatsAvailable(tx, target.schoolId, 1);
      }
      const reactivated = await tx.user.update({
        where: { id: userId },
        data: { status: UserStatus.ACTIVE },
      });
      await writeAuditEvent(tx, {
        schoolId: target.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'USER_REACTIVATED',
        entityType: 'User',
        entityId: userId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      return reactivated;
    });

    return sanitizeUser(updated);
  }

  async assignRole(
    actor: AuthContext,
    targetUserId: string,
    input: {
      role: RoleCode;
      campusId?: string | null;
      expiresAt?: string;
      reason?: string;
    },
    meta: RequestMeta,
  ) {
    if (actor.userId === targetUserId) {
      throw new ForbiddenError('You cannot change your own roles');
    }

    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new NotFoundError('User not found');
    }

    const targetIsPlatformRole = isPlatformRole(input.role);

    if (isSuperAdmin(actor)) {
      if (targetIsPlatformRole && target.schoolId !== null) {
        throw new BadRequestError(
          'Platform roles (SUPER_ADMIN, SUPPORT) can only be assigned to users with null schoolId',
        );
      }
      if (!targetIsPlatformRole && target.schoolId === null) {
        throw new BadRequestError('School roles require a user belonging to a school');
      }
    } else {
      if (targetIsPlatformRole) {
        throw new ForbiddenError('SCHOOL_ADMIN cannot grant SUPER_ADMIN or SUPPORT');
      }
      if (!target.schoolId || !isSchoolAdminFor(actor, target.schoolId)) {
        throw new ForbiddenError('SCHOOL_ADMIN cannot modify roles outside their school');
      }
    }

    const role = await this.prisma.role.findUnique({ where: { code: input.role } });
    if (!role) {
      throw new NotFoundError('Role not found');
    }

    const assignment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.userRole.create({
        data: {
          userId: target.id,
          roleId: role.id,
          schoolId: target.schoolId,
          campusId: input.campusId ?? null,
          grantedById: actor.userId,
          reason: input.reason ?? null,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        },
        include: { role: true },
      });

      await writeAuditEvent(tx, {
        schoolId: target.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'USER_ROLE_ASSIGNED',
        entityType: 'UserRole',
        entityId: created.id,
        reason: input.reason ?? null,
        metadata: { targetUserId: target.id, role: input.role },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return created;
    });

    return {
      id: assignment.id,
      userId: assignment.userId,
      role: assignment.role.code,
      schoolId: assignment.schoolId,
      campusId: assignment.campusId,
      expiresAt: assignment.expiresAt,
      createdAt: assignment.createdAt,
    };
  }

  async revokeRole(
    actor: AuthContext,
    targetUserId: string,
    userRoleId: string,
    meta: RequestMeta,
  ): Promise<void> {
    if (actor.userId === targetUserId) {
      throw new ForbiddenError('You cannot change your own roles');
    }

    const existing = await this.prisma.userRole.findUnique({
      where: { id: userRoleId },
      include: { role: true, user: true },
    });

    if (!existing || existing.userId !== targetUserId) {
      throw new NotFoundError('Role assignment not found');
    }

    if (!isSuperAdmin(actor)) {
      if (isPlatformRole(existing.role.code)) {
        throw new ForbiddenError('SCHOOL_ADMIN cannot remove SUPER_ADMIN or SUPPORT');
      }
      if (!existing.user.schoolId || !isSchoolAdminFor(actor, existing.user.schoolId)) {
        throw new ForbiddenError('SCHOOL_ADMIN cannot modify roles outside their school');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.delete({ where: { id: existing.id } });
      await writeAuditEvent(tx, {
        schoolId: existing.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'USER_ROLE_REVOKED',
        entityType: 'UserRole',
        entityId: existing.id,
        metadata: { targetUserId, role: existing.role.code },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });
  }

  async createGuardianLink(
    actor: AuthContext,
    input: { guardianUserId: string; studentUserId: string; relationship: string },
    meta: RequestMeta,
  ) {
    const [guardian, student] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: input.guardianUserId } }),
      this.prisma.user.findUnique({ where: { id: input.studentUserId } }),
    ]);

    if (!guardian || !student) {
      throw new NotFoundError('Guardian or student user not found');
    }

    if (!guardian.schoolId || !student.schoolId || guardian.schoolId !== student.schoolId) {
      throw new ForbiddenError('Guardian and student must belong to the same school');
    }

    const schoolId = student.schoolId;
    if (
      !isSuperAdmin(actor) &&
      !isSchoolAdminFor(actor, schoolId) &&
      !isCoordinatorFor(actor, schoolId)
    ) {
      throw new ForbiddenError('Insufficient permissions to create guardian link');
    }

    return this.prisma.$transaction(async (tx) => {
      const link = await tx.guardianLink.create({
        data: {
          schoolId,
          guardianUserId: guardian.id,
          studentUserId: student.id,
          relationship: input.relationship,
          status: GuardianLinkStatus.PENDING,
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'GUARDIAN_LINK_CREATED',
        entityType: 'GuardianLink',
        entityId: link.id,
        metadata: { guardianUserId: guardian.id, studentUserId: student.id },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return link;
    });
  }

  async setGuardianLinkStatus(
    actor: AuthContext,
    linkId: string,
    status: 'APPROVED' | 'REVOKED',
    meta: RequestMeta,
  ) {
    const existing = await this.prisma.guardianLink.findUnique({ where: { id: linkId } });
    if (!existing) {
      throw new NotFoundError('Guardian link not found');
    }

    if (
      !isSuperAdmin(actor) &&
      !isSchoolAdminFor(actor, existing.schoolId) &&
      !isCoordinatorFor(actor, existing.schoolId)
    ) {
      throw new ForbiddenError('Insufficient permissions to update guardian link');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.guardianLink.update({
        where: { id: linkId },
        data:
          status === 'APPROVED'
            ? { status: GuardianLinkStatus.APPROVED, approvedById: actor.userId, approvedAt: now }
            : { status: GuardianLinkStatus.REVOKED, revokedAt: now },
      });

      await writeAuditEvent(tx, {
        schoolId: existing.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: status === 'APPROVED' ? 'GUARDIAN_LINK_APPROVED' : 'GUARDIAN_LINK_REVOKED',
        entityType: 'GuardianLink',
        entityId: linkId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return updated;
    });
  }

  async recordConsent(
    actor: AuthContext,
    linkId: string,
    input: {
      purpose: string;
      policyVersion: string;
      granted: boolean;
      method?: ConsentMethod;
      evidenceRef?: string;
    },
    meta: RequestMeta,
  ) {
    const link = await this.prisma.guardianLink.findUnique({ where: { id: linkId } });
    if (!link) {
      throw new NotFoundError('Guardian link not found');
    }

    const isGuardianSelf = actor.userId === link.guardianUserId;
    const allowed =
      isSuperAdmin(actor) || isSchoolAdminFor(actor, link.schoolId) || isGuardianSelf;

    if (!allowed) {
      throw new ForbiddenError('Insufficient permissions to record consent');
    }

    // When an admin records consent on behalf of a parent, method and evidenceRef are required.
    if (!isGuardianSelf && (!input.method || !input.evidenceRef?.trim())) {
      throw new BadRequestError(
        'method and evidenceRef are required when recording consent on behalf of a parent',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.consentRecord.create({
        data: {
          schoolId: link.schoolId,
          guardianLinkId: link.id,
          purpose: input.purpose,
          policyVersion: input.policyVersion,
          granted: input.granted,
          method: input.method ?? null,
          evidenceRef: input.evidenceRef?.trim() ?? null,
          grantedAt: input.granted ? now : null,
          revokedAt: input.granted ? null : now,
          capturedById: actor.userId,
        },
      });

      // Phase 8B-1: withdrawing LIVE_RECORDING consent stops active recording AND blocks past recordings too
      if (input.purpose === 'LIVE_RECORDING' && !input.granted) {
        const affectedClasses = await tx.liveClassParticipant.findMany({
          where: { userId: link.studentUserId },
          select: { liveClassId: true },
        });
        const classIds = affectedClasses.map((c) => c.liveClassId);
        if (classIds.length > 0) {
          await tx.liveClass.updateMany({
            where: { id: { in: classIds }, recordingEnabled: true },
            data: { recordingEnabled: false },
          });
          await tx.liveClassRecording.updateMany({
            where: {
              liveClassId: { in: classIds },
              status: { in: ['RECORDING', 'AVAILABLE', 'STOPPED_CONSENT_MISSING'] },
            },
            data: {
              status: 'BLOCKED_CONSENT_WITHDRAWN',
              stoppedReason: 'Guardian withdrew LIVE_RECORDING consent',
              stoppedAt: now,
            },
          });
        }
      }

      await writeAuditEvent(tx, {
        schoolId: link.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: input.granted ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED',
        entityType: 'ConsentRecord',
        entityId: record.id,
        metadata: {
          guardianLinkId: link.id,
          purpose: input.purpose,
          onBehalfOfParent: !isGuardianSelf,
          method: input.method ?? null,
          evidenceRef: input.evidenceRef?.trim() ?? null,
        },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return record;
    });
  }

  async listConsentedLearners(auth: AuthContext) {
    const links = await this.prisma.guardianLink.findMany({
      where: {
        guardianUserId: auth.userId,
        status: GuardianLinkStatus.APPROVED,
        consents: {
          some: {
            granted: true,
            revokedAt: null,
          },
        },
      },
      include: {
        student: true,
      },
    });

    return {
      items: links.map((l) => ({
        linkId: l.id,
        relationship: l.relationship,
        student: sanitizeUser(l.student),
      })),
    };
  }
}
