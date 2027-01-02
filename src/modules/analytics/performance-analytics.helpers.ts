import { Prisma } from '../../generated/prisma/client.js';

const HUNDRED = new Prisma.Decimal(100);

export const MIN_PREDICTION_DATA_POINTS = 3;
export const MIN_PREDICTION_DISTINCT_DATES = 2;
export const ATTENDANCE_RISK_THRESHOLD_PERCENT = 75;
export const DEFAULT_ANALYTICS_LOOKBACK_DAYS = 180;

export interface HistoricalScorePoint {
  timestampMs: number;
  dateIso: string;
  label: string;
  percent: number;
}

export interface PredictionResult {
  available: boolean;
  method: 'LINEAR_TREND_OLS' | null;
  reason: string | null;
  dataPointsCount: number;
  distinctDatesCount: number;
  minRequiredDataPoints: number;
  minRequiredDistinctDates: number;
  trendDirection: 'IMPROVING' | 'DECLINING' | 'STABLE' | null;
  trendSlopePerWeek: number | null;
  projectedNextScorePercent: number | null;
  projectedAboveThreshold: boolean | null;
  confidenceBand: { lower: number; upper: number } | null;
  historicalPoints: HistoricalScorePoint[];
  requiresTeacherReview: true;
  disclaimer: string;
}

export interface RevisionResourceRef {
  sourceType: 'LESSON' | 'RESOURCE' | 'VIDEO_LECTURE' | 'STUDY_MATERIAL';
  id: string;
  title: string;
  url: string | null;
  topicHint?: string | null;
}

export interface WeakTopicInput {
  topicKey: string;
  topicTitle: string;
  chapterTitle: string;
  subjectId: string;
  subjectName: string;
  assessedCount: number;
  passedCount: number;
  belowThresholdCount: number;
  avgScorePercent: string | null;
  severity: 'CRITICAL' | 'NEEDS_ATTENTION';
  /** Attendance rate strictly for students who scored at/below threshold on this topic (null if unavailable). */
  affectedStudentsAttendanceRatePercent?: number | null;
}

export interface ExamWeakTopicInput {
  topic: string;
  count: number;
  subjectName: string;
  subjectId: string | null;
}

export interface RevisionSuggestion {
  topicKey: string;
  topicTitle: string;
  chapterTitle: string;
  subjectId: string;
  subjectName: string;
  priority: 'HIGH' | 'MEDIUM';
  status: 'DRAFT_ADVISORY';
  requiresTeacherReview: true;
  evidence: string;
  suggestedActions: string[];
  recommendedResources: Array<Omit<RevisionResourceRef, 'topicHint'>>;
  resourceGap: boolean;
}

/**
 * Formats earned * 100 / max using exact Decimal division with ROUND_DOWN (never rounds UP).
 * Preserves up to 4 decimal places when non-zero (e.g. 69.995 stays "69.995", 70 stays "70.00").
 */
export function formatPercentRatioDown(
  earned: Prisma.Decimal,
  max: Prisma.Decimal,
): string | null {
  if (max.lte(0)) return null;
  const pct = earned.mul(HUNDRED).div(max).toDecimalPlaces(4, Prisma.Decimal.ROUND_DOWN);
  return formatDecimalDown(pct);
}

/**
 * Formats an exact Decimal percentage with ROUND_DOWN (never rounds UP across a threshold).
 */
export function formatDecimalDown(value: Prisma.Decimal): string {
  const rounded = value.toDecimalPlaces(4, Prisma.Decimal.ROUND_DOWN);
  const fixed4 = rounded.toFixed(4);
  const trimmed = fixed4.replace(/0+$/, '');
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx === -1) return `${trimmed}.00`;
  const decimals = trimmed.length - dotIdx - 1;
  if (decimals === 0) return `${trimmed}00`;
  if (decimals === 1) return `${trimmed}0`;
  return trimmed;
}

/**
 * Exact Decimal truncation to 2 decimal places as a JS number (avoids IEEE-754 float errors
 * such as Math.trunc(0.29 * 100) / 100 === 0.28).
 */
export function decimalToNumberDown2(value: Prisma.Decimal): number {
  return Number(value.toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN).toFixed(2));
}

/**
 * Exact average of numeric percentages using Prisma.Decimal with ROUND_DOWN (no float drift).
 */
export function averageNumbersAsDecimalDown(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = new Prisma.Decimal(0);
  for (const v of values) sum = sum.add(new Prisma.Decimal(v));
  return decimalToNumberDown2(sum.div(new Prisma.Decimal(values.length)));
}

/**
 * Exact average of Decimal percentages using ROUND_DOWN (never rounds UP).
 */
export function averageDecimalDown(values: Prisma.Decimal[]): string | null {
  if (values.length === 0) return null;
  let sum = new Prisma.Decimal(0);
  for (const v of values) sum = sum.add(v);
  return formatDecimalDown(sum.div(new Prisma.Decimal(values.length)));
}

/**
 * Simple rate percentage formatted to 2 decimal places (ROUND_DOWN) for counts (e.g. attendance / pass rate).
 */
export function formatCountRate(numerator: number, denominator: number): string | null {
  if (denominator <= 0) return null;
  return formatPercentRatioDown(
    new Prisma.Decimal(numerator),
    new Prisma.Decimal(denominator),
  );
}

/**
 * Assigns a score ratio to a threshold-aware bucket without rounding up across the strict > threshold.
 */
export function classifyScoreBucketIndex(
  earned: Prisma.Decimal,
  max: Prisma.Decimal,
  threshold: Prisma.Decimal,
): number {
  if (max.lte(0)) return 0;
  const lhs = earned.mul(HUNDRED);
  const thr = max.mul(threshold);
  const fifty = max.mul(new Prisma.Decimal(50));
  const eightyFive = max.mul(new Prisma.Decimal(85));

  if (lhs.lt(fifty)) return 0; // < 50%
  if (lhs.lt(thr)) return 1; // 50% to < threshold
  if (lhs.eq(thr)) return 2; // exactly threshold (strictly FAILS)
  if (lhs.lt(eightyFive)) return 3; // > threshold to < 85%
  return 4; // >= 85% (and > threshold)
}

export function buildScoreBucketLabels(threshold: Prisma.Decimal): string[] {
  const t = formatDecimalDown(threshold);
  return [
    '0% – 49.99%',
    `50% – <${t}%`,
    `=${t}% (Not passed)`,
    `>${t}% – 84.99%`,
    '85% – 100%',
  ];
}

function clampDecimal(val: Prisma.Decimal, min: number, max: number): Prisma.Decimal {
  const minD = new Prisma.Decimal(min);
  const maxD = new Prisma.Decimal(max);
  if (val.lt(minD)) return minD;
  if (val.gt(maxD)) return maxD;
  return val;
}

const BASE_PREDICTION_DISCLAIMER =
  'Advisory statistical projection based strictly on finalized chapter assessment scores for a single student. Online exam sessions are excluded to avoid mixing scales. Requires teacher review and is not a guaranteed grade or official evaluation.';

export function buildCohortPredictionUnavailable(): PredictionResult {
  return {
    available: false,
    method: null,
    reason:
      'Prediction unavailable for multi-student views. Select a specific student to generate an individual trend prediction — different students’ scores are never pooled into one forecast.',
    dataPointsCount: 0,
    distinctDatesCount: 0,
    minRequiredDataPoints: MIN_PREDICTION_DATA_POINTS,
    minRequiredDistinctDates: MIN_PREDICTION_DISTINCT_DATES,
    trendDirection: null,
    trendSlopePerWeek: null,
    projectedNextScorePercent: null,
    projectedAboveThreshold: null,
    confidenceBand: null,
    historicalPoints: [],
    requiresTeacherReview: true,
    disclaimer: BASE_PREDICTION_DISCLAIMER,
  };
}

/**
 * Computes a transparent linear-trend performance projection strictly when enough historical data exists:
 * at least 3 finalized evaluation data points spanning at least 2 distinct UTC calendar dates.
 * Otherwise explicitly reports prediction as unavailable.
 */
export function computeLinearTrendPrediction(
  rawPoints: HistoricalScorePoint[],
  thresholdPercent: number,
): PredictionResult {
  const sorted = [...rawPoints].sort((a, b) => a.timestampMs - b.timestampMs);
  const distinctDates = new Set(sorted.map((p) => p.dateIso.slice(0, 10)));

  if (
    sorted.length < MIN_PREDICTION_DATA_POINTS ||
    distinctDates.size < MIN_PREDICTION_DISTINCT_DATES
  ) {
    return {
      available: false,
      method: null,
      reason: `Prediction unavailable: insufficient historical data (${String(sorted.length)} finalized assessment${sorted.length === 1 ? '' : 's'} across ${String(distinctDates.size)} distinct date${distinctDates.size === 1 ? '' : 's'}). Requires at least ${String(MIN_PREDICTION_DATA_POINTS)} finalized chapter assessments spanning at least ${String(MIN_PREDICTION_DISTINCT_DATES)} distinct dates.`,
      dataPointsCount: sorted.length,
      distinctDatesCount: distinctDates.size,
      minRequiredDataPoints: MIN_PREDICTION_DATA_POINTS,
      minRequiredDistinctDates: MIN_PREDICTION_DISTINCT_DATES,
      trendDirection: null,
      trendSlopePerWeek: null,
      projectedNextScorePercent: null,
      projectedAboveThreshold: null,
      confidenceBand: null,
      historicalPoints: sorted,
      requiresTeacherReview: true,
      disclaimer: BASE_PREDICTION_DISCLAIMER,
    };
  }

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) {
    return {
      available: false,
      method: null,
      reason: 'Prediction unavailable: insufficient historical data.',
      dataPointsCount: 0,
      distinctDatesCount: 0,
      minRequiredDataPoints: MIN_PREDICTION_DATA_POINTS,
      minRequiredDistinctDates: MIN_PREDICTION_DISTINCT_DATES,
      trendDirection: null,
      trendSlopePerWeek: null,
      projectedNextScorePercent: null,
      projectedAboveThreshold: null,
      confidenceBand: null,
      historicalPoints: [],
      requiresTeacherReview: true,
      disclaimer: BASE_PREDICTION_DISCLAIMER,
    };
  }

  const msPerDay = 86_400_000;
  const t0 = first.timestampMs;
  const xs = sorted.map((p) => (p.timestampMs - t0) / msPerDay);
  const ys = sorted.map((p) => p.percent);
  const n = sorted.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] ?? 0) - meanX;
    const dy = (ys[i] ?? 0) - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
  }

  if (sxx <= 0) {
    return {
      available: false,
      method: null,
      reason:
        'Prediction unavailable: historical assessments do not span enough distinct time points to estimate a trend.',
      dataPointsCount: n,
      distinctDatesCount: distinctDates.size,
      minRequiredDataPoints: MIN_PREDICTION_DATA_POINTS,
      minRequiredDistinctDates: MIN_PREDICTION_DISTINCT_DATES,
      trendDirection: null,
      trendSlopePerWeek: null,
      projectedNextScorePercent: null,
      projectedAboveThreshold: null,
      confidenceBand: null,
      historicalPoints: sorted,
      requiresTeacherReview: true,
      disclaimer: BASE_PREDICTION_DISCLAIMER,
    };
  }

  const slopePerDay = sxy / sxx;
  const intercept = meanY - slopePerDay * meanX;
  const nextX = (last.timestampMs - t0) / msPerDay + 7;
  const projectedDec = clampDecimal(
    new Prisma.Decimal(intercept + slopePerDay * nextX),
    0,
    100,
  );
  const projected = decimalToNumberDown2(projectedDec);

  let sse = 0;
  for (let i = 0; i < n; i++) {
    const predicted = intercept + slopePerDay * (xs[i] ?? 0);
    const err = (ys[i] ?? 0) - predicted;
    sse += err * err;
  }
  const dof = Math.max(1, n - 2);
  const rmseDec = new Prisma.Decimal(Math.sqrt(sse / dof));
  const slopePerWeek = decimalToNumberDown2(new Prisma.Decimal(slopePerDay * 7));
  const trendDirection: 'IMPROVING' | 'DECLINING' | 'STABLE' =
    slopePerWeek >= 0.5 ? 'IMPROVING' : slopePerWeek <= -0.5 ? 'DECLINING' : 'STABLE';

  const thresholdDec = new Prisma.Decimal(thresholdPercent);

  return {
    available: true,
    method: 'LINEAR_TREND_OLS',
    reason: null,
    dataPointsCount: n,
    distinctDatesCount: distinctDates.size,
    minRequiredDataPoints: MIN_PREDICTION_DATA_POINTS,
    minRequiredDistinctDates: MIN_PREDICTION_DISTINCT_DATES,
    trendDirection,
    trendSlopePerWeek: slopePerWeek,
    projectedNextScorePercent: projected,
    projectedAboveThreshold: projectedDec.gt(thresholdDec),
    confidenceBand: {
      lower: decimalToNumberDown2(clampDecimal(projectedDec.sub(rmseDec), 0, 100)),
      upper: decimalToNumberDown2(clampDecimal(projectedDec.add(rmseDec), 0, 100)),
    },
    historicalPoints: sorted,
    requiresTeacherReview: true,
    disclaimer: BASE_PREDICTION_DISCLAIMER,
  };
}

function rankSubjectResources(
  resources: RevisionResourceRef[],
  topicTitle: string,
): Array<Omit<RevisionResourceRef, 'topicHint'>> {
  const needle = topicTitle.trim().toLowerCase();
  return [...resources]
    .sort((a, b) => {
      const aMatch =
        needle.length > 0 && (a.topicHint ?? '').trim().toLowerCase().includes(needle) ? 0 : 1;
      const bMatch =
        needle.length > 0 && (b.topicHint ?? '').trim().toLowerCase().includes(needle) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.id.localeCompare(b.id);
    })
    .map(({ sourceType, id, title, url }) => ({ sourceType, id, title, url }));
}

function stripHint(ref: RevisionResourceRef): Omit<RevisionResourceRef, 'topicHint'> {
  return { sourceType: ref.sourceType, id: ref.id, title: ref.title, url: ref.url };
}

/**
 * Generates personalized, draft-only revision suggestions grounded strictly in actual weak topics
 * (from finalized chapter assessments and, where not already covered, online exam weak topics)
 * and published lessons/resources/videos/study materials. Never fabricates links or publishes automatically.
 */
export function buildRevisionSuggestions(
  weakTopics: WeakTopicInput[],
  resourcesByTopicKey: Map<string, RevisionResourceRef[]>,
  resourcesBySubjectId: Map<string, RevisionResourceRef[]>,
  thresholdPercent: string,
  examWeakTopics: ExamWeakTopicInput[] = [],
): RevisionSuggestion[] {
  const ordered = [...weakTopics].sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'CRITICAL' ? -1 : 1;
    if (b.belowThresholdCount !== a.belowThresholdCount) {
      return b.belowThresholdCount - a.belowThresholdCount;
    }
    const aAvg = a.avgScorePercent !== null ? Number(a.avgScorePercent) : 0;
    const bAvg = b.avgScorePercent !== null ? Number(b.avgScorePercent) : 0;
    if (aAvg !== bAvg) return aAvg - bAvg;
    return a.topicTitle.localeCompare(b.topicTitle);
  });

  const coveredTopicTitles = new Set(
    ordered.map((t) => `${t.subjectName.trim().toLowerCase()}::${t.topicTitle.trim().toLowerCase()}`),
  );

  const assessmentSuggestions: RevisionSuggestion[] = ordered.map((topic) => {
    const topicRes = (resourcesByTopicKey.get(topic.topicKey) ?? []).map(stripHint);
    const rankedSubjectRes = rankSubjectResources(
      resourcesBySubjectId.get(topic.subjectId) ?? [],
      topic.topicTitle,
    );
    const recommendedResources = [...topicRes, ...rankedSubjectRes].slice(0, 4);
    const resourceGap = recommendedResources.length === 0;

    const avgLabel = topic.avgScorePercent !== null ? `${topic.avgScorePercent}%` : 'no finalized average';
    const evidence = `${String(topic.belowThresholdCount)} of ${String(topic.assessedCount)} finalized evaluation${topic.assessedCount === 1 ? '' : 's'} scored at or below the strict >${thresholdPercent}% threshold (average: ${avgLabel}).`;

    const suggestedActions: string[] = [
      `Schedule a targeted revision review for "${topic.topicTitle}" (${topic.chapterTitle}) focusing on missed concepts.`,
      `Assign a follow-up practice check strictly above ${thresholdPercent}% after revision — video completion alone does not satisfy mastery.`,
    ];

    if (recommendedResources.length > 0) {
      suggestedActions.unshift(
        `Direct learners to the ${String(recommendedResources.length)} published learning resource${recommendedResources.length === 1 ? '' : 's'} linked below before re-assessment.`,
      );
    } else {
      suggestedActions.unshift(
        `No published lesson, video, or study material is currently linked to "${topic.topicTitle}". Author and approve review material first.`,
      );
    }

    const attRate = topic.affectedStudentsAttendanceRatePercent;
    if (attRate !== undefined && attRate !== null && attRate < ATTENDANCE_RISK_THRESHOLD_PERCENT) {
      suggestedActions.push(
        `Attendance among students below threshold on this topic is ${String(attRate)}% (below ${String(ATTENDANCE_RISK_THRESHOLD_PERCENT)}%); consider a catch-up check-in alongside revision.`,
      );
    }

    return {
      topicKey: topic.topicKey,
      topicTitle: topic.topicTitle,
      chapterTitle: topic.chapterTitle,
      subjectId: topic.subjectId,
      subjectName: topic.subjectName,
      priority: topic.severity === 'CRITICAL' ? 'HIGH' : 'MEDIUM',
      status: 'DRAFT_ADVISORY',
      requiresTeacherReview: true,
      evidence,
      suggestedActions,
      recommendedResources,
      resourceGap,
    };
  });

  const examSuggestions: RevisionSuggestion[] = [...examWeakTopics]
    .filter((ew) => !coveredTopicTitles.has(`${ew.subjectName.trim().toLowerCase()}::${ew.topic.trim().toLowerCase()}`))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.topic.localeCompare(b.topic);
    })
    .map((ew) => {
      const subjectResources = ew.subjectId
        ? rankSubjectResources(resourcesBySubjectId.get(ew.subjectId) ?? [], ew.topic).slice(0, 4)
        : [];
      const slug = ew.topic.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const subjSlug = ew.subjectName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');

      return {
        topicKey: `exam:${subjSlug}:${slug}`,
        topicTitle: ew.topic,
        chapterTitle: 'Online Examination',
        subjectId: ew.subjectId ?? '',
        subjectName: ew.subjectName,
        priority: ew.count >= 2 ? 'HIGH' : 'MEDIUM',
        status: 'DRAFT_ADVISORY',
        requiresTeacherReview: true,
        evidence: `Flagged as a weak topic in ${String(ew.count)} submitted online exam session${ew.count === 1 ? '' : 's'} (${ew.subjectName}).`,
        suggestedActions: [
          subjectResources.length > 0
            ? `Review the ${String(subjectResources.length)} published subject resource${subjectResources.length === 1 ? '' : 's'} linked below relevant to "${ew.topic}".`
            : `No published video or study material matched "${ew.topic}". Consider adding targeted exam revision notes.`,
          `Provide focused practice questions on "${ew.topic}" before the next examination.`,
        ],
        recommendedResources: subjectResources,
        resourceGap: subjectResources.length === 0,
      };
    });

  return [...assessmentSuggestions, ...examSuggestions].slice(0, 12);
}
