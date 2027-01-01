import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const env = parseEnv(process.env);
const prisma = createPrismaClient(env.DATABASE_URL);
const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender: new MockAuthMessageSender(env.NODE_ENV),
  storage: new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET),
  scanner: new MockMalwareScanner(env.NODE_ENV),
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('calendar routes', () => {
  it('rejects unauthenticated requests with 401', async () => {
    const endpoints: Array<[string, string]> = [
      ['get', '/api/v1/calendar/events'],
      ['get', '/api/v1/calendar/live-classes'],
      ['post', '/api/v1/calendar/live-classes'],
    ];

    for (const [method, url] of endpoints) {
      const res = await request(app)[method as 'get' | 'post'](url);
      expect(res.status, `${method.toUpperCase()} ${url}`).toBe(401);
    }
  });

  it('registers calendar paths in OpenAPI docs and disables docs when ENABLE_API_DOCS is false', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    const body = res.body as { paths: Record<string, unknown> };
    expect(body.paths).toHaveProperty('/api/v1/calendar/events');
    expect(body.paths).toHaveProperty('/api/v1/calendar/live-classes');

    const docsDisabledApp = createApp({
      env: { ...env, ENABLE_API_DOCS: false },
      checkReady: () => checkDatabaseReady(prisma),
    });
    const disabledRes = await request(docsDisabledApp).get('/api/docs.json');
    expect(disabledRes.status).toBe(404);
  });
});
