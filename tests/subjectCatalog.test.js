const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const {
  CANONICAL_PRESET_CATALOG,
  computeEffectiveActive,
} = require('../src/modules/subject-catalog/subjectCatalog.service');
const {
  createCatalogSchema,
  mapOfferingsSchema,
  bulkConfigureSchoolSubjectsSchema,
} = require('../src/modules/subject-catalog/subjectCatalog.schema');

describe('Subject Catalog Unit Tests', () => {
  it('defines exact preset subject structure for Classes 9-10 and 11-12', () => {
    const for9 = CANONICAL_PRESET_CATALOG.filter((s) => s.grades.includes(9)).map((s) => s.name).sort();
    const for10 = CANONICAL_PRESET_CATALOG.filter((s) => s.grades.includes(10)).map((s) => s.name).sort();
    const for11 = CANONICAL_PRESET_CATALOG.filter((s) => s.grades.includes(11)).map((s) => s.name).sort();
    const for12 = CANONICAL_PRESET_CATALOG.filter((s) => s.grades.includes(12)).map((s) => s.name).sort();

    assert.deepEqual(for9, ['Biology', 'Chemistry', 'Mathematics', 'Physics', 'Science', 'Social Science']);
    assert.deepEqual(for10, ['Biology', 'Chemistry', 'Mathematics', 'Physics', 'Science', 'Social Science']);
    assert.deepEqual(for11, ['Biology', 'Chemistry', 'Computer Science', 'Mathematics', 'Physics', 'Science', 'Social Science']);
    assert.deepEqual(for12, ['Biology', 'Chemistry', 'Computer Science', 'Mathematics', 'Physics', 'Science', 'Social Science']);
  });

  it('computes effective subject activation respecting archive, catalog, school override, and offering defaults', () => {
    const base = { id: 's1', isArchived: false, isActive: true, catalog: { isActive: true } };
    assert.equal(computeEffectiveActive(base, new Map()), true);
    assert.equal(computeEffectiveActive(base, new Map([['s1', false]])), false);
    assert.equal(computeEffectiveActive({ ...base, isActive: false }, new Map([['s1', true]])), true);
    assert.equal(computeEffectiveActive({ ...base, isArchived: true }, new Map([['s1', true]])), false);
    assert.equal(computeEffectiveActive({ ...base, catalog: { isActive: false } }, new Map([['s1', true]])), false);
  });

  it('validates catalog schemas and rejects duplicate school config IDs and invalid codes', () => {
    const ok = createCatalogSchema.safeParse({ code: 'physics', name: 'Physics' });
    assert.equal(ok.success, true);
    assert.equal(ok.data.code, 'PHYSICS');

    assert.equal(createCatalogSchema.safeParse({ code: 'bad code!', name: 'Physics' }).success, false);
    assert.equal(mapOfferingsSchema.safeParse({ mappings: [{}] }).success, false);
    assert.equal(
      mapOfferingsSchema.safeParse({ mappings: [{ boardCode: 'CBSE', gradeNumber: 10 }] }).success,
      true
    );
    assert.equal(
      bulkConfigureSchoolSubjectsSchema.safeParse({
        configs: [
          { subjectId: '11111111-1111-4111-8111-111111111111', isActive: true },
          { subjectId: '11111111-1111-4111-8111-111111111111', isActive: false },
        ],
      }).success,
      false
    );
  });

  it('protects subject-catalog routes with 401 when unauthenticated', async () => {
    const fakeId = '00000000-0000-4000-8000-000000000000';
    const checks = [
      ['get', '/api/v1/subject-catalog'],
      ['post', '/api/v1/subject-catalog'],
      ['get', `/api/v1/subject-catalog/${fakeId}`],
      ['patch', `/api/v1/subject-catalog/${fakeId}`],
      ['post', `/api/v1/subject-catalog/${fakeId}/map-offerings`],
      ['get', '/api/v1/subject-catalog/templates/bulk'],
      ['post', '/api/v1/subject-catalog/bulk-import'],
      ['post', '/api/v1/subject-catalog/apply-preset'],
      ['get', '/api/v1/subject-catalog/school-subjects'],
      ['put', `/api/v1/subject-catalog/school-subjects/${fakeId}`],
      ['post', '/api/v1/subject-catalog/school-subjects/bulk'],
    ];
    for (const [method, url] of checks) {
      const res = await request(app)[method](url);
      assert.equal(res.status, 401, `${method.toUpperCase()} ${url} should return 401`);
    }
  });
});
