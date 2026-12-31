import { Router } from "express";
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
  requireRoles("STUDENT")
);

const enrolmentBase = `
  FROM school.student_enrolments e
  JOIN school.schools sc
    ON sc.school_id = e.school_id
  JOIN academic.sections sec
    ON sec.section_id = e.section_id
    AND sec.school_id = e.school_id
    AND sec.academic_year_id = e.academic_year_id
  JOIN academic.classes c
    ON c.class_id = sec.class_id
`;

const ownerFilter = `
  e.student_id = $1
  AND sc.tenant_id = $2
  AND e.status = 'ACTIVE'
  AND sc.status = 'ACTIVE'
  AND sec.status = 'ACTIVE'
  AND c.status = 'ACTIVE'
`;

const curriculum = `
  JOIN academic.class_subjects cs
    ON cs.class_id = c.class_id
    AND cs.board_version_id = c.board_version_id
  JOIN academic.subjects s
    ON s.subject_id = cs.subject_id
    AND s.board_version_id = cs.board_version_id
  JOIN academic.board_versions bv
    ON bv.board_version_id = c.board_version_id
  JOIN academic.boards b
    ON b.board_id = bv.board_id
  JOIN academic.syllabus_versions sv
    ON sv.class_subject_id = cs.class_subject_id
  JOIN academic.units u
    ON u.syllabus_version_id = sv.syllabus_version_id
  JOIN academic.chapters ch
    ON ch.unit_id = u.unit_id
    AND ch.syllabus_version_id = sv.syllabus_version_id
`;

const publishedFilter = `
  cs.status = 'ACTIVE'
  AND s.status = 'ACTIVE'
  AND b.status = 'ACTIVE'
  AND bv.status = 'PUBLISHED'
  AND sv.status = 'PUBLISHED'
  AND u.status = 'PUBLISHED'
  AND ch.status = 'PUBLISHED'
`;

router.get(
  "/enrolments",
  requireTenantPermissions(P.CURRICULUM_VIEW),
  async (req, res) => {

    const result = await pool.query(`
      SELECT e.enrolment_id,
             e.school_id,
             e.section_id,
             e.academic_year_id,
             sc.school_name,
             c.class_id,
             c.class_name,
             sec.stream_id
      ${enrolmentBase}
      WHERE ${ownerFilter}
      ORDER BY e.enrolment_id
      LIMIT 100
    `, [
      req.auth!.userId,
      req.auth!.tenantId
    ]);

    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows
    });
  }
);

router.get(
  "/progress",
  requireTenantPermissions(P.PROGRESSION_VIEW),
  async (req, res) => {

    const result = await pool.query(`
      SELECT p.enrolment_id,
             p.lesson_id,
             p.completion_percentage,
             p.progress_status,
             p.started_at,
             p.completed_at,
             p.last_accessed_at
      ${enrolmentBase}
      JOIN learning.student_lesson_progress p
        ON p.enrolment_id = e.enrolment_id
      WHERE ${ownerFilter}
      ORDER BY p.last_accessed_at DESC NULLS LAST,
               p.lesson_id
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
  }
);

router.get(
  "/chapters",
  requireTenantPermissions(P.PROGRESSION_VIEW),
  async (req, res) => {

    const result = await pool.query(`
      SELECT e.enrolment_id,
             s.subject_name,
             u.unit_title,
             ch.chapter_id,
             ch.chapter_number,
             ch.chapter_title,
             EXISTS (
               SELECT 1
               FROM progression.student_chapter_access a
               WHERE a.enrolment_id = e.enrolment_id
                 AND a.chapter_id = ch.chapter_id
             ) AS access_record_exists
      ${enrolmentBase}
      ${curriculum}
      WHERE ${ownerFilter}
        AND ${publishedFilter}
      ORDER BY s.subject_name,
               u.unit_number,
               ch.chapter_number,
               ch.chapter_id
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
  }
);

export default router;
