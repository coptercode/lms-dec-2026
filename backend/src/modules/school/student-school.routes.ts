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
    requireRoles("STUDENT","PARENT")
);

router.use((_req,res,next) => {
    res.setHeader("Cache-Control","private, no-store");
    next();
});

const eligible = `
    SELECT e.*
    FROM school.student_enrolments e
    JOIN school.schools sc
      ON sc.school_id = e.school_id
    WHERE sc.tenant_id = $2
      AND e.status = 'ACTIVE'
      AND school.can_access_student_enrolment(
          $1,$2,e.enrolment_id
      )
`;

router.get("/children",
    requireRoles("PARENT"),
    async (req,res) => {

        const result = await pool.query(`
            WITH eligible AS (${eligible})
            SELECT
                e.enrolment_id,
                e.student_id,
                u.first_name,
                u.last_name,
                e.school_id,
                e.section_id
            FROM eligible e
            JOIN identity.users u
              ON u.user_id = e.student_id
            ORDER BY u.first_name
            LIMIT 100
        `,[
            req.auth!.userId,
            req.auth!.tenantId
        ]);

        res.json({
            success:true,
            data:result.rows
        });
    }
);

router.get("/assignments", async (req,res) => {

    const result = await pool.query(`
        WITH eligible AS (${eligible})
        SELECT
            e.enrolment_id,
            a.assignment_id,
            a.assignment_title,
            a.instructions,
            a.assignment_type,
            a.total_marks,
            COALESCE(
                ex.extended_due_date,a.due_date
            ) AS due_date,
            a.allow_late_submission,
            s.submission_status,
            s.submitted_at,
            g.obtained_marks,
            g.feedback
        FROM eligible e
        JOIN assignment.assignments a
          ON a.school_id = e.school_id
         AND a.section_id = e.section_id
        JOIN academic.sections sec
          ON sec.section_id = e.section_id
         AND sec.school_id = e.school_id
         AND sec.academic_year_id = e.academic_year_id
        JOIN academic.class_subjects cs
          ON cs.class_subject_id = a.class_subject_id
         AND cs.class_id = sec.class_id
        LEFT JOIN assignment.assignment_extensions ex
          ON ex.assignment_id = a.assignment_id
         AND ex.enrolment_id = e.enrolment_id
        LEFT JOIN assignment.assignment_submissions s
          ON s.assignment_id = a.assignment_id
         AND s.enrolment_id = e.enrolment_id
        LEFT JOIN assignment.assignment_grades g
          ON g.submission_id = s.submission_id
         AND s.submission_status = 'GRADED'
        WHERE a.status = 'PUBLISHED'
          AND sec.status = 'ACTIVE'
          AND cs.status = 'ACTIVE'
          AND (
              a.available_from IS NULL
              OR a.available_from <= CURRENT_TIMESTAMP
          )
          AND (
              sec.stream_id IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM academic.stream_subjects ss
                  WHERE ss.stream_id = sec.stream_id
                    AND ss.class_subject_id = cs.class_subject_id
                    AND ss.status = 'ACTIVE'
              )
          )
          AND (
              a.chapter_id IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM progression.student_chapter_access ca
                  WHERE ca.enrolment_id = e.enrolment_id
                    AND ca.chapter_id = a.chapter_id
                    AND ca.access_status = 'UNLOCKED'
              )
          )
        ORDER BY a.due_date
        LIMIT 200
    `,[
        req.auth!.userId,
        req.auth!.tenantId
    ]);

    res.json({
        success:true,
        count:result.rowCount,
        data:result.rows
    });
});

router.post("/assignments/submit",
    requireRoles("STUDENT"),
    requireTenantPermissions("ASSIGNMENT_SUBMIT"),
    async (req,res) => {

        const body = z.object({
            enrolmentId:z.string().uuid(),
            assignmentId:z.string().uuid(),
            submissionText:z.string().trim().min(1).max(20000)
        }).strict().parse(req.body);

        const result = await pool.query(`
            SELECT assignment.submit_student_assignment(
                $1,$2,$3,$4,$5
            ) AS data
        `,[
            req.auth!.userId,
            req.auth!.tenantId,
            body.enrolmentId,
            body.assignmentId,
            body.submissionText
        ]);

        const data = result.rows[0].data;

        const codes:Record<string,number> = {
            SUBMITTED:201,
            LATE:201,
            FORBIDDEN:403,
            NOT_FOUND:404,
            INVALID_INPUT:400,
            DEADLINE_EXCEEDED:409,
            ALREADY_SUBMITTED:409
        };

        res.status(codes[data.status] ?? 500).json({
            success:["SUBMITTED","LATE"].includes(data.status),
            data
        });
    }
);

router.get("/attendance", async (req,res) => {

    const result = await pool.query(`
        WITH eligible AS (${eligible})
        SELECT
            e.enrolment_id,
            ats.attendance_date,
            ats.session_type,
            ar.attendance_status
        FROM eligible e
        JOIN attendance.attendance_records ar
          ON ar.enrolment_id = e.enrolment_id
        JOIN attendance.attendance_sessions ats
          ON ats.attendance_session_id =
             ar.attendance_session_id
         AND ats.school_id = e.school_id
         AND ats.section_id = e.section_id
        WHERE ats.status = 'FINALIZED'
        ORDER BY ats.attendance_date DESC
        LIMIT 200
    `,[
        req.auth!.userId,
        req.auth!.tenantId
    ]);

    res.json({
        success:true,
        data:result.rows
    });
});

router.get("/attendance/summary", async (req,res) => {

    const result = await pool.query(`
        WITH eligible AS (${eligible})
        SELECT
            e.enrolment_id,
            COUNT(*)::integer AS total_sessions,
            COUNT(*) FILTER (
                WHERE ar.attendance_status = 'PRESENT'
            )::integer AS present,
            COUNT(*) FILTER (
                WHERE ar.attendance_status = 'ABSENT'
            )::integer AS absent,
            COUNT(*) FILTER (
                WHERE ar.attendance_status = 'LATE'
            )::integer AS late,
            COUNT(*) FILTER (
                WHERE ar.attendance_status = 'EXCUSED'
            )::integer AS excused,
            COUNT(*) FILTER (
                WHERE ar.attendance_status = 'HALF_DAY'
            )::integer AS half_day,
            ROUND(
                100.0 * SUM(
                    CASE
                        WHEN ar.attendance_status
                             IN ('PRESENT','LATE') THEN 1
                        WHEN ar.attendance_status =
                             'HALF_DAY' THEN 0.5
                        ELSE 0
                    END
                ) / NULLIF(
                    COUNT(*) FILTER (
                        WHERE ar.attendance_status <> 'EXCUSED'
                    ),0
                ),2
            ) AS attendance_percentage
        FROM eligible e
        JOIN attendance.attendance_records ar
          ON ar.enrolment_id = e.enrolment_id
        JOIN attendance.attendance_sessions ats
          ON ats.attendance_session_id =
             ar.attendance_session_id
         AND ats.school_id = e.school_id
         AND ats.section_id = e.section_id
        WHERE ats.status = 'FINALIZED'
        GROUP BY e.enrolment_id
    `,[
        req.auth!.userId,
        req.auth!.tenantId
    ]);

    res.json({
        success:true,
        data:result.rows
    });
});

router.get("/results", async (req,res) => {

    const result = await pool.query(`
        WITH eligible AS (${eligible})
        SELECT
            e.enrolment_id,
            a.assessment_id,
            r.result_id,
            r.total_marks,
            r.obtained_marks,
            r.percentage,
            r.grade,
            r.published_at
        FROM eligible e
        JOIN assessment.assessment_attempts a
          ON a.enrolment_id = e.enrolment_id
        JOIN assessment.assessment_results r
          ON r.attempt_id = a.attempt_id
        WHERE r.result_status = 'PUBLISHED'
          AND a.attempt_status = 'EVALUATED'
        ORDER BY r.published_at DESC
        LIMIT 200
    `,[
        req.auth!.userId,
        req.auth!.tenantId
    ]);

    res.json({
        success:true,
        data:result.rows
    });
});

router.get("/learning-progress", async (req,res) => {

    const result = await pool.query(`
        WITH eligible AS (${eligible})
        SELECT
            e.enrolment_id,
            p.chapter_id,
            p.completion_percentage,
            p.progress_status,
            p.completed_at
        FROM eligible e
        JOIN learning.student_chapter_progress p
          ON p.enrolment_id = e.enrolment_id
        LIMIT 200
    `,[
        req.auth!.userId,
        req.auth!.tenantId
    ]);

    res.json({
        success:true,
        data:result.rows
    });
});

export default router;
