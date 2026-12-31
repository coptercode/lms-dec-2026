import { Router } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { requireRoles } from "../../middleware/role.middleware.js";

const router = Router();

router.use(
  authenticate,
  requireTenant,
  requireRoles("ACADEMIC_COORDINATOR")
);

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

const overrideSchema = z.object({
  enrolmentId: z.string().uuid(),
  chapterId: z.string().uuid(),
  reason: z.string().trim().min(10).max(2000)
}).strict();

// LIST PENDING ASSESSMENT EVALUATIONS

router.get("/pending-evaluations", async (req, res) => {

  const result = await pool.query(`
    SELECT
      aa.attempt_id,
      aa.assessment_id,
      aa.enrolment_id,
      a.assessment_title,
      a.total_marks,
      aa.attempt_status,
      aa.submitted_at,
      sc.school_id,
      sc.school_name,
      usr.first_name,
      usr.last_name

    FROM assessment.assessment_attempts aa

    JOIN assessment.assessments a
      ON a.assessment_id = aa.assessment_id

    JOIN school.student_enrolments e
      ON e.enrolment_id = aa.enrolment_id

    JOIN school.schools sc
      ON sc.school_id = e.school_id

    JOIN identity.users usr
      ON usr.user_id = e.student_id
      AND usr.tenant_id = sc.tenant_id

    WHERE sc.tenant_id = $2
      AND sc.status = 'ACTIVE'
      AND e.status = 'ACTIVE'
      AND aa.attempt_status = 'UNDER_EVALUATION'
      AND (a.school_id IS NULL OR a.school_id = e.school_id)

      AND EXISTS (
        SELECT 1

        FROM identity.user_roles ur

        JOIN identity.roles r
          ON r.role_id = ur.role_id

        JOIN identity.role_permissions rp
          ON rp.role_id = r.role_id

        JOIN identity.permissions p
          ON p.permission_id = rp.permission_id

        WHERE ur.user_id = $1
          AND r.role_name = 'ACADEMIC_COORDINATOR'
          AND ur.scope_type = 'SCHOOL'
          AND ur.scope_id = sc.school_id
          AND p.permission_code = 'RESULT_VIEW'
      )

    ORDER BY aa.submitted_at ASC, aa.attempt_id
    LIMIT 200

  `, [
    req.auth!.userId,
    req.auth!.tenantId
  ]);

  res.json({
    success: true,
    count: result.rowCount,
    data: result.rows
  });
});

// AUTHORIZED CHAPTER OVERRIDE

router.post("/chapter-override", async (req, res) => {

  const input = overrideSchema.parse(req.body);

  const result = await pool.query(`
    SELECT progression.authorized_chapter_override(
      $1::uuid,
      $2::uuid,
      $3::uuid,
      $4::uuid,
      $5::text
    ) AS outcome
  `, [
    req.auth!.userId,
    req.auth!.tenantId,
    input.enrolmentId,
    input.chapterId,
    input.reason
  ]);

  const outcome = result.rows[0].outcome;

  switch (outcome.status) {

    case "FORBIDDEN":
      res.status(403).json({
        success: false,
        message: "Faculty override permission denied"
      });
      return;

    case "NOT_FOUND":
      res.status(404).json({
        success: false,
        message: "Enrolment or chapter unavailable"
      });
      return;

    case "INVALID_REASON":
      res.status(400).json({
        success: false,
        message: "Valid override reason required"
      });
      return;

    case "OVERRIDE_DISABLED":
      res.status(409).json({
        success: false,
        message: "Override disabled by progression policy"
      });
      return;

    case "ALREADY_UNLOCKED":
      res.status(409).json({
        success: false,
        message: "Chapter already unlocked"
      });
      return;

    case "APPLIED":
      res.json({
        success: true,
        message: "Faculty override applied",
        data: outcome
      });
      return;

    default:
      throw new Error("Unexpected override outcome");
  }
});


// MANUAL EVALUATION VALIDATION

const manualEvaluationSchema = z.object({

  evaluations: z.array(
    z.object({
      assessmentQuestionId: z.string().uuid(),
      marks: z.number().finite().min(0).max(999999),
      penalty: z.number().finite().min(0).max(999999),
      feedback: z.string().max(2000).optional()
    }).strict()
  ).min(1).max(500),

  feedback: z.string().max(5000).optional()

}).strict();


// LOAD ASSESSMENT FOR FACULTY REVIEW

router.get("/evaluations/:attemptId", async (req, res) => {

  const attemptId = z.string().uuid().parse(
    req.params.attemptId
  );

  const result = await pool.query(`
    SELECT assessment.get_manual_review(
      $1::uuid,
      $2::uuid,
      $3::uuid
    ) AS outcome
  `, [
    req.auth!.userId,
    req.auth!.tenantId,
    attemptId
  ]);

  const outcome = result.rows[0].outcome;

  if (outcome.status === "FORBIDDEN") {
    res.status(403).json({
      success: false,
      message: "Evaluation permission denied"
    });
    return;
  }

  res.json({
    success: true,
    data: outcome.questions
  });

});


// PUBLISH MANUAL EVALUATION

router.post("/evaluations/:attemptId/publish", async (req, res) => {

  const attemptId = z.string().uuid().parse(
    req.params.attemptId
  );

  const input = manualEvaluationSchema.parse(req.body);

  try {

    const result = await pool.query(`
      SELECT assessment.publish_manual_result(
        $1::uuid,
        $2::uuid,
        $3::uuid,
        $4::jsonb,
        $5::text
      ) AS outcome
    `, [
      req.auth!.userId,
      req.auth!.tenantId,
      attemptId,
      JSON.stringify(input.evaluations),
      input.feedback ?? null
    ]);

    const outcome = result.rows[0].outcome;

    if (outcome.status === "FORBIDDEN") {

      res.status(403).json({
        success: false,
        message: "Evaluation permission denied"
      });

      return;

    }

    if (outcome.status !== "PUBLISHED") {

      res.status(409).json({
        success: false,
        message: "Assessment cannot be published",
        status: outcome.status
      });

      return;

    }

    res.json({
      success: true,
      message: "Assessment result published",
      data: outcome
    });

  } catch (error) {

    const dbError = error as { code?: string };

    if (dbError.code === "P0001") {

      res.status(409).json({
        success: false,
        message: "Evaluation validation or processing failed"
      });

      return;

    }

    throw error;

  }

});

export default router;

