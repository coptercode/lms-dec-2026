import 'dotenv/config';
import { parseEnv } from './config/env.js';
import { createDatabaseService } from './db/pool.js';
import { createLogger } from './lib/logger.js';
import { createApp } from './app.js';

const env = parseEnv(process.env);
const logger = createLogger({ level: env.LOG_LEVEL });
const db = createDatabaseService(env);
const app = createApp({ env, logger, db });

const server = app.listen(env.API_PORT, env.API_HOST, () => {
  logger.info(
    {
      host: env.API_HOST,
      port: env.API_PORT,
      env: env.NODE_ENV,
      databaseConfigured: db.isConfigured,
      aiTutorEnabled: env.ENABLE_AI_TUTOR,
    },
    'LMS API server started'
  );
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down LMS API server');

  const forceTimer = setTimeout(() => {
    logger.warn('Forced shutdown timeout reached');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });

  try {
    await db.close();
  } catch (err) {
    logger.error(
      { errName: err instanceof Error ? err.name : 'UnknownError' },
      'Error closing database pool'
    );
  }

  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
