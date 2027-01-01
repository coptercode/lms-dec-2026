const path = require('path');
require('dotenv').config({
  path: process.env.ENV_FILE ? path.resolve(process.env.ENV_FILE) : undefined,
});

const env = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30),
  encryptionKey: process.env.ENCRYPTION_KEY,
  corsOrigin: process.env.CORS_ORIGIN || '',
  trustProxy: process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 900000),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 200),
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 20),
  storageDriver: process.env.STORAGE_DRIVER || 'local',
  fileStorageDir: process.env.FILE_STORAGE_DIR
    ? path.resolve(process.env.FILE_STORAGE_DIR)
    : path.resolve(__dirname, '../../storage_uploads'),
  maxFileSizeBytes: Number(process.env.MAX_FILE_SIZE_BYTES || 200 * 1024 * 1024),
  // AI Personal Tutor (optional until configured; never hardcoded)
  aiTutorProvider: (process.env.AI_TUTOR_PROVIDER || '').trim().toLowerCase(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.0-flash').trim(),
  openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  openaiModel: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
  openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim(),
  aiTutorTimeoutMs: Number(process.env.AI_TUTOR_TIMEOUT_MS || 30000),
  aiTutorMaxOutputTokens: Number(process.env.AI_TUTOR_MAX_OUTPUT_TOKENS || 1024),
  aiTutorRateLimitWindowMs: Number(process.env.AI_TUTOR_RATE_LIMIT_WINDOW_MS || 60000),
  aiTutorRateLimitMax: Number(process.env.AI_TUTOR_RATE_LIMIT_MAX || 15),
  // AI Concept Video Generation (optional until configured; never faked)
  aiVideoProvider: (process.env.AI_VIDEO_PROVIDER || '').trim().toLowerCase(),
  aiVideoApiBaseUrl: (process.env.AI_VIDEO_API_BASE_URL || '').trim(),
  aiVideoApiKey: (process.env.AI_VIDEO_API_KEY || '').trim(),
  aiVideoTimeoutMs: Number(process.env.AI_VIDEO_TIMEOUT_MS || 30000),
  aiVideoMaxRetries: Number(process.env.AI_VIDEO_MAX_RETRIES || 3),
  // Payment gateway webhook secret (optional until configured; never faked)
  paymentWebhookSecret: (process.env.PAYMENT_WEBHOOK_SECRET || '').trim(),
  // Frontend base URL used strictly for links inside outgoing activation/reset emails
  appUrl: (process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173')
    .trim()
    .replace(/\/+$/, ''),
  // Email delivery (optional until configured; supported: resend)
  emailProvider: (process.env.EMAIL_PROVIDER || '').trim().toLowerCase(),
  resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
  emailFrom: (process.env.EMAIL_FROM || '').trim(),
  emailTimeoutMs: Number(process.env.EMAIL_TIMEOUT_MS || 15000),
  // Live-class conferencing provider (optional; preferred: jitsi; never fakes URLs)
  liveClassProvider: (process.env.LIVE_CLASS_PROVIDER || '').trim().toLowerCase(),
  jitsiDomain: (process.env.JITSI_DOMAIN || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, ''),
};

if (!env.databaseUrl) {
  throw new Error('DATABASE_URL environment variable is required');
}
if (!env.jwtSecret) {
  throw new Error('JWT_SECRET environment variable is required');
}
if (!env.encryptionKey || !/^[0-9a-fA-F]{64}$/.test(env.encryptionKey)) {
  throw new Error('ENCRYPTION_KEY environment variable must be a 64-character hex string');
}
if (env.nodeEnv === 'production' && (!env.corsOrigin || env.corsOrigin.trim() === '*')) {
  throw new Error('CORS_ORIGIN must be explicitly set to allowed origins (not "*") in production');
}

module.exports = env;
