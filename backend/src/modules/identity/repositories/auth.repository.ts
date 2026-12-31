import { pool } from "../../../config/database.js";

import type {
  AuthUser,
  UserCredentials,
  UserRole
} from "../types/auth.types.js";

export class AuthRepository {

  // Find user credentials using email
  async findUserByEmail(
    email: string
  ): Promise<UserCredentials | null> {

    const result = await pool.query<UserCredentials>(
      `
      SELECT
        user_id,
        tenant_id,
        first_name,
        last_name,
        email,
        password_hash,
        account_status,
        email_verified
      FROM identity.users
      WHERE LOWER(email) = LOWER($1)
      LIMIT 2
      `,
      [email]
    );

    return result.rows.length === 1
      ? result.rows[0]
      : null;
  }

  // Find user profile without password hash
  async findUserById(
    userId: string
  ): Promise<AuthUser | null> {

    const result = await pool.query<AuthUser>(
      `
      SELECT
        user_id,
        tenant_id,
        first_name,
        last_name,
        email,
        account_status,
        email_verified
      FROM identity.users
      WHERE user_id = $1
      `,
      [userId]
    );

    return result.rows[0] ?? null;
  }

  // Check tenant account status
  async isTenantActive(
    tenantId: string
  ): Promise<boolean> {

    const result = await pool.query(
      `
      SELECT tenant_id
      FROM identity.tenants
      WHERE tenant_id = $1
        AND status = 'ACTIVE'
      `,
      [tenantId]
    );

    return result.rows.length === 1;
  }

  // Retrieve assigned user roles
  async getUserRoles(
    userId: string
  ): Promise<UserRole[]> {

    const result = await pool.query<UserRole>(
      `
      SELECT
        r.role_id,
        r.role_name,
        ur.scope_type,
        ur.scope_id
      FROM identity.user_roles ur
      INNER JOIN identity.roles r
        ON r.role_id = ur.role_id
      WHERE ur.user_id = $1
      ORDER BY r.role_name
      `,
      [userId]
    );

    return result.rows;
  }

  // Retrieve permissions with their assigned scopes
  async getUserPermissions(userId: string) {

    const result = await pool.query(
      `
      SELECT DISTINCT
        p.permission_code,
        r.role_name,
        ur.scope_type,
        ur.scope_id
      FROM identity.user_roles ur
      INNER JOIN identity.roles r
        ON r.role_id = ur.role_id
      INNER JOIN identity.role_permissions rp
        ON rp.role_id = r.role_id
      INNER JOIN identity.permissions p
        ON p.permission_id = rp.permission_id
      WHERE ur.user_id = $1
      ORDER BY p.permission_code
      `,
      [userId]
    );

    return result.rows;
  }

  // Create a login session
  async createSession(data: {
    sessionId: string;
    userId: string;
    tokenHash: string;
    expiresIn: number;
    deviceInfo?: string;
    ipAddress?: string;
  }): Promise<void> {

    await pool.query(
      `
      INSERT INTO identity.sessions (
        session_id,
        user_id,
        token_hash,
        expires_at,
        device_info,
        ip_address
      )
      VALUES (
        $1,
        $2,
        $3,
        LOCALTIMESTAMP + ($4::int * INTERVAL '1 second'),
        $5,
        $6
      )
      `,
      [
        data.sessionId,
        data.userId,
        data.tokenHash,
        data.expiresIn,
        data.deviceInfo ?? null,
        data.ipAddress ?? null
      ]
    );
  }

  // Check whether a login session is active
  async isSessionActive(
    sessionId: string,
    userId: string
  ): Promise<boolean> {

    const result = await pool.query(
      `
      SELECT session_id
      FROM identity.sessions
      WHERE session_id = $1
        AND user_id = $2
        AND revoked_at IS NULL
        AND expires_at > LOCALTIMESTAMP
      `,
      [sessionId, userId]
    );

    return result.rows.length === 1;
  }

  // Rotate refresh token atomically
  async rotateRefreshToken(data: {
    sessionId: string;
    userId: string;
    oldTokenHash: string;
    newTokenHash: string;
  }): Promise<boolean> {

    const result = await pool.query(
      `
      UPDATE identity.sessions
      SET token_hash = $4
      WHERE session_id = $1
        AND user_id = $2
        AND token_hash = $3
        AND revoked_at IS NULL
        AND expires_at > LOCALTIMESTAMP
      `,
      [
        data.sessionId,
        data.userId,
        data.oldTokenHash,
        data.newTokenHash
      ]
    );

    return result.rowCount === 1;
  }

  // Revoke a single session
  async revokeSession(
    sessionId: string,
    userId: string
  ): Promise<boolean> {

    const result = await pool.query(
      `
      UPDATE identity.sessions
      SET revoked_at = LOCALTIMESTAMP
      WHERE session_id = $1
        AND user_id = $2
        AND revoked_at IS NULL
      `,
      [sessionId, userId]
    );

    return result.rowCount === 1;
  }

  // Revoke all sessions belonging to a user
  async revokeAllSessions(
    userId: string
  ): Promise<number> {

    const result = await pool.query(
      `
      UPDATE identity.sessions
      SET revoked_at = LOCALTIMESTAMP
      WHERE user_id = $1
        AND revoked_at IS NULL
      `,
      [userId]
    );

    return result.rowCount ?? 0;
  }
}

export const authRepository = new AuthRepository();