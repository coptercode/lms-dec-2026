import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, NotFoundError } from './app-error.js';

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    details: unknown;
    requestId: string;
  };
}

function getRequestId(req: Request): string {
  const id = req.id;
  if (typeof id === 'string' && id.length > 0) {
    return id;
  }
  const header = req.header('x-request-id');
  return header && header.length > 0 ? header : 'unknown';
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = getRequestId(req);

  if (err instanceof AppError) {
    const body: ErrorEnvelope = {
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId,
      },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const body: ErrorEnvelope = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
        requestId,
      },
    };
    res.status(422).json(body);
    return;
  }

  if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
    const body: ErrorEnvelope = {
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
        details: null,
        requestId,
      },
    };
    res.status(400).json(body);
    return;
  }

  req.log.error({ err, requestId }, 'Unhandled error');

  const body: ErrorEnvelope = {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
      details: null,
      requestId,
    },
  };
  res.status(500).json(body);
}
