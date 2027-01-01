import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/shared/config/env.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';

const baseValid = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://lms:pass@localhost:5432/lms_test?schema=public',
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  OTP_HMAC_SECRET: 'b'.repeat(40),
  STORAGE_SIGNING_SECRET: 'd'.repeat(40),
  AUTH_MESSAGE_SENDER: 'mock',
  MALWARE_SCANNER: 'mock',
};

describe('env configuration', () => {
  it('parses valid environment variables and splits CORS origins', () => {
    const env = parseEnv({
      ...baseValid,
      PORT: '4000',
      LOG_LEVEL: 'debug',
      CORS_ORIGINS: 'http://localhost:5173, https://app.example.com ',
    });

    expect(env.PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('rejects missing DATABASE_URL', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        JWT_ACCESS_SECRET: 'a'.repeat(40),
        OTP_HMAC_SECRET: 'b'.repeat(40),
        STORAGE_SIGNING_SECRET: 'd'.repeat(40),
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects invalid PORT', () => {
    expect(() =>
      parseEnv({
        ...baseValid,
        PORT: '99999',
      }),
    ).toThrow(/PORT/);
  });

  it('rejects mock message sender and mock malware scanner in production', () => {
    expect(() =>
      parseEnv({
        ...baseValid,
        NODE_ENV: 'production',
        AUTH_MESSAGE_SENDER: 'mock',
        MALWARE_SCANNER: 'disabled',
      }),
    ).toThrow(/Mock message sender cannot be enabled in production/i);

    expect(() =>
      parseEnv({
        ...baseValid,
        NODE_ENV: 'production',
        AUTH_MESSAGE_SENDER: 'disabled',
        MALWARE_SCANNER: 'mock',
      }),
    ).toThrow(/Mock malware scanner cannot be enabled in production/i);

    expect(() => new MockAuthMessageSender('production')).toThrow(/production/i);
    expect(() => new MockMalwareScanner('production')).toThrow(/production/i);
  });

  it('rejects reusing the same secret for JWT, OTP HMAC, and storage signing', () => {
    const same = 'c'.repeat(40);
    expect(() =>
      parseEnv({
        ...baseValid,
        JWT_ACCESS_SECRET: same,
        OTP_HMAC_SECRET: same,
      }),
    ).toThrow(/separate from JWT_ACCESS_SECRET/i);
  });

  it('defaults ENABLE_API_DOCS to true outside production and false in production', () => {
    expect(parseEnv(baseValid).ENABLE_API_DOCS).toBe(true);
    expect(parseEnv({ ...baseValid, ENABLE_API_DOCS: 'false' }).ENABLE_API_DOCS).toBe(false);

    const prodValid = {
      ...baseValid,
      NODE_ENV: 'production',
      AUTH_MESSAGE_SENDER: 'disabled',
      MALWARE_SCANNER: 'disabled',
      NOTIFICATION_PROVIDER: 'disabled',
      AI_PROVIDER: 'disabled',
      VIDEO_PROVIDER: 'disabled',
      PAYMENT_PROVIDER: 'disabled',
      MFA_ENCRYPTION_KEY: 'e'.repeat(40),
    };
    expect(parseEnv(prodValid).ENABLE_API_DOCS).toBe(false);
    expect(parseEnv({ ...prodValid, ENABLE_API_DOCS: 'true' }).ENABLE_API_DOCS).toBe(true);
  });
});
