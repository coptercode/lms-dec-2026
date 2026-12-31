import { Router } from "express";
import { z } from "zod";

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
    requireTenantPermissions(P.ASSESSMENT_VIEW)
);

router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
});

const uuid = z.string().uuid();

const gameSchema = z.object({
    enrolmentId: uuid,
    adventureId: uuid
}).strict();


// ==========================================
// AVAILABLE GAMES
// ==========================================

router.get("/games", async (req, res) => {

    const result = await pool.query(`
        SELECT
            e.enrolment_id,
            a.adventure_id,
            a.adventure_name,
            a.adventure_description,
            a.theme_code,
            a.topic_pass_percentage,
            a.unit_pass_percentage,
            a.final_pass_percentage,
            a.strict_threshold,

            COALESCE(
                sp.adventure_status,
                'NOT_STARTED'
            ) AS adventure_status

        FROM school.student_enrolments e

        JOIN school.schools sc
            ON sc.school_id = e.school_id

        CROSS JOIN gamification.adventures a

        LEFT JOIN gamification.student_adventure_progress sp
            ON sp.enrolment_id = e.enrolment_id
            AND sp.adventure_id = a.adventure_id

        WHERE e.student_id = $1
          AND sc.tenant_id = $2
          AND a.status = 'PUBLISHED'

          AND gamification.student_game_access(
              $1::uuid,
              $2::uuid,
              e.enrolment_id,
              a.adventure_id
          )

        ORDER BY a.adventure_name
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


// ==========================================
// START OR RESUME ADVENTURE
// ==========================================

router.post(
    "/start",
    requireTenantPermissions(P.ASSESSMENT_ATTEMPT),
    async (req, res) => {

        const input = gameSchema.parse(req.body);

        const result = await pool.query(`
            SELECT gamification.start_student_game(
                $1::uuid,
                $2::uuid,
                $3::uuid,
                $4::uuid
            ) AS game
        `, [
            req.auth!.userId,
            req.auth!.tenantId,
            input.enrolmentId,
            input.adventureId
        ]);

        const game = result.rows[0].game;

        if (game.status === "NOT_FOUND") {
            res.status(404).json({
                success: false,
                message: "Adventure unavailable"
            });
            return;
        }

        res.json({
            success: true,
            data: game
        });
    }
);


// ==========================================
// GAME-SPECIFIC ACCESS CHECK
// ==========================================

router.use("/:adventureId", async (req, res, next) => {

    const adventureId = uuid.parse(req.params.adventureId);
    const enrolmentId = uuid.parse(req.query.enrolmentId);

    const result = await pool.query(`
        SELECT gamification.student_game_access(
            $1::uuid,
            $2::uuid,
            $3::uuid,
            $4::uuid
        ) AS allowed
    `, [
        req.auth!.userId,
        req.auth!.tenantId,
        enrolmentId,
        adventureId
    ]);

    if (!result.rows[0].allowed) {
        res.status(404).json({
            success: false,
            message: "Adventure unavailable"
        });
        return;
    }

    next();
});


// ==========================================
// TREASURE MAP AND CHALLENGES
// ==========================================

router.get(
    ["/:adventureId/treasure-map",
     "/:adventureId/challenges"],
    async (req, res) => {

        const result = await pool.query(`
            SELECT
                p.path_id,
                p.unit_id,
                p.path_name,
                p.path_order,
                p.visual_configuration AS path_visual,

                cp.checkpoint_id,
                cp.checkpoint_name,
                cp.checkpoint_type,
                cp.checkpoint_order,
                cp.topic_id,
                cp.position_x,
                cp.position_y,
                cp.visual_configuration,

                CASE
                    WHEN sp.progress_status IN (
                        'UNLOCKED',
                        'IN_PROGRESS',
                        'REVISION_REQUIRED',
                        'COMPLETED'
                    )
                    AND (
                        a.school_id IS NULL
                        OR a.school_id = e.school_id
                    )
                    AND a.status = 'PUBLISHED'
                    THEN cp.assessment_id
                    ELSE NULL
                END AS assessment_id,

                COALESCE(
                    sp.progress_status,
                    'LOCKED'
                ) AS progress_status,

                COALESCE(
                    sp.best_percentage, 0
                ) AS best_percentage,

                COALESCE(
                    sp.attempts_count, 0
                ) AS attempts_count

            FROM gamification.adventure_paths p

            JOIN gamification.adventure_checkpoints cp
                ON cp.path_id = p.path_id

            JOIN assessment.assessments a
                ON a.assessment_id = cp.assessment_id

            JOIN school.student_enrolments e
                ON e.enrolment_id = $2

            LEFT JOIN gamification.student_checkpoint_progress sp
                ON sp.checkpoint_id = cp.checkpoint_id
                AND sp.enrolment_id = e.enrolment_id

            WHERE p.adventure_id = $1

            ORDER BY
                p.path_order,
                cp.checkpoint_order
        `, [
            req.params.adventureId,
            req.query.enrolmentId
        ]);

        res.json({
            success: true,
            count: result.rowCount,
            data: result.rows
        });
    }
);


// ==========================================
// COLLECTED UNIT KEYS
// ==========================================

router.get("/:adventureId/keys", async (req, res) => {

    const result = await pool.query(`
        SELECT
            p.path_name,
            p.unit_id,
            k.key_id,
            k.key_name,
            k.key_colour,
            k.key_description,

            (sk.collected_key_id IS NOT NULL)
                AS collected,

            sk.collected_at

        FROM gamification.adventure_paths p

        JOIN gamification.unit_keys k
            ON k.path_id = p.path_id

        LEFT JOIN gamification.student_collected_keys sk
            ON sk.key_id = k.key_id
            AND sk.enrolment_id = $2

        WHERE p.adventure_id = $1

        ORDER BY p.path_order
    `, [
        req.params.adventureId,
        req.query.enrolmentId
    ]);

    res.json({
        success: true,
        data: result.rows
    });
});


// ==========================================
// FINAL TREASURE GATE
// ==========================================

router.get(
    "/:adventureId/final-assessment",
    async (req, res) => {

        const result = await pool.query(`
            SELECT
                tg.gate_id,
                tg.gate_name,
                tg.gate_description,

                COALESCE(
                    ga.access_status,
                    'LOCKED'
                ) AS access_status,

                CASE
                    WHEN ga.access_status IN (
                        'UNLOCKED', 'COMPLETED'
                    )
                    AND kc.all_keys_collected = TRUE
                    AND a.status = 'PUBLISHED'
                    AND (
                        a.school_id IS NULL
                        OR a.school_id = e.school_id
                    )
                    THEN tg.final_assessment_id
                    ELSE NULL
                END AS assessment_id,

                COALESCE(
                    kc.all_keys_collected,
                    FALSE
                ) AS all_keys_collected,

                ga.unlocked_at,
                ga.completed_at

            FROM gamification.treasure_gates tg

            JOIN assessment.assessments a
                ON a.assessment_id = tg.final_assessment_id

            JOIN school.student_enrolments e
                ON e.enrolment_id = $2

            LEFT JOIN gamification.student_gate_access ga
                ON ga.gate_id = tg.gate_id
                AND ga.enrolment_id = $2

            LEFT JOIN gamification.v_student_key_collection kc
                ON kc.adventure_id = tg.adventure_id
                AND kc.enrolment_id = $2

            WHERE tg.adventure_id = $1
        `, [
            req.params.adventureId,
            req.query.enrolmentId
        ]);

        res.json({
            success: true,
            data: result.rows
        });
    }
);


// ==========================================
// TREASURE BADGES
// ==========================================

router.get("/:adventureId/badges", async (req, res) => {

    const result = await pool.query(`
        SELECT
            b.badge_id,
            b.badge_code,
            b.badge_name,
            b.badge_description,
            b.badge_type,

            (sb.student_badge_id IS NOT NULL)
                AS earned,

            sb.awarded_at

        FROM gamification.badges b

        LEFT JOIN gamification.student_badges sb
            ON sb.badge_id = b.badge_id
            AND sb.enrolment_id = $2

        WHERE b.adventure_id = $1

        ORDER BY b.badge_name
    `, [
        req.params.adventureId,
        req.query.enrolmentId
    ]);

    res.json({
        success: true,
        data: result.rows
    });
});


// ==========================================
// GAME PROGRESS DASHBOARD
// ==========================================

router.get("/:adventureId/progress", async (req, res) => {

    const result = await pool.query(`
        SELECT *
        FROM gamification.v_student_adventure_dashboard
        WHERE adventure_id = $1
          AND enrolment_id = $2
    `, [
        req.params.adventureId,
        req.query.enrolmentId
    ]);

    res.json({
        success: true,
        data: result.rows[0] ?? {
            adventure_status: "NOT_STARTED"
        }
    });
});

export default router;
