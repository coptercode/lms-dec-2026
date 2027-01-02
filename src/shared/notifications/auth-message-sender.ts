import type { Env } from '../config/env.js';
import { MailpitAuthMessageSender } from './mailpit-auth-message-sender.js';

export interface AuthMessage {
  to: string;
  purpose: 'INVITE' | 'OTP_VERIFY' | 'PASSWORD_RESET';
  token: string;
  expiresAt: Date;
}

export interface AuthMessageSender {
  send(message: AuthMessage): Promise<void>;
}

/**
 * In-memory mock sender for development and automated tests ONLY.
 * Throws if instantiated when NODE_ENV === 'production'.
 */
export class MockAuthMessageSender implements AuthMessageSender {
  public readonly sent: AuthMessage[] = [];

  constructor(nodeEnv: string) {
    if (nodeEnv === 'production') {
      throw new Error('MockAuthMessageSender cannot be enabled in production.');
    }
  }

  send(message: AuthMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }

  findLatest(to: string, purpose: AuthMessage['purpose']): AuthMessage | undefined {
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      const msg = this.sent[i];
      if (msg && msg.to === to && msg.purpose === purpose) {
        return msg;
      }
    }
    return undefined;
  }

  clear(): void {
    this.sent.length = 0;
  }
}

export class DisabledAuthMessageSender implements AuthMessageSender {
  send(_message: AuthMessage): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * Real email sender powered by Resend REST API (uses native fetch; zero extra deps).
 * API key stays strictly server-side and tokens are never logged.
 */
export class ResendAuthMessageSender implements AuthMessageSender {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly frontendUrl: string,
  ) {}

  async send(message: AuthMessage): Promise<void> {
    const baseUrl = this.frontendUrl.replace(/\/+$/, '');
    const expiresLabel = message.expiresAt.toUTCString();

    let subject: string;
    let html: string;

    if (message.purpose === 'INVITE') {
      const acceptUrl = `${baseUrl}/accept-invite?token=${encodeURIComponent(message.token)}`;
      subject = 'You are invited to join the School LMS';
      html = `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #1e293b; margin-top: 0;">You're invited to the School LMS</h2>
          <p style="color: #475569; line-height: 1.6;">
            An administrator has invited you to activate your school account. Click the button below to verify your invitation, set your password, and get started.
          </p>
          <p style="margin: 24px 0;">
            <a href="${acceptUrl}" style="background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; display: inline-block;">
              Accept Invitation
            </a>
          </p>
          <p style="color: #64748b; font-size: 13px;">
            If the button does not work, copy and paste this link into your browser:<br />
            <a href="${acceptUrl}" style="color: #4f46e5; word-break: break-all;">${acceptUrl}</a>
          </p>
          <p style="color: #94a3b8; font-size: 12px; margin-bottom: 0;">
            This invitation expires on ${expiresLabel}. If you were not expecting this email, you can safely ignore it.
          </p>
        </div>
      `;
    } else if (message.purpose === 'OTP_VERIFY') {
      subject = 'Your LMS email verification code';
      html = `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #1e293b; margin-top: 0;">Verify your email address</h2>
          <p style="color: #475569;">Use this 6-digit verification code to confirm your email:</p>
          <p style="font-size: 32px; font-weight: 700; letter-spacing: 6px; color: #4f46e5; margin: 18px 0;">${message.token}</p>
          <p style="color: #94a3b8; font-size: 12px;">Expires on ${expiresLabel}.</p>
        </div>
      `;
    } else {
      const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(message.token)}`;
      subject = 'Reset your LMS password';
      html = `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #1e293b; margin-top: 0;">Password reset request</h2>
          <p style="color: #475569;">Click the button below to choose a new password:</p>
          <p style="margin: 24px 0;">
            <a href="${resetUrl}" style="background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; display: inline-block;">
              Reset Password
            </a>
          </p>
          <p style="color: #94a3b8; font-size: 12px;">Expires on ${expiresLabel}.</p>
        </div>
      `;
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => 'unknown error');
      throw new Error(`Resend email delivery failed (${String(res.status)}): ${errText}`);
    }
  }
}

export function createAuthMessageSender(env: Env): AuthMessageSender {
  if (env.AUTH_MESSAGE_SENDER === 'mailpit') {
    return new MailpitAuthMessageSender(env.NODE_ENV);
  }
  if (env.AUTH_MESSAGE_SENDER === 'resend') {
    if (!env.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY is required when AUTH_MESSAGE_SENDER=resend.');
    }
    return new ResendAuthMessageSender(env.RESEND_API_KEY, env.EMAIL_FROM, env.FRONTEND_URL);
  }
  if (env.AUTH_MESSAGE_SENDER === 'mock') {
    if (env.NODE_ENV === 'production') {
      throw new Error('MockAuthMessageSender cannot be enabled in production.');
    }
    return new MockAuthMessageSender(env.NODE_ENV);
  }
  return new DisabledAuthMessageSender();
}
