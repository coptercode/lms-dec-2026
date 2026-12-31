/**
 * Provider interfaces for notification delivery (email & SMS).
 * Default implementations are safe no-ops that never call external paid services.
 * Replace with SMTP/SES/SendGrid or Twilio/SNS adapters in production wiring.
 */

class EmailProvider {
  constructor(name = 'email') {
    this.name = name;
  }

  // eslint-disable-next-line no-unused-vars
  async send({ to, subject, body, metadata }) {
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
  constructor() {
    super('noop_email');
  }

  async send() {
    return {
      status: 'skipped',
      provider: this.name,
      externalId: null,
      errorMessage: 'External email provider is not configured',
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

const defaultEmailProvider = new NoopEmailProvider();
const defaultSmsProvider = new NoopSmsProvider();

module.exports = {
  EmailProvider,
  SmsProvider,
  NoopEmailProvider,
  NoopSmsProvider,
  defaultEmailProvider,
  defaultSmsProvider,
};
