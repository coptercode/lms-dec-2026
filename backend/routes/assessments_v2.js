// Enhanced 12-Question-Type Assessment Engine + MANDATORY Strict >70.00% Chapter Progression
// + Faculty Override Request & Coordinator Approval Workflow + Append-Only Audit History.
import express from "express";
import { query } from "../db.js";
import { logAudit } from "../audit.js";
import { cleanText } from "../security.js";
import { PERMISSIONS, isStaffRole } from "../rbac.js";
import { evaluateStrictMastery, PROGRESSION_STATES } from "../progression.js";
import { requirePerm, createNotification } from "./helpers.js";

const router = express.Router();

export const QUESTION_TYPES = [
  "single_mcq", "multiple_select", "true_false", "fill_blank", "matching",
  "ordering", "numerical", "short_answer", "long_answer", "diagram_based",
  "case_based", "assertion_reason",
];

function gradeObjectiveQuestion(q, response) {
  const key = JSON.parse(q.answer_key_json || "{}");
  const maxMarks = Number(q.marks || 1);
  if (response === undefined || response === null || response === "") {
    return { auto: true, earned: 0, correct: false };
  }
  switch (q.question_type) {
    case "single_mcq":
    case "assertion_reason":
    case "diagram_based":
    case "case_based": {
      const ok = Number(response) === Number(key.index);
      return { auto: true, earned: ok ? maxMarks : 0, correct: ok };
    }
    case "multiple_select": {
      const expected = [...(key.indices || [])].map(Number).sort((a, b) => a - b);
      const actual = (Array.isArray(response) ? response : []).map(Number).sort((a, b) => a - b);
      const ok = expected.length === actual.length && expected.every((v, i) => v === actual[i]);
      return { auto: true, earned: ok ? maxMarks : 0, correct: ok };
    }
    case "true_false": {
      const boolVal = response === true || response === "true" || response === 0 || response === "0";
      const ok = boolVal === Boolean(key.value);
      return { auto: true, earned: ok ? maxMarks : 0, correct: ok };
    }
    case "fill_blank": {
      const norm = String(response).trim().toLowerCase();
      const accepted = (key.accepted || []).map((a) => String(a).trim().toLowerCase());
      const ok = accepted.includes(norm);
      return { auto: true, earned: ok ? maxMarks : 0, correct: ok };
    }
    case "numerical": {
      const val = Number(response);
      const target = Number(key.value);
      const tol = Number(key.tolerance || 0);
      const ok = Number.isFinite(val) && Math.abs(val - target) <= tol;
      return { auto: true, earned: ok ? maxMarks : 0, correct: ok };
    }
    case "matching": {
      const expected = key.pairs || {};
      const actual = typeof response === "object" ? response : {};
      const keys = Object.keys(expected);
      const matched = keys.filter((k) => String(actual[k] || "").trim() === String(expected[k]).trim()).length;
      const earned = keys.length ? Number(((matched / keys.length) * maxMarks).toFixed(4)) : 0;
      return { auto: true, earned, correct: matched === keys.length };
    }
    case "ordering": {
      const expected = key.order || [];
      const actual = Array.isArray(response) ? response : [];
      const ok = expected.length === actual.length && expected.every((v, i) => String(v) === String(actual[i]));
      return { auto: true, earned: ok ? maxMarks : 0, correct: ok };
    }
    case "short_answer":
    case "long_answer":
    default:
      return { auto: false, earned: 0, correct: null };
  }
}

async function applyChapterProgression({ studentId, assessment, attemptId, earnedMarks, totalMarks, scorePctExact, req }) {
  if (!assessment.unlocks_chapter_id) return null;
  const evaluation = evaluateStrictMastery({ scorePctExact, earnedMarks, totalMarks });
  const targetChapterId = assessment.unlocks_chapter_id;

  const existing = await query(
    "SELECT * FROM chapter_unlocks WHERE student_id = $1 AND chapter_id = $2",
    [studentId, targetChapterId]
  );

  // Never downgrade an already override-unlocked chapter silently
  const alreadyOverride = existing.rows[0]?.override_id && existing.rows[0]?.state === PROGRESSION_STATES.UNLOCKED;
  const newState = alreadyOverride ? PROGRESSION_STATES.UNLOCKED : evaluation.state;
  const now = new Date().toISOString();

  if (existing.rows[0]) {
    await query(
      `UPDATE chapter_unlocks SET assessment_id=$1, attempt_id=$2, score_pct_exact=$3, earned_marks=$4, total_marks=$5,
       state=$6, unlocked_at=CASE WHEN $6='UNLOCKED' THEN $7 ELSE unlocked_at END, updated_at=$7
       WHERE id=$8`,
      [assessment.id, attemptId, evaluation.scorePctExact, earnedMarks, totalMarks, newState, now, existing.rows[0].id]
    );
  } else {
    await query(
      `INSERT INTO chapter_unlocks (student_id, chapter_id, prerequisite_chapter_id, assessment_id, attempt_id, score_pct_exact, earned_marks, total_marks, state, unlocked_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [studentId, targetChapterId, assessment.chapter_id, assessment.id, attemptId, evaluation.scorePctExact, earnedMarks, totalMarks, newState, newState === "UNLOCKED" ? now : null]
    );
  }

  if (evaluation.passesStrictGreaterThan70) {
    await createNotification({
      userId: studentId,
      tenantId: req.user?.tenant_id || 1,
      eventType: "chapter_unlocked",
      title: "Next Chapter Unlocked!",
      body: `Congratulations! Your score of ${evaluation.scoreDisplay} strictly exceeds 70.00%, unlocking the next chapter.`,
      linkPage: "curriculum",
    });
  } else {
    await createNotification({
      userId: studentId,
      tenantId: req.user?.tenant_id || 1,
      eventType: "chapter_locked",
      title: "Revision Recommended to Unlock Next Chapter",
      body: `Your score was ${evaluation.scoreDisplay}. Strictly greater than 70.00% is required to unlock automatically.`,
      linkPage: "assessments",
    });
  }

  return evaluation;
}

// List enhanced assessments
router.get("/", async (req, res) => {
  const filters = [];
  const params = [];
  if (!isStaffRole(req.user.role)) filters.push("a.status = 'published'");
  if (req.query.boardCode) { params.push(cleanText(req.query.boardCode, 30)); filters.push(`a.board_code = $${params.length}`); }
  if (req.query.classLevel) { params.push(Number(req.query.classLevel)); filters.push(`a.class_level = $${params.length}`); }
  if (req.query.subjectId) { params.push(Number(req.query.subjectId)); filters.push(`a.subject_id = $${params.length}`); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const { rows } = await query(
    `SELECT a.*, s.subject_name, ch.chapter_title, uc.chapter_title AS unlocks_chapter_title,
      (SELECT COUNT(*) FROM assessment_questions q WHERE q.assessment_id = a.id) AS question_count
     FROM assessments a
     LEFT JOIN curriculum_subjects s ON s.id = a.subject_id
     LEFT JOIN curriculum_chapters ch ON ch.id = a.chapter_id
     LEFT JOIN curriculum_chapters uc ON uc.id = a.unlocks_chapter_id
     ${where}
     ORDER BY a.id DESC`,
    params
  );

  // Attach student best score & attempt count
  let result = rows;
  if (req.user.role === "student") {
    const att = await query(
      "SELECT assessment_id, COUNT(*) AS attempts, MAX(score_pct_exact) AS best_score FROM assessment_attempts WHERE student_id = $1 GROUP BY assessment_id",
      [req.user.id]
    );
    const map = {};
    for (const r of att.rows) map[r.assessment_id] = r;
    result = rows.map((a) => ({
      ...a,
      attemptsUsed: Number(map[a.id]?.attempts || 0),
      bestScoreExact: map[a.id]?.best_score ?? null,
    }));
  }
  res.json(result);
});

// Pure diagnostic helper to verify exact >70.00% threshold rules in UI/tests
router.post("/evaluate-threshold", (req, res) => {
  const { scorePctExact, earnedMarks, totalMarks } = req.body || {};
  res.json(evaluateStrictMastery({ scorePctExact, earnedMarks, totalMarks }));
});

// Create assessment (Teachers/Admins)
router.post("/", requirePerm(PERMISSIONS.ASSESSMENT_MANAGE), async (req, res) => {
  const title = cleanText(req.body?.title, 160);
  if (title.length < 3) return res.status(400).json({ error: "Assessment title is required." });
  const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];
  const totalMarks = questions.reduce((s, q) => s + Number(q.marks || 1), 0);

  await query(
    `INSERT INTO assessments
      (tenant_id, title, description, assessment_type, board_code, academic_year, class_level, subject_id, chapter_id, topic_id, unlocks_chapter_id, duration_minutes, attempt_limit, randomize_questions, is_restricted_exam, pass_threshold_strict, total_marks, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,70.0,$16,'published',$17)`,
    [
      req.user.tenant_id || 1, title, cleanText(req.body?.description || "", 800),
      cleanText(req.body?.assessmentType || "topic_assessment", 40),
      cleanText(req.body?.boardCode || "", 30), cleanText(req.body?.academicYear || "", 20),
      req.body?.classLevel ? Number(req.body.classLevel) : null,
      req.body?.subjectId ? Number(req.body.subjectId) : null,
      req.body?.chapterId ? Number(req.body.chapterId) : null,
      req.body?.topicId ? Number(req.body.topicId) : null,
      req.body?.unlocksChapterId ? Number(req.body.unlocksChapterId) : null,
      Math.max(1, Number(req.body?.durationMinutes || 20)),
      Math.max(1, Number(req.body?.attemptLimit || 3)),
      req.body?.randomizeQuestions ? 1 : 0,
      req.body?.isRestrictedExam ? 1 : 0,
      totalMarks,
      req.user.id,
    ]
  );
  const assessmentId = (await query("SELECT id FROM assessments ORDER BY id DESC LIMIT 1")).rows[0].id;
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!QUESTION_TYPES.includes(q.questionType)) continue;
    await query(
      `INSERT INTO assessment_questions (assessment_id, question_type, prompt, options_json, answer_key_json, explanation, case_context, marks, position, board_code, class_level, subject_id, topic_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        assessmentId, q.questionType, cleanText(q.prompt, 1000),
        JSON.stringify(q.options || []), JSON.stringify(q.answerKey || {}),
        cleanText(q.explanation || "", 600), cleanText(q.caseContext || "", 1000),
        Math.max(0.25, Number(q.marks || 1)), i + 1,
        cleanText(req.body?.boardCode || "", 30), req.body?.classLevel ? Number(req.body.classLevel) : null,
        req.body?.subjectId ? Number(req.body.subjectId) : null, req.body?.topicId ? Number(req.body.topicId) : null,
      ]
    );
  }
  await logAudit(req, { action: "ASSESSMENT_CREATED", resourceType: "assessment", resourceId: String(assessmentId), severity: "info", details: { title, questionCount: questions.length } });
  res.status(201).json({ id: assessmentId, title, totalMarks });
});

// Fetch single assessment (NEVER exposes answer_key_json to students!)
router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const aRes = await query("SELECT * FROM assessments WHERE id = $1", [id]);
  if (!aRes.rows[0]) return res.status(404).json({ error: "Assessment not found." });
  const qRes = await query("SELECT * FROM assessment_questions WHERE assessment_id = $1 ORDER BY position ASC", [id]);
  const isStaff = isStaffRole(req.user.role);
  const questions = qRes.rows.map((q) => ({
    id: q.id,
    questionType: q.question_type,
    prompt: q.prompt,
    options: JSON.parse(q.options_json || "[]"),
    caseContext: q.case_context,
    diagramCaption: q.diagram_caption,
    marks: Number(q.marks),
    position: q.position,
    ...(isStaff ? { answerKey: JSON.parse(q.answer_key_json || "{}"), explanation: q.explanation } : {}),
  }));
  res.json({ assessment: aRes.rows[0], questions });
});

// Submit assessment attempt -> Auto-grades objective items -> Evaluates STRICT >70.00% unlock if finalized!
router.post("/:id/submit", async (req, res) => {
  const id = Number(req.params.id);
  const aRes = await query("SELECT * FROM assessments WHERE id = $1", [id]);
  const assessment = aRes.rows[0];
  if (!assessment) return res.status(404).json({ error: "Assessment not found." });

  const prevCount = await query("SELECT COUNT(*) AS cnt FROM assessment_attempts WHERE assessment_id=$1 AND student_id=$2", [id, req.user.id]);
  if (Number(prevCount.rows[0]?.cnt || 0) >= Number(assessment.attempt_limit || 5)) {
    return res.status(400).json({ error: "Maximum attempt limit reached for this assessment." });
  }

  const qRes = await query("SELECT * FROM assessment_questions WHERE assessment_id = $1 ORDER BY position ASC", [id]);
  const responses = req.body?.responses || {};
  let earnedMarks = 0;
  let totalMarks = 0;
  let hasSubjective = false;
  const itemScores = {};

  for (const q of qRes.rows) {
    totalMarks += Number(q.marks || 1);
    const graded = gradeObjectiveQuestion(q, responses[q.id]);
    if (!graded.auto) {
      hasSubjective = true;
      itemScores[q.id] = { earned: null, max: Number(q.marks || 1), status: "awaiting_teacher_grading", explanation: q.explanation };
    } else {
      earnedMarks += graded.earned;
      itemScores[q.id] = { earned: graded.earned, max: Number(q.marks || 1), correct: graded.correct, explanation: q.explanation };
    }
  }

  const scorePctExact = totalMarks > 0 ? (earnedMarks * 100) / totalMarks : 0;
  const status = hasSubjective ? "awaiting_grading" : "finalized";
  const now = new Date().toISOString();

  await query(
    `INSERT INTO assessment_attempts
      (assessment_id, student_id, attempt_number, responses_json, item_scores_json, earned_marks, total_marks, score_pct_exact, requires_manual_grading, status, submitted_at, finalized_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      id, req.user.id, Number(prevCount.rows[0]?.cnt || 0) + 1,
      JSON.stringify(responses), JSON.stringify(itemScores),
      earnedMarks, totalMarks, scorePctExact, hasSubjective ? 1 : 0, status, now,
      hasSubjective ? null : now,
    ]
  );
  const attemptId = (await query("SELECT id FROM assessment_attempts ORDER BY id DESC LIMIT 1")).rows[0].id;

  let progression = null;
  if (!hasSubjective) {
    progression = await applyChapterProgression({
      studentId: req.user.id, assessment, attemptId, earnedMarks, totalMarks, scorePctExact, req,
    });
  }

  await logAudit(req, {
    action: "ASSESSMENT_V2_SUBMITTED",
    resourceType: "assessment_attempt",
    resourceId: String(attemptId),
    severity: "info",
    details: { assessmentId: id, scorePctExact: Number(scorePctExact.toFixed(4)), status, unlocked: progression?.passesStrictGreaterThan70 ?? null },
  });

  res.status(201).json({
    attemptId,
    status,
    earnedMarks,
    totalMarks,
    scorePctExact,
    scoreDisplay: `${scorePctExact.toFixed(2)}%`,
    requiresManualGrading: hasSubjective,
    itemScores,
    progression,
  });
});

// Teacher subjective grading -> finalizes attempt -> runs STRICT >70.00% chapter progression!
router.get("/attempts/pending", requirePerm(PERMISSIONS.ASSESSMENT_MANAGE), async (_req, res) => {
  const { rows } = await query(
    `SELECT aa.*, a.title AS assessment_title, u.full_name AS student_name, u.email AS student_email
     FROM assessment_attempts aa
     JOIN assessments a ON a.id = aa.assessment_id
     JOIN users u ON u.id = aa.student_id
     WHERE aa.status = 'awaiting_grading'
     ORDER BY aa.submitted_at ASC`
  );
  res.json(rows.map((r) => ({
    ...r,
    responses: JSON.parse(r.responses_json || "{}"),
    itemScores: JSON.parse(r.item_scores_json || "{}"),
  })));
});

router.post("/attempts/:attemptId/grade", requirePerm(PERMISSIONS.ASSESSMENT_MANAGE), async (req, res) => {
  const attemptId = Number(req.params.attemptId);
  const attRes = await query("SELECT * FROM assessment_attempts WHERE id = $1", [attemptId]);
  const attempt = attRes.rows[0];
  if (!attempt) return res.status(404).json({ error: "Attempt not found." });

  const aRes = await query("SELECT * FROM assessments WHERE id = $1", [attempt.assessment_id]);
  const assessment = aRes.rows[0];
  const itemScores = JSON.parse(attempt.item_scores_json || "{}");
  const manualScores = req.body?.scores || {};

  let earnedMarks = 0;
  let totalMarks = 0;
  for (const [qId, info] of Object.entries(itemScores)) {
    const max = Number(info.max || 1);
    totalMarks += max;
    if (manualScores[qId] !== undefined) {
      const val = Math.max(0, Math.min(max, Number(manualScores[qId])));
      itemScores[qId] = { ...info, earned: val, status: "graded" };
      earnedMarks += val;
    } else {
      earnedMarks += Number(info.earned || 0);
    }
  }

  const scorePctExact = totalMarks > 0 ? (earnedMarks * 100) / totalMarks : 0;
  const now = new Date().toISOString();
  await query(
    `UPDATE assessment_attempts SET item_scores_json=$1, earned_marks=$2, total_marks=$3, score_pct_exact=$4,
     requires_manual_grading=0, status='finalized', finalized_at=$5, graded_by=$6 WHERE id=$7`,
    [JSON.stringify(itemScores), earnedMarks, totalMarks, scorePctExact, now, req.user.id, attemptId]
  );

  const progression = await applyChapterProgression({
    studentId: attempt.student_id, assessment, attemptId, earnedMarks, totalMarks, scorePctExact, req,
  });

  await logAudit(req, {
    action: "MARKS_FINALIZED",
    resourceType: "assessment_attempt",
    resourceId: String(attemptId),
    severity: "warning",
    details: { earnedMarks, totalMarks, scorePctExact: Number(scorePctExact.toFixed(4)), unlocked: progression?.passesStrictGreaterThan70 ?? null },
  });

  res.json({ ok: true, earnedMarks, totalMarks, scorePctExact, scoreDisplay: `${scorePctExact.toFixed(2)}%`, progression });
});

// ---------- Chapter Progression Status & Faculty Override Workflow ----------
router.get("/progression/mine", async (req, res) => {
  const studentId = req.user.role === "student" ? req.user.id : Number(req.query.studentId || req.user.id);
  const { rows } = await query(
    `SELECT cu.*, ch.chapter_number, ch.chapter_title, s.subject_name, s.board_code, s.class_level
     FROM chapter_unlocks cu
     JOIN curriculum_chapters ch ON ch.id = cu.chapter_id
     JOIN curriculum_subjects s ON s.id = ch.subject_id
     WHERE cu.student_id = $1
     ORDER BY ch.chapter_number ASC`,
    [studentId]
  );
  res.json(rows);
});

router.get("/overrides/list", async (req, res) => {
  const isApprover = ["coordinator", "school_admin", "super_admin", "admin"].includes(req.user.role);
  const { rows } = await query(
    `SELECT o.*, s.full_name AS student_name, r.full_name AS requested_by_name, rv.full_name AS reviewed_by_name,
            ch.chapter_title AS target_chapter_title
     FROM chapter_override_requests o
     JOIN users s ON s.id = o.student_id
     JOIN users r ON r.id = o.requested_by
     LEFT JOIN users rv ON rv.id = o.reviewed_by
     JOIN curriculum_chapters ch ON ch.id = o.target_chapter_id
     ${isApprover ? "" : "WHERE o.requested_by = $1 OR o.student_id = $1"}
     ORDER BY o.id DESC`,
    isApprover ? [] : [req.user.id]
  );
  res.json(rows);
});

router.get("/overrides/history", requirePerm(PERMISSIONS.OVERRIDE_APPROVE), async (_req, res) => {
  const { rows } = await query("SELECT * FROM chapter_override_history ORDER BY id DESC LIMIT 100");
  res.json(rows);
});

// Teacher requests manual unlock override (NEVER modifies original score!)
router.post("/overrides", requirePerm(PERMISSIONS.OVERRIDE_REQUEST), async (req, res) => {
  const studentId = Number(req.body?.studentId);
  const targetChapterId = Number(req.body?.targetChapterId);
  const originalScoreExact = Number(req.body?.originalScoreExact);
  const reasonCode = cleanText(req.body?.reasonCode || "REMEDIAL_COMPLETED", 60);
  const evidenceText = cleanText(req.body?.evidenceText || "", 1500);
  if (!studentId || !targetChapterId || !Number.isFinite(originalScoreExact) || evidenceText.length < 15) {
    return res.status(400).json({ error: "Provide student, target chapter, original score, reason code, and written evidence (15+ chars)." });
  }

  await query(
    `INSERT INTO chapter_override_requests
      (tenant_id, student_id, subject_id, topic_id, assessment_id, original_score_exact, target_chapter_id, reason_code, evidence_text, requested_by, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending')`,
    [
      req.user.tenant_id || 1, studentId,
      req.body?.subjectId ? Number(req.body.subjectId) : null,
      req.body?.topicId ? Number(req.body.topicId) : null,
      req.body?.assessmentId ? Number(req.body.assessmentId) : null,
      originalScoreExact, targetChapterId, reasonCode, evidenceText, req.user.id,
    ]
  );
  const overrideId = (await query("SELECT id FROM chapter_override_requests ORDER BY id DESC LIMIT 1")).rows[0].id;

  // Update chapter state to OVERRIDE_PENDING without altering original score
  const ex = await query("SELECT * FROM chapter_unlocks WHERE student_id=$1 AND chapter_id=$2", [studentId, targetChapterId]);
  const prevState = ex.rows[0]?.state || PROGRESSION_STATES.LOCKED;
  if (ex.rows[0]) {
    await query("UPDATE chapter_unlocks SET state='OVERRIDE_PENDING', updated_at=$1 WHERE id=$2", [new Date().toISOString(), ex.rows[0].id]);
  } else {
    await query(
      "INSERT INTO chapter_unlocks (student_id, chapter_id, score_pct_exact, state) VALUES ($1,$2,$3,'OVERRIDE_PENDING')",
      [studentId, targetChapterId, originalScoreExact]
    );
  }
  await query(
    `INSERT INTO chapter_override_history (override_request_id, student_id, target_chapter_id, action, previous_state, new_state, original_score_exact, actor_id, actor_role, note)
     VALUES ($1,$2,$3,'REQUESTED',$4,'OVERRIDE_PENDING',$5,$6,$7,$8)`,
    [overrideId, studentId, targetChapterId, prevState, originalScoreExact, req.user.id, req.user.role, `${reasonCode}: ${evidenceText.slice(0, 200)}`]
  );
  await logAudit(req, { action: "CHAPTER_OVERRIDE_REQUESTED", resourceType: "chapter_override", resourceId: String(overrideId), severity: "warning", details: { studentId, targetChapterId, originalScoreExact, reasonCode } });
  res.status(201).json({ id: overrideId, status: "pending", state: "OVERRIDE_PENDING" });
});

// Coordinator / School Admin / Super Admin approves, rejects, or revokes override
router.patch("/overrides/:id/decision", requirePerm(PERMISSIONS.OVERRIDE_APPROVE), async (req, res) => {
  const overrideId = Number(req.params.id);
  const decision = cleanText(req.body?.decision, 20);
  if (!["approved", "rejected", "revoked"].includes(decision)) {
    return res.status(400).json({ error: "Decision must be approved, rejected, or revoked." });
  }
  const oRes = await query("SELECT * FROM chapter_override_requests WHERE id = $1", [overrideId]);
  const ov = oRes.rows[0];
  if (!ov) return res.status(404).json({ error: "Override request not found." });

  const note = cleanText(req.body?.reviewNote || "", 600);
  const now = new Date().toISOString();
  await query(
    "UPDATE chapter_override_requests SET status=$1, reviewed_by=$2, review_note=$3, reviewed_at=$4 WHERE id=$5",
    [decision, req.user.id, note, now, overrideId]
  );

  const newState = decision === "approved"
    ? PROGRESSION_STATES.UNLOCKED
    : decision === "revoked"
      ? PROGRESSION_STATES.REVOKED
      : PROGRESSION_STATES.LOCKED;

  await query(
    `UPDATE chapter_unlocks SET state=$1, override_id=$2, unlocked_by=$3,
     unlocked_at=CASE WHEN $1='UNLOCKED' THEN $4 ELSE unlocked_at END, updated_at=$4
     WHERE student_id=$5 AND chapter_id=$6`,
    [newState, overrideId, req.user.id, now, ov.student_id, ov.target_chapter_id]
  );

  await query(
    `INSERT INTO chapter_override_history (override_request_id, student_id, target_chapter_id, action, previous_state, new_state, original_score_exact, actor_id, actor_role, note)
     VALUES ($1,$2,$3,$4,'OVERRIDE_PENDING',$5,$6,$7,$8,$9)`,
    [overrideId, ov.student_id, ov.target_chapter_id, decision.toUpperCase(), newState, ov.original_score_exact, req.user.id, req.user.role, note]
  );

  await createNotification({
    userId: ov.student_id,
    tenantId: ov.tenant_id || 1,
    eventType: "override_decision",
    title: `Faculty Override ${decision.toUpperCase()}`,
    body: `Your chapter unlock request status is now ${newState}. Original score (${Number(ov.original_score_exact).toFixed(2)}%) remains unchanged.`,
    linkPage: "curriculum",
  });
  await logAudit(req, { action: `CHAPTER_OVERRIDE_${decision.toUpperCase()}`, resourceType: "chapter_override", resourceId: String(overrideId), severity: "warning", details: { newState, originalScorePreserved: ov.original_score_exact } });
  res.json({ ok: true, decision, state: newState });
});

export default router;
