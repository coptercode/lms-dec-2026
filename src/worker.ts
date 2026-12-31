import 'dotenv/config';
import { getEnv } from './shared/config/env.js';
import { createPrismaClient } from './shared/db/prisma.js';
import { JobWorker } from './shared/jobs/worker.js';
import { createLogger } from './shared/logging/logger.js';
import { createNotificationProvider } from './shared/notifications/notification-provider.js';
import { createMalwareScanner } from './shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from './shared/storage/storage.js';

/**
 * Dedicated background worker entrypoint.
 * Run with `npm run start:worker` (`node dist/worker.js`).
 */
const env = getEnv();
const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV);
const prisma = createPrismaClient(env.DATABASE_URL);
const notificationProvider = createNotificationProvider(env);
const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
const scanner = createMalwareScanner(env);
const jobWorker = new JobWorker(prisma, env, notificationProvider, storage, scanner, logger);

void jobWorker
  .start()
  .then(() => {
    logger.info({ env: env.NODE_ENV, pgBossEnabled: env.PG_BOSS_ENABLED }, 'LMS worker started');
  })
  .catch((err: unknown) => {
    logger.error({ err }, 'Failed to start LMS worker');
    process.exit(1);
  });

function shutdown(signal: string): void {
  logger.info({ signal }, 'Graceful worker shutdown initiated');
  void jobWorker
    .stop()
    .then(() => prisma.$disconnect())
    .finally(() => {
      logger.info('Worker stopped and database disconnected');
      process.exit(0);
    });
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
