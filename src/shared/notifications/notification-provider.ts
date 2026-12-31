import type { NotificationChannel } from '../../generated/prisma/client.js';
import type { Env } from '../config/env.js';

export interface OutboundNotification {
  notificationId: string;
  recipientUserId: string;
  channel: NotificationChannel;
  subject: string;
  body: string;
}

export interface NotificationProvider {
  readonly name: string;
  send(msg: OutboundNotification): Promise<void>;
}

/**
 * In-memory mock provider for dev/test ONLY.
 * Throws if instantiated when NODE_ENV === 'production'.
 */
export class MockNotificationProvider implements NotificationProvider {
  public readonly name = 'mock';
  public readonly sent: OutboundNotification[] = [];
  private failuresRemaining = 0;

  constructor(nodeEnv: string) {
    if (nodeEnv === 'production') {
      throw new Error('MockNotificationProvider cannot be enabled in production.');
    }
  }

  failNext(times: number): void {
    this.failuresRemaining = times;
  }

  send(msg: OutboundNotification): Promise<void> {
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      return Promise.reject(new Error('Simulated transient provider failure'));
    }
    this.sent.push(msg);
    return Promise.resolve();
  }

  clear(): void {
    this.sent.length = 0;
    this.failuresRemaining = 0;
  }
}

export class DisabledNotificationProvider implements NotificationProvider {
  public readonly name = 'disabled';

  send(_msg: OutboundNotification): Promise<void> {
    return Promise.resolve();
  }
}

export function createNotificationProvider(env: Env): NotificationProvider {
  if (env.NOTIFICATION_PROVIDER === 'mock') {
    if (env.NODE_ENV === 'production') {
      throw new Error('MockNotificationProvider cannot be enabled in production.');
    }
    return new MockNotificationProvider(env.NODE_ENV);
  }
  return new DisabledNotificationProvider();
}
