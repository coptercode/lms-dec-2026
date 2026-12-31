import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/shared/config/env.js';

describe('env configuration', () => {
  it('parses valid environment variables and splits CORS origins', () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      PORT: '4000',
      LOG_LEVEL: 'debug',
      CORS_ORIGINS: 'http://localhost:5173, https://app.example.com ',
      DATABASE_URL: 'postgresql://lms:pass@localhost:5432/lms_test?schema=public',
    });

    expect(env.PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('rejects missing DATABASE_URL', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects invalid PORT', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        PORT: '99999',
        DATABASE_URL: 'postgresql://lms:pass@localhost:5432/lms_test?schema=public',
      }),
    ).toThrow(/PORT/);
  });
});
