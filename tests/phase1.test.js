const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const { AppError } = require('../src/utils/errors');
const { assertExamPatternAccess } = require('../src/modules/boards/boards.service');
const { createBoardSchema, createExamPatternSchema } = require('../src/modules/boards/boards.schema');
const { createSchoolSchema } = require('../src/modules/schools/schools.schema');
const { createAcademicYearSchema, createClassRoomSchema } = require('../src/modules/academics/academics.schema');
const { createSubjectSchema, createTeacherAssignmentSchema } = require('../src/modules/curriculum/curriculum.schema');

test('Phase 1 routes require authentication', async () => {
  const endpoints = [
    ['get', '/api/v1/boards'],
    ['get', '/api/v1/exam-patterns'],
    ['get', '/api/v1/schools'],
    ['get', '/api/v1/platform-settings'],
    ['get', '/api/v1/users'],
    ['get', '/api/v1/users/my-children'],
    ['get', '/api/v1/academics/years'],
    ['get', '/api/v1/academics/classrooms'],
    ['get', '/api/v1/academics/sections'],
    ['get', '/api/v1/curriculum/subjects'],
    ['get', '/api/v1/curriculum/teacher-assignments'],
  ];

  for (const [method, path] of endpoints) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401, `${method.toUpperCase()} ${path} should return 401 without token`);
  }
});

test('Phase 1 Zod schemas validate inputs properly', () => {
  assert.equal(createBoardSchema.safeParse({ name: 'CBSE', code: 'cbse' }).data.code, 'CBSE');
  assert.equal(createBoardSchema.safeParse({ name: 'A', code: 'X' }).success, false);

  assert.equal(
    createExamPatternSchema.safeParse({
      boardId: '11111111-1111-4111-8111-111111111111',
      gradeLevelId: '11111111-1111-4111-8111-111111111111',
      subjectId: '11111111-1111-4111-8111-111111111111',
      name: 'Term 1',
      totalMarks: 80,
      durationMinutes: 180,
      sections: [{ name: 'Section A', questionType: 'mcq', count: 20, marksPerQuestion: 1 }],
    }).success,
    true
  );

  assert.equal(
    createSchoolSchema.safeParse({
      name: 'Test School',
      code: 'SCH-01',
      boardId: 'not-a-uuid',
    }).success,
    false
  );

  assert.equal(
    createAcademicYearSchema.safeParse({
      name: '2026-2027',
      startDate: '2026-04-01',
      endDate: '2027-03-31',
    }).success,
    true
  );

  assert.equal(
    createClassRoomSchema.safeParse({
      gradeLevelId: '11111111-1111-4111-8111-111111111111',
      academicYearId: '11111111-1111-4111-8111-111111111111',
      name: 'Class 10',
    }).success,
    true
  );

  assert.equal(
    createSubjectSchema.safeParse({
      gradeLevelId: '11111111-1111-4111-8111-111111111111',
      name: 'Mathematics',
      code: 'MATH-10',
    }).success,
    true
  );

  assert.equal(
    createTeacherAssignmentSchema.safeParse({
      teacherId: '11111111-1111-4111-8111-111111111111',
      sectionId: '11111111-1111-4111-8111-111111111111',
      subjectId: '11111111-1111-4111-8111-111111111111',
      academicYearId: '11111111-1111-4111-8111-111111111111',
    }).success,
    true
  );
});

test('assertExamPatternAccess enforces school isolation and super_admin global access', () => {
  assert.doesNotThrow(() => assertExamPatternAccess(null, { role: 'super_admin', schoolId: null }));
  assert.doesNotThrow(() => assertExamPatternAccess('school-1', { role: 'super_admin', schoolId: null }));

  assert.throws(
    () => assertExamPatternAccess(null, { role: 'teacher', schoolId: 'school-1' }),
    AppError
  );
  assert.throws(
    () => assertExamPatternAccess('school-2', { role: 'teacher', schoolId: 'school-1' }),
    AppError
  );
});
