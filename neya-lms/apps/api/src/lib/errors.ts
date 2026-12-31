export interface ErrorDetail {
  field: string;
  issue: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];
  public readonly expose: boolean;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    options?: { details?: ErrorDetail[]; expose?: boolean }
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = options?.details;
    this.expose = options?.expose ?? statusCode < 500;
  }
}

export function isPgErrorLike(err: unknown): err is { code: string; message?: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

/**
 * Converts PostgreSQL / driver error codes into safe public AppError instances.
 * Never returns raw SQL text, constraint internals, or stack traces.
 */
export function mapPgError(err: unknown): AppError | null {
  if (!isPgErrorLike(err)) return null;

  switch (err.code) {
    case '23505':
      return new AppError(409, 'CONFLICT', 'A record with the same unique value already exists.');
    case '23503':
      return new AppError(
        422,
        'VALIDATION_FAILED',
        'A referenced record does not exist or cannot be modified.'
      );
    case '23514':
      return new AppError(422, 'VALIDATION_FAILED', 'One or more values violate validation rules.');
    case '23502':
      return new AppError(422, 'VALIDATION_FAILED', 'A required value is missing.');
    case '22P02':
      return new AppError(400, 'BAD_REQUEST', 'Invalid input format.');
    case '40001':
    case '40P01':
      return new AppError(409, 'CONFLICT', 'Concurrent update detected. Please retry.');
    case '55P03':
      return new AppError(503, 'LOCK_TIMEOUT', 'Resource is temporarily busy. Please retry.');
    case 'ECONNREFUSED':
    case 'ETIMEDOUT':
    case '57P01':
      return new AppError(503, 'SERVICE_UNAVAILABLE', 'Database is temporarily unavailable.');
    default:
      return null;
  }
}
