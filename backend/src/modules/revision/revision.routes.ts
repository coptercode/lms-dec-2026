import { Router } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { requireRoles } from "../../middleware/role.middleware.js";
import { requireTenantPermissions } from "../../middleware/permission.middleware.js";

const router = Router();

router.use(
    authenticate,
    requireTenant,
    requireRoles("STUDENT")
);

router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
});

const eligible = `
    SELECT *
    FROM learning.student_revision_topics($1,$2)
`;

const questions = `
    SELECT DISTINCT
        q.previous_question_id,
        p.paper_id,
        p.examination_year,
        p.paper_title,
        q.question_text,
        q.normalized_question_text,
        q.question_hash,
        q.marks,
        p.class_subject_id,
        p.language_code
    FROM assessment.previous_year_questions q
    JOIN assessment.previous_year_papers p
      ON p.paper_id = q.paper_id
    JOIN assessment.previous_year_question_mappings m
      ON m.previous_question_id = q.previous_question_id
    JOIN eligible e
      ON e.class_subject_id = p.class_subject_id
     AND e.syllabus_version_id = m.syllabus_version_id
     AND e.topic_id = m.topic_id
     AND (p.school_id IS NULL OR p.school_id = e.school_id)
    WHERE p.tenant_id = $2
      AND p.processing_status = 'APPROVED'
      AND q.review_status = 'APPROVED'
      AND m.mapping_status = 'VERIFIED'
`;

router.get(
    "/summaries",
    requireTenantPermissions("CONTENT_VIEW"),
    async (req, res) => {

        const result = await pool.query(`
            WITH eligible AS (${eligible})
            SELECT DISTINCT
                e.enrolment_id,
                s.summary_id,
                s.summary_version_id,
                s.summary_title,
                s.summary_scope,
                s.language_code,
                s.summary_text,
                s.estimated_reading_seconds
            FROM learning.v_published_revision_summaries s
            JOIN eligible e
              ON e.syllabus_version_id = s.syllabus_version_id
             AND e.topic_id = s.topic_id
            WHERE (s.tenant_id IS NULL OR s.tenant_id = $2)
              AND s.summary_scope = 'TOPIC'
              AND (
                  NOT s.requires_learning_completion
                  OR e.topic_completed
              )
            ORDER BY s.summary_title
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
    "/unit-summaries",
    requireTenantPermissions("CONTENT_VIEW"),
    async (req, res) => {

        const result = await pool.query(`
            WITH eligible AS (${eligible})
            SELECT DISTINCT
                e.enrolment_id,
                s.summary_id,
                s.summary_version_id,
                s.summary_title,
                s.language_code,
                s.summary_text
            FROM learning.v_published_revision_summaries s
            JOIN eligible e
              ON e.unit_id = s.unit_id
             AND e.syllabus_version_id = s.syllabus_version_id
            WHERE s.summary_scope = 'UNIT'
              AND (s.tenant_id IS NULL OR s.tenant_id = $2)
              AND NOT EXISTS (
                  SELECT 1
                  FROM academic.topics t
                  JOIN academic.chapters ch
                    ON ch.chapter_id = t.chapter_id
                  WHERE ch.unit_id = s.unit_id
                    AND ch.status = 'PUBLISHED'
                    AND t.status = 'PUBLISHED'
                    AND NOT EXISTS (
                        SELECT 1
                        FROM eligible x
                        WHERE x.enrolment_id = e.enrolment_id
                          AND x.topic_id = t.topic_id
                          AND (
                              NOT s.requires_learning_completion
                              OR x.topic_completed
                          )
                    )
              )
            ORDER BY s.summary_title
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
    "/recommended",
    requireTenantPermissions("PROGRESSION_VIEW"),
    async (req, res) => {

        const result = await pool.query(`
            WITH eligible AS (${eligible})
            SELECT DISTINCT
                r.revision_id,
                r.enrolment_id,
                r.topic_id,
                r.revision_type,
                r.revision_reason,
                r.revision_status,
                r.recommended_at
            FROM learning.revision_history r
            JOIN eligible e
              ON e.enrolment_id = r.enrolment_id
             AND e.topic_id = r.topic_id
            WHERE r.revision_status IN (
                'PENDING','IN_PROGRESS'
            )
            ORDER BY r.recommended_at DESC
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
    "/previous-year/questions",
    requireTenantPermissions("ASSESSMENT_VIEW"),
    async (req, res) => {

        const query = z.object({
            classSubjectId: z.string().uuid().optional(),
            year: z.coerce.number().int().min(1900).max(2100).optional(),
            limit: z.coerce.number().int().min(1).max(100).default(50)
        }).strict().parse(req.query);

        const result = await pool.query(`
            WITH eligible AS (${eligible}),
            available AS (${questions})
            SELECT
                previous_question_id,
                paper_id,
                examination_year,
                paper_title,
                question_text,
                marks,
                class_subject_id,
                language_code
            FROM available
            WHERE ($3::uuid IS NULL OR class_subject_id = $3)
              AND ($4::integer IS NULL OR examination_year = $4)
            ORDER BY examination_year DESC, previous_question_id
            LIMIT $5
        `, [
            req.auth!.userId,
            req.auth!.tenantId,
            query.classSubjectId ?? null,
            query.year ?? null,
            query.limit
        ]);

        res.json({
            success: true,
            count: result.rowCount,
            data: result.rows
        });
    }
);

router.get(
    "/previous-year/repeated",
    requireTenantPermissions("ASSESSMENT_VIEW"),
    async (req, res) => {

        const result = await pool.query(`
            WITH eligible AS (${eligible}),
            available AS (${questions})
            SELECT
                class_subject_id,
                language_code,
                MIN(question_text) AS question,
                COUNT(*)::integer AS total_occurrences,
                COUNT(DISTINCT paper_id)::integer AS paper_count,
                COUNT(DISTINCT examination_year)::integer AS year_count,
                ARRAY_AGG(
                    DISTINCT examination_year
                    ORDER BY examination_year
                ) AS appearance_years,
                ROUND(AVG(marks),2) AS average_marks,
                CASE
                    WHEN COUNT(DISTINCT examination_year) >= 4
                        THEN 'HIGH'
                    WHEN COUNT(DISTINCT examination_year) >= 2
                        THEN 'MEDIUM'
                    ELSE 'LOW'
                END AS revision_priority
            FROM available
            WHERE question_hash IS NOT NULL
              AND normalized_question_text IS NOT NULL
            GROUP BY
                class_subject_id,
                language_code,
                question_hash,
                normalized_question_text
            HAVING COUNT(DISTINCT paper_id) >= 2
            ORDER BY year_count DESC,
                     paper_count DESC,
                     average_marks DESC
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

export default router;
