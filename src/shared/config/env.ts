import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173,http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      ),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
    AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    TEST_DATABASE_URL: z.string().min(1).optional(),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
    OTP_HMAC_SECRET: z.string().min(32, 'OTP_HMAC_SECRET must be at least 32 characters'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
    OTP_TTL_MINUTES: z.coerce.number().int().positive().default(10),
    STEP_UP_TTL_MINUTES: z.coerce.number().int().positive().default(10),
    INVITE_TTL_HOURS: z.coerce.number().int().positive().default(72),
    RESET_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(30),
    AUTH_MESSAGE_SENDER: z.enum(['mock', 'disabled', 'resend', 'mailpit']).default('mock'),
    RESEND_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM: z.string().min(3).default('LMS Platform <onboarding@resend.dev>'),
    FRONTEND_URL: z.url().default('http://localhost:5173'),
    STORAGE_ADAPTER: z.enum(['local']).default('local'),
    LOCAL_STORAGE_DIR: z.string().min(1).default('./storage'),
    STORAGE_SIGNING_SECRET: z
      .string()
      .min(32, 'STORAGE_SIGNING_SECRET must be at least 32 characters'),
    SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().max(3600).default(300),
    MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(26_214_400),
    MALWARE_SCANNER: z.enum(['mock', 'disabled']).default('mock'),
    NOTIFICATION_PROVIDER: z.enum(['mock', 'disabled']).default('mock'),
    NOTIFICATION_MAX_RETRIES: z.coerce.number().int().min(1).max(10).default(3),
    PG_BOSS_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    EXPIRED_ATTEMPTS_CRON: z.string().min(1).default('*/1 * * * *'),
    AI_PROVIDER: z.enum(['mock', 'gemini', 'disabled']).default('mock'),
    GEMINI_API_KEY: z.string().trim().min(1).optional(),
    GEMINI_MODEL: z.string().trim().min(1).optional(),
    GEMINI_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
    VIDEO_PROVIDER: z.enum(['mock', 'disabled']).default('mock'),
    AI_DAILY_LIMIT_PER_STUDENT: z.coerce.number().int().positive().default(50),
    AI_DAILY_LIMIT_PER_SCHOOL: z.coerce.number().int().positive().default(500),
    PAYMENT_PROVIDER: z.enum(['mock', 'disabled']).default('mock'),
    PAYMENT_WEBHOOK_SECRET: z.string().min(32).optional(),
    MFA_ENCRYPTION_KEY: z.string().min(32).optional(),
    ENABLE_API_DOCS: z.enum(['true', 'false']).optional(),
    TRUST_PROXY: z
      .string()
      .default('false')
      .transform((value): boolean | number | string => {
        const trimmed = value.trim().toLowerCase();
        if (trimmed === 'false' || trimmed === '0' || trimmed === '') return false;
        if (trimmed === 'true') return true;
        if (/^\d+$/.test(trimmed)) return Number(trimmed);
        return value.trim();
      }),
  })
  .superRefine((data, ctx) => {
    if (data.AI_PROVIDER === 'gemini') {
      for (const field of ['GEMINI_API_KEY', 'GEMINI_MODEL'] as const) {
        if (!data[field]) {
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: `${field} is required when Gemini is enabled.`,
          });
        }
      }
    }

    if (data.NODE_ENV === 'production' && data.AI_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_PROVIDER'],
        message: 'Mock AI provider cannot be enabled in production.',
      });
    }
    if (data.NODE_ENV === 'production' && data.VIDEO_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['VIDEO_PROVIDER'],
        message: 'Mock video provider cannot be enabled in production.',
      });
    }
    if (data.AUTH_MESSAGE_SENDER === 'mailpit' && data.NODE_ENV !== 'development') {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_MESSAGE_SENDER'],
        message: 'Mailpit sender is restricted to development.',
      });
    }
    if (data.NODE_ENV === 'production' && data.AUTH_MESSAGE_SENDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_MESSAGE_SENDER'],
        message: 'Mock message sender cannot be enabled in production.',
      });
    }
    if (data.NODE_ENV === 'production' && data.MALWARE_SCANNER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['MALWARE_SCANNER'],
        message: 'Mock malware scanner cannot be enabled in production.',
      });
    }
    if (data.NODE_ENV === 'production' && data.NOTIFICATION_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['NOTIFICATION_PROVIDER'],
        message: 'Mock notification provider cannot be enabled in production.',
      });
    }
    if (data.NODE_ENV === 'production' && data.PAYMENT_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'Mock payment provider cannot be enabled in production.',
      });
    }
    if (
      data.PAYMENT_WEBHOOK_SECRET &&
      (data.PAYMENT_WEBHOOK_SECRET === data.JWT_ACCESS_SECRET ||
        data.PAYMENT_WEBHOOK_SECRET === data.OTP_HMAC_SECRET ||
        data.PAYMENT_WEBHOOK_SECRET === data.STORAGE_SIGNING_SECRET)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_WEBHOOK_SECRET'],
        message: 'PAYMENT_WEBHOOK_SECRET must be separate from JWT, OTP, and storage secrets.',
      });
    }
    if (
      data.NODE_ENV === 'production' &&
      (!data.MFA_ENCRYPTION_KEY || data.MFA_ENCRYPTION_KEY.length < 32)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['MFA_ENCRYPTION_KEY'],
        message: 'MFA_ENCRYPTION_KEY (min 32 chars) is required in production.',
      });
    }
    if (
      data.MFA_ENCRYPTION_KEY &&
      (data.MFA_ENCRYPTION_KEY === data.JWT_ACCESS_SECRET ||
        data.MFA_ENCRYPTION_KEY === data.OTP_HMAC_SECRET ||
        data.MFA_ENCRYPTION_KEY === data.STORAGE_SIGNING_SECRET)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['MFA_ENCRYPTION_KEY'],
        message: 'MFA_ENCRYPTION_KEY must be separate from JWT, OTP, and storage secrets.',
      });
    }
    if (data.JWT_ACCESS_SECRET === data.OTP_HMAC_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['OTP_HMAC_SECRET'],
        message: 'OTP_HMAC_SECRET must be separate from JWT_ACCESS_SECRET.',
      });
    }
    if (
      data.STORAGE_SIGNING_SECRET === data.JWT_ACCESS_SECRET ||
      data.STORAGE_SIGNING_SECRET === data.OTP_HMAC_SECRET
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['STORAGE_SIGNING_SECRET'],
        message: 'STORAGE_SIGNING_SECRET must be separate from JWT and OTP secrets.',
      });
    }
  })
  .transform((data) => ({
    ...data,
    ENABLE_API_DOCS:
      data.ENABLE_API_DOCS !== undefined
        ? data.ENABLE_API_DOCS === 'true'
        : data.NODE_ENV !== 'production',
  }));

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
