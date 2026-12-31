import { Router } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { requireTenantPermissions } from "../../middleware/permission.middleware.js";
import { PERMISSIONS as P } from "../identity/constants/permissions.constants.js";

const router = Router();

router.use(authenticate, requireTenant);

const curriculum = requireTenantPermissions(
  P.CURRICULUM_VIEW
);

const base = `
  FROM academic.syllabus_versions sv
  JOIN academic.class_subjects cs
    ON cs.class_subject_id = sv.class_subject_id
  JOIN academic.classes c
    ON c.class_id = cs.class_id
    AND c.board_version_id = cs.board_version_id
  JOIN academic.subjects s
    ON s.subject_id = cs.subject_id
    AND s.board_version_id = cs.board_version_id
  JOIN academic.board_versions bv
    ON bv.board_version_id = cs.board_version_id
  JOIN academic.boards b
    ON b.board_id = bv.board_id
`;

const published = `
  sv.status = 'PUBLISHED'
  AND cs.status = 'ACTIVE'
  AND c.status = 'ACTIVE'
  AND s.status = 'ACTIVE'
  AND bv.status = 'PUBLISHED'
  AND b.status = 'ACTIVE'
`;

const units = `
  JOIN academic.units u
    ON u.syllabus_version_id = sv.syllabus_version_id
`;

const chapters = `
  JOIN academic.chapters ch
    ON ch.unit_id = u.unit_id
    AND ch.syllabus_version_id = sv.syllabus_version_id
`;

const topics = `
  JOIN academic.topics t
    ON t.chapter_id = ch.chapter_id
`;

const unitPublished = `
  ${published} AND u.status = 'PUBLISHED'
`;

const chapterPublished = `
  ${unitPublished} AND ch.status = 'PUBLISHED'
`;

const topicPublished = `
  ${chapterPublished} AND t.status = 'PUBLISHED'
`;

const queries = {
  streams: `
    SELECT st.stream_id, st.class_id,
           st.stream_code, st.stream_name
    FROM academic.streams st
    JOIN academic.classes c ON c.class_id = st.class_id
    JOIN academic.board_versions bv
      ON bv.board_version_id = c.board_version_id
    JOIN academic.boards b ON b.board_id = bv.board_id
    WHERE st.status = 'ACTIVE'
      AND c.status = 'ACTIVE'
      AND bv.status = 'PUBLISHED'
      AND b.status = 'ACTIVE'
      AND ($1::uuid IS NULL OR st.class_id = $1)
    ORDER BY st.stream_name, st.stream_id
  `,

  syllabuses: `
    SELECT sv.syllabus_version_id,
           sv.class_subject_id,
           sv.syllabus_title,
           sv.version_number,
           sv.language_code
    ${base}
    WHERE ${published}
      AND ($1::uuid IS NULL OR sv.class_subject_id = $1)
    ORDER BY sv.syllabus_title, sv.syllabus_version_id
  `,

  units: `
    SELECT u.unit_id, u.syllabus_version_id,
           u.unit_number, u.unit_title
    ${base} ${units}
    WHERE ${unitPublished}
      AND ($1::uuid IS NULL OR u.syllabus_version_id = $1)
    ORDER BY u.unit_number, u.unit_id
  `,

  chapters: `
    SELECT ch.chapter_id, ch.unit_id,
           ch.chapter_number, ch.chapter_title,
           ch.is_assessment_required
    ${base} ${units} ${chapters}
    WHERE ${chapterPublished}
      AND ($1::uuid IS NULL OR ch.unit_id = $1)
    ORDER BY ch.chapter_number, ch.chapter_id
  `,

  topics: `
    SELECT t.topic_id, t.chapter_id,
           t.topic_number, t.topic_title
    ${base} ${units} ${chapters} ${topics}
    WHERE ${topicPublished}
      AND ($1::uuid IS NULL OR t.chapter_id = $1)
    ORDER BY t.topic_number, t.topic_id
  `,

  outcomes: `
    SELECT o.learning_outcome_id, o.topic_id,
           o.outcome_code, o.outcome_description,
           o.cognitive_level
    ${base} ${units} ${chapters} ${topics}
    JOIN academic.learning_outcomes o
      ON o.topic_id = t.topic_id
    WHERE ${topicPublished}
      AND o.status = 'ACTIVE'
      AND ($1::uuid IS NULL OR o.topic_id = $1)
    ORDER BY o.display_order, o.learning_outcome_id
  `,

  lessons: `
    SELECT l.lesson_id, l.topic_id,
           l.lesson_number, l.lesson_title,
           l.lesson_type, l.estimated_duration_minutes
    ${base} ${units} ${chapters} ${topics}
    JOIN learning.lessons l
      ON l.topic_id = t.topic_id
    WHERE ${topicPublished}
      AND l.status = 'PUBLISHED'
      AND ($1::uuid IS NULL OR l.topic_id = $1)
    ORDER BY l.lesson_number, l.lesson_id
  `
};

const filterSchema = z.object({
  parentId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0)
}).strict();

for (const [name, sql] of Object.entries(queries)) {

  const guards = name === "lessons"
    ? [
        curriculum,
        requireTenantPermissions(P.CONTENT_VIEW)
      ]
    : [curriculum];

  router.get(`/${name}`, ...guards, async (req, res) => {

    const filter = filterSchema.parse(req.query);

    const result = await pool.query(
      sql + " LIMIT $2 OFFSET $3",
      [
        filter.parentId ?? null,
        filter.limit,
        filter.offset
      ]
    );

    res.json({
      success: true,
      count: result.rowCount,
      limit: filter.limit,
      offset: filter.offset,
      data: result.rows
    });

  });
}

export default router;
