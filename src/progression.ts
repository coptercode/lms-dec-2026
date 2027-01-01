import type { AssessmentItem } from './types/lms';

export function rawPercentage(earned: number, possible: number) {
  if (!Number.isFinite(earned) || !Number.isFinite(possible) ||
      possible <= 0 || earned < 0 || earned > possible) return null;
  return earned * 100 / possible;
}

export function passesGate(assessment: Pick<AssessmentItem, 'type' | 'graded' | 'thresholdPct' | 'totalMarks'>,
  score: number, finalized: boolean) {
  return finalized && assessment.type === 'Chapter Gate' && assessment.graded &&
    Number.isFinite(assessment.totalMarks) && assessment.totalMarks > 0 &&
    Number.isFinite(score) && score <= 100 && score > Math.max(70, assessment.thresholdPct);
}
