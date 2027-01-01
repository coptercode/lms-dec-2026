const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const env = require('../src/config/env');
const {
  ResendEmailProvider,
  NoopEmailProvider,
  getEmailProvider,
  getEmailProviderStatus,
  setEmailProviderOverride,
  resetEmailProviderOverride,
} = require('../src/modules/notifications/providers');

describe('Phase 3 Unit: Resend Email Provider, Auth Links & Security Guards', () => {
  afterEach(() => {
    resetEmailProviderOverride();
  });

  it('ResendEmailProvider returns skipped honestly when credentials are missing', async () => {
    const provider = new ResendEmailProvider({ apiKey: '', from: '' });
    assert.equal(provider.isConfigured(), false);
    const result = await provider.send({
      to: 'student@example.com',
      subject: 'Invite',
      body: 'Hello',
    });
    assert.equal(result.status, 'skipped');
    assert.equal(result.provider, 'resend');
    assert.equal(result.externalId, null);
    assert.match(result.errorMessage, /not configured/i);
  });

  it('ResendEmailProvider rejects invalid recipient email addresses without calling fetch', async () => {
    let called = false;
    const provider = new ResendEmailProvider({
      apiKey: 're_test_secret_key_123456',
      from: 'LMS <noreply@example.com>',
      fetchImpl: async () => {
        called = true;
        throw new Error('Should not be called');
      },
    });
    const result = await provider.send({
      to: 'not-an-email',
      subject: 'Invite',
      body: 'Hello',
    });
    assert.equal(called, false);
    assert.equal(result.status, 'failed');
    assert.match(result.errorMessage, /invalid recipient/i);
  });

  it('ResendEmailProvider sends Bearer auth header and confirms sent only with message ID', async () => {
    let capturedUrl = null;
    let capturedOpts = null;
    const provider = new ResendEmailProvider({
      apiKey: 're_test_secret_key_abcdef',
      from: 'LMS <noreply@example.com>',
      fetchImpl: async (url, opts) => {
        capturedUrl = url;
        capturedOpts = opts;
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ id: 'email_msg_12345' }),
        };
      },
    });

    const result = await provider.send({
      to: 'faculty@example.com',
      subject: 'Invitation',
      body: 'Activate link',
      html: '<p>Activate link</p>',
    });

    assert.equal(capturedUrl, 'https://api.resend.com/emails');
    assert.equal(capturedOpts.method, 'POST');
    assert.equal(capturedOpts.headers.Authorization, 'Bearer re_test_secret_key_abcdef');
    const body = JSON.parse(capturedOpts.body);
    assert.deepEqual(body.to, ['faculty@example.com']);
    assert.equal(body.from, 'LMS <noreply@example.com>');
    assert.equal(body.html, '<p>Activate link</p>');
    assert.equal(result.status, 'sent');
    assert.equal(result.provider, 'resend');
    assert.equal(result.externalId, 'email_msg_12345');
    assert.equal(result.errorMessage, null);
  });

  it('ResendEmailProvider fails honestly without inventing sent status or leaking API key', async () => {
    const secret = 're_super_secret_do_not_leak_999';
    const provider = new ResendEmailProvider({
      apiKey: secret,
      from: 'LMS <noreply@example.com>',
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ message: `Invalid API key ${secret}` }),
      }),
    });

    const result = await provider.send({
      to: 'faculty@example.com',
      subject: 'Invitation',
      body: 'Activate link',
    });
    assert.equal(result.status, 'failed');
    assert.equal(result.externalId, null);
    assert.equal(result.errorMessage.includes(secret), false);
    assert.match(result.errorMessage, /\[REDACTED\]/);

    // Missing message ID in 2xx response must NOT be treated as sent
    const noIdProvider = new ResendEmailProvider({
      apiKey: secret,
      from: 'LMS <noreply@example.com>',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({}),
      }),
    });
    const noIdRes = await noIdProvider.send({
      to: 'faculty@example.com',
      subject: 'Test',
      body: 'Test',
    });
    assert.equal(noIdRes.status, 'failed');
    assert.equal(noIdRes.externalId, null);
  });

  it('getEmailProviderStatus reports unconfigured honestly and respects overrides', () => {
    const prevProvider = env.emailProvider;
    const prevKey = env.resendApiKey;
    const prevFrom = env.emailFrom;
    try {
      env.emailProvider = '';
      env.resendApiKey = '';
      env.emailFrom = '';
      const uncfg = getEmailProviderStatus();
      assert.equal(uncfg.configured, false);
      assert.equal(getEmailProvider() instanceof NoopEmailProvider, true);

      env.emailProvider = 'resend';
      env.resendApiKey = 're_fake_key_only_for_status';
      env.emailFrom = '';
      const partial = getEmailProviderStatus();
      assert.equal(partial.configured, false);
      assert.match(partial.reason, /EMAIL_FROM/);

      setEmailProviderOverride({ name: 'mock_email', async send() { return { status: 'sent', provider: 'mock_email', externalId: 'm1' }; } });
      const overridden = getEmailProviderStatus();
      assert.equal(overridden.configured, true);
      assert.equal(overridden.provider, 'mock_email');
    } finally {
      env.emailProvider = prevProvider;
      env.resendApiKey = prevKey;
      env.emailFrom = prevFrom;
    }
  });

  it('protects new Phase 3 routes with 401 when unauthenticated', async () => {
    const fakeId = '00000000-0000-4000-8000-000000000000';
    assert.equal((await request(app).get('/api/v1/invitations/email-status')).status, 401);
    assert.equal((await request(app).post(`/api/v1/users/${fakeId}/issue-password-reset`)).status, 401);
  });
});
