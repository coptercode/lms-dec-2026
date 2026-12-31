import type {
  Request,
  Response,
  NextFunction
} from "express";

import {
  verifyAccessToken
} from "../config/security.js";

import {
  authRepository
} from "../modules/identity/repositories/auth.repository.js";

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {

  const authorization = req.headers.authorization;

  if (!authorization) {
    res.status(401).json({
      success: false,
      message: "Authentication required"
    });
    return;
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authorization);

  if (!match) {
    res.status(401).json({
      success: false,
      message: "Invalid authorization format"
    });
    return;
  }

  const token = match[1];

  if (token.length > 4096) {
    res.status(401).json({
      success: false,
      message: "Invalid access token"
    });
    return;
  }

  let payload: ReturnType<typeof verifyAccessToken>;

  // Verify JWT signature and expiration
  try {
    payload = verifyAccessToken(token);
  } catch {
    res.status(401).json({
      success: false,
      message: "Invalid or expired access token"
    });
    return;
  }

  try {

    // Verify the login session
    const sessionActive =
      await authRepository.isSessionActive(
        payload.sessionId,
        payload.sub
      );

    if (!sessionActive) {
      res.status(401).json({
        success: false,
        message: "Session expired or revoked"
      });
      return;
    }

    // Retrieve current user information
    const user = await authRepository.findUserById(
      payload.sub
    );

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Invalid user account"
      });
      return;
    }

    // Check account status
    if (user.account_status !== "ACTIVE") {
      res.status(403).json({
        success: false,
        message: "Account is unavailable"
      });
      return;
    }

    // Check institution status
    if (user.tenant_id !== null) {

      const tenantActive =
        await authRepository.isTenantActive(
          user.tenant_id
        );

      if (!tenantActive) {
        res.status(403).json({
          success: false,
          message: "Institution is unavailable"
        });
        return;
      }
    }

    // Retrieve current user roles
    const roles = await authRepository.getUserRoles(
      user.user_id
    );

    if (roles.length === 0) {
      res.status(403).json({
        success: false,
        message: "No role assigned"
      });
      return;
    }

    // Validate tenant-independent accounts
    if (
      user.tenant_id === null &&
      !roles.some(
        role =>
          role.role_name === "SUPER_ADMIN" &&
          role.scope_type === "GLOBAL" &&
          role.scope_id === null
      )
    ) {
      res.status(403).json({
        success: false,
        message: "Invalid account scope"
      });
      return;
    }

    // Attach authenticated user information
    req.auth = {
      userId: user.user_id,
      tenantId: user.tenant_id,
      sessionId: payload.sessionId,
      roles
    };

    next();

  } catch (error) {
    next(error);
  }
}