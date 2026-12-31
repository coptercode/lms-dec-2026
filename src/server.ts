import 'dotenv/config';
import { createApp } from './app.js';
import { getEnv } from './shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from './shared/db/prisma.js';
import { createLogger } from './shared/logging/logger.js';

const env = getEnv();
const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV);
const prisma = createPrismaClient(env.DATABASE_URL);

const app = createApp({
  env,
  checkReady: () => checkDatabaseReady(prisma),
});

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'LMS backend server started');
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'Graceful shutdown initiated');
  server.close(() => {
    void prisma.$disconnect().finally(() => {
      logger.info('Server closed and database disconnected');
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
