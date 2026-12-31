import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';

const env = parseEnv(process.env);
const prisma = createPrismaClient(env.DATABASE_URL);

afterAll(async () => {
  await prisma.$disconnect();
});

describe('health, openapi and error envelope', () => {
  it('GET /health/live returns 200 ok', async () => {
    const app = createApp({ env, checkReady: () => checkDatabaseReady(prisma) });

    const res = await request(app).get('/health/live');
    const body = res.body as { status: string; uptimeSeconds: number };

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ status: 'ok' });
    expect(typeof body.uptimeSeconds).toBe('number');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('GET /health/ready returns 200 when lms_test database responds to SELECT 1', async () => {
    const app = createApp({ env, checkReady: () => checkDatabaseReady(prisma) });

    const res = await request(app).get('/health/ready');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('GET /health/ready returns 503 with standard error envelope when DB check fails', async () => {
    const app = createApp({
      env,
      checkReady: () => Promise.reject(new Error('DB connection refused')),
    });

    const res = await request(app).get('/health/ready').set('x-request-id', 'req-test-503');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database is not ready',
        details: null,
        requestId: 'req-test-503',
      },
    });
  });

  it('returns 404 with standard error envelope for unknown routes', async () => {
    const app = createApp({ env, checkReady: () => checkDatabaseReady(prisma) });

    const res = await request(app).get('/api/v1/does-not-exist').set('x-request-id', 'req-404');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found: GET /api/v1/does-not-exist',
        details: null,
        requestId: 'req-404',
      },
    });
  });

  it('GET /api/docs.json serves Zod-generated OpenAPI 3 document', async () => {
    const app = createApp({ env, checkReady: () => checkDatabaseReady(prisma) });

    const res = await request(app).get('/api/docs.json');
    const body = res.body as {
      openapi: string;
      paths: Record<string, unknown>;
      components: { schemas: Record<string, unknown> };
    };

    expect(res.status).toBe(200);
    expect(body.openapi).toBe('3.0.3');
    expect(body.paths).toHaveProperty('/health/live');
    expect(body.paths).toHaveProperty('/health/ready');
    expect(body.components.schemas).toHaveProperty('ErrorResponse');
  });
});
