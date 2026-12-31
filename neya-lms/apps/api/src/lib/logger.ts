import pino, { type DestinationStream, type Logger, type LoggerOptions } from 'pino';

export const REDACT_PATHS = [
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'newPassword',
  '*.newPassword',
  'token',
  '*.token',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'refreshTokenHash',
  '*.refreshTokenHash',
  'challengeToken',
  '*.challengeToken',
  'secret',
  '*.secret',
  'mfaSecretEncrypted',
  '*.mfaSecretEncrypted',
  'apiKey',
  '*.apiKey',
  'GEMINI_API_KEY',
  'DATABASE_URL',
  '*.DATABASE_URL',
  'connectionString',
  '*.connectionString',
  'email',
  '*.email',
  'recipientEmail',
  '*.recipientEmail',
  'guardianEmail',
  '*.guardianEmail',
  'phone',
  '*.phone',
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
  'res.headers["set-cookie"]',
];

export function createLogger(
  options: { level?: LoggerOptions['level']; stream?: DestinationStream } = {}
): Logger {
  return pino(
    {
      level: options.level ?? 'info',
      base: { service: 'lms-api' },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: REDACT_PATHS,
        censor: '[REDACTED]',
      },
    },
    options.stream
  );
}
