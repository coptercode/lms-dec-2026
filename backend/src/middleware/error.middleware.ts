import type {
  Request,
  Response,
  NextFunction
} from "express";

import { ZodError } from "zod";

import {
  AuthError
} from "../modules/identity/services/auth.service.js";

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void {

  if (res.headersSent) {
    next(error);
    return;
  }

  // Input validation errors
  if (error instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: "Input validation failed: " + error.issues.map((issue) => issue.path.join(".") + ": " + issue.message).join("; "),
      errors: error.issues.map(issue => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    });
    return;
  }

  // Authentication errors
  if (error instanceof AuthError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message
    });
    return;
  }

  // Invalid JSON request
  if (
    error instanceof SyntaxError &&
    "status" in error &&
    error.status === 400
  ) {
    res.status(400).json({
      success: false,
      message: "Invalid JSON request"
    });
    return;
  }

  // Unexpected application errors
  console.error("Application error:", {
    method: req.method,
    path: req.path,
    errorType: error instanceof Error
      ? error.name
      : "UnknownError"
  });

  res.status(500).json({
    success: false,
    message: "Internal server error"
  });
}
