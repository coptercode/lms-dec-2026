import { Router } from "express";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { requireRoles } from "../../middleware/role.middleware.js";
import { requireTenantPermissions } from "../../middleware/permission.middleware.js";
import { PERMISSIONS as P } from "../identity/constants/permissions.constants.js";

const router = Router();

router.use(authenticate, requireTenant, requireRoles("STUDENT"));

const owner = `
FROM school.student_enrolments e
JOIN school.schools sc ON sc.school_id = e.school_id
JOIN academic.sections sec
ON sec.section_id = e.section_id
AND sec.school_id = e.school_id
AND sec.academic_year_id = e.academic_year_id
AND sec.campus_id IS NOT DISTINCT FROM e.campus_id
`;

const filter = `
e.student_id = $1
AND sc.tenant_id = $2
AND e.status = 'ACTIVE'
AND sc.status = 'ACTIVE'
AND sec.status = 'ACTIVE'
`;

const curriculum = `
JOIN academic.classes c ON c.class_id = sec.class_id
JOIN academic.class_subjects cs
ON cs.class_id = c.class_id
AND cs.board_version_id = c.board_version_id
JOIN academic.subjects s
ON s.subject_id = cs.subject_id
AND s.board_version_id = cs.board_version_id
JOIN academic.board_versions bv
ON bv.board_version_id = c.board_version_id
JOIN academic.boards b ON b.board_id = bv.board_id
JOIN academic.syllabus_versions sv
ON sv.class_subject_id = cs.class_subject_id
JOIN academic.units u
ON u.syllabus_version_id = sv.syllabus_version_id
JOIN academic.chapters ch
ON ch.unit_id = u.unit_id
AND ch.syllabus_version_id = sv.syllabus_version_id
`;

const eligible = `
c.status = 'ACTIVE'
AND cs.status = 'ACTIVE'
AND s.status = 'ACTIVE'
AND bv.status = 'PUBLISHED'
AND b.status = 'ACTIVE'
AND sv.status = 'PUBLISHED'
AND u.status = 'PUBLISHED'
AND ch.status = 'PUBLISHED'
AND (
sec.stream_id IS NULL
OR EXISTS (
SELECT 1 FROM academic.stream_subjects ss
WHERE ss.stream_id = sec.stream_id
AND ss.class_id = sec.class_id
AND ss.class_subject_id = cs.class_subject_id
))
`;

const routes = [
{
path: "/available",
permission: P.ASSESSMENT_VIEW,
sql: `
SELECT DISTINCT e.enrolment_id,
a.assessment_id, a.assessment_title,
a.assessment_type, a.chapter_id,
a.total_marks, a.duration_minutes,
a.max_attempts, a.is_progression_assessment
${owner}
${curriculum}
JOIN assessment.assessments a
ON a.chapter_id = ch.chapter_id
AND a.syllabus_version_id = sv.syllabus_version_id
JOIN progression.student_chapter_access ca
ON ca.enrolment_id = e.enrolment_id
AND ca.chapter_id = ch.chapter_id
WHERE ${filter}
AND ${eligible}
AND ca.access_status = 'UNLOCKED'
AND a.status = 'PUBLISHED'
AND (a.school_id IS NULL OR a.school_id = e.school_id)
AND (a.available_from IS NULL OR a.available_from <= CURRENT_TIMESTAMP)
AND (a.available_until IS NULL OR a.available_until > CURRENT_TIMESTAMP)
ORDER BY a.assessment_title, a.assessment_id
LIMIT 200
`
},
{
path: "/attempts",
permission: P.ASSESSMENT_VIEW,
sql: `
SELECT aa.attempt_id, aa.assessment_id,
aa.enrolment_id, aa.attempt_number,
aa.attempt_status, aa.started_at,
aa.submitted_at, aa.expires_at
${owner}
JOIN assessment.assessment_attempts aa
ON aa.enrolment_id = e.enrolment_id
WHERE ${filter}
ORDER BY aa.started_at DESC, aa.attempt_id
LIMIT 200
`
},
{
path: "/results",
permission: P.RESULT_VIEW,
sql: `
SELECT ar.result_id, ar.attempt_id,
ar.total_marks, ar.obtained_marks,
ar.percentage, ar.result_status, ar.feedback,
(ar.obtained_marks * 100 > ar.total_marks * 70)
AS exceeds_70_percent
${owner}
JOIN assessment.assessment_attempts aa
ON aa.enrolment_id = e.enrolment_id
JOIN assessment.assessment_results ar
ON ar.attempt_id = aa.attempt_id
WHERE ${filter}
AND ar.result_status = 'PUBLISHED'
ORDER BY ar.published_at DESC, ar.result_id
LIMIT 200
`
},
{
path: "/chapter-access",
permission: P.PROGRESSION_VIEW,
sql: `
SELECT DISTINCT e.enrolment_id,
ch.chapter_id, ch.chapter_title,
ch.chapter_number,
COALESCE(ca.access_status, 'LOCKED') AS access_status,
ca.unlock_method, ca.unlocked_at
${owner}
${curriculum}
LEFT JOIN progression.student_chapter_access ca
ON ca.enrolment_id = e.enrolment_id
AND ca.chapter_id = ch.chapter_id
WHERE ${filter}
AND ${eligible}
ORDER BY ch.chapter_number, ch.chapter_id
LIMIT 200
`
},
{
path: "/revision",
permission: P.PROGRESSION_VIEW,
sql: `
SELECT rh.enrolment_id, rh.topic_id,
t.topic_title, rh.revision_type,
rh.revision_reason, rh.revision_status,
rh.recommended_at
${owner}
JOIN learning.revision_history rh
ON rh.enrolment_id = e.enrolment_id
JOIN academic.topics t ON t.topic_id = rh.topic_id
WHERE ${filter}
AND rh.revision_status IN ('PENDING','IN_PROGRESS')
ORDER BY rh.recommended_at DESC, rh.topic_id
LIMIT 200
`
}
];

for (const route of routes) {
router.get(
route.path,
requireTenantPermissions(route.permission),
async (req, res) => {
const result = await pool.query(route.sql, [
req.auth!.userId,
req.auth!.tenantId
]);

res.json({
success: true,
count: result.rowCount,
data: result.rows
});
});
}


router.post(
  "/:id/start",
  requireTenantPermissions(P.ASSESSMENT_ATTEMPT),
  async (req, res, next) => {

    const assessmentId = req.params.id;

    if (
      typeof assessmentId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assessmentId)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid assessment ID"
      });
      return;
    }

    const client = await pool.connect();

    try {

      await client.query("BEGIN");

      const available = await client.query(`
        SELECT DISTINCT
          e.enrolment_id,
          a.assessment_id,
          a.duration_minutes,
          a.max_attempts
        ${owner}
        ${curriculum}
        JOIN assessment.assessments a
          ON a.chapter_id = ch.chapter_id
          AND a.syllabus_version_id = sv.syllabus_version_id
        JOIN progression.student_chapter_access ca
          ON ca.enrolment_id = e.enrolment_id
          AND ca.chapter_id = ch.chapter_id
        WHERE ${filter}
          AND ${eligible}
          AND ca.access_status = 'UNLOCKED'
          AND a.status = 'PUBLISHED'
          AND a.assessment_id = $3
          AND (
            a.school_id IS NULL
            OR a.school_id = e.school_id
          )
          AND (
            a.available_from IS NULL
            OR a.available_from <= CURRENT_TIMESTAMP
          )
          AND (
            a.available_until IS NULL
            OR a.available_until > CURRENT_TIMESTAMP
          )
      `, [
        req.auth!.userId,
        req.auth!.tenantId,
        assessmentId
      ]);

      if (!available.rowCount) {

        await client.query("ROLLBACK");

        res.status(404).json({
          success: false,
          message: "Assessment unavailable or access denied"
        });

        return;
      }

      if (available.rows.length !== 1) {

        await client.query("ROLLBACK");

        res.status(409).json({
          success: false,
          message: "Multiple eligible enrolments found"
        });

        return;
      }

      const assessment = available.rows[0];

      await client.query(`
        SELECT pg_advisory_xact_lock(
          hashtextextended(
            $1::text || ':' || $2::text,
            0
          )
        )
      `, [
        assessmentId,
        assessment.enrolment_id
      ]);

      const active = await client.query(`
        SELECT
          attempt_id,
          assessment_id,
          attempt_number,
          attempt_status,
          started_at,
          expires_at
        FROM assessment.assessment_attempts
        WHERE assessment_id = $1
          AND enrolment_id = $2
          AND attempt_status = 'IN_PROGRESS'
        ORDER BY started_at DESC
        LIMIT 1
      `, [
        assessmentId,
        assessment.enrolment_id
      ]);

      if (active.rowCount) {

        const attempt = active.rows[0];

        if (
          attempt.expires_at &&
          new Date(attempt.expires_at).getTime() <= Date.now()
        ) {

          await client.query("ROLLBACK");

          res.status(409).json({
            success: false,
            message: "Previous attempt expired and requires finalization"
          });

          return;
        }

        await client.query("COMMIT");

        res.json({
          success: true,
          message: "Existing attempt resumed",
          data: attempt
        });

        return;
      }

      const history = await client.query(`
        SELECT
          COUNT(*)::int AS total_attempts,
          COALESCE(MAX(attempt_number), 0)::int
            AS last_attempt_number
        FROM assessment.assessment_attempts
        WHERE assessment_id = $1
          AND enrolment_id = $2
      `, [
        assessmentId,
        assessment.enrolment_id
      ]);

      const previous = history.rows[0];

      if (
        assessment.max_attempts !== null &&
        previous.total_attempts >= assessment.max_attempts
      ) {

        await client.query("ROLLBACK");

        res.status(409).json({
          success: false,
          message: "Maximum assessment attempts reached"
        });

        return;
      }

      const result = await client.query(`
        INSERT INTO assessment.assessment_attempts (
          assessment_id,
          enrolment_id,
          attempt_number,
          started_at,
          expires_at,
          attempt_status
        )
        SELECT
          a.assessment_id,
          $2::uuid,
          $3::integer,
          CURRENT_TIMESTAMP,
          LEAST(
            CURRENT_TIMESTAMP +
              make_interval(mins => a.duration_minutes),
            a.available_until
          ),
          'IN_PROGRESS'
        FROM assessment.assessments a
        WHERE a.assessment_id = $1
          AND a.status = 'PUBLISHED'
          AND (
            a.available_from IS NULL
            OR a.available_from <= CURRENT_TIMESTAMP
          )
          AND (
            a.available_until IS NULL
            OR a.available_until > CURRENT_TIMESTAMP
          )
        RETURNING
          attempt_id,
          assessment_id,
          enrolment_id,
          attempt_number,
          attempt_status,
          started_at,
          expires_at
      `, [
        assessmentId,
        assessment.enrolment_id,
        previous.last_attempt_number + 1
      ]);

      if (!result.rowCount) {

        await client.query("ROLLBACK");

        res.status(409).json({
          success: false,
          message: "Assessment is no longer available"
        });

        return;
      }

      await client.query("COMMIT");

      res.status(201).json({
        success: true,
        message: "Assessment started successfully",
        data: result.rows[0]
      });

    } catch (error) {

      await client.query("ROLLBACK");
      next(error);

    } finally {

      client.release();

    }
  }
);

export default router;

