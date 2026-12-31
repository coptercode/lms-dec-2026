import 'dotenv/config';

const testDbUrl = process.env['TEST_DATABASE_URL'];
if (!testDbUrl) {
  throw new Error('TEST_DATABASE_URL must be set in .env before running tests.');
}

if (!testDbUrl.includes('/lms_test')) {
  throw new Error('Safety check failed: TEST_DATABASE_URL must point to the lms_test database.');
}

process.env['NODE_ENV'] = 'test';
process.env['DATABASE_URL'] = testDbUrl;
