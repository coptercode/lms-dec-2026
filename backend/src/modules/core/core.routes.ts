import { Router } from "express";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenantPermissions } from "../../middleware/permission.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { PERMISSIONS as P } from "../identity/constants/permissions.constants.js";

const router = Router();

router.use(authenticate, requireTenant);

router.get("/users", requireTenantPermissions(P.USER_VIEW), async (req, res) => {
  const result = await pool.query(`
    SELECT user_id, first_name, last_name, email, account_status
    FROM identity.users
    WHERE tenant_id = $1
    ORDER BY user_id LIMIT 200
  `, [req.auth!.tenantId]);

  res.json({ success: true, data: result.rows });
});

router.get("/schools", requireTenantPermissions(P.SCHOOL_VIEW), async (req, res) => {
  const result = await pool.query(`
    SELECT school_id, school_name, school_code, status
    FROM school.schools
    WHERE tenant_id = $1
    ORDER BY school_id LIMIT 200
  `, [req.auth!.tenantId]);

  res.json({ success: true, data: result.rows });
});

router.get("/campuses", requireTenantPermissions(P.SCHOOL_VIEW), async (req, res) => {
  const result = await pool.query(`
    SELECT c.campus_id, c.school_id, c.campus_name,
           c.campus_code, c.status
    FROM school.campuses c
    JOIN school.schools s ON s.school_id = c.school_id
    WHERE s.tenant_id = $1
    ORDER BY c.campus_id LIMIT 200
  `, [req.auth!.tenantId]);

  res.json({ success: true, data: result.rows });
});

router.get("/boards", requireTenantPermissions(P.CURRICULUM_VIEW), async (_req, res) => {
  const result = await pool.query(`
    SELECT board_id, board_code, board_name
    FROM academic.boards
    WHERE status = 'ACTIVE'
    ORDER BY board_name LIMIT 200
  `);

  res.json({ success: true, data: result.rows });
});

router.get("/classes", requireTenantPermissions(P.CURRICULUM_VIEW), async (_req, res) => {
  const result = await pool.query(`
    SELECT c.class_id, c.class_number, c.class_name,
           b.board_id, b.board_name, v.board_version_id
    FROM academic.classes c
    JOIN academic.board_versions v
      ON v.board_version_id = c.board_version_id
    JOIN academic.boards b
      ON b.board_id = v.board_id
    WHERE c.status = 'ACTIVE'
      AND v.status = 'PUBLISHED'
      AND b.status = 'ACTIVE'
    ORDER BY b.board_name, c.class_number, c.class_id
    LIMIT 200
  `);

  res.json({ success: true, data: result.rows });
});

router.get("/subjects", requireTenantPermissions(P.CURRICULUM_VIEW), async (_req, res) => {
  const result = await pool.query(`
    SELECT cs.class_subject_id, c.class_id,
           s.subject_id, s.subject_name, s.subject_code
    FROM academic.class_subjects cs
    JOIN academic.classes c
      ON c.class_id = cs.class_id
      AND c.board_version_id = cs.board_version_id
    JOIN academic.subjects s
      ON s.subject_id = cs.subject_id
      AND s.board_version_id = cs.board_version_id
    JOIN academic.board_versions v
      ON v.board_version_id = cs.board_version_id
    JOIN academic.boards b
      ON b.board_id = v.board_id
    WHERE cs.status = 'ACTIVE'
      AND c.status = 'ACTIVE'
      AND s.status = 'ACTIVE'
      AND v.status = 'PUBLISHED'
      AND b.status = 'ACTIVE'
    ORDER BY cs.class_subject_id LIMIT 200
  `);

  res.json({ success: true, data: result.rows });
});

export default router;
