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

describe('digital library routes', () => {
  it('rejects unauthenticated requests with 401', async () => {
    const endpoints: Array<[string, string]> = [
      ['get', '/api/v1/library/admin/overview'],
      ['get', '/api/v1/library/materials'],
      ['post', '/api/v1/library/materials'],
      ['get', '/api/v1/library/notes'],
    ];

    for (const [method, url] of endpoints) {
      const res = await request(app)[method as 'get' | 'post'](url);
      expect(res.status, `${method.toUpperCase()} ${url}`).toBe(401);
    }
  });

  it('registers library paths in OpenAPI docs', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    const body = res.body as { paths: Record<string, unknown> };
    expect(body.paths).toHaveProperty('/api/v1/library/materials');
    expect(body.paths).toHaveProperty('/api/v1/library/materials/{id}/file');
    expect(body.paths).toHaveProperty('/api/v1/library/notes');
  });
});
