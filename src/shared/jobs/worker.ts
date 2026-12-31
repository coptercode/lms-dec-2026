import { PgBoss } from 'pg-boss';
import type pino from 'pino';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AnalyticsService } from '../../modules/analytics/analytics.service.js';
import { AssessmentService } from '../../modules/assessment/assessment.service.js';
import { PlatformService } from '../../modules/platform/platform.service.js';
import { BillingService } from '../../modules/billing/billing.service.js';
import { MockPaymentProvider } from '../billing/payment-provider.js';
import type { Env } from '../config/env.js';
import type { NotificationProvider } from '../notifications/notification-provider.js';
import { processDueNotifications } from '../notifications/notification.service.js';
import type { MalwareScanner } from '../scanning/malware-scanner.js';
import type { StorageAdapter } from '../storage/storage.js';

export const JOB_FINALIZE_EXPIRED_ATTEMPTS = 'finalize-expired-attempts';
export const JOB_DELIVER_NOTIFICATIONS = 'deliver-notifications';
export const JOB_DELETE_EXPIRED_EXPORTS = 'delete-expired-exports';
export const JOB_PURGE_EXPIRED_IMPORTS = 'purge-expired-imports';
export const JOB_RETRY_FILE_DELETIONS = 'retry-file-deletions';
export const JOB_ADVANCE_SUBSCRIPTIONS = 'advance-subscriptions';
export const JOB_RELEASE_ABANDONED_CHECKOUTS = 'release-abandoned-checkouts';

export class JobWorker {
  private boss: PgBoss | null = null;
  private readonly assessmentService: AssessmentService;
  private readonly analyticsService: AnalyticsService;
  private readonly platformService: PlatformService;
  private readonly billingService: BillingService;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
    private readonly notificationProvider: NotificationProvider,
    private readonly storage: StorageAdapter,
    private readonly scanner: MalwareScanner,
    private readonly logger: pino.Logger,
  ) {
    this.assessmentService = new AssessmentService(prisma);
    this.analyticsService = new AnalyticsService(prisma, env, storage, scanner);
    this.platformService = new PlatformService(prisma, env, storage);
    this.billingService = new BillingService(
      prisma,
      env,
      new MockPaymentProvider(env.NODE_ENV),
    );
  }

  async start(): Promise<void> {
    if (!this.env.PG_BOSS_ENABLED) return;

    const boss = new PgBoss(this.env.DATABASE_URL);
    boss.on('error', (err) => {
      this.logger.error({ err }, 'pg-boss error');
    });

    await boss.start();
    await boss.createQueue(JOB_FINALIZE_EXPIRED_ATTEMPTS);
    await boss.createQueue(JOB_DELIVER_NOTIFICATIONS);
    await boss.createQueue(JOB_DELETE_EXPIRED_EXPORTS);
    await boss.createQueue(JOB_PURGE_EXPIRED_IMPORTS);
    await boss.createQueue(JOB_RETRY_FILE_DELETIONS);
    await boss.createQueue(JOB_ADVANCE_SUBSCRIPTIONS);
    await boss.createQueue(JOB_RELEASE_ABANDONED_CHECKOUTS);

    await boss.work(JOB_FINALIZE_EXPIRED_ATTEMPTS, async () => {
      const count = await this.assessmentService.finalizeExpiredAttempts(new Date());
      if (count > 0) {
        this.logger.info({ count }, 'Finalized expired assessment attempts');
      }
    });

    await boss.work(JOB_DELIVER_NOTIFICATIONS, async () => {
      const result = await processDueNotifications(
        this.prisma,
        this.notificationProvider,
        new Date(),
      );
      if (result.sent > 0 || result.deferred > 0 || result.failed > 0) {
        this.logger.info(result, 'Processed notification batch');
      }
    });

    await boss.work(JOB_DELETE_EXPIRED_EXPORTS, async () => {
      const count = await this.analyticsService.deleteExpiredExports(new Date());
      if (count > 0) {
        this.logger.info({ count }, 'Deleted expired export files');
      }
    });

    await boss.work(JOB_PURGE_EXPIRED_IMPORTS, async () => {
      const result = await this.platformService.purgeExpiredImportData(new Date());
      if (result.userImportsPurged > 0 || result.curriculumImportsPurged > 0) {
        this.logger.info(result, 'Purged expired import payloads');
      }
    });

    await boss.work(JOB_RETRY_FILE_DELETIONS, async () => {
      const result = await this.platformService.retryPendingFileDeletions();
      if (result.processed > 0) {
        this.logger.info(result, 'Retried pending deletion file cleanups');
      }
    });

    await boss.work(JOB_ADVANCE_SUBSCRIPTIONS, async () => {
      const result = await this.billingService.advanceSubscriptionLifecycles(new Date());
      if (
        result.expiredTrials > 0 ||
        result.movedToPastDue > 0 ||
        result.movedToGrace > 0 ||
        result.expired > 0 ||
        result.cancelled > 0
      ) {
        this.logger.info(result, 'Advanced subscription lifecycles');
      }
    });

    await boss.work(JOB_RELEASE_ABANDONED_CHECKOUTS, async () => {
      const count = await this.billingService.releaseAbandonedCheckouts(new Date());
      if (count > 0) {
        this.logger.info({ count }, 'Released abandoned checkout coupons');
      }
    });

    await boss.schedule(JOB_FINALIZE_EXPIRED_ATTEMPTS, this.env.EXPIRED_ATTEMPTS_CRON);
    await boss.schedule(JOB_DELIVER_NOTIFICATIONS, '* * * * *');
    await boss.schedule(JOB_DELETE_EXPIRED_EXPORTS, '*/15 * * * *');
    await boss.schedule(JOB_PURGE_EXPIRED_IMPORTS, '0 * * * *');
    await boss.schedule(JOB_RETRY_FILE_DELETIONS, '*/10 * * * *');
    await boss.schedule(JOB_ADVANCE_SUBSCRIPTIONS, '0 * * * *');
    await boss.schedule(JOB_RELEASE_ABANDONED_CHECKOUTS, '*/15 * * * *');

    this.boss = boss;
    this.logger.info('pg-boss worker started');
  }

  async stop(): Promise<void> {
    if (this.boss) {
      await this.boss.stop();
      this.boss = null;
    }
  }
}
