import { Router } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireTenant } from "../../middleware/tenant.middleware.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";

const router = Router();
const execute = promisify(execFile);

router.use(authenticate, requireTenant);

router.use(async (req, res, next) => {

    const result = await pool.query(`
        SELECT ai_content.can_review_video($1,$2)
        AS allowed
    `, [
        req.auth!.userId,
        req.auth!.tenantId
    ]);

    if (!result.rows[0].allowed) {
        res.status(403).json({
            success: false,
            message: "Reviewer permission required"
        });
        return;
    }

    res.setHeader(
        "Cache-Control",
        "private, no-store"
    );

    next();
});

router.get("/pending", async (req, res) => {

    const result = await pool.query(`
        SELECT
            video_job_id,
            video_title,
            narration_language,
            requested_by,
            created_at,
            completed_at
        FROM ai_content.video_generation_jobs
        WHERE tenant_id = $1
          AND job_status = 'UNDER_REVIEW'
          AND current_stage = 'TEACHER_REVIEW'
          AND requested_by <> $2
        ORDER BY created_at
        LIMIT 100
    `, [
        req.auth!.tenantId,
        req.auth!.userId
    ]);

    res.json({
        success: true,
        count: result.rowCount,
        data: result.rows
    });
});

async function getVideoFile(
    jobId: string,
    tenantId: string | null,
    actorId: string
) {

    const result = await pool.query(`
        SELECT a.storage_path
        FROM ai_content.video_generation_jobs j
        JOIN learning.content_assets a
          ON a.asset_id = j.final_video_asset_id
         AND a.tenant_id = j.tenant_id
        WHERE j.video_job_id = $1
          AND j.tenant_id = $2
          AND j.requested_by <> $3
          AND j.job_status = 'UNDER_REVIEW'
          AND j.current_stage = 'TEACHER_REVIEW'
          AND a.status = 'ACTIVE'
          AND a.storage_provider = 'LOCAL'
          AND a.mime_type = 'video/mp4'
    `, [jobId, tenantId, actorId]);

    if (!result.rowCount) return null;

    const name = result.rows[0].storage_path;

    if (
        typeof name !== "string" ||
        !/^[a-f0-9-]{36}\.mp4$/.test(name)
    ) return null;

    try {

        const root = await realpath(
            path.resolve("private-media/videos")
        );

        const file = await realpath(
            path.join(root, name)
        );

        const relative = path.relative(root, file);

        if (
            !relative ||
            relative.startsWith("..") ||
            path.isAbsolute(relative)
        ) return null;

        if (!(await stat(file)).isFile()) {
            return null;
        }

        return file;

    } catch {
        return null;
    }
}

router.get("/:jobId/preview", async (req, res) => {

    const jobId = z.string().uuid().parse(
        req.params.jobId
    );

    const file = await getVideoFile(
        jobId,
        req.auth!.tenantId,
        req.auth!.userId
    );

    if (!file) {
        res.status(404).json({
            success: false,
            message: "Video unavailable"
        });
        return;
    }

    res.type("video/mp4");

    res.sendFile(file, {
        acceptRanges: true,
        cacheControl: false,
        dotfiles: "deny"
    });
});

router.post("/:jobId/publish", async (req, res) => {

    const jobId = z.string().uuid().parse(
        req.params.jobId
    );

    const body = z.object({
        comments: z.string().trim().min(10).max(2000),
        approved: z.literal(true)
    }).strict().parse(req.body);

    const file = await getVideoFile(
        jobId,
        req.auth!.tenantId,
        req.auth!.userId
    );

    if (!file) {
        res.status(404).json({
            success: false,
            message: "Video unavailable"
        });
        return;
    }

    const probe = await execute("ffprobe", [
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        file
    ], {
        timeout: 15000,
        windowsHide: true
    });

    const duration = Math.ceil(
        Number(probe.stdout.trim())
    );

    if (
        !Number.isFinite(duration) ||
        duration < 1 ||
        duration > 3600
    ) {
        res.status(422).json({
            success: false,
            message: "Invalid video duration"
        });
        return;
    }

    const result = await pool.query(`
        SELECT ai_content.approve_and_publish_video(
            $1,$2,$3,$4,$5
        ) AS data
    `, [
        req.auth!.userId,
        req.auth!.tenantId,
        jobId,
        duration,
        body.comments
    ]);

    const data = result.rows[0].data;

    const codes: Record<string,number> = {
        PUBLISHED: 200,
        FORBIDDEN: 403,
        SELF_APPROVAL_DENIED: 403,
        NOT_FOUND: 404,
        INVALID_INPUT: 400,
        INVALID_LESSON: 409
    };

    res.status(codes[data.status] ?? 500).json({
        success: data.status === "PUBLISHED",
        data
    });
});

export default router;
