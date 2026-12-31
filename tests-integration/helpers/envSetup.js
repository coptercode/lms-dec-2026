const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const ENV_TEST_PATH = path.resolve(__dirname, '../../.env.test');

let initialized = false;
let secretValues = [];

function loadTestEnv() {
  if (initialized) {
    return;
  }

  if (!fs.existsSync(ENV_TEST_PATH)) {
    throw new Error('Integration tests require .env.test (copy .env.test.example and configure lms_test).');
  }

  const envTest = dotenv.parse(fs.readFileSync(ENV_TEST_PATH));
  const testDbUrl = (envTest.TEST_DATABASE_URL || '').trim();

  if (!testDbUrl) {
    throw new Error('TEST_DATABASE_URL is missing in .env.test.');
  }

  let parsed;
  try {
    parsed = new URL(testDbUrl);
  } catch {
    throw new Error('TEST_DATABASE_URL in .env.test is not a valid URL.');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('TEST_DATABASE_URL must use postgresql:// protocol.');
  }

  const host = parsed.hostname;
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(`Refusing to run integration tests against non-local host: ${host}`);
  }

  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (dbName !== 'lms_test') {
    throw new Error(`SAFETY ABORT: TEST_DATABASE_URL targets "${dbName}", expected exactly "lms_test".`);
  }

  if (!envTest.JWT_SECRET) {
    throw new Error('JWT_SECRET is missing in .env.test.');
  }
  if (!envTest.ENCRYPTION_KEY || !/^[0-9a-fA-F]{64}$/.test(envTest.ENCRYPTION_KEY)) {
    throw new Error('ENCRYPTION_KEY in .env.test must be a 64-character hex string.');
  }

  // Override process.env BEFORE src/config/env.js or PrismaClient are loaded.
  // dotenv.config() will not overwrite variables already present in process.env.
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = testDbUrl;
  process.env.TEST_DATABASE_URL = testDbUrl;
  process.env.JWT_SECRET = envTest.JWT_SECRET;
  process.env.JWT_EXPIRES_IN = envTest.JWT_EXPIRES_IN || '1d';
  process.env.ENCRYPTION_KEY = envTest.ENCRYPTION_KEY;
  process.env.PORT = envTest.PORT || '3001';
  process.env.CORS_ORIGIN = 'http://localhost:3000';
  process.env.TRUST_PROXY = 'false';
  // Prevent rate limiter from blocking legitimate integration test bursts
  process.env.RATE_LIMIT_WINDOW_MS = '60000';
  process.env.RATE_LIMIT_MAX = '10000';
  process.env.AUTH_RATE_LIMIT_MAX = '10000';
  process.env.AI_TUTOR_RATE_LIMIT_WINDOW_MS = '60000';
  process.env.AI_TUTOR_RATE_LIMIT_MAX = '10000';
  // Ensure integration tests never call paid external AI APIs accidentally
  process.env.AI_TUTOR_PROVIDER = 'none';
  process.env.GEMINI_API_KEY = '';
  process.env.OPENAI_API_KEY = '';
  process.env.AI_VIDEO_PROVIDER = 'none';
  process.env.AI_VIDEO_API_BASE_URL = '';
  process.env.AI_VIDEO_API_KEY = '';
  process.env.AI_VIDEO_MAX_RETRIES = '2';

  const decodedPassword = decodeURIComponent(parsed.password || '');
  secretValues = [
    testDbUrl,
    decodedPassword,
    parsed.password || '',
    envTest.JWT_SECRET,
    envTest.ENCRYPTION_KEY,
  ].filter((v) => typeof v === 'string' && v.length >= 4);

  initialized = true;
}

function scrubSecrets(text) {
  let out = String(text ?? '');
  for (const s of secretValues) {
    out = out.split(s).join('[REDACTED]');
  }
  return out.replace(/postgres(?:ql)?:\/\/\S+/gi, '[REDACTED_URL]');
}

async function assertTestDatabase(prisma) {
  const rows = await prisma.$queryRawUnsafe('SELECT current_database() AS db');
  const activeDb = rows && rows[0] ? rows[0].db : null;
  if (activeDb !== 'lms_test') {
    throw new Error(`SAFETY ABORT: Connected database is "${activeDb}", expected "lms_test".`);
  }
  return activeDb;
}

loadTestEnv();

module.exports = {
  loadTestEnv,
  assertTestDatabase,
  scrubSecrets,
};
