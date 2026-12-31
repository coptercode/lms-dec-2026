import { randomUUID } from "node:crypto";

import {
  verifyPassword,
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
  securityConfig
} from "../../../config/security.js";

import { authRepository } from "../repositories/auth.repository.js";

import type {
  AuthUser,
  LoginRequest,
  LoginResponse,
  TokenPair
} from "../types/auth.types.js";

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 401
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export class AuthService {

  // Validate account and institution status
  private async validateAccount(user: AuthUser): Promise<void> {

    if (user.account_status !== "ACTIVE") {
      throw new AuthError("Account is unavailable", 403);
    }

    if (user.tenant_id) {
      const tenantActive = await authRepository.isTenantActive(
        user.tenant_id
      );

      if (!tenantActive) {
        throw new AuthError("Institution is unavailable", 403);
      }
    }
  }

  // Generate access and refresh tokens
  private createTokenPair(
    userId: string,
    sessionId: string
  ): TokenPair {

    return {
      accessToken: generateAccessToken(userId, sessionId),
      refreshToken: generateRefreshToken(userId, sessionId),
      tokenType: "Bearer",
      expiresIn: securityConfig.accessTokenLifetime
    };
  }

  // User login
  async login(
    credentials: LoginRequest,
    deviceInfo?: string,
    ipAddress?: string
  ): Promise<LoginResponse> {

    const user = await authRepository.findUserByEmail(
      credentials.email
    );

    if (!user) {
      throw new AuthError("Invalid email or password");
    }

    const passwordValid = await verifyPassword(
      user.password_hash,
      credentials.password
    );

    if (!passwordValid) {
      throw new AuthError("Invalid email or password");
    }

    await this.validateAccount(user);

    const roles = await authRepository.getUserRoles(
      user.user_id
    );

    if (roles.length === 0) {
      throw new AuthError("No role assigned to this account", 403);
    }

    if (
      user.tenant_id === null &&
      !roles.some(
        role =>
          role.role_name === "SUPER_ADMIN" &&
          role.scope_type === "GLOBAL" &&
          role.scope_id === null
      )
    ) {
      throw new AuthError("Invalid account scope", 403);
    }

    const sessionId = randomUUID();

    const tokens = this.createTokenPair(
      user.user_id,
      sessionId
    );

    await authRepository.createSession({
      sessionId,
      userId: user.user_id,
      tokenHash: hashToken(tokens.refreshToken),
      expiresIn: securityConfig.refreshTokenLifetime,
      deviceInfo,
      ipAddress
    });

    // Explicitly exclude the password hash
    const safeUser: AuthUser = {
      user_id: user.user_id,
      tenant_id: user.tenant_id,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      account_status: user.account_status,
      email_verified: user.email_verified
    };

    return {
      ...tokens,
      user: safeUser,
      roles
    };
  }

  // Refresh authentication tokens
  async refresh(refreshToken: string): Promise<TokenPair> {

    let payload: ReturnType<typeof verifyRefreshToken>;

    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw new AuthError("Invalid or expired refresh token");
    }

    const user = await authRepository.findUserById(
      payload.sub
    );

    if (!user) {
      throw new AuthError("Invalid session");
    }

    await this.validateAccount(user);

    const roles = await authRepository.getUserRoles(
      user.user_id
    );

    if (roles.length === 0) {
      throw new AuthError("No role assigned", 403);
    }

    if (
      user.tenant_id === null &&
      !roles.some(
        role =>
          role.role_name === "SUPER_ADMIN" &&
          role.scope_type === "GLOBAL" &&
          role.scope_id === null
      )
    ) {
      throw new AuthError("Invalid account scope", 403);
    }

    const sessionActive = await authRepository.isSessionActive(
      payload.sessionId,
      payload.sub
    );

    if (!sessionActive) {
      throw new AuthError("Session expired or revoked");
    }

    const tokens = this.createTokenPair(
      payload.sub,
      payload.sessionId
    );

    const rotated = await authRepository.rotateRefreshToken({
      sessionId: payload.sessionId,
      userId: payload.sub,
      oldTokenHash: hashToken(refreshToken),
      newTokenHash: hashToken(tokens.refreshToken)
    });

    if (!rotated) {
      throw new AuthError("Invalid or previously used refresh token");
    }

    return tokens;
  }

  // Logout from the current session
  async logout(
    userId: string,
    sessionId: string
  ): Promise<void> {

    await authRepository.revokeSession(
      sessionId,
      userId
    );
  }

  // Logout from all devices
  async logoutAll(userId: string): Promise<number> {

    return authRepository.revokeAllSessions(userId);
  }

  // Retrieve current user profile
  async getProfile(userId: string) {

    const user = await authRepository.findUserById(userId);

    if (!user) {
      throw new AuthError("User not found", 404);
    }

    await this.validateAccount(user);

    const roles = await authRepository.getUserRoles(userId);

    return {
      user,
      roles
    };
  }

  // Retrieve user permissions
  async getPermissions(userId: string) {

    const user = await authRepository.findUserById(userId);

    if (!user) {
      throw new AuthError("User not found", 404);
    }

    await this.validateAccount(user);

    return authRepository.getUserPermissions(userId);
  }
}

export const authService = new AuthService();