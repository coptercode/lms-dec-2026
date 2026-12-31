const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const app = require('../src/app');
const {
  escapeCsvCell,
  serializeCsv,
  parseCsv,
  decodeBase64File,
  parseXlsxBuffer,
  buildXlsxBuffer,
} = require('../src/utils/csv');
const { hashResetToken } = require('../src/modules/auth/auth.service');

describe('Phase C Unit Tests: CSV/Excel utilities, token hashing, and auth guards', () => {
  it('escapes formula injection and special CSV characters', () => {
    assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(escapeCsvCell('+cmd'), "'+cmd");
    assert.equal(escapeCsvCell('-1+2'), "'-1+2");
    assert.equal(escapeCsvCell('@evil'), "'@evil");
    assert.equal(escapeCsvCell('hello, "world"'), '"hello, ""world"""');
    const csv = serializeCsv(['Name', 'Formula'], [['Alice', '=1+1']]);
    assert.equal(csv, 'Name,Formula\r\nAlice,\'=1+1');
  });

  it('parses RFC-4180 CSV with BOM, CRLF, quoted commas, escaped quotes, and blank lines', () => {
    const raw = '\uFEFFname,note,grade\r\n"Doe, Jane","Said ""hi""",10\r\n\r\nBob,Simple,9\n';
    const parsed = parseCsv(raw);
    assert.deepEqual(parsed.headers, ['name', 'note', 'grade']);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].rowNumber, 2);
    assert.deepEqual(parsed.rows[0].data, {
      name: 'Doe, Jane',
      note: 'Said "hi"',
      grade: '10',
    });
    assert.equal(parsed.rows[1].rowNumber, 4);
    assert.deepEqual(parsed.rows[1].data, {
      name: 'Bob',
      note: 'Simple',
      grade: '9',
    });
  });

  it('rejects malformed, empty, and over-limit CSV payloads', () => {
    assert.throws(() => parseCsv(''), /empty/i);
    assert.throws(() => parseCsv('a,b\n"unclosed'), /unclosed/i);
    assert.throws(() => parseCsv('a\n1\n2\n3', { maxRows: 2 }), /row limit/i);
  });

  it('round-trips Excel (.xlsx) in memory and neutralizes formula cells', async () => {
    const buf = await buildXlsxBuffer('Test:Sheet/1', ['Code', 'Note'], [
      ['SUB1', 'Alpha'],
      ['SUB2', '=CMD()'],
    ]);
    assert.ok(Buffer.isBuffer(buf));
    const parsed = await parseXlsxBuffer(buf);
    assert.deepEqual(parsed.headers, ['Code', 'Note']);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].data.Code, 'SUB1');
    assert.equal(parsed.rows[0].data.Note, 'Alpha');
    assert.equal(parsed.rows[1].data.Note, "'=CMD()");
  });

  it('rejects invalid Excel signatures and invalid base64 inputs', async () => {
    await assert.rejects(
      () => parseXlsxBuffer(Buffer.from('not a zip file')),
      /signature/i
    );
    assert.throws(() => decodeBase64File(''), /base64/i);
    assert.throws(() => decodeBase64File('***not-base64***'), /base64/i);
    const oversized = Buffer.alloc(128).toString('base64');
    assert.throws(() => decodeBase64File(oversized, 64), /maximum allowed size/i);
  });

  it('hashes reset tokens deterministically with SHA-256 hex output', () => {
    const h1 = hashResetToken('sample-token-123');
    const h2 = hashResetToken('sample-token-123');
    const h3 = hashResetToken('other-token');
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.match(h1, /^[0-9a-f]{64}$/);
  });

  it('protects new Phase C routes with 401 when unauthenticated', async () => {
    const fakeId = '00000000-0000-4000-8000-000000000000';
    const checks = [
      ['get', '/api/v1/imports'],
      ['get', '/api/v1/imports/templates/curriculum'],
      ['get', `/api/v1/imports/${fakeId}`],
      ['post', '/api/v1/imports/curriculum/preview'],
      ['post', '/api/v1/imports/curriculum/commit'],
      ['get', '/api/v1/curriculum/versions'],
      ['post', '/api/v1/curriculum/versions'],
      ['post', `/api/v1/curriculum/subjects/${fakeId}/archive`],
      ['post', '/api/v1/academics/rollover/preview'],
      ['post', '/api/v1/academics/rollover/execute'],
      ['get', `/api/v1/schools/${fakeId}/reports/summary`],
      ['get', `/api/v1/schools/${fakeId}/reports/export?type=students`],
      ['post', `/api/v1/users/${fakeId}/issue-activation`],
    ];
    for (const [method, url] of checks) {
      const res = await request(app)[method](url);
      assert.equal(res.status, 401, `${method.toUpperCase()} ${url} should return 401`);
    }
  });
});
