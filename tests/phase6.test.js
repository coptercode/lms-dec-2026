const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const { sanitizeFilename } = require('../src/modules/files/files.service');
const { createS3StorageDriver } = require('../src/modules/files/storage/s3Storage');
const { NoopEmailProvider, NoopSmsProvider } = require('../src/modules/notifications/providers');

test('Phase 6 routes require authentication', async () => {
  const endpoints = [
    ['get', '/api/v1/analytics/teacher-overview'],
    ['get', '/api/v1/notifications/preferences'],
    ['put', '/api/v1/notifications/preferences'],
    ['get', '/api/v1/files'],
    ['post', '/api/v1/files/upload'],
  ];
  for (const [method, path] of endpoints) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401, `${method.toUpperCase()} ${path} should return 401`);
  }
});

test('sanitizeFilename strips directory traversal and unsafe characters', () => {
  assert.equal(sanitizeFilename('../../etc/passwd.pdf'), 'passwd.pdf');
  assert.equal(sanitizeFilename('..\\windows\\system32\\notes final!.pdf'), 'notes_final_.pdf');
});

test('NoopEmailProvider and NoopSmsProvider return skipped without external calls', async () => {
  const email = await new NoopEmailProvider().send({ to: 'u', subject: 's', body: 'b' });
  const sms = await new NoopSmsProvider().send({ to: 'u', body: 'b' });
  assert.equal(email.status, 'skipped');
  assert.equal(email.provider, 'noop_email');
  assert.equal(sms.status, 'skipped');
  assert.equal(sms.provider, 'noop_sms');
});

test('S3 storage driver stub throws 501 until configured', async () => {
  const s3 = createS3StorageDriver();
  await assert.rejects(() => s3.put('k', Buffer.from('x')), (err) => err.statusCode === 501);
  await assert.rejects(() => s3.get('k'), (err) => err.statusCode === 501);
  await assert.rejects(() => s3.delete('k'), (err) => err.statusCode === 501);
});
