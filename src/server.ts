import 'dotenv/config';
import { createApp } from './app.js';
import { getEnv } from './shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from './shared/db/prisma.js';
import { createLogger } from './shared/logging/logger.js';
import { createAuthMessageSender } from './shared/notifications/auth-message-sender.js';
import { createAIProvider, createVideoProvider } from './shared/ai/ai-providers.js';
import { createMalwareScanner } from './shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from './shared/storage/storage.js';

/**
 * HTTP API server entrypoint ONLY.
 * Scheduled background jobs run exclusively in `src/worker.ts` (`npm run start:worker`)
 * so they are never duplicated when scaling the API horizontally.
 */
const env = getEnv();
const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV);
const prisma = createPrismaClient(env.DATABASE_URL);
const messageSender = createAuthMessageSender(env);
const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
const scanner = createMalwareScanner(env);
const aiProvider = createAIProvider(env);
const videoProvider = createVideoProvider(env);

const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
  prisma,
  messageSender,
  storage,
  scanner,
  aiProvider,
  videoProvider,
});

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, trustProxy: env.TRUST_PROXY },
    'LMS API server started (jobs disabled in API process; run worker separately)',
  );
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'Graceful API shutdown initiated');
  server.close(() => {
    void prisma.$disconnect().finally(() => {
      logger.info('API server closed and database disconnected');
      process.exit(0);
    });
  });
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
