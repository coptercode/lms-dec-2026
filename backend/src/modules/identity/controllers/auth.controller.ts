import type {
  Request,
  Response,
  NextFunction
} from "express";

import {
  authService,
  AuthError
} from "../services/auth.service.js";

import {
  loginSchema,
  refreshTokenSchema
} from "../validators/auth.validator.js";

export class AuthController {

  // User login
  async login(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {

    try {
      const credentials = loginSchema.parse(req.body);

      const deviceInfo = req.get("user-agent");
      const ipAddress = req.ip;

      const result = await authService.login(
        credentials,
        deviceInfo,
        ipAddress
      );

      res.setHeader("Cache-Control", "no-store");

      res.status(200).json({
        success: true,
        message: "Login successful",
        data: result
      });

    } catch (error) {
      next(error);
    }
  }

  // Refresh access and refresh tokens
  async refresh(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {

    try {
      const { refreshToken } =
        refreshTokenSchema.parse(req.body);

      const result = await authService.refresh(
        refreshToken
      );

      res.setHeader("Cache-Control", "no-store");

      res.status(200).json({
        success: true,
        message: "Token refreshed successfully",
        data: result
      });

    } catch (error) {
      next(error);
    }
  }

  // Logout from current device
  async logout(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {

    try {
      if (!req.auth) {
        throw new AuthError("Authentication required");
      }

      await authService.logout(
        req.auth.userId,
        req.auth.sessionId
      );

      res.status(200).json({
        success: true,
        message: "Logout successful"
      });

    } catch (error) {
      next(error);
    }
  }

  // Logout from all devices
  async logoutAll(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {

    try {
      if (!req.auth) {
        throw new AuthError("Authentication required");
      }

      const revokedSessions =
        await authService.logoutAll(
          req.auth.userId
        );

      res.status(200).json({
        success: true,
        message: "Logged out from all devices",
        data: {
          revokedSessions
        }
      });

    } catch (error) {
      next(error);
    }
  }

  // Get current user profile
  async me(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {

    try {
      if (!req.auth) {
        throw new AuthError("Authentication required");
      }

      const result = await authService.getProfile(
        req.auth.userId
      );

      res.setHeader("Cache-Control", "no-store");

      res.status(200).json({
        success: true,
        message: "Profile retrieved successfully",
        data: result
      });

    } catch (error) {
      next(error);
    }
  }

  // Get current user permissions
  async permissions(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {

    try {
      if (!req.auth) {
        throw new AuthError("Authentication required");
      }

      const result = await authService.getPermissions(
        req.auth.userId
      );

      res.setHeader("Cache-Control", "no-store");

      res.status(200).json({
        success: true,
        message: "Permissions retrieved successfully",
        data: result
      });

    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();