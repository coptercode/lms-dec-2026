const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../../config/prisma');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { encryptField, decryptField } = require('../../utils/crypto');
const {
  generateSecret,
  verifyTotpCode,
  buildOtpauthUri,
  hashRecoveryCode,
  generateRecoveryCodes,
} = require('../../utils/totp');
const { logAudit } = require('../../utils/audit');
const { isActiveRole } = require('../../constants/roles');
const { getEmailProvider } = require('../notifications/providers');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function generateResetToken() {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return { rawToken, tokenHash: hashResetToken(rawToken) };
}

async function issuePasswordResetToken(user, { purpose = 'password_reset', createdById = null, ttlHours = 1, emailProvider = null } = {}) {
  const { rawToken, tokenHash } = generateResetToken();
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, purpose, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        purpose,
        expiresAt,
        createdById,
      },
    });
  });

  const isActivation = purpose === 'activation';
  const actionUrl = isActivation
    ? `${env.appUrl}/activate?mode=activation&token=${encodeURIComponent(rawToken)}`
    : `${env.appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const expiryText = expiresAt.toUTCString();
  const textBody = isActivation
    ? `Your LMS account is ready. Activate it and set your password using this link:\n\n${actionUrl}\n\nThis link expires on ${expiryText}.`
    : `A password reset was requested for your LMS account. Reset your password using this link:\n\n${actionUrl}\n\nThis link expires on ${expiryText}. If you did not request this, you can safely ignore this email.`;
  const htmlBody = isActivation
    ? `<p>Your <strong>Multi-Board LMS</strong> account is ready.</p><p><a href="${escapeHtml(actionUrl)}">Activate your account and set your password</a></p><p style="word-break:break-all;color:#475569;font-size:12px;">${escapeHtml(actionUrl)}</p><p>This link expires on ${escapeHtml(expiryText)}.</p>`
    : `<p>A password reset was requested for your <strong>Multi-Board LMS</strong> account.</p><p><a href="${escapeHtml(actionUrl)}">Reset your password</a></p><p style="word-break:break-all;color:#475569;font-size:12px;">${escapeHtml(actionUrl)}</p><p>This link expires on ${escapeHtml(expiryText)}. If you did not request this, you can safely ignore this email.</p>`;

  let deliveryStatus = 'skipped';
  try {
    const provider = emailProvider || getEmailProvider();
    const result = await provider.send({
      to: user.email,
      subject: isActivation ? 'Activate your LMS account' : 'Reset your LMS password',
      body: textBody,
      html: htmlBody,
      metadata: { purpose, expiresAt: expiresAt.toISOString(), tokenIssued: true },
    });
    deliveryStatus = result?.status || 'skipped';
  } catch {
    deliveryStatus = 'failed';
  }

  // Never log or return rawToken in API responses
  return {
    expiresAt,
    deliveryStatus,
  };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    schoolId: user.schoolId,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    phone: decryptField(user.phone),
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    studentProfile: user.studentProfile || null,
    teacherProfile: user.teacherProfile || null,
    createdAt: user.createdAt,
  };
}

function generateRefreshToken() {
  const rawToken = crypto.randomBytes(48).toString('base64url');
  return { rawToken, tokenHash: hashResetToken(rawToken) };
}

function issueAccessToken(user, sessionId) {
  return jwt.sign(
    {
      userId: user.id,
      role: user.role,
      schoolId: user.schoolId,
      tokenVersion: user.tokenVersion,
      ...(sessionId ? { sessionId } : {}),
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function sanitizeSession(session, currentSessionId = null) {
  return {
    id: session.id,
    familyId: session.familyId,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
    lastReauthAt: session.lastReauthAt,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    revokedReason: session.revokedReason,
    isCurrent: currentSessionId ? session.id === currentSessionId : false,
  };
}

async function createSessionRecord(tx, { userId, familyId = crypto.randomUUID(), ipAddress = null, userAgent = null, lastReauthAt = null }) {
  const { rawToken, tokenHash } = generateRefreshToken();
  const ttlMs = (env.refreshTokenTtlDays || 30) * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const session = await tx.session.create({
    data: {
      userId,
      familyId,
      refreshTokenHash: tokenHash,
      expiresAt,
      lastReauthAt,
      ipAddress: ipAddress ? String(ipAddress).slice(0, 100) : null,
      userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
    },
  });
  return { session, rawToken };
}

async function login({ email, password, ipAddress, userAgent = null }) {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: {
      school: { select: { id: true, isActive: true } },
      studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true } },
      teacherProfile: { select: { id: true, employeeCode: true } },
    },
  });

  if (!user || !user.isActive) {
    throw new AppError(401, 'Invalid email or password');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    await logAudit({
      schoolId: user.schoolId,
      userId: user.id,
      action: 'AUTH_LOGIN_FAILED',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
    });
    throw new AppError(401, 'Invalid email or password');
  }

  if (!isActiveRole(user.role)) {
    await logAudit({
      schoolId: user.schoolId,
      userId: user.id,
      action: 'AUTH_LOGIN_FAILED',
      entityType: 'User',
      entityId: user.id,
      metadata: { reason: 'role_retired', role: user.role },
      ipAddress,
    });
    throw new AppError(403, 'This role has been retired and can no longer access the platform');
  }

  if (user.role !== 'super_admin' && user.schoolId && (!user.school || !user.school.isActive)) {
    await logAudit({
      schoolId: user.schoolId,
      userId: user.id,
      action: 'AUTH_LOGIN_FAILED',
      entityType: 'User',
      entityId: user.id,
      metadata: { reason: 'school_inactive' },
      ipAddress,
    });
    throw new AppError(403, 'School account is inactive');
  }

  // If opt-in TOTP MFA is enabled, issue a single-use challenge instead of minting tokens
  if (user.mfaEnabled && user.mfaSecretEncrypted) {
    const rawChallenge = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashResetToken(rawChallenge);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await prisma.mfaChallenge.create({
      data: {
        userId: user.id,
        tokenHash,
        purpose: 'login',
        attempts: 0,
        maxAttempts: 5,
        expiresAt,
      },
    });
    await logAudit({
      schoolId: user.schoolId,
      userId: user.id,
      actorRole: user.role,
      action: 'AUTH_MFA_CHALLENGE_ISSUED',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
      userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
    });
    return {
      mfaRequired: true,
      challengeToken: rawChallenge,
      expiresAt,
    };
  }

  const now = new Date();
  const { updated, session, refreshToken } = await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now },
      include: {
        studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true } },
        teacherProfile: { select: { id: true, employeeCode: true } },
      },
    });
    const createdSession = await createSessionRecord(tx, {
      userId: user.id,
      ipAddress,
      userAgent,
      lastReauthAt: now,
    });
    return {
      updated: updatedUser,
      session: createdSession.session,
      refreshToken: createdSession.rawToken,
    };
  });

  const token = issueAccessToken(user, session.id);

  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    actorRole: user.role,
    action: 'AUTH_LOGIN_SUCCESS',
    entityType: 'User',
    entityId: user.id,
    metadata: { sessionId: session.id },
    ipAddress,
    userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
  });

  return {
    token,
    refreshToken,
    session: sanitizeSession(session, session.id),
    user: sanitizeUser(updated),
  };
}

async function refreshSession({ refreshToken, ipAddress, userAgent = null }) {
  if (!refreshToken) {
    throw new AppError(401, 'Refresh token is required');
  }
  const tokenHash = hashResetToken(refreshToken);
  const existing = await prisma.session.findUnique({
    where: { refreshTokenHash: tokenHash },
    include: {
      user: {
        include: {
          school: { select: { id: true, isActive: true } },
          studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true } },
          teacherProfile: { select: { id: true, employeeCode: true } },
        },
      },
    },
  });

  if (!existing) {
    throw new AppError(401, 'Invalid refresh token');
  }

  const now = new Date();
  const safeUserAgent = userAgent ? String(userAgent).slice(0, 500) : null;

  // Reuse detection: presenting any already-revoked/rotated token revokes the entire session family
  if (existing.revokedAt !== null) {
    await prisma.session.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'reuse_detected' },
    });
    await logAudit({
      schoolId: existing.user?.schoolId || null,
      userId: existing.userId,
      actorRole: existing.user?.role || null,
      action: 'AUTH_SESSION_REUSE_DETECTED',
      entityType: 'Session',
      entityId: existing.id,
      reason: 'revoked_refresh_token_reused',
      metadata: { familyId: existing.familyId },
      ipAddress,
      userAgent: safeUserAgent,
    });
    throw new AppError(401, 'Refresh token reuse detected; session family revoked');
  }

  if (existing.expiresAt <= now) {
    await prisma.session.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'expired' },
    });
    throw new AppError(401, 'Refresh token expired');
  }

  const user = existing.user;
  if (!user || !user.isActive) {
    await prisma.session.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'user_inactive' },
    });
    throw new AppError(401, 'Account is inactive or does not exist');
  }
  if (!isActiveRole(user.role)) {
    await prisma.session.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'role_retired' },
    });
    throw new AppError(403, 'This role has been retired and can no longer access the platform');
  }
  if (user.role !== 'super_admin' && user.schoolId && (!user.school || !user.school.isActive)) {
    await prisma.session.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'school_inactive' },
    });
    throw new AppError(403, 'School account is inactive');
  }

  // Atomic rotation with conditional claim to defeat concurrent replay attacks
  const rotation = await prisma.$transaction(async (tx) => {
    const claimed = await tx.session.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'rotated' },
    });
    if (claimed.count === 0) {
      await tx.session.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'reuse_detected' },
      });
      return { reused: true };
    }
    const created = await createSessionRecord(tx, {
      userId: user.id,
      familyId: existing.familyId,
      ipAddress,
      userAgent: safeUserAgent,
      lastReauthAt: existing.lastReauthAt,
    });
    await tx.session.update({
      where: { id: existing.id },
      data: { replacedBySessionId: created.session.id },
    });
    return { reused: false, session: created.session, refreshToken: created.rawToken };
  });

  if (rotation.reused) {
    await logAudit({
      schoolId: user.schoolId,
      userId: user.id,
      actorRole: user.role,
      action: 'AUTH_SESSION_REUSE_DETECTED',
      entityType: 'Session',
      entityId: existing.id,
      reason: 'concurrent_refresh_replay',
      metadata: { familyId: existing.familyId },
      ipAddress,
      userAgent: safeUserAgent,
    });
    throw new AppError(401, 'Refresh token reuse detected; session family revoked');
  }

  const token = issueAccessToken(user, rotation.session.id);

  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    actorRole: user.role,
    action: 'AUTH_TOKEN_REFRESHED',
    entityType: 'Session',
    entityId: rotation.session.id,
    metadata: { familyId: existing.familyId, previousSessionId: existing.id },
    ipAddress,
    userAgent: safeUserAgent,
  });

  return {
    token,
    refreshToken: rotation.refreshToken,
    session: sanitizeSession(rotation.session, rotation.session.id),
    user: sanitizeUser(user),
  };
}

async function logout({ user, currentSessionId = null, refreshToken = null, ipAddress = null, userAgent = null }) {
  const now = new Date();
  let targetId = currentSessionId;
  if (!targetId && refreshToken) {
    const found = await prisma.session.findUnique({
      where: { refreshTokenHash: hashResetToken(refreshToken) },
      select: { id: true, userId: true },
    });
    if (found && found.userId === user.id) {
      targetId = found.id;
    }
  }
  if (targetId) {
    await prisma.session.updateMany({
      where: { id: targetId, userId: user.id, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'logout' },
    });
  }
  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    actorRole: user.role,
    action: 'AUTH_LOGOUT',
    entityType: 'Session',
    entityId: targetId || null,
    ipAddress,
    userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
  });
}

async function listSessions(userId, currentSessionId = null) {
  const sessions = await prisma.session.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return sessions.map((s) => sanitizeSession(s, currentSessionId));
}

async function revokeSession(user, targetSessionId, ipAddress = null, userAgent = null) {
  const session = await prisma.session.findFirst({
    where: { id: targetSessionId, userId: user.id },
  });
  if (!session) {
    throw new AppError(404, 'Session not found');
  }
  if (session.revokedAt === null) {
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), revokedReason: 'user_revoked' },
    });
    await logAudit({
      schoolId: user.schoolId,
      userId: user.id,
      actorRole: user.role,
      action: 'AUTH_SESSION_REVOKED',
      entityType: 'Session',
      entityId: session.id,
      ipAddress,
      userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
    });
  }
  return sanitizeSession({ ...session, revokedAt: session.revokedAt || new Date(), revokedReason: session.revokedReason || 'user_revoked' });
}

async function revokeAllSessions(user, ipAddress = null, userAgent = null) {
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const revoked = await tx.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'revoke_all' },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    return revoked.count;
  });

  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    actorRole: user.role,
    action: 'AUTH_ALL_SESSIONS_REVOKED',
    entityType: 'User',
    entityId: user.id,
    metadata: { revokedCount: result },
    ipAddress,
    userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
  });

  return { revokedCount: result };
}

async function register(data, actor, ipAddress) {
  let targetSchoolId = data.schoolId || actor.schoolId || null;

  if (actor.role !== 'super_admin') {
    throw new AppError(403, 'Only super_admin can register new user accounts');
  }
  if (!isActiveRole(data.role)) {
    throw new AppError(400, 'This role has been retired and cannot be assigned');
  }

  if (data.role !== 'super_admin' && !targetSchoolId) {
    throw new AppError(400, 'schoolId is required for non-super_admin users');
  }

  if (data.role === 'student' && !data.admissionNo) {
    throw new AppError(400, 'admissionNo is required when registering a student');
  }
  if (data.role === 'teacher' && !data.employeeCode) {
    throw new AppError(400, 'employeeCode is required when registering a teacher');
  }

  if (data.role === 'student' && data.sectionId) {
    const section = await prisma.section.findUnique({
      where: { id: data.sectionId },
      include: { classRoom: { select: { schoolId: true } } },
    });
    if (!section || section.classRoom.schoolId !== targetSchoolId) {
      throw new AppError(400, 'Invalid sectionId for this school');
    }
  }

  if (data.role === 'student' && data.academicYearId) {
    const academicYear = await prisma.academicYear.findFirst({
      where: { id: data.academicYearId, schoolId: targetSchoolId },
      select: { id: true },
    });
    if (!academicYear) {
      throw new AppError(400, 'Invalid academicYearId for this school');
    }
  }

  const passwordHash = await bcrypt.hash(data.password, 10);

  const created = await prisma.$transaction(async (tx) => {
    if (targetSchoolId && (data.role === 'student' || data.role === 'teacher')) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`seat_limit:${targetSchoolId}`}, 0))`;
      const now = new Date();
      const activeSub = await tx.schoolSubscription.findFirst({
        where: {
          schoolId: targetSchoolId,
          status: 'active',
          startDate: { lte: now },
          endDate: { gte: now },
        },
        orderBy: { startDate: 'desc' },
        include: { plan: { select: { maxStudents: true, maxTeachers: true } } },
      });

      if (activeSub?.plan) {
        if (data.role === 'student') {
          const currentStudents = await tx.studentProfile.count({ where: { schoolId: targetSchoolId } });
          if (currentStudents >= activeSub.plan.maxStudents) {
            throw new AppError(409, 'School has reached its active subscription student seat limit');
          }
        } else if (data.role === 'teacher') {
          const currentTeachers = await tx.teacherProfile.count({ where: { schoolId: targetSchoolId } });
          if (currentTeachers >= activeSub.plan.maxTeachers) {
            throw new AppError(409, 'School has reached its active subscription teacher seat limit');
          }
        }
      }
    }

    const user = await tx.user.create({
      data: {
        email: data.email.toLowerCase(),
        passwordHash,
        fullName: data.fullName,
        role: data.role,
        schoolId: targetSchoolId,
        phone: encryptField(data.phone),
      },
    });

    if (data.role === 'student') {
      await tx.studentProfile.create({
        data: {
          userId: user.id,
          schoolId: targetSchoolId,
          admissionNo: data.admissionNo,
          rollNumber: data.rollNumber || null,
          sectionId: data.sectionId || null,
          academicYearId: data.academicYearId || null,
          guardianContact: encryptField(data.guardianContact),
        },
      });
    } else if (data.role === 'teacher') {
      await tx.teacherProfile.create({
        data: {
          userId: user.id,
          schoolId: targetSchoolId,
          employeeCode: data.employeeCode,
          qualification: data.qualification || null,
        },
      });
    }

    return tx.user.findUnique({
      where: { id: user.id },
      include: {
        studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true } },
        teacherProfile: { select: { id: true, employeeCode: true } },
      },
    });
  });

  await logAudit({
    schoolId: targetSchoolId,
    userId: actor.id,
    action: 'USER_REGISTERED',
    entityType: 'User',
    entityId: created.id,
    metadata: { role: created.role },
    ipAddress,
  });

  return sanitizeUser(created);
}

async function getMe(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true, rollNumber: true } },
      teacherProfile: { select: { id: true, employeeCode: true, qualification: true } },
      school: { select: { id: true, name: true, code: true, boardId: true } },
    },
  });
  if (!user) {
    throw new AppError(404, 'User not found');
  }
  return { ...sanitizeUser(user), school: user.school || null };
}

async function changePassword(userId, currentPassword, newPassword, ipAddress) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError(404, 'User not found');
  }
  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError(400, 'Current password is incorrect');
  }
  if (currentPassword === newPassword) {
    throw new AppError(400, 'New password must be different from current password');
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
        passwordChangedAt: now,
      },
    });
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'password_changed' },
    });
  });

  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    action: 'AUTH_PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user.id,
    ipAddress,
  });
}

async function requestPasswordReset(email, ipAddress) {
  const user = await prisma.user.findUnique({
    where: { email: String(email || '').toLowerCase() },
    select: { id: true, email: true, schoolId: true, isActive: true },
  });

  if (user && user.isActive) {
    const issued = await issuePasswordResetToken(user, { purpose: 'password_reset', ttlHours: 1 });
    await logAudit({
      schoolId: user.schoolId,
      userId: user.id,
      action: 'AUTH_PASSWORD_RESET_REQUESTED',
      entityType: 'User',
      entityId: user.id,
      metadata: { deliveryStatus: issued.deliveryStatus },
      ipAddress,
    });
  }

  // Always return generic response to prevent email enumeration
  return { message: 'If an active account exists for that email, a password reset link has been queued' };
}

async function confirmPasswordReset(rawToken, newPassword, ipAddress) {
  const tokenHash = hashResetToken(rawToken);
  const now = new Date();
  const tokenRecord = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { id: true, schoolId: true, isActive: true } } },
  });

  if (!tokenRecord || tokenRecord.usedAt || tokenRecord.expiresAt < now || !tokenRecord.user?.isActive) {
    throw new AppError(400, 'Invalid or expired password reset token');
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: tokenRecord.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count === 0) {
      throw new AppError(400, 'Invalid or expired password reset token');
    }
    await tx.user.update({
      where: { id: tokenRecord.userId },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
        passwordChangedAt: now,
      },
    });
    await tx.session.updateMany({
      where: { userId: tokenRecord.userId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'password_reset' },
    });
  });

  await logAudit({
    schoolId: tokenRecord.user.schoolId,
    userId: tokenRecord.user.id,
    action:
      tokenRecord.purpose === 'activation'
        ? 'AUTH_ACCOUNT_ACTIVATED'
        : 'AUTH_PASSWORD_RESET_COMPLETED',
    entityType: 'User',
    entityId: tokenRecord.user.id,
    ipAddress,
  });
}

async function setupMfa(userId, ipAddress, requestId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, 'User not found');
  if (user.mfaEnabled) {
    throw new AppError(409, 'MFA is already enabled on this account');
  }
  const secret = generateSecret(20);
  const { plainCodes, hashes } = generateRecoveryCodes(8);

  await prisma.user.update({
    where: { id: userId },
    data: {
      mfaSecretEncrypted: encryptField(secret),
      mfaRecoveryCodesHash: hashes,
      mfaEnabled: false,
      lastTotpStep: null,
    },
  });

  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    actorRole: user.role,
    action: 'AUTH_MFA_SETUP_INITIATED',
    entityType: 'User',
    entityId: user.id,
    requestId,
    ipAddress,
  });

  return {
    secret,
    otpauthUri: buildOtpauthUri({ secret, accountName: user.email }),
    recoveryCodes: plainCodes,
  };
}

async function enableMfa(userId, code, ipAddress, requestId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, 'User not found');
  if (user.mfaEnabled) throw new AppError(409, 'MFA is already enabled');
  if (!user.mfaSecretEncrypted) throw new AppError(400, 'Initiate MFA setup before enabling');

  const secret = decryptField(user.mfaSecretEncrypted);
  const check = verifyTotpCode(secret, code, { window: 1, lastTotpStep: user.lastTotpStep });
  if (!check.valid) {
    throw new AppError(400, 'Invalid TOTP verification code');
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      mfaEnabled: true,
      mfaEnrolledAt: new Date(),
      lastTotpStep: check.step,
    },
  });

  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    actorRole: user.role,
    action: 'AUTH_MFA_ENABLED',
    entityType: 'User',
    entityId: user.id,
    requestId,
    ipAddress,
  });

  return { mfaEnabled: true };
}

async function disableMfa(userId, currentPassword, ipAddress, requestId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, 'User not found');
  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) throw new AppError(400, 'Current password is incorrect');

  await prisma.user.update({
    where: { id: userId },
    data: {
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      mfaEnrolledAt: null,
      mfaRecoveryCodesHash: null,
      lastTotpStep: null,
    },
  });

  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    actorRole: user.role,
    action: 'AUTH_MFA_DISABLED',
    entityType: 'User',
    entityId: user.id,
    requestId,
    ipAddress,
  });

  return { mfaEnabled: false };
}

async function verifyMfaChallenge({ challengeToken, code, ipAddress, userAgent = null, requestId = null }) {
  const tokenHash = hashResetToken(challengeToken);
  const challenge = await prisma.mfaChallenge.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          school: { select: { id: true, isActive: true } },
          studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true } },
          teacherProfile: { select: { id: true, employeeCode: true } },
        },
      },
    },
  });

  const now = new Date();
  if (!challenge || challenge.consumedAt || challenge.expiresAt <= now) {
    throw new AppError(401, 'Invalid or expired MFA challenge');
  }
  if (challenge.attempts >= challenge.maxAttempts) {
    throw new AppError(401, 'MFA challenge attempt limit exceeded');
  }
  const user = challenge.user;
  if (!user || !user.isActive || !user.mfaEnabled || !user.mfaSecretEncrypted) {
    throw new AppError(401, 'MFA challenge is no longer valid');
  }
  if (!isActiveRole(user.role)) {
    throw new AppError(403, 'This role has been retired and can no longer access the platform');
  }

  const secret = decryptField(user.mfaSecretEncrypted);
  const totpCheck = verifyTotpCode(secret, code, { window: 1, lastTotpStep: user.lastTotpStep });
  let usedRecoveryCode = false;
  let nextRecoveryHashes = null;

  if (!totpCheck.valid) {
    const recoveryList = Array.isArray(user.mfaRecoveryCodesHash) ? user.mfaRecoveryCodesHash : [];
    const candidateHash = hashRecoveryCode(code);
    const matchIdx = recoveryList.indexOf(candidateHash);
    if (matchIdx === -1) {
      await prisma.mfaChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw new AppError(401, 'Invalid MFA code');
    }
    usedRecoveryCode = true;
    nextRecoveryHashes = recoveryList.filter((_, i) => i !== matchIdx);
  }

  const { updated, session, refreshToken } = await prisma.$transaction(async (tx) => {
    const claimed = await tx.mfaChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (claimed.count === 0) {
      throw new AppError(401, 'MFA challenge has already been used');
    }
    const updatedUser = await tx.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: now,
        ...(totpCheck.valid ? { lastTotpStep: totpCheck.step } : {}),
        ...(usedRecoveryCode ? { mfaRecoveryCodesHash: nextRecoveryHashes } : {}),
      },
      include: {
        studentProfile: { select: { id: true, sectionId: true, academicYearId: true, admissionNo: true } },
        teacherProfile: { select: { id: true, employeeCode: true } },
      },
    });
    const createdSession = await createSessionRecord(tx, {
      userId: user.id,
      ipAddress,
      userAgent,
      lastReauthAt: now,
    });
    return { updated: updatedUser, session: createdSession.session, refreshToken: createdSession.rawToken };
  });

  const token = issueAccessToken(user, session.id);

  await logAudit({
    schoolId: user.schoolId,
    userId: user.id,
    actorRole: user.role,
    action: 'AUTH_LOGIN_SUCCESS',
    entityType: 'User',
    entityId: user.id,
    metadata: { sessionId: session.id, mfaMethod: usedRecoveryCode ? 'recovery_code' : 'totp' },
    requestId,
    ipAddress,
    userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
  });

  return {
    token,
    refreshToken,
    session: sanitizeSession(session, session.id),
    user: sanitizeUser(updated),
  };
}

module.exports = {
  login,
  refreshSession,
  logout,
  listSessions,
  revokeSession,
  revokeAllSessions,
  setupMfa,
  enableMfa,
  disableMfa,
  verifyMfaChallenge,
  register,
  getMe,
  changePassword,
  requestPasswordReset,
  confirmPasswordReset,
  issuePasswordResetToken,
  hashResetToken,
  sanitizeUser,
};
