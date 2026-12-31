const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const { slotsOverlap } = require('../src/modules/scheduling/scheduling.service');
const { createAssignmentSchema, submitAssignmentSchema } = require('../src/modules/assignments/assignments.schema');
const { createTimetableSlotSchema, updateHolidaySchema, createCalendarEventSchema } = require('../src/modules/scheduling/scheduling.schema');
const { markStudentAttendanceSchema, markTeacherAttendanceSchema } = require('../src/modules/attendance/attendance.schema');

test('Phase 4 routes require authentication', async () => {
  const endpoints = [
    ['get', '/api/v1/assignments'],
    ['post', '/api/v1/assignments'],
    ['get', '/api/v1/scheduling/timetable'],
    ['get', '/api/v1/scheduling/holidays'],
    ['patch', '/api/v1/scheduling/holidays/11111111-1111-4111-8111-111111111111'],
    ['get', '/api/v1/scheduling/calendar'],
    ['get', '/api/v1/scheduling/calendar-events'],
    ['get', '/api/v1/attendance/students'],
    ['post', '/api/v1/attendance/students/bulk'],
    ['get', '/api/v1/attendance/students/summary'],
    ['get', '/api/v1/attendance/teachers'],
  ];

  for (const [method, path] of endpoints) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401, `${method.toUpperCase()} ${path} should return 401 without token`);
  }
});

test('Phase 4 Zod schemas validate inputs properly', () => {
  assert.equal(
    createAssignmentSchema.safeParse({
      subjectId: '11111111-1111-4111-8111-111111111111',
      sectionId: '11111111-1111-4111-8111-111111111111',
      title: 'Homework 1',
      description: 'Solve exercises 1 to 10',
      dueDate: '2026-07-01',
      maxMarks: 25,
    }).success,
    true
  );

  assert.equal(submitAssignmentSchema.safeParse({}).success, false);
  assert.equal(submitAssignmentSchema.safeParse({ submissionText: 'My answers' }).success, true);

  assert.equal(
    createTimetableSlotSchema.safeParse({
      sectionId: '11111111-1111-4111-8111-111111111111',
      subjectId: '11111111-1111-4111-8111-111111111111',
      teacherId: '11111111-1111-4111-8111-111111111111',
      dayOfWeek: 1,
      startTime: '09:00',
      endTime: '09:45',
    }).success,
    true
  );

  assert.equal(
    createCalendarEventSchema.safeParse({
      academicYearId: '11111111-1111-4111-8111-111111111111',
      title: 'Midterm Exam',
      eventType: 'exam',
      startDate: '2026-09-01',
      endDate: '2026-09-10',
    }).success,
    true
  );

  assert.equal(
    markStudentAttendanceSchema.safeParse({
      sectionId: '11111111-1111-4111-8111-111111111111',
      date: '2026-06-15',
      records: [{ studentId: '11111111-1111-4111-8111-111111111111', status: 'present' }],
    }).success,
    true
  );

  // Duplicate studentId entries in bulk attendance must be rejected
  assert.equal(
    markStudentAttendanceSchema.safeParse({
      sectionId: '11111111-1111-4111-8111-111111111111',
      date: '2026-06-15',
      records: [
        { studentId: '11111111-1111-4111-8111-111111111111', status: 'present' },
        { studentId: '11111111-1111-4111-8111-111111111111', status: 'absent' },
      ],
    }).success,
    false
  );

  assert.equal(
    updateHolidaySchema.safeParse({ title: 'Updated Holiday', date: '2026-08-15' }).success,
    true
  );
  assert.equal(
    updateHolidaySchema.safeParse({ title: 'X' }).success,
    false
  );

  assert.equal(
    markTeacherAttendanceSchema.safeParse({
      date: '2026-06-15',
      records: [{ teacherId: '11111111-1111-4111-8111-111111111111', status: 'present' }],
    }).success,
    true
  );
});

test('slotsOverlap detects overlapping intervals and allows adjacent back-to-back slots', () => {
  assert.equal(slotsOverlap('09:00', '09:45', '09:30', '10:15'), true);
  assert.equal(slotsOverlap('09:00', '09:45', '08:45', '09:15'), true);
  assert.equal(slotsOverlap('09:00', '10:00', '09:15', '09:45'), true);
  assert.equal(slotsOverlap('09:00', '09:45', '09:45', '10:30'), false);
  assert.equal(slotsOverlap('10:30', '11:15', '09:45', '10:30'), false);
});
