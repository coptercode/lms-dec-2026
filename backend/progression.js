// Mandatory Chapter Progression Engine — STRICT > 70.00% rule.
// Uses exact unrounded precision:
//   70.01% -> UNLOCKED automatically
//   70.00% -> LOCKED
//   69.99% -> LOCKED

export const PROGRESSION_THRESHOLD = 70;

export const PROGRESSION_STATES = {
  LOCKED: "LOCKED",
  ELIGIBLE: "ELIGIBLE",
  OVERRIDE_PENDING: "OVERRIDE_PENDING",
  UNLOCKED: "UNLOCKED",
  REVOKED: "REVOKED",
};

/**
 * Exact unrounded threshold evaluator.
 * If earnedMarks & totalMarks are both finite positive numbers, uses exact
 * cross-multiplication (earnedMarks * 100 > totalMarks * 70) to avoid IEEE-754 drift.
 * Otherwise falls back to exact unrounded floating comparison (scorePctExact > 70).
 */
export function evaluateStrictMastery({ scorePctExact, earnedMarks = null, totalMarks = null }) {
  let exactPct = Number(scorePctExact);
  let passes = false;

  if (
    earnedMarks !== null &&
    totalMarks !== null &&
    Number.isFinite(Number(earnedMarks)) &&
    Number.isFinite(Number(totalMarks)) &&
    Number(totalMarks) > 0
  ) {
    const e = Number(earnedMarks);
    const t = Number(totalMarks);
    exactPct = (e * 100) / t;
    // Exact integer-friendly check: handle decimal marks by scaling when needed
    const scale = 1e6;
    passes = Math.round(e * scale) * 100 > Math.round(t * scale) * PROGRESSION_THRESHOLD;
  } else if (Number.isFinite(exactPct)) {
    passes = exactPct > PROGRESSION_THRESHOLD;
  } else {
    exactPct = 0;
    passes = false;
  }

  return {
    threshold: PROGRESSION_THRESHOLD,
    scorePctExact: exactPct,
    scoreDisplay: `${exactPct.toFixed(2)}%`,
    passesStrictGreaterThan70: passes,
    state: passes ? PROGRESSION_STATES.UNLOCKED : PROGRESSION_STATES.LOCKED,
    reason: passes
      ? `Score ${exactPct.toFixed(2)}% is strictly greater than ${PROGRESSION_THRESHOLD.toFixed(2)}%. Next chapter automatically unlocked.`
      : `Score ${exactPct.toFixed(2)}% does not exceed the mandatory ${PROGRESSION_THRESHOLD.toFixed(2)}% threshold (strictly greater than 70% required). Chapter remains locked.`,
  };
}
