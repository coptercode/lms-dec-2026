import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';
import { AppError, mapPgError } from '../lib/errors.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'The requested resource was not found.',
      requestId: req.requestId,
    },
  });
};

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    const requestId = req.requestId;

    // Handle malformed JSON from express.json()
    if (err instanceof SyntaxError && 'status' in err && err.status === 400 && 'body' in err) {
      res.status(400).json({
        error: {
          code: 'BAD_REQUEST',
          message: 'Malformed JSON request body.',
          requestId,
        },
      });
      return;
    }

    const appErr = err instanceof AppError ? err : mapPgError(err);
    const statusCode = appErr?.statusCode ?? 500;
    const code = appErr?.code ?? 'INTERNAL';
    const message =
      appErr && appErr.expose
        ? appErr.message
        : 'An unexpected error occurred. Please try again later.';

    const errName = err instanceof Error ? err.name : 'UnknownError';
    const errCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : undefined;

    logger.error(
      {
        requestId,
        method: req.method,
        path: req.path,
        statusCode,
        code,
        errName,
        errCode,
      },
      'Request failed'
    );

    res.status(statusCode).json({
      error: {
        code,
        message,
        ...(appErr?.details && appErr.details.length > 0 ? { details: appErr.details } : {}),
        requestId,
      },
    });
  };
}
