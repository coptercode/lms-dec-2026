const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');

// Ensure required env vars are set for isolated unit tests if not already loaded
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const env = require('../src/config/env');
const app = require('../src/app');
const { authenticate, authorize, resolveSchoolId } = require('../src/middleware/auth');
const errorHandler = require('../src/middleware/errorHandler');
const { AppError } = require('../src/utils/errors');
const { encryptField, decryptField } = require('../src/utils/crypto');
const { parsePagination, paginatedResponse } = require('../src/utils/pagination');

test('crypto encryptField and decryptField round-trip and handle empty/null', () => {
  const secret = '+91-9876543210';
  const encrypted = encryptField(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(encrypted.split(':').length, 3);
  assert.equal(decryptField(encrypted), secret);
  assert.equal(decryptField(null), null);
  assert.equal(decryptField(''), '');
});

test('crypto decryptField rejects malformed format and tampered ciphertext', () => {
  assert.throws(() => decryptField('bad:format:here'), /Malformed encrypted field format/);

  const encrypted = encryptField('sensitive');
  const [iv, tag, cipher] = encrypted.split(':');
  const flipped = (cipher[0] === 'a' ? 'b' : 'a') + cipher.slice(1);
  assert.throws(() => decryptField(`${iv}:${tag}:${flipped}`), /Failed to decrypt sensitive field/);
});

test('pagination helpers parse bounds and format response', () => {
  const p = parsePagination({ page: '2', limit: '500' }, { defaultLimit: 20, maxLimit: 100 });
  assert.deepEqual(p, { page: 2, limit: 100, skip: 100 });

  const res = paginatedResponse(['a', 'b'], 105, p);
  assert.equal(res.pagination.totalPages, 2);
  assert.equal(res.pagination.hasNext, false);
  assert.equal(res.pagination.hasPrev, true);
});

test('authenticate rejects missing or invalid JWT without hitting DB', async () => {
  let err1;
  await authenticate({ headers: {} }, {}, (e) => { err1 = e; });
  assert.equal(err1.statusCode, 401);

  let err2;
  await authenticate({ headers: { authorization: 'Bearer not-a-jwt' } }, {}, (e) => { err2 = e; });
  assert.equal(err2.statusCode, 401);

  const wrongSig = jwt.sign({ userId: '123' }, 'wrong-secret');
  let err3;
  await authenticate({ headers: { authorization: `Bearer ${wrongSig}` } }, {}, (e) => { err3 = e; });
  assert.equal(err3.statusCode, 401);

  const validButNoUserId = jwt.sign({ role: 'student' }, env.jwtSecret);
  let err4;
  await authenticate({ headers: { authorization: `Bearer ${validButNoUserId}` } }, {}, (e) => { err4 = e; });
  assert.equal(err4.statusCode, 401);
});

test('authorize enforces role-based access control', () => {
  const mw = authorize('super_admin');

  let errUnauth;
  mw({}, {}, (e) => { errUnauth = e; });
  assert.equal(errUnauth.statusCode, 401);

  let errForbidden;
  mw({ user: { role: 'student' } }, {}, (e) => { errForbidden = e; });
  assert.equal(errForbidden.statusCode, 403);

  let errRetired;
  mw({ user: { role: 'school_admin' } }, {}, (e) => { errRetired = e; });
  assert.equal(errRetired.statusCode, 403);

  let errRetiredCoord;
  mw({ user: { role: 'academic_coordinator' } }, {}, (e) => { errRetiredCoord = e; });
  assert.equal(errRetiredCoord.statusCode, 403);

  let errAllowed;
  mw({ user: { role: 'super_admin' } }, {}, (e) => { errAllowed = e; });
  assert.equal(errAllowed, undefined);
});

test('resolveSchoolId enforces tenant isolation', () => {
  assert.equal(
    resolveSchoolId({ user: { role: 'teacher', schoolId: 'school-1' }, body: { schoolId: 'school-2' } }),
    'school-1'
  );
  assert.equal(
    resolveSchoolId({ user: { role: 'super_admin', schoolId: null }, query: { schoolId: 'school-2' } }),
    'school-2'
  );
  assert.throws(() => resolveSchoolId({ user: { role: 'teacher', schoolId: null } }), AppError);
});

test('errorHandler maps AppError, Prisma codes, and generic errors safely', () => {
  const makeRes = () => {
    const out = { statusCode: null, body: null };
    return {
      status(code) { out.statusCode = code; return this; },
      json(payload) { out.body = payload; return out; },
      out,
    };
  };

  const r1 = makeRes();
  errorHandler(new AppError(403, 'Forbidden'), {}, r1, () => {});
  assert.equal(r1.out.statusCode, 403);
  assert.equal(r1.out.body.error, 'Forbidden');

  const r2 = makeRes();
  errorHandler({ code: 'P2002', meta: { target: ['email'] } }, {}, r2, () => {});
  assert.equal(r2.out.statusCode, 409);

  const r3 = makeRes();
  errorHandler({ code: 'P2025' }, {}, r3, () => {});
  assert.equal(r3.out.statusCode, 404);

  const r4 = makeRes();
  errorHandler({ code: 'P2003' }, {}, r4, () => {});
  assert.equal(r4.out.statusCode, 400);

  const r5 = makeRes();
  errorHandler(new Error('secret db detail'), {}, r5, () => {});
  assert.equal(r5.out.statusCode, 500);
  assert.equal(r5.out.body.error, 'Internal server error');
});

test('app returns 400 on malformed JSON body, 404 on unknown route, and sets security headers', async () => {
  const badJson = await request(app)
    .post('/api/v1/auth/login')
    .set('Content-Type', 'application/json')
    .send('{"email": "broken');
  assert.equal(badJson.status, 400);
  assert.equal(badJson.body.success, false);
  assert.equal(badJson.body.error, 'Invalid JSON payload');

  const notFound = await request(app).get('/api/v1/non-existent');
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.success, false);
  assert.ok(notFound.headers['x-content-type-options']);
});
