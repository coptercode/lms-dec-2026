const env = require('../../config/env');

/**
 * Provider interfaces for notification delivery (email & SMS).
 * - Default implementations are safe no-ops that never invent successful delivery.
 * - ResendEmailProvider calls the real Resend REST API only when EMAIL_PROVIDER=resend,
 *   RESEND_API_KEY, and EMAIL_FROM are all configured.
 */

const RESEND_API_URL = 'https://api.resend.com/emails';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeErrorText(text, secret) {
  let msg = String(text || 'Email delivery failed').slice(0, 300);
  if (secret && secret.length >= 6) {
    msg = msg.split(secret).join('[REDACTED]');
  }
  return msg;
}

class EmailProvider {
  constructor(name = 'email') {
    this.name = name;
  }

  // eslint-disable-next-line no-unused-vars
  async send({ to, subject, body, html, metadata }) {
    throw new Error('EmailProvider.send must be implemented');
  }
}

class SmsProvider {
  constructor(name = 'sms') {
    this.name = name;
  }

  // eslint-disable-next-line no-unused-vars
  async send({ to, body, metadata }) {
    throw new Error('SmsProvider.send must be implemented');
  }
}

class NoopEmailProvider extends EmailProvider {
  constructor(reason = 'External email provider is not configured') {
    super('noop_email');
    this.reason = reason;
  }

  async send() {
    return {
      status: 'skipped',
      provider: this.name,
      externalId: null,
      errorMessage: this.reason,
    };
  }
}

class NoopSmsProvider extends SmsProvider {
  constructor() {
    super('noop_sms');
  }

  async send() {
    return {
      status: 'skipped',
      provider: this.name,
      externalId: null,
      errorMessage: 'External SMS provider is not configured',
    };
  }
}

class ResendEmailProvider extends EmailProvider {
  constructor({ apiKey, from, timeoutMs = 15000, fetchImpl = global.fetch } = {}) {
    super('resend');
    this.apiKey = String(apiKey || '').trim();
    this.from = String(from || '').trim();
    this.timeoutMs = Number(timeoutMs) || 15000;
    this.fetchImpl = fetchImpl;
  }

  isConfigured() {
    return Boolean(this.apiKey && this.from && typeof this.fetchImpl === 'function');
  }

  async send({ to, subject, body, html }) {
    if (!this.isConfigured()) {
      return {
        status: 'skipped',
        provider: this.name,
        externalId: null,
        errorMessage: 'Resend email provider is not configured (RESEND_API_KEY and EMAIL_FROM are required)',
      };
    }

    const recipient = String(to || '').trim();
    if (!EMAIL_REGEX.test(recipient)) {
      return {
        status: 'failed',
        provider: this.name,
        externalId: null,
        errorMessage: 'Invalid recipient email address',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const payload = {
        from: this.from,
        to: [recipient],
        subject: String(subject || '').slice(0, 200),
        text: String(body || ''),
        ...(html ? { html: String(html) } : {}),
      };

      const response = await this.fetchImpl(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const responseText = await response.text();
      let parsed = null;
      try {
        parsed = responseText ? JSON.parse(responseText) : null;
      } catch {
        parsed = null;
      }

      if (!response.ok) {
        const providerMsg = parsed?.message || parsed?.error?.message || `HTTP ${response.status}`;
        return {
          status: 'failed',
          provider: this.name,
          externalId: null,
          errorMessage: sanitizeErrorText(`Resend rejected email: ${providerMsg}`, this.apiKey),
        };
      }

      if (!parsed || typeof parsed.id !== 'string' || !parsed.id.trim()) {
        return {
          status: 'failed',
          provider: this.name,
          externalId: null,
          errorMessage: 'Resend did not return a confirmed message ID',
        };
      }

      return {
        status: 'sent',
        provider: this.name,
        externalId: parsed.id,
        errorMessage: null,
      };
    } catch (err) {
      const raw = err?.name === 'AbortError' ? 'Resend email request timed out' : err?.message;
      return {
        status: 'failed',
        provider: this.name,
        externalId: null,
        errorMessage: sanitizeErrorText(raw || 'Resend email request failed', this.apiKey),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

let emailProviderOverride = null;

function setEmailProviderOverride(provider) {
  emailProviderOverride = provider;
}

function resetEmailProviderOverride() {
  emailProviderOverride = null;
}

function getEmailProviderStatus() {
  if (emailProviderOverride) {
    return {
      configured: emailProviderOverride.name !== 'noop_email',
      provider: emailProviderOverride.name || 'custom',
      reason: emailProviderOverride.name !== 'noop_email' ? null : 'Email delivery provider is not configured',
    };
  }

  const configuredName = (env.emailProvider || '').trim().toLowerCase();
  if (!configuredName) {
    return {
      configured: false,
      provider: null,
      reason: 'EMAIL_PROVIDER is not configured. Set EMAIL_PROVIDER=resend, RESEND_API_KEY, and EMAIL_FROM on the server.',
    };
  }

  if (configuredName !== 'resend') {
    return {
      configured: false,
      provider: null,
      reason: `Unsupported EMAIL_PROVIDER "${configuredName}". Supported provider: resend.`,
    };
  }

  const missing = [];
  if (!env.resendApiKey) missing.push('RESEND_API_KEY');
  if (!env.emailFrom) missing.push('EMAIL_FROM');
  if (missing.length > 0) {
    return {
      configured: false,
      provider: 'resend',
      reason: `Resend is selected but missing required environment variable(s): ${missing.join(', ')}.`,
    };
  }

  return {
    configured: true,
    provider: 'resend',
    reason: null,
  };
}

function getEmailProvider() {
  if (emailProviderOverride) {
    return emailProviderOverride;
  }
  const status = getEmailProviderStatus();
  if (status.configured && status.provider === 'resend') {
    return new ResendEmailProvider({
      apiKey: env.resendApiKey,
      from: env.emailFrom,
      timeoutMs: env.emailTimeoutMs,
    });
  }
  return new NoopEmailProvider(status.reason || 'External email provider is not configured');
}

const defaultEmailProvider = new NoopEmailProvider();
const defaultSmsProvider = new NoopSmsProvider();

module.exports = {
  EmailProvider,
  SmsProvider,
  NoopEmailProvider,
  NoopSmsProvider,
  ResendEmailProvider,
  defaultEmailProvider,
  defaultSmsProvider,
  getEmailProvider,
  getEmailProviderStatus,
  setEmailProviderOverride,
  resetEmailProviderOverride,
};
