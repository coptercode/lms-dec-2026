import { Router } from "express";
import rateLimit from "express-rate-limit";

import {
  authController
} from "../controllers/auth.controller.js";

import {
  authenticate
} from "../../../middleware/auth.middleware.js";

const router = Router();

// Prevent repeated login attempts
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: "Too many login attempts. Try again later."
  }
});

// Limit refresh token requests
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many token refresh requests."
  }
});

// Prevent caching authentication responses
router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

// Public authentication routes
router.post(
  "/login",
  loginLimiter,
  authController.login
);

router.post(
  "/refresh",
  refreshLimiter,
  authController.refresh
);

// Protected authentication routes
router.post(
  "/logout",
  authenticate,
  authController.logout
);

router.post(
  "/logout-all",
  authenticate,
  authController.logoutAll
);

router.get(
  "/me",
  authenticate,
  authController.me
);

router.get(
  "/permissions",
  authenticate,
  authController.permissions
);

export default router;