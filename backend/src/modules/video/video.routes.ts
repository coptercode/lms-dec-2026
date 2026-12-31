import { Router } from "express";
import { z } from "zod";
import path from "node:path";
import { realpath, stat } from "node:fs/promises";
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
  requireTenantPermissions(P.CONTENT_VIEW)
);

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

const accessQuery = `
FROM school.student_enrolments e

JOIN school.schools sc
  ON sc.school_id = e.school_id

JOIN academic.sections sec
  ON sec.section_id = e.section_id
  AND sec.school_id = e.school_id
  AND sec.academic_year_id = e.academic_year_id
  AND sec.campus_id IS NOT DISTINCT FROM e.campus_id

JOIN academic.classes c
  ON c.class_id = sec.class_id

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

JOIN progression.student_chapter_access ca
  ON ca.chapter_id = ch.chapter_id
  AND ca.enrolment_id = e.enrolment_id

JOIN academic.topics t
  ON t.chapter_id = ch.chapter_id

JOIN learning.lessons l
  ON l.topic_id = t.topic_id

JOIN learning.lesson_contents lc
  ON lc.lesson_id = l.lesson_id

JOIN learning.content_versions cv
  ON cv.content_id = lc.content_id

JOIN learning.content_assets a
  ON a.asset_id = cv.asset_id

WHERE e.student_id = $1
  AND sc.tenant_id = $2

  AND e.status = 'ACTIVE'
  AND sc.status = 'ACTIVE'
  AND sec.status = 'ACTIVE'
  AND c.status = 'ACTIVE'
  AND cs.status = 'ACTIVE'
  AND s.status = 'ACTIVE'
  AND bv.status = 'PUBLISHED'
  AND b.status = 'ACTIVE'
  AND sv.status = 'PUBLISHED'
  AND u.status = 'PUBLISHED'
  AND ch.status = 'PUBLISHED'
  AND t.status = 'PUBLISHED'
  AND l.status = 'PUBLISHED'
  AND cv.status = 'PUBLISHED'
  AND a.status = 'ACTIVE'

  AND ca.access_status = 'UNLOCKED'

  AND lc.content_type = 'VIDEO'
  AND a.asset_type = 'VIDEO'

  AND (a.tenant_id IS NULL OR a.tenant_id = $2)

  AND (
    sec.stream_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM academic.stream_subjects ss
      WHERE ss.stream_id = sec.stream_id
        AND ss.class_id = sec.class_id
        AND ss.class_subject_id = cs.class_subject_id
    )
  )
`;

router.get("/available", async (req, res) => {

  const result = await pool.query(`
    SELECT DISTINCT
      e.enrolment_id,
      ch.chapter_id,
      ch.chapter_title,
      t.topic_id,
      t.topic_title,
      l.lesson_id,
      l.lesson_title,
      lc.content_id,
      lc.content_title,
      cv.content_version_id
    ${accessQuery}
    ORDER BY lc.content_title, cv.content_version_id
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

router.get("/:versionId/playback", async (req, res) => {

  const versionId = z.string().uuid().parse(req.params.versionId);

  const result = await pool.query(`
    SELECT DISTINCT
      cv.content_version_id,
      a.storage_provider,
      a.storage_path,
      a.mime_type
    ${accessQuery}
    AND cv.content_version_id = $3
    LIMIT 1
  `, [
    req.auth!.userId,
    req.auth!.tenantId,
    versionId
  ]);

  if (!result.rowCount) {
    res.status(404).json({
      success: false,
      message: "Video unavailable or access denied"
    });
    return;
  }

  const asset = result.rows[0];

  if (
    asset.storage_provider !== "LOCAL" ||
    asset.mime_type !== "video/mp4"
  ) {
    res.status(503).json({
      success: false,
      message: "Video storage not configured"
    });
    return;
  }

  let file: string;

  try {
    const root = await realpath(
      path.resolve("private-media/videos")
    );

    if (path.isAbsolute(asset.storage_path)) {
      throw new Error("Invalid storage path");
    }

    file = await realpath(
      path.resolve(root, asset.storage_path)
    );

    const relative = path.relative(root, file);

    if (
      !relative ||
      relative === ".." ||
      relative.startsWith(".." + path.sep) ||
      path.isAbsolute(relative) ||
      path.extname(file).toLowerCase() !== ".mp4"
    ) {
      throw new Error("Invalid media path");
    }

    const info = await stat(file);

    if (!info.isFile()) {
      throw new Error("Invalid media file");
    }

  } catch {
    res.status(404).json({
      success: false,
      message: "Video file unavailable"
    });
    return;
  }

  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("Cache-Control", "private, no-store");

  res.sendFile(file, {
    acceptRanges: true,
    cacheControl: false,
    dotfiles: "deny"
  });
});


const watchProgressSchema = z.object({
  enrolmentId: z.string().uuid(),
  contentVersionId: z.string().uuid(),
  positionSeconds: z.number().int().min(0).max(2147483647),
  event: z.enum([
    "START",
    "HEARTBEAT",
    "SEEK",
    "PAUSE"
  ])
}).strict();

router.post("/watch", async (req, res) => {

  const input = watchProgressSchema.parse(req.body);

  const result = await pool.query(`
    SELECT learning.record_video_and_refresh_progress(
      $1::uuid,
      $2::uuid,
      $3::uuid,
      $4::uuid,
      $5::integer,
      $6::text
    ) AS outcome
  `, [
    req.auth!.userId,
    req.auth!.tenantId,
    input.enrolmentId,
    input.contentVersionId,
    input.positionSeconds,
    input.event
  ]);

  const outcome = result.rows[0].outcome;

  if (outcome.status === "NOT_FOUND") {

    res.status(404).json({
      success: false,
      message: "Video unavailable or access denied"
    });

    return;
  }

  if (outcome.status === "INVALID_INPUT") {

    res.status(400).json({
      success: false,
      message: "Invalid playback position or event"
    });

    return;
  }

  res.json({
    success: true,
    data: outcome
  });

});

export default router;


