const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const {
  createAnnouncementSchema,
  sendDirectMessageSchema,
  createLiveClassSchema,
} = require('../src/modules/communication/communication.schema');
const {
  createPlanSchema,
  createSubscriptionSchema,
  createPaymentSchema,
} = require('../src/modules/billing/billing.schema');

test('Phase 5 routes require authentication', async () => {
  const endpoints = [
    ['get', '/api/v1/communication/announcements'],
    ['get', '/api/v1/communication/messages/inbox'],
    ['get', '/api/v1/communication/live-classes'],
    ['get', '/api/v1/notifications'],
    ['get', '/api/v1/audit-logs'],
    ['get', '/api/v1/billing/plans'],
    ['get', '/api/v1/billing/subscriptions'],
    ['get', '/api/v1/billing/payments'],
    ['get', '/api/v1/analytics/school-overview'],
    ['get', '/api/v1/analytics/student-dashboard'],
    ['get', '/api/v1/analytics/parent-dashboard'],
    ['get', '/api/v1/analytics/student-progress'],
    ['get', '/api/v1/analytics/platform-overview'],
  ];

  for (const [method, path] of endpoints) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401, `${method.toUpperCase()} ${path} should return 401 without token`);
  }
});

test('Phase 5 Zod schemas validate inputs properly', () => {
  assert.equal(
    createAnnouncementSchema.safeParse({
      title: 'Annual Day',
      body: 'School annual day is scheduled next month.',
    }).success,
    true
  );

  assert.equal(
    sendDirectMessageSchema.safeParse({
      recipientId: '11111111-1111-4111-8111-111111111111',
      subject: 'Doubt',
      body: 'Could you clarify question 3?',
    }).success,
    true
  );

  assert.equal(
    createLiveClassSchema.safeParse({
      sectionId: '11111111-1111-4111-8111-111111111111',
      subjectId: '11111111-1111-4111-8111-111111111111',
      title: 'Math Revision',
      meetingUrl: 'https://meet.example.com/room-1',
      scheduledStart: '2026-07-01T10:00:00Z',
      scheduledEnd: '2026-07-01T11:00:00Z',
    }).success,
    true
  );

  assert.equal(
    createPlanSchema.safeParse({
      name: 'Enterprise Plan',
      maxStudents: 5000,
      maxTeachers: 300,
      storageLimitMb: 20480,
      aiTokenLimit: 2000000,
      priceMonthly: 24999,
    }).success,
    true
  );

  assert.equal(
    createSubscriptionSchema.safeParse({
      schoolId: '11111111-1111-4111-8111-111111111111',
      planId: '11111111-1111-4111-8111-111111111111',
      startDate: '2026-04-01',
      endDate: '2027-03-31',
    }).success,
    true
  );

  assert.equal(
    createPaymentSchema.safeParse({
      schoolId: '11111111-1111-4111-8111-111111111111',
      amount: 9999,
      referenceNo: 'PAY-2026-0001',
    }).success,
    true
  );
});
