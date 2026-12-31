import { Router } from "express";
import { z } from "zod";
import type { PoolClient } from "pg";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { requireRoles } from "../../middleware/role.middleware.js";
import { requireTenantPermissions } from "../../middleware/permission.middleware.js";
import { PERMISSIONS as P } from "../identity/constants/permissions.constants.js";

const router = Router();

router.use(
  authenticate,
  requireTenant,
  requireRoles("STUDENT"),
  requireTenantPermissions(P.ASSESSMENT_ATTEMPT)
);

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

const uuid = z.string().uuid();

const startSchema = z.object({
  enrolmentId: uuid,
  assessmentId: uuid
}).strict();

const answerSchema = z.object({
  assessmentQuestionId: uuid,
  answerText: z.string().trim().min(1).max(20000).optional(),
  optionIds: z.array(uuid).min(1).max(100).optional()
}).strict().refine(
  v => Boolean(v.answerText) !== Boolean(v.optionIds),
  "Provide either answerText or optionIds"
);

class AttemptError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

router.use((_req, _res, next) => next());

async function transaction<T>(
  work: (client: PoolClient) => Promise<T>
): Promise<T> {

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await work(client);

    await client.query("COMMIT");

    return result;

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;

  } finally {
    client.release();
  }
}

const eligibility = `
FROM school.student_enrolments e

JOIN school.schools sc
  ON sc.school_id = e.school_id

JOIN assessment.assessments a
  ON assessment.can_student_access_assessment(
      e.student_id,
      sc.tenant_id,
      e.enrolment_id,
      a.assessment_id
  )
`;

const accessFilter = `
e.student_id = $1
AND sc.tenant_id = $2
AND e.status = 'ACTIVE'
AND sc.status = 'ACTIVE'
AND a.status = 'PUBLISHED'
AND (
    a.available_from IS NULL
    OR a.available_from <= CURRENT_TIMESTAMP
)
AND (
    a.available_until IS NULL
    OR a.available_until > CURRENT_TIMESTAMP
)
`;

const questionJoin = `
FROM assessment.assessment_questions aq
JOIN assessment.questions q
  ON q.question_id = aq.question_id
  AND q.syllabus_version_id = aq.syllabus_version_id
JOIN assessment.question_types qt
  ON qt.question_type_id = q.question_type_id
JOIN assessment.question_banks qb
  ON qb.question_bank_id = q.question_bank_id
  AND qb.syllabus_version_id = q.syllabus_version_id
JOIN assessment.assessments a
  ON a.assessment_id = aq.assessment_id
  AND a.syllabus_version_id = aq.syllabus_version_id
`;

const questionFilter = `
aq.assessment_id = $1
AND assessment.question_matches_scope(
    a.assessment_id,
    q.question_id
)
AND q.status = 'APPROVED'
AND qt.status = 'ACTIVE'
AND qb.status = 'ACTIVE'
AND (
  qb.tenant_id = $2
  OR (qb.tenant_id IS NULL AND qb.visibility = 'GLOBAL')
)
`;

async function getQuestions(
  client: PoolClient,
  assessmentId: string,
  tenantId: string
) {

  const result = await client.query(`
    SELECT
      aq.assessment_question_id,
      aq.question_order,
      aq.marks,
      aq.is_mandatory,
      q.question_text,
      qt.type_code,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'optionId', qo.option_id,
            'label', qo.option_label,
            'text', qo.option_text
          ) ORDER BY qo.display_order
        )
        FROM assessment.question_options qo
        WHERE qo.question_id = q.question_id
      ), '[]'::jsonb) AS options
    ${questionJoin}
    WHERE ${questionFilter}
    ORDER BY aq.question_order
  `, [assessmentId, tenantId]);

  const total = await client.query(`
    SELECT COUNT(*)::int AS count
    FROM assessment.assessment_questions
    WHERE assessment_id = $1
  `, [assessmentId]);

  if (
    !result.rowCount ||
    result.rowCount !== total.rows[0].count
  ) {
    throw new AttemptError(
      409,
      "Assessment question configuration incomplete"
    );
  }

  return result.rows;
}

async function getActiveAttempt(
  client: PoolClient,
  attemptId: string,
  userId: string,
  tenantId: string
) {

  const result = await client.query(`
    SELECT aa.attempt_id,
           aa.assessment_id,
           aa.enrolment_id,
           aa.attempt_status,
           aa.expires_at
    ${eligibility}
    JOIN assessment.assessment_attempts aa
      ON aa.assessment_id = a.assessment_id
      AND aa.enrolment_id = e.enrolment_id
    WHERE ${accessFilter}
      AND aa.attempt_id = $3
      AND aa.attempt_status = 'IN_PROGRESS'
      AND (
        aa.expires_at IS NULL
        OR aa.expires_at > CURRENT_TIMESTAMP
      )
    FOR UPDATE OF aa
  `, [userId, tenantId, attemptId]);

  if (!result.rowCount) {
    throw new AttemptError(
      404,
      "Active attempt unavailable"
    );
  }

  return result.rows[0];
}

// START ASSESSMENT

router.post("/start", async (req, res) => {

  const input = startSchema.parse(req.body);

  const data = await transaction(async client => {

    await client.query(`
      SELECT pg_advisory_xact_lock(
        hashtextextended($1::text, 0)
      )
    `, [
      input.enrolmentId + ":" + input.assessmentId
    ]);

    const access = await client.query(`
      SELECT a.assessment_id,
             a.duration_minutes,
             a.max_attempts,
             a.available_until
      ${eligibility}
      WHERE ${accessFilter}
        AND e.enrolment_id = $3
        AND a.assessment_id = $4
    `, [
      req.auth!.userId,
      req.auth!.tenantId,
      input.enrolmentId,
      input.assessmentId
    ]);

    if (!access.rowCount) {
      throw new AttemptError(
        404,
        "Assessment unavailable or access denied"
      );
    }

    const assessment = access.rows[0];

    const questions = await getQuestions(
      client,
      input.assessmentId,
      req.auth!.tenantId!
    );

    const existing = await client.query(`
      SELECT attempt_id,
             attempt_number,
             expires_at
      FROM assessment.assessment_attempts
      WHERE assessment_id = $1
        AND enrolment_id = $2
        AND attempt_status = 'IN_PROGRESS'
        AND (
          expires_at IS NULL
          OR expires_at > CURRENT_TIMESTAMP
        )
      ORDER BY attempt_number DESC
      LIMIT 1
    `, [
      input.assessmentId,
      input.enrolmentId
    ]);

    if (existing.rowCount) {
      return {
        ...existing.rows[0],
        questions
      };
    }

    const previous = await client.query(`
      SELECT COUNT(*)::int AS count,
             COALESCE(MAX(attempt_number),0)::int AS last_number
      FROM assessment.assessment_attempts
      WHERE assessment_id = $1
        AND enrolment_id = $2
    `, [
      input.assessmentId,
      input.enrolmentId
    ]);

    const history = previous.rows[0];

    if (
      assessment.max_attempts !== null &&
      history.count >= assessment.max_attempts
    ) {
      throw new AttemptError(
        409,
        "Maximum attempts reached"
      );
    }

    const inserted = await client.query(`
      INSERT INTO assessment.assessment_attempts (
        assessment_id,
        enrolment_id,
        attempt_number,
        expires_at,
        attempt_status
      )
      VALUES (
        $1,
        $2,
        $3,
        LEAST(
          CURRENT_TIMESTAMP + ($4::int * INTERVAL '1 minute'),
          $5::timestamptz
        ),
        'IN_PROGRESS'
      )
      RETURNING attempt_id,
                attempt_number,
                started_at,
                expires_at,
                attempt_status
    `, [
      input.assessmentId,
      input.enrolmentId,
      history.last_number + 1,
      assessment.duration_minutes,
      assessment.available_until
    ]);

    return {
      ...inserted.rows[0],
      questions
    };
  });

  res.json({ success: true, data });
});

// LOAD QUESTIONS

router.get("/:attemptId/questions", async (req, res) => {

  const attemptId = uuid.parse(req.params.attemptId);

  const data = await transaction(async client => {

    const attempt = await getActiveAttempt(
      client,
      attemptId,
      req.auth!.userId,
      req.auth!.tenantId!
    );

    return getQuestions(
      client,
      attempt.assessment_id,
      req.auth!.tenantId!
    );
  });

  res.json({ success: true, data });
});

// SAVE ANSWER

router.post("/:attemptId/answer", async (req, res) => {

  const attemptId = uuid.parse(req.params.attemptId);
  const input = answerSchema.parse(req.body);

  const data = await transaction(async client => {

    const attempt = await getActiveAttempt(
      client,
      attemptId,
      req.auth!.userId,
      req.auth!.tenantId!
    );

    const question = await client.query(`
      SELECT q.question_id
      ${questionJoin}
      WHERE ${questionFilter}
        AND aq.assessment_question_id = $3
    `, [
      attempt.assessment_id,
      req.auth!.tenantId,
      input.assessmentQuestionId
    ]);

    if (!question.rowCount) {
      throw new AttemptError(404, "Question unavailable");
    }

    if (input.optionIds) {

      const unique = [...new Set(input.optionIds)];

      if (unique.length !== input.optionIds.length) {
        throw new AttemptError(400, "Duplicate options");
      }

      const options = await client.query(`
        SELECT option_id
        FROM assessment.question_options
        WHERE question_id = $1
          AND option_id = ANY($2::uuid[])
      `, [
        question.rows[0].question_id,
        unique
      ]);

      if (options.rowCount !== unique.length) {
        throw new AttemptError(400, "Invalid answer options");
      }
    }

    const answerData = input.optionIds
      ? JSON.stringify({ optionIds: input.optionIds })
      : null;

    const updated = await client.query(`
      UPDATE assessment.student_answers
      SET answer_data = $3::jsonb,
          answer_text = $4,
          answer_status = 'ANSWERED',
          answered_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE attempt_id = $1
        AND assessment_question_id = $2
      RETURNING student_answer_id
    `, [
      attemptId,
      input.assessmentQuestionId,
      answerData,
      input.answerText ?? null
    ]);

    if (updated.rowCount) {
      return updated.rows[0];
    }

    const inserted = await client.query(`
      INSERT INTO assessment.student_answers (
        assessment_id,
        attempt_id,
        assessment_question_id,
        answer_data,
        answer_text,
        answer_status,
        answered_at
      )
      VALUES (
        $1, $2, $3, $4::jsonb, $5,
        'ANSWERED',
        CURRENT_TIMESTAMP
      )
      RETURNING student_answer_id
    `, [
      attempt.assessment_id,
      attemptId,
      input.assessmentQuestionId,
      answerData,
      input.answerText ?? null
    ]);

    return inserted.rows[0];
  });

  res.json({
    success: true,
    message: "Answer saved",
    data
  });
});

// SUBMIT ASSESSMENT

router.post("/:attemptId/submit", async (req, res) => {

  const attemptId = uuid.parse(req.params.attemptId);

  z.object({}).strict().parse(req.body ?? {});

  const data = await transaction(async client => {

    await getActiveAttempt(
      client,
      attemptId,
      req.auth!.userId,
      req.auth!.tenantId!
    );

    const result = await client.query(`
      UPDATE assessment.assessment_attempts
      SET attempt_status = 'SUBMITTED',
          submitted_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE attempt_id = $1
        AND attempt_status = 'IN_PROGRESS'
      RETURNING attempt_id,
                attempt_status,
                submitted_at
    `, [attemptId]);

    if (!result.rowCount) {
      throw new AttemptError(409, "Attempt already closed");
    }

    return result.rows[0];
  });

  const evaluationResult = await pool.query(
    `SELECT assessment.evaluate_submitted_attempt(
       $1::uuid,
       $2::uuid,
       $3::uuid
     ) AS evaluation`,
    [
      attemptId,
      req.auth!.userId,
      req.auth!.tenantId
    ]
  );

  const evaluation =
    evaluationResult.rows[0].evaluation;

  res.json({
    success: true,
    message: "Assessment submitted",
    data: {
      ...data,
      evaluation
    }
  });
});

router.use((
  error: unknown,
  _req: import("express").Request,
  res: import("express").Response,
  next: import("express").NextFunction
) => {

  if (error instanceof AttemptError) {
    res.status(error.status).json({
      success: false,
      message: error.message
    });
    return;
  }

  next(error);
});


// RETRY PENDING EVALUATION

router.post("/:attemptId/evaluate", async (req, res) => {

  const attemptId = uuid.parse(req.params.attemptId);

  z.object({}).strict().parse(req.body ?? {});

  const result = await pool.query(
    `SELECT assessment.evaluate_submitted_attempt(
       $1::uuid,
       $2::uuid,
       $3::uuid
     ) AS evaluation`,
    [
      attemptId,
      req.auth!.userId,
      req.auth!.tenantId
    ]
  );

  const evaluation = result.rows[0].evaluation;

  if (evaluation.status === "NOT_FOUND") {
    res.status(404).json({
      success: false,
      message: "Attempt unavailable"
    });
    return;
  }

  if (evaluation.status === "NOT_READY") {
    res.status(409).json({
      success: false,
      message: "Attempt is not ready for automatic evaluation"
    });
    return;
  }

  res.json({
    success: true,
    data: evaluation
  });

});

export default router;



