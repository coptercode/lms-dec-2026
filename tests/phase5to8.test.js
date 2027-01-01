const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const env = require('../src/config/env');
const { validateMagicBytes } = require('../src/modules/files/files.service');
const { parseRangeHeader } = require('../src/modules/files/rangeHelper');
const { getLiveClassProviderStatus, createJitsiMeeting } = require('../src/modules/communication/liveClassProvider');
const { assignmentTargetSchema } = require('../src/modules/assignments/assignments.schema');
const { createLiveClassSchema } = require('../src/modules/communication/communication.schema');
const { TUTOR_MODES, sendMessageSchema, updateAiLimitsSchema } = require('../src/modules/ai-tutor/aiTutor.schema');

describe('Phases 5-8 Unit: Video Upload/Range, Assignment Targets, Jitsi, AI Tutor & Reports', () => {
  it('defaults local maxFileSizeBytes to 200 MB', () => {
    assert.equal(env.maxFileSizeBytes, 200 * 1024 * 1024);
  });

  it('validates magic bytes for MP4, WebM, MOV, and WebP and rejects spoofing', () => {
    const mp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
    assert.doesNotThrow(() => validateMagicBytes('video/mp4', mp4));
    assert.doesNotThrow(() => validateMagicBytes('video/quicktime', mp4));
    assert.throws(() => validateMagicBytes('video/mp4', Buffer.from('not a real video')));

    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00]);
    assert.doesNotThrow(() => validateMagicBytes('video/webm', webm));
    assert.throws(() => validateMagicBytes('video/webm', Buffer.from('fake webm')));

    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP')]);
    assert.doesNotThrow(() => validateMagicBytes('image/webp', webp));
    assert.throws(() => validateMagicBytes('image/webp', Buffer.from('fake webp file')));
  });

  it('parses HTTP Range headers accurately for video seeking and rejects invalid ranges', () => {
    assert.equal(parseRangeHeader(undefined, 1000), null);
    assert.deepEqual(parseRangeHeader('bytes=0-99', 1000), { start: 0, end: 99 });
    assert.deepEqual(parseRangeHeader('bytes=500-', 1000), { start: 500, end: 999 });
    assert.deepEqual(parseRangeHeader('bytes=-200', 1000), { start: 800, end: 999 });
    assert.deepEqual(parseRangeHeader('bytes=0-9999', 1000), { start: 0, end: 999 });
    assert.equal(parseRangeHeader('bytes=1000-1200', 1000), 'invalid');
    assert.equal(parseRangeHeader('bytes=500-200', 1000), 'invalid');
    assert.equal(parseRangeHeader('bytes=-', 1000), 'invalid');
  });

  it('enforces XOR on assignmentTargetSchema', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    assert.equal(assignmentTargetSchema.safeParse({ targetType: 'section', sectionId: id }).success, true);
    assert.equal(assignmentTargetSchema.safeParse({ targetType: 'student', studentId: id }).success, true);
    assert.equal(assignmentTargetSchema.safeParse({ targetType: 'section', sectionId: id, studentId: id }).success, false);
    assert.equal(assignmentTargetSchema.safeParse({ targetType: 'student', sectionId: id }).success, false);
    assert.equal(assignmentTargetSchema.safeParse({ targetType: 'section' }).success, false);
  });

  it('reports Jitsi provider honestly when unconfigured and creates real room URLs when configured', () => {
    const prevProv = env.liveClassProvider;
    const prevDom = env.jitsiDomain;
    try {
      env.liveClassProvider = '';
      env.jitsiDomain = '';
      assert.equal(getLiveClassProviderStatus().configured, false);
      assert.throws(() => createJitsiMeeting({ title: 'Algebra' }), /not configured/i);

      env.liveClassProvider = 'jitsi';
      env.jitsiDomain = 'meet.jit.si';
      assert.equal(getLiveClassProviderStatus().configured, true);
      const meeting = createJitsiMeeting({ title: 'Algebra 101', schoolId: 'sch1234', sectionId: 'sec5678' });
      assert.equal(meeting.provider, 'jitsi');
      assert.match(meeting.meetingUrl, /^https:\/\/meet\.jit\.si\/lms-sch123-sec567-algebra-101-[0-9a-f]{16}$/);
    } finally {
      env.liveClassProvider = prevProv;
      env.jitsiDomain = prevDom;
    }
  });

  it('validates live-class autoGenerateMeeting vs meetingUrl and AI Tutor practice mode & limits', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const base = {
      sectionId: id,
      subjectId: id,
      title: 'Math Class',
      scheduledStart: new Date(Date.now() + 3600000).toISOString(),
      scheduledEnd: new Date(Date.now() + 7200000).toISOString(),
    };
    assert.equal(createLiveClassSchema.safeParse(base).success, false);
    assert.equal(createLiveClassSchema.safeParse({ ...base, autoGenerateMeeting: true }).success, true);
    assert.equal(createLiveClassSchema.safeParse({ ...base, meetingUrl: 'https://meet.jit.si/test-room' }).success, true);

    assert.equal(TUTOR_MODES.includes('practice'), true);
    assert.equal(sendMessageSchema.safeParse({ content: 'Give me 3 practice questions', mode: 'practice' }).success, true);
    assert.equal(updateAiLimitsSchema.safeParse({}).success, false);
    assert.equal(updateAiLimitsSchema.safeParse({ aiDailyMessageLimit: 25 }).success, true);
  });

  it('protects all new Phase 5-8 routes with 401 when unauthenticated', async () => {
    const fakeId = '00000000-0000-4000-8000-000000000000';
    const checks = [
      ['get', '/api/v1/files/limits'],
      ['post', '/api/v1/files/upload-stream'],
      ['post', `/api/v1/study-materials/${fakeId}/unpublish`],
      ['get', '/api/v1/communication/live-classes/provider-status'],
      ['get', '/api/v1/ai-tutor/usage/breakdown'],
      ['patch', '/api/v1/ai-tutor/limits'],
      ['get', '/api/v1/analytics/reports/faculty-activity'],
      ['get', '/api/v1/analytics/reports/assignment-performance'],
      ['get', '/api/v1/analytics/reports/attendance'],
      ['get', '/api/v1/analytics/reports/curriculum'],
    ];
    for (const [method, url] of checks) {
      const res = await request(app)[method](url);
      assert.equal(res.status, 401, `${method.toUpperCase()} ${url} should return 401`);
    }
  });
});
