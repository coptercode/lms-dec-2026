const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const { autoGradeQuestion, computeGradingSummary, isPassingScore, isAssessmentPassed, getAttemptTiming } = require('../src/modules/attempts/attempts.service');
const { deterministicShuffle, computeMedian, computeStdDev, buildScoreBuckets, escapeCsvCell } = require('../src/modules/assessments/assessmentsAnalytics.service');
const { validateQuestionFields, validateStudentAnswer } = require('../src/modules/assessments/questionValidation');
const { calculateTotalQuestionMarks } = require('../src/modules/assessments/assessments.service');
const { createAssessmentSchema, createQuestionSchema } = require('../src/modules/assessments/assessments.schema');
const { overrideProgressionSchema } = require('../src/modules/progression/progression.schema');

test('Phase 3 routes require authentication', async () => {
  const endpoints = [
    ['get', '/api/v1/assessments'],
    ['post', '/api/v1/assessments'],
    ['get', '/api/v1/question-bank'],
    ['post', '/api/v1/question-bank'],
    ['get', '/api/v1/attempts'],
    ['post', '/api/v1/attempts'],
    ['get', '/api/v1/progression'],
    ['post', '/api/v1/progression/override'],
  ];

  for (const [method, path] of endpoints) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401, `${method.toUpperCase()} ${path} should return 401 without token`);
  }
});

test('autoGradeQuestion handles all 7 question types', () => {
  assert.deepEqual(
    autoGradeQuestion({ questionType: 'mcq', correctAnswer: 'B', marks: 2 }, 'b'),
    { isSubjective: false, isCorrect: true, marksAwarded: 2 }
  );

  assert.deepEqual(
    autoGradeQuestion({ questionType: 'multiple_select', correctAnswer: ['A', 'C'], marks: 4 }, ['c', 'a']),
    { isSubjective: false, isCorrect: true, marksAwarded: 4 }
  );

  assert.deepEqual(
    autoGradeQuestion({ questionType: 'fill_in_the_blank', correctAnswer: ['Euclid', 'euclid'], marks: 1 }, ' Euclid '),
    { isSubjective: false, isCorrect: true, marksAwarded: 1 }
  );

  assert.deepEqual(
    autoGradeQuestion({ questionType: 'matching', correctAnswer: { A: '1', B: '2' }, marks: 2 }, { A: '1', B: '2' }),
    { isSubjective: false, isCorrect: true, marksAwarded: 2 }
  );

  assert.deepEqual(
    autoGradeQuestion({ questionType: 'numerical', correctAnswer: 3.14, marks: 3 }, 3.14001),
    { isSubjective: false, isCorrect: true, marksAwarded: 3 }
  );

  assert.deepEqual(
    autoGradeQuestion({ questionType: 'short_answer', correctAnswer: null, marks: 3 }, 'Some text'),
    { isSubjective: true, isCorrect: null, marksAwarded: 0 }
  );

  assert.deepEqual(
    autoGradeQuestion({ questionType: 'long_answer', correctAnswer: null, marks: 5 }, 'Essay text'),
    { isSubjective: true, isCorrect: null, marksAwarded: 0 }
  );
});

test('Phase 3 Zod schemas validate inputs properly', () => {
  assert.equal(
    createAssessmentSchema.safeParse({
      subjectId: '11111111-1111-4111-8111-111111111111',
      title: 'Chapter 1 Quiz',
      type: 'chapter_quiz',
      durationMinutes: 30,
      totalMarks: 20,
    }).success,
    true
  );

  assert.equal(
    createQuestionSchema.safeParse({
      questionType: 'mcq',
      prompt: 'What is 2+2?',
      options: ['3', '4', '5'],
      correctAnswer: '4',
      marks: 1,
      orderIndex: 1,
    }).success,
    true
  );

  assert.equal(
    overrideProgressionSchema.safeParse({
      studentId: '11111111-1111-4111-8111-111111111111',
      chapterId: '11111111-1111-4111-8111-111111111111',
      status: 'unlocked',
      overrideReason: 'Medical leave makeup',
    }).success,
    true
  );

  assert.equal(
    overrideProgressionSchema.safeParse({
      studentId: '11111111-1111-4111-8111-111111111111',
      chapterId: '11111111-1111-4111-8111-111111111111',
      status: 'unlocked',
      overrideReason: '     ',
    }).success,
    false
  );
});

test('isPassingScore requires strictly above 70% (70% does not pass)', () => {
  assert.equal(isPassingScore(69.99), false);
  assert.equal(isPassingScore(70), false);
  assert.equal(isPassingScore(70.01), true);
  assert.equal(isPassingScore(100), true);
});

test('getAttemptTiming computes expiry, remainingSeconds, and expired state accurately', () => {
  const startedAt = new Date('2026-12-30T10:00:00.000Z');
  const activeTiming = getAttemptTiming({ startedAt }, 30, new Date('2026-12-30T10:20:00.000Z'));
  assert.equal(activeTiming.expiresAt.toISOString(), '2026-12-30T10:30:00.000Z');
  assert.equal(activeTiming.isExpired, false);
  assert.equal(activeTiming.remainingSeconds, 600);

  const exactTiming = getAttemptTiming({ startedAt }, 30, new Date('2026-12-30T10:30:00.000Z'));
  assert.equal(exactTiming.isExpired, false);
  assert.equal(exactTiming.remainingSeconds, 0);

  const expiredTiming = getAttemptTiming({ startedAt }, 30, new Date('2026-12-30T10:30:01.000Z'));
  assert.equal(expiredTiming.isExpired, true);
  assert.equal(expiredTiming.remainingSeconds, 0);
});

test('calculateTotalQuestionMarks avoids floating-point drift', () => {
  assert.equal(calculateTotalQuestionMarks([{ marks: 70.01 }, { marks: 29.99 }]), 100);
  assert.equal(calculateTotalQuestionMarks([{ marks: 0.1 }, { marks: 0.2 }]), 0.3);
  assert.equal(calculateTotalQuestionMarks([]), 0);
});

test('autoGradeQuestion handles numerical zero and invalid coercion edge cases strictly', () => {
  const zeroQ = { questionType: 'numerical', correctAnswer: 0, marks: 2 };
  assert.deepEqual(autoGradeQuestion(zeroQ, 0), { isSubjective: false, isCorrect: true, marksAwarded: 2 });
  assert.deepEqual(autoGradeQuestion(zeroQ, -0), { isSubjective: false, isCorrect: true, marksAwarded: 2 });
  assert.deepEqual(autoGradeQuestion(zeroQ, '0'), { isSubjective: false, isCorrect: true, marksAwarded: 2 });
  assert.deepEqual(autoGradeQuestion(zeroQ, ' 0.0 '), { isSubjective: false, isCorrect: true, marksAwarded: 2 });

  for (const invalid of ['', '   ', false, true, [], [0], {}, 'abc', NaN, Infinity, -Infinity, null, undefined]) {
    assert.deepEqual(
      autoGradeQuestion(zeroQ, invalid),
      { isSubjective: false, isCorrect: false, marksAwarded: 0 },
      `Expected ${JSON.stringify(invalid)} to be marked incorrect for numerical 0`
    );
  }

  assert.deepEqual(
    autoGradeQuestion({ questionType: 'numerical', correctAnswer: 3.14, marks: 3 }, '3.14005'),
    { isSubjective: false, isCorrect: true, marksAwarded: 3 }
  );
  assert.deepEqual(
    autoGradeQuestion({ questionType: 'numerical', correctAnswer: '', marks: 2 }, 0),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );
  assert.deepEqual(
    autoGradeQuestion({ questionType: 'numerical', correctAnswer: false, marks: 2 }, 0),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );
});

test('autoGradeQuestion handles matching empty objects, case/whitespace normalization, and malformed maps', () => {
  assert.deepEqual(
    autoGradeQuestion({ questionType: 'matching', correctAnswer: {}, marks: 2 }, {}),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );

  const matchQ = { questionType: 'matching', correctAnswer: { A: 'Alpha', B: 'Beta' }, marks: 4 };
  assert.deepEqual(
    autoGradeQuestion(matchQ, { a: ' alpha ', ' B ': 'BETA' }),
    { isSubjective: false, isCorrect: true, marksAwarded: 4 }
  );
  assert.deepEqual(
    autoGradeQuestion(matchQ, { a: 'Alpha', b: 'Gamma' }),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );
  assert.deepEqual(
    autoGradeQuestion(matchQ, { a: 'Alpha' }),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );
  assert.deepEqual(
    autoGradeQuestion(matchQ, { a: 'Alpha', b: 'Beta', c: 'Extra' }),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );
  assert.deepEqual(
    autoGradeQuestion(matchQ, {}),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );
  assert.deepEqual(
    autoGradeQuestion(matchQ, { a: 'Alpha', A: 'Alpha', b: 'Beta' }),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );
  assert.deepEqual(
    autoGradeQuestion({ questionType: 'matching', correctAnswer: { A: '' }, marks: 2 }, { a: '' }),
    { isSubjective: false, isCorrect: false, marksAwarded: 0 }
  );
  assert.deepEqual(
    autoGradeQuestion({ questionType: 'matching', correctAnswer: { A: '0' }, marks: 2 }, { a: 0 }),
    { isSubjective: false, isCorrect: true, marksAwarded: 2 }
  );
});

test('Phase 2 strict question validation covers all 7 types and rejects invalid configurations', () => {
  const validPayloads = [
    { questionType: 'mcq', prompt: 'MCQ?', options: ['A', 'B', 'C'], correctAnswer: 'b', marks: 2, negativeMarks: 0.5, orderIndex: 1 },
    { questionType: 'multiple_select', prompt: 'MSQ?', options: ['1', '2', '3'], correctAnswer: ['1', '3'], marks: 4, partialCredit: true, orderIndex: 2 },
    { questionType: 'fill_in_the_blank', prompt: 'Blank ___', correctAnswer: ['Euclid', 'euclid'], marks: 2, orderIndex: 3 },
    { questionType: 'fill_in_the_blank', prompt: 'Blank2 ___', correctAnswer: 'Newton', marks: 2, orderIndex: 4 },
    { questionType: 'matching', prompt: 'Match legacy', correctAnswer: { A: '1', B: '2' }, marks: 4, partialCredit: true, orderIndex: 5 },
    { questionType: 'matching', prompt: 'Match structured', options: { left: ['India', 'Japan'], right: ['Delhi', 'Tokyo'] }, correctAnswer: { India: 'Delhi', Japan: 'Tokyo' }, marks: 4, orderIndex: 6 },
    { questionType: 'numerical', prompt: 'Speed?', correctAnswer: 9.81, numericTolerance: 0.05, numericUnit: 'm/s^2', marks: 3, negativeMarks: 1, orderIndex: 7 },
    { questionType: 'short_answer', prompt: 'Short?', maxWords: 100, maxChars: 600, correctAnswer: 'Model answer', marks: 5, orderIndex: 8 },
    { questionType: 'long_answer', prompt: 'Long?', maxWords: 500, maxChars: 3500, marks: 10, orderIndex: 9 },
  ];
  for (const p of validPayloads) {
    assert.equal(createQuestionSchema.safeParse(p).success, true, `Expected valid payload for ${p.questionType}: ${p.prompt}`);
  }

  const invalidPayloads = [
    // MCQ missing options, duplicate options, answer not in options, negativeMarks > marks
    { questionType: 'mcq', prompt: 'Bad MCQ', correctAnswer: 'A', marks: 2, orderIndex: 1 },
    { questionType: 'mcq', prompt: 'Dup opts', options: ['A', 'a'], correctAnswer: 'A', marks: 2, orderIndex: 1 },
    { questionType: 'mcq', prompt: 'Missing key', options: ['A', 'B'], correctAnswer: 'C', marks: 2, orderIndex: 1 },
    { questionType: 'mcq', prompt: 'Over penalty', options: ['A', 'B'], correctAnswer: 'A', marks: 2, negativeMarks: 3, orderIndex: 1 },
    { questionType: 'mcq', prompt: 'No partial', options: ['A', 'B'], correctAnswer: 'A', marks: 2, partialCredit: true, orderIndex: 1 },
    // Multiple-select empty or duplicate correctAnswer
    { questionType: 'multiple_select', prompt: 'Empty MSQ', options: ['A', 'B'], correctAnswer: [], marks: 2, orderIndex: 1 },
    { questionType: 'multiple_select', prompt: 'Dup MSQ', options: ['A', 'B'], correctAnswer: ['A', 'a'], marks: 2, orderIndex: 1 },
    { questionType: 'multiple_select', prompt: 'Bad key MSQ', options: ['A', 'B'], correctAnswer: ['C'], marks: 2, orderIndex: 1 },
    // Fill-in-the-blank blank/options
    { questionType: 'fill_in_the_blank', prompt: 'Empty FITB', correctAnswer: '   ', marks: 1, orderIndex: 1 },
    { questionType: 'fill_in_the_blank', prompt: 'Opts FITB', options: ['A', 'B'], correctAnswer: 'A', marks: 1, orderIndex: 1 },
    // Matching empty/mismatched structured options
    { questionType: 'matching', prompt: 'Empty match', correctAnswer: {}, marks: 2, orderIndex: 1 },
    { questionType: 'matching', prompt: 'Bad left', options: { left: ['A'], right: ['1'] }, correctAnswer: { B: '1' }, marks: 2, orderIndex: 1 },
    { questionType: 'matching', prompt: 'Bad right', options: { left: ['A'], right: ['1'] }, correctAnswer: { A: '2' }, marks: 2, orderIndex: 1 },
    // Numerical non-numeric key, negative tolerance, unit on wrong type
    { questionType: 'numerical', prompt: 'Bad num', correctAnswer: 'abc', marks: 2, orderIndex: 1 },
    { questionType: 'numerical', prompt: 'Bool num', correctAnswer: false, marks: 2, orderIndex: 1 },
    { questionType: 'numerical', prompt: 'Neg tol', correctAnswer: 5, numericTolerance: -0.1, marks: 2, orderIndex: 1 },
    { questionType: 'mcq', prompt: 'Unit on MCQ', options: ['A', 'B'], correctAnswer: 'A', numericUnit: 'kg', marks: 2, orderIndex: 1 },
    // Subjective invalid negativeMarks, partialCredit, or non-string reference answer
    { questionType: 'short_answer', prompt: 'Neg subj', marks: 5, negativeMarks: 1, orderIndex: 1 },
    { questionType: 'long_answer', prompt: 'Partial long', marks: 10, partialCredit: true, orderIndex: 1 },
    { questionType: 'short_answer', prompt: 'Bad ref', marks: 5, correctAnswer: { text: 'no' }, orderIndex: 1 },
    { questionType: 'mcq', prompt: 'MaxWords on MCQ', options: ['A', 'B'], correctAnswer: 'A', maxWords: 10, marks: 2, orderIndex: 1 },
  ];
  for (const p of invalidPayloads) {
    assert.equal(createQuestionSchema.safeParse(p).success, false, `Expected invalid payload to fail: ${p.prompt}`);
    assert.equal(validateQuestionFields(p).valid, false, `Expected validateQuestionFields to fail: ${p.prompt}`);
  }
});

test('Phase 2 grading supports numerical tolerance/units, partial credit, negative marking, and blank safety', () => {
  // Numerical configurable tolerance boundary & unit
  const numQ = { questionType: 'numerical', correctAnswer: 10, numericTolerance: 0.5, numericUnit: 'm/s', marks: 4, negativeMarks: 1 };
  assert.deepEqual(autoGradeQuestion(numQ, 10.5), { isSubjective: false, isCorrect: true, marksAwarded: 4 });
  assert.deepEqual(autoGradeQuestion(numQ, 9.5), { isSubjective: false, isCorrect: true, marksAwarded: 4 });
  assert.deepEqual(autoGradeQuestion(numQ, 10.51), { isSubjective: false, isCorrect: false, marksAwarded: -1 });
  assert.deepEqual(autoGradeQuestion(numQ, { value: 10.2, unit: ' M/S ' }), { isSubjective: false, isCorrect: true, marksAwarded: 4 });
  assert.deepEqual(autoGradeQuestion(numQ, { value: 10.2, unit: 'km/h' }), { isSubjective: false, isCorrect: false, marksAwarded: -1 });
  // Skipped/blank gets 0 (NO negative penalty)
  assert.deepEqual(autoGradeQuestion(numQ, null), { isSubjective: false, isCorrect: false, marksAwarded: 0 });
  assert.deepEqual(autoGradeQuestion(numQ, ''), { isSubjective: false, isCorrect: false, marksAwarded: 0 });

  // Float subtraction boundary (3.14 - 3.04 = 0.10000000000000009)
  const floatQ = { questionType: 'numerical', correctAnswer: 3.14, numericTolerance: 0.1, marks: 2 };
  assert.equal(autoGradeQuestion(floatQ, 3.04).isCorrect, true);
  assert.equal(autoGradeQuestion(floatQ, 3.039).isCorrect, false);

  // MCQ negative marking vs blank vs malformed type
  const mcqQ = { questionType: 'mcq', correctAnswer: 'B', marks: 4, negativeMarks: 1 };
  assert.deepEqual(autoGradeQuestion(mcqQ, 'b'), { isSubjective: false, isCorrect: true, marksAwarded: 4 });
  assert.deepEqual(autoGradeQuestion(mcqQ, 'A'), { isSubjective: false, isCorrect: false, marksAwarded: -1 });
  assert.deepEqual(autoGradeQuestion(mcqQ, ''), { isSubjective: false, isCorrect: false, marksAwarded: 0 });
  assert.deepEqual(autoGradeQuestion(mcqQ, ['B']), { isSubjective: false, isCorrect: false, marksAwarded: 0 });

  // Multiple-select partial credit (anti-gaming) & negative marking
  const msqQ = { questionType: 'multiple_select', correctAnswer: ['A', 'B'], marks: 4, partialCredit: true, negativeMarks: 1 };
  assert.deepEqual(autoGradeQuestion(msqQ, ['A']), { isSubjective: false, isCorrect: false, marksAwarded: 2 });
  assert.deepEqual(autoGradeQuestion(msqQ, ['A', 'C']), { isSubjective: false, isCorrect: false, marksAwarded: -1 });
  assert.deepEqual(autoGradeQuestion(msqQ, ['A', 'B', 'C']), { isSubjective: false, isCorrect: false, marksAwarded: 2 });
  assert.deepEqual(autoGradeQuestion(msqQ, ['A', 'B']), { isSubjective: false, isCorrect: true, marksAwarded: 4 });
  assert.deepEqual(autoGradeQuestion(msqQ, []), { isSubjective: false, isCorrect: false, marksAwarded: 0 });

  // Matching partial credit & negative marking
  const matchQ = { questionType: 'matching', correctAnswer: { A: '1', B: '2', C: '3', D: '4' }, marks: 4, partialCredit: true, negativeMarks: 1 };
  assert.deepEqual(autoGradeQuestion(matchQ, { a: '1', b: '2', c: 'wrong', d: 'wrong' }), { isSubjective: false, isCorrect: false, marksAwarded: 2 });
  assert.deepEqual(autoGradeQuestion(matchQ, { a: 'wrong', b: 'wrong' }), { isSubjective: false, isCorrect: false, marksAwarded: -1 });
  assert.deepEqual(autoGradeQuestion(matchQ, {}), { isSubjective: false, isCorrect: false, marksAwarded: 0 });

  // Fill-in-the-blank collapses internal whitespace
  const fitbQ = { questionType: 'fill_in_the_blank', correctAnswer: ['Isaac Newton'], marks: 2 };
  assert.equal(autoGradeQuestion(fitbQ, '  isaac   NEWTON ').isCorrect, true);
});

test('Phase 2 validateStudentAnswer and computeGradingSummary enforce formats and track pending subjective questions', () => {
  assert.doesNotThrow(() => validateStudentAnswer({ id: 'q1', questionType: 'mcq' }, 'A'));
  assert.throws(() => validateStudentAnswer({ id: 'q1', questionType: 'mcq' }, ['A']));
  assert.throws(() => validateStudentAnswer({ id: 'q2', questionType: 'multiple_select' }, 'A'));
  assert.throws(() => validateStudentAnswer({ id: 'q3', questionType: 'matching' }, ['A', 'B']));
  assert.throws(() => validateStudentAnswer({ id: 'q4', questionType: 'numerical' }, true));
  assert.doesNotThrow(() => validateStudentAnswer({ id: 'q4', questionType: 'numerical' }, { value: 5, unit: 'm' }));
  assert.throws(() => validateStudentAnswer({ id: 'q4', questionType: 'numerical' }, { value: 5, extra: true }));
  assert.doesNotThrow(() => validateStudentAnswer({ id: 'q5', questionType: 'short_answer', maxWords: 3 }, 'one two three'));
  assert.throws(() => validateStudentAnswer({ id: 'q5', questionType: 'short_answer', maxWords: 3 }, 'one two three four'));
  assert.throws(() => validateStudentAnswer({ id: 'q6', questionType: 'long_answer', maxChars: 5 }, '123456'));

  const summary = computeGradingSummary(
    [
      { id: 'obj1', questionType: 'mcq' },
      { id: 'sub1', questionType: 'short_answer' },
      { id: 'sub2', questionType: 'long_answer' },
    ],
    [
      { questionId: 'obj1', gradedById: null },
      { questionId: 'sub1', gradedById: 'teacher-1' },
      { questionId: 'sub2', gradedById: null },
    ]
  );
  assert.deepEqual(summary, {
    pendingGradingCount: 1,
    pendingQuestionIds: ['sub2'],
    isGradingComplete: false,
  });
});

test('Phase 3 analytics helpers, CSV neutralization, shuffling, and timing window work accurately', () => {
  assert.equal(isAssessmentPassed(51, 50), true);
  assert.equal(isAssessmentPassed(50, 50), false);
  assert.equal(isPassingScore(70), false);
  assert.equal(isPassingScore(70.01), true);

  // endsAt caps effective expiresAt
  const startedAt = new Date('2026-12-30T10:00:00.000Z');
  const endsAt = new Date('2026-12-30T10:15:00.000Z');
  const capped = getAttemptTiming({ startedAt }, 60, new Date('2026-12-30T10:10:00.000Z'), endsAt);
  assert.equal(capped.expiresAt.toISOString(), endsAt.toISOString());
  assert.equal(capped.remainingSeconds, 300);

  // Deterministic shuffle
  const list = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(deterministicShuffle(list, 'seed1'), deterministicShuffle(list, 'seed1'));
  assert.deepEqual([...deterministicShuffle(list, 'seed1')].sort(), list);

  // Median, StdDev, Buckets
  assert.equal(computeMedian([20, 40, 60]), 40);
  assert.equal(computeMedian([20, 40, 60, 80]), 50);
  assert.equal(computeMedian([]), 0);
  assert.equal(computeStdDev([50, 50, 50], 50), 0);
  assert.equal(computeStdDev([0, 100], 50), 50);
  const buckets = buildScoreBuckets([10, 40, 65, 70, 80, 95]);
  assert.deepEqual(buckets.map((b) => b.count), [1, 1, 0, 2, 1, 1]);

  // CSV formula injection neutralization
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+cmd'), "'+cmd");
  assert.equal(escapeCsvCell('-1+1'), "'-1+1");
  assert.equal(escapeCsvCell('@evil'), "'@evil");
  assert.equal(escapeCsvCell('Normal, "Quoted"'), '"Normal, ""Quoted"""');

  // Assessment schema window validation
  assert.equal(
    createAssessmentSchema.safeParse({
      subjectId: '11111111-1111-4111-8111-111111111111',
      title: 'Bad Window',
      type: 'unit_test',
      durationMinutes: 30,
      totalMarks: 10,
      scheduledAt: '2026-12-30T12:00:00Z',
      endsAt: '2026-12-30T11:00:00Z',
    }).success,
    false
  );
});
