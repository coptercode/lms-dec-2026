import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../lib/errors.js';

const uuidSchema = z.string().uuid();

export interface DbClientLike {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[]
  ): Promise<QueryResult<R>>;
  release(err?: Error | boolean): void;
}

export interface DbPoolLike {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[]
  ): Promise<QueryResult<R>>;
  connect(): Promise<DbClientLike>;
  end(): Promise<void>;
}

export interface DatabaseService {
  readonly isConfigured: boolean;
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[]
  ): Promise<QueryResult<R>>;
  withTransaction<T>(work: (tx: DbClientLike) => Promise<T>): Promise<T>;
  /**
   * Executes work inside a transaction with transaction-local `app.school_id` and UTC timezone.
   *
   * IMPORTANT: Row-Level Security (RLS) is NOT currently enabled in the organisation schema.
   * Calling `withTenantTx` sets context for future RLS policies and standardizes UTC/lock safety,
   * but it is NOT database-enforced tenant isolation on its own. Repositories must still filter
   * explicitly by `"schoolId" = $1`.
   */
  withTenantTx<T>(schoolId: string, work: (tx: DbClientLike) => Promise<T>): Promise<T>;
  checkReadiness(): Promise<boolean>;
  close(): Promise<void>;
}

export function createDatabaseService(
  env: Pick<
    AppEnv,
    'DATABASE_URL' | 'DB_POOL_MAX' | 'DB_IDLE_TIMEOUT_MS' | 'DB_CONN_TIMEOUT_MS' | 'DB_QUERY_TIMEOUT_MS' | 'DB_SSL'
  >,
  injectedPool?: DbPoolLike | null
): DatabaseService {
  const pool: DbPoolLike | null =
    injectedPool !== undefined
      ? injectedPool
      : env.DATABASE_URL
        ? new Pool({
            connectionString: env.DATABASE_URL,
            max: env.DB_POOL_MAX,
            idleTimeoutMillis: env.DB_IDLE_TIMEOUT_MS,
            connectionTimeoutMillis: env.DB_CONN_TIMEOUT_MS,
            query_timeout: env.DB_QUERY_TIMEOUT_MS,
            ssl: env.DB_SSL ? { rejectUnauthorized: true } : false,
          })
        : null;

  function requirePool(): DbPoolLike {
    if (!pool) {
      throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is not configured.');
    }
    return pool;
  }

  async function query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params: readonly unknown[] = []
  ): Promise<QueryResult<R>> {
    return requirePool().query<R>(text, params);
  }

  async function runInTransaction<T>(
    setupStatements: ReadonlyArray<{ text: string; params?: readonly unknown[] }>,
    work: (tx: DbClientLike) => Promise<T>
  ): Promise<T> {
    const client = await requirePool().connect();
    let releaseErr: Error | boolean | undefined;
    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await client.query("SET LOCAL TimeZone = 'UTC'");
      await client.query("SET LOCAL lock_timeout = '5s'");
      for (const stmt of setupStatements) {
        await client.query(stmt.text, stmt.params ?? []);
      }
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        releaseErr = rollbackErr instanceof Error ? rollbackErr : true;
      }
      throw err;
    } finally {
      client.release(releaseErr);
    }
  }

  async function withTransaction<T>(work: (tx: DbClientLike) => Promise<T>): Promise<T> {
    return runInTransaction([], work);
  }

  async function withTenantTx<T>(
    schoolId: string,
    work: (tx: DbClientLike) => Promise<T>
  ): Promise<T> {
    const parsed = uuidSchema.safeParse(schoolId);
    if (!parsed.success) {
      throw new AppError(400, 'BAD_REQUEST', 'Invalid school context identifier.');
    }
    return runInTransaction(
      [{ text: "SELECT set_config('app.school_id', $1, true)", params: [parsed.data] }],
      work
    );
  }

  async function checkReadiness(): Promise<boolean> {
    if (!pool) return false;
    try {
      await pool.query('SELECT 1 AS ready');
      return true;
    } catch {
      return false;
    }
  }

  async function close(): Promise<void> {
    if (!pool) return;
    await pool.end();
  }

  return {
    get isConfigured() {
      return pool !== null;
    },
    query,
    withTransaction,
    withTenantTx,
    checkReadiness,
    close,
  };
}

export type { PoolClient };
