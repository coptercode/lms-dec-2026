import { Prisma, type QuestionType } from '../../generated/prisma/client.js';

const HUNDRED = new Prisma.Decimal(100);

/**
 * Mandatory progression rule: pass ONLY if earned * 100 > max * threshold.
 * Uses exact Decimal arithmetic. NEVER rounds (69.995% and 70.00% both fail).
 */
export function isStrictlyAboveThreshold(
  earned: Prisma.Decimal,
  max: Prisma.Decimal,
  threshold: Prisma.Decimal,
): boolean {
  if (max.lte(0)) return false;
  return earned.mul(HUNDRED).gt(max.mul(threshold));
}

/**
 * Exact percentage comparison without floating-point division:
 * returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function comparePercentRatios(
  aEarned: Prisma.Decimal,
  aMax: Prisma.Decimal,
  bEarned: Prisma.Decimal,
  bMax: Prisma.Decimal,
): number {
  const lhs = aEarned.mul(bMax);
  const rhs = bEarned.mul(aMax);
  if (lhs.gt(rhs)) return 1;
  if (lhs.lt(rhs)) return -1;
  return 0;
}

export function isSubjectiveQuestionType(type: QuestionType): boolean {
  return type === 'SHORT_ANSWER' || type === 'LONG_ANSWER';
}

function normalizeStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const items = value
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().toLowerCase());
  if (items.length !== value.length) return null;
  return Array.from(new Set(items)).sort();
}

/**
 * Objective auto-grading rules:
 * - MCQ_SINGLE / TRUE_FALSE: exact normalized match -> full marks, else 0.
 * - MCQ_MULTI: all-or-nothing exact set match (sorted unique normalized strings) -> full marks, else 0.
 * - NUMERIC: exact Prisma.Decimal equality -> full marks, else 0.
 */
export function gradeObjectiveAnswer(
  type: QuestionType,
  correctAnswer: unknown,
  studentAnswer: unknown,
  maxMarks: Prisma.Decimal,
): { isCorrect: boolean; awardedMarks: Prisma.Decimal } {
  const zero = new Prisma.Decimal(0);

  if (type === 'MCQ_SINGLE' || type === 'TRUE_FALSE') {
    const expected =
      typeof correctAnswer === 'string'
        ? correctAnswer.trim().toLowerCase()
        : String(correctAnswer).trim().toLowerCase();
    const actual =
      typeof studentAnswer === 'string'
        ? studentAnswer.trim().toLowerCase()
        : String(studentAnswer).trim().toLowerCase();
    const ok = expected.length > 0 && expected === actual;
    return { isCorrect: ok, awardedMarks: ok ? maxMarks : zero };
  }

  if (type === 'MCQ_MULTI') {
    const expected = normalizeStringArray(correctAnswer);
    const actual = normalizeStringArray(studentAnswer);
    if (!expected || !actual || expected.length === 0 || expected.length !== actual.length) {
      return { isCorrect: false, awardedMarks: zero };
    }
    const ok = expected.every((v, idx) => v === actual[idx]);
    return { isCorrect: ok, awardedMarks: ok ? maxMarks : zero };
  }

  if (type === 'NUMERIC') {
    try {
      const expected = new Prisma.Decimal(String(correctAnswer).trim());
      const actual = new Prisma.Decimal(String(studentAnswer).trim());
      const ok = expected.equals(actual);
      return { isCorrect: ok, awardedMarks: ok ? maxMarks : zero };
    } catch {
      return { isCorrect: false, awardedMarks: zero };
    }
  }

  return { isCorrect: false, awardedMarks: zero };
}
