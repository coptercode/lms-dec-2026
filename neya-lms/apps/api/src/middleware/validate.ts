import type { RequestHandler } from 'express';
import type { ZodError, ZodType } from 'zod';
import { AppError, type ErrorDetail } from '../lib/errors.js';

export interface RequestValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

function formatZodIssues(err: ZodError, location: string): ErrorDetail[] {
  return err.issues.map((issue) => {
    const path = issue.path.length > 0 ? `${location}.${issue.path.join('.')}` : location;
    return {
      field: path,
      issue: issue.code === 'unrecognized_keys' ? 'Unrecognized field is not allowed.' : issue.message,
    };
  });
}

export function validateRequest(schemas: RequestValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        next(
          new AppError(422, 'VALIDATION_FAILED', 'Invalid route parameters.', {
            details: formatZodIssues(parsed.error, 'params'),
          })
        );
        return;
      }
      req.params = parsed.data as typeof req.params;
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        next(
          new AppError(422, 'VALIDATION_FAILED', 'Invalid query parameters.', {
            details: formatZodIssues(parsed.error, 'query'),
          })
        );
        return;
      }
      req.query = parsed.data as typeof req.query;
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(422, 'VALIDATION_FAILED', 'Invalid request body.', {
            details: formatZodIssues(parsed.error, 'body'),
          })
        );
        return;
      }
      req.body = parsed.data;
    }

    next();
  };
}
