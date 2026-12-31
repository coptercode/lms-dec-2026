import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { QueryResult, QueryResultRow } from 'pg';
import { z } from 'zod';
import { parseEnv } from '../src/config/env.js';
import { createDatabaseService, type DbClientLike, type DbPoolLike } from '../src/db/pool.js';
import { createLogger } from '../src/lib/logger.js';
import { mapPgError } from '../src/lib/errors.js';
import { validateRequest } from '../src/middleware/validate.js';
import { createApp } from '../src/app.js';

function createMemoryLogger() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(String(chunk));
      cb();
    },
  });
  return {
    logger: createLogger({ level: 'debug', stream }),
    output: () => chunks.join(''),
  };
}

function createFakePool(options?: {
  ready?: boolean;
  failOnQuery?: Error;
}): {
  pool: DbPoolLike;
  executed: Array<{ text: string; params: readonly unknown[] }>;
  released: Array<Error | boolean | undefined>;
  ended: () => boolean;
} {
  const executed: Array<{ text: string; params: readonly unknown[] }> = [];
  const released: Array<Error | boolean | undefined> = [];
  let isEnded = false;

  const emptyResult = { rows: [], rowCount: 0 } as unknown as QueryResult<QueryResultRow>;

  const fakeClient: DbClientLike = {
    async query(text: string, params: readonly unknown[] = []) {
      executed.push({ text, params });
      if (options?.failOnQuery && text.includes('FAIL_TRIGGER')) {
        throw options.failOnQuery;
      }
      return emptyResult;
    },
    release(err?: Error | boolean) {
      released.push(err);
    },
  };

  const pool: DbPoolLike = {
    async query(text: string, params: readonly unknown[] = []) {
      executed.push({ text, params });
      if (options?.ready === false) {
        throw new Error('simulated connection refused');
      }
      return emptyResult;
    },
    async connect() {
      return fakeClient;
    },
    async end() {
      isEnded = true;
    },
  };

  return { pool, executed, released, ended: () => isEnded };
}

async function withServer(
  options: Parameters<typeof createApp>[0],
  fn: (baseUrl: string) => Promise<void>
) {
  const app = createApp(options);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('Environment validation', () => {
  it('accepts safe defaults without DATABASE_URL', () => {
    const env = parseEnv({});
    assert.equal(env.API_HOST, '127.0.0.1');
    assert.equal(env.API_PORT, 3001);
    assert.equal(env.DATABASE_URL, undefined);
    assert.equal(env.ENABLE_AI_TUTOR, false);
    assert.deepEqual(env.WEB_ORIGIN, ['http://127.0.0.1:5173', 'http://localhost:5173']);
  });

  it('rejects invalid API_PORT and invalid DATABASE_URL', () => {
    assert.throws(() => parseEnv({ API_PORT: '99999' }), /API_PORT/);
    assert.throws(() => parseEnv({ DATABASE_URL: 'mysql://bad/db' }), /DATABASE_URL/);
    assert.throws(() => parseEnv({ WEB_ORIGIN: 'not-a-url' }), /WEB_ORIGIN/);
  });
});

describe('Structured logger redaction', () => {
  it('redacts secrets, tokens, connection strings, and PII fields', () => {
    const mem = createMemoryLogger();
    mem.logger.info(
      {
        password: 'super-secret-password',
        token: 'opaque-token-123',
        DATABASE_URL: 'postgresql://user:secret@127.0.0.1:5432/lms_dev',
        email: 'student@school.example',
        phone: '+919999999999',
        req: { headers: { authorization: 'Bearer abc.def', cookie: 'rt=xyz' } },
      },
      'test log'
    );
    const out = mem.output();
    assert.ok(!out.includes('super-secret-password'));
    assert.ok(!out.includes('opaque-token-123'));
    assert.ok(!out.includes('user:secret'));
    assert.ok(!out.includes('student@school.example'));
    assert.ok(!out.includes('+919999999999'));
    assert.ok(!out.includes('Bearer abc.def'));
    assert.ok(!out.includes('rt=xyz'));
    assert.ok(out.includes('[REDACTED]'));
  });
});

describe('PostgreSQL error mapper', () => {
  it('maps unique, FK, and invalid input codes without leaking SQL details', () => {
    const dup = mapPgError({ code: '23505', message: 'duplicate key value on Secret_idx' });
    assert.equal(dup?.statusCode, 409);
    assert.equal(dup?.code, 'CONFLICT');
    assert.ok(!dup?.message.includes('Secret_idx'));

    const fk = mapPgError({ code: '23503', message: 'violates foreign key' });
    assert.equal(fk?.statusCode, 422);
    assert.equal(fk?.code, 'VALIDATION_FAILED');

    const bad = mapPgError({ code: '22P02', message: 'invalid uuid' });
    assert.equal(bad?.statusCode, 400);
    assert.equal(bad?.code, 'BAD_REQUEST');
  });
});

describe('Database transaction helper (mocked pool)', () => {
  const baseDbEnv = {
    DATABASE_URL: undefined,
    DB_POOL_MAX: 5,
    DB_IDLE_TIMEOUT_MS: 1000,
    DB_CONN_TIMEOUT_MS: 1000,
    DB_QUERY_TIMEOUT_MS: 1000,
    DB_SSL: false,
  };

  it('commits with transaction-local school context and UTC timezone, then releases', async () => {
    const fake = createFakePool();
    const db = createDatabaseService(baseDbEnv, fake.pool);
    const schoolId = '11111111-1111-4111-8111-111111111111';

    const value = await db.withTenantTx(schoolId, async (tx) => {
      await tx.query('SELECT $1::text', ['ok']);
      return 42;
    });

    assert.equal(value, 42);
    assert.equal(fake.executed[0].text, 'BEGIN ISOLATION LEVEL READ COMMITTED');
    assert.equal(fake.executed[1].text, "SET LOCAL TimeZone = 'UTC'");
    assert.equal(fake.executed[2].text, "SET LOCAL lock_timeout = '5s'");
    assert.equal(fake.executed[3].text, "SELECT set_config('app.school_id', $1, true)");
    assert.deepEqual(fake.executed[3].params, [schoolId]);
    assert.equal(fake.executed[4].text, 'SELECT $1::text');
    assert.equal(fake.executed[5].text, 'COMMIT');
    assert.equal(fake.released.length, 1);

    await db.close();
    assert.equal(fake.ended(), true);
  });

  it('rolls back and releases client when work throws', async () => {
    const fake = createFakePool({ failOnQuery: new Error('boom') });
    const db = createDatabaseService(baseDbEnv, fake.pool);
    const schoolId = '11111111-1111-4111-8111-111111111111';

    await assert.rejects(
      () => db.withTenantTx(schoolId, (tx) => tx.query('SELECT FAIL_TRIGGER')),
      /boom/
    );

    const texts = fake.executed.map((q) => q.text);
    assert.ok(texts.includes('ROLLBACK'));
    assert.ok(!texts.includes('COMMIT'));
    assert.equal(fake.released.length, 1);
  });

  it('rejects non-UUID schoolId before opening a transaction', async () => {
    const fake = createFakePool();
    const db = createDatabaseService(baseDbEnv, fake.pool);

    await assert.rejects(() => db.withTenantTx('not-a-uuid', async () => 'x'), /Invalid school/);
    assert.equal(fake.executed.length, 0);
  });
});

describe('HTTP foundation, health, CORS, headers, validation & rate limit', () => {
  const baseEnv = parseEnv({
    API_HOST: '127.0.0.1',
    API_PORT: '3001',
    WEB_ORIGIN: 'http://127.0.0.1:5173',
    LOG_LEVEL: 'silent',
    RATE_LIMIT_WINDOW_MS: '60000',
    RATE_LIMIT_MAX: '50',
    ENABLE_AI_TUTOR: 'false',
  });

  it('health live returns 200 and ready returns 503 when DB is unconfigured (no secrets leaked)', async () => {
    const mem = createMemoryLogger();
    const db = createDatabaseService(baseEnv, null);

    await withServer({ env: baseEnv, logger: mem.logger, db }, async (baseUrl) => {
      const live = await fetch(`${baseUrl}/api/v1/health/live`);
      assert.equal(live.status, 200);
      assert.ok(live.headers.get('x-request-id'));
      assert.equal(live.headers.get('x-content-type-options'), 'nosniff');
      assert.deepEqual(await live.json(), { data: { status: 'ok', service: 'lms-api' } });

      const ready = await fetch(`${baseUrl}/api/v1/health/ready`);
      assert.equal(ready.status, 503);
      const readyBody = await ready.text();
      assert.ok(!readyBody.includes('postgres'));
      assert.ok(!readyBody.includes('password'));
      assert.deepEqual(JSON.parse(readyBody), {
        data: { status: 'unavailable', service: 'lms-api', database: 'unavailable' },
      });
    });
  });

  it('health ready returns 200 when mocked DB responds and 503 when it fails', async () => {
    const mem = createMemoryLogger();
    const okDb = createDatabaseService(baseEnv, createFakePool({ ready: true }).pool);
    await withServer({ env: baseEnv, logger: mem.logger, db: okDb }, async (baseUrl) => {
      const ready = await fetch(`${baseUrl}/api/v1/health/ready`);
      assert.equal(ready.status, 200);
      assert.deepEqual(await ready.json(), {
        data: { status: 'ok', service: 'lms-api', database: 'ok' },
      });
    });

    const failDb = createDatabaseService(baseEnv, createFakePool({ ready: false }).pool);
    await withServer({ env: baseEnv, logger: mem.logger, db: failDb }, async (baseUrl) => {
      const ready = await fetch(`${baseUrl}/api/v1/health/ready`);
      assert.equal(ready.status, 503);
    });
  });

  it('CORS allows configured origin and rejects unauthorized origin', async () => {
    const mem = createMemoryLogger();
    const db = createDatabaseService(baseEnv, null);

    await withServer({ env: baseEnv, logger: mem.logger, db }, async (baseUrl) => {
      const allowed = await fetch(`${baseUrl}/api/v1/health/live`, {
        headers: { Origin: 'http://127.0.0.1:5173' },
      });
      assert.equal(allowed.status, 200);
      assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');

      const denied = await fetch(`${baseUrl}/api/v1/health/live`, {
        headers: { Origin: 'https://evil.example' },
      });
      assert.equal(denied.status, 403);
      const body = (await denied.json()) as { error: { code: string } };
      assert.equal(body.error.code, 'CORS_ORIGIN_DENIED');
    });
  });

  it('strict validation rejects unknown fields including injected schoolId with 422', async () => {
    const mem = createMemoryLogger();
    const db = createDatabaseService(baseEnv, null);
    const strictSchema = z.object({ title: z.string().min(1) }).strict();

    await withServer(
      {
        env: baseEnv,
        logger: mem.logger,
        db,
        extraRoutes: (app) => {
          app.post('/test/strict', validateRequest({ body: strictSchema }), (req, res) => {
            res.json({ data: req.body });
          });
        },
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/test/strict`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Hello', schoolId: '11111111-1111-4111-8111-111111111111' }),
        });
        assert.equal(res.status, 422);
        const body = (await res.json()) as { error: { code: string; details?: unknown[] } };
        assert.equal(body.error.code, 'VALIDATION_FAILED');
        assert.ok(Array.isArray(body.error.details) && body.error.details.length > 0);
      }
    );
  });

  it('rate limiter returns 429 RATE_LIMITED once threshold is exceeded', async () => {
    const mem = createMemoryLogger();
    const db = createDatabaseService(baseEnv, null);
    const tightEnv = { ...baseEnv, RATE_LIMIT_MAX: 2 };

    await withServer(
      {
        env: tightEnv,
        logger: mem.logger,
        db,
        extraRoutes: (app) => {
          app.get('/test/ping', (_req, res) => {
            res.json({ ok: true });
          });
        },
      },
      async (baseUrl) => {
        const r1 = await fetch(`${baseUrl}/test/ping`);
        const r2 = await fetch(`${baseUrl}/test/ping`);
        const r3 = await fetch(`${baseUrl}/test/ping`);
        assert.equal(r1.status, 200);
        assert.equal(r2.status, 200);
        assert.equal(r3.status, 429);
        const body = (await r3.json()) as { error: { code: string } };
        assert.equal(body.error.code, 'RATE_LIMITED');
      }
    );
  });

  it('keeps /api/tutor strictly disabled during baseline testing', async () => {
    const mem = createMemoryLogger();
    const db = createDatabaseService(baseEnv, null);

    await withServer({ env: baseEnv, logger: mem.logger, db }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/tutor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Explain slope' }),
      });
      assert.equal(res.status, 503);
    });
  });
});
