import {
    documentUpload,
    extractDocument,
    storeDocument
} from "./document.service.js";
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
    requireRoles(
        "TEACHER",
        "ACADEMIC_COORDINATOR",
        "SCHOOL_ADMIN"
    )
);

router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
});

const uuid = z.string().uuid();

const generateSchema = z.object({

    documentId: uuid,
    lessonId: uuid,

    title: z.string().trim().min(3).max(200),

    language: z.enum(["en", "ta"]).default("en"),

    durationSeconds: z.number()
        .int()
        .min(30)
        .max(600)
        .default(180)

}).strict();


// List owned source documents.

router.get(
    "/documents",
    requireTenantPermissions("AI_CONTENT_GENERATE"),
    async (req, res) => {

        const result = await pool.query(`

            SELECT
                document_id,
                document_title,
                document_type,
                original_filename,
                topic_id,
                source_language,
                document_status,
                validation_status,
                created_at

            FROM ai_content.source_documents

            WHERE tenant_id = $1
              AND uploaded_by = $2
              AND document_status <> 'ARCHIVED'

            ORDER BY created_at DESC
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
    }
);


// Queue video generation.

router.post(
    "/videos/generate",
    requireTenantPermissions("AI_CONTENT_GENERATE"),
    async (req, res) => {

        const body = generateSchema.parse(req.body);

        const result = await pool.query(`

            SELECT ai_content.queue_video_generation(
                $1, $2, $3, $4, $5, $6, $7
            ) AS data

        `, [
            req.auth!.userId,
            req.auth!.tenantId,
            body.documentId,
            body.lessonId,
            body.title,
            body.language,
            body.durationSeconds
        ]);

        const data = result.rows[0].data;

        const statusCodes: Record<string, number> = {
            FORBIDDEN: 403,
            INVALID_INPUT: 400,
            DOCUMENT_UNAVAILABLE: 404,
            INVALID_LESSON: 409,
            EXTRACTION_REQUIRED: 409,
            EXISTING_JOB: 200,
            QUEUED: 202
        };

        const status = statusCodes[data.status] ?? 500;

        res.status(status).json({
            success: status < 400,
            data
        });
    }
);


// List generation jobs.

router.get(
    "/jobs",
    requireTenantPermissions("AI_CONTENT_GENERATE"),
    async (req, res) => {

        const result = await pool.query(`

            SELECT
                video_job_id,
                document_id,
                video_title,
                narration_language,
                current_stage,
                job_status,
                progress_percentage,
                retry_count,
                created_at,
                completed_at

            FROM ai_content.video_generation_jobs

            WHERE tenant_id = $1
              AND requested_by = $2

            ORDER BY created_at DESC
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
    }
);


// Individual job status.

router.get(
    "/jobs/:jobId",
    requireTenantPermissions("AI_CONTENT_GENERATE"),
    async (req, res) => {

        const jobId = uuid.parse(req.params.jobId);

        const result = await pool.query(`

            SELECT
                video_job_id,
                video_title,
                narration_language,
                current_stage,
                job_status,
                progress_percentage,
                retry_count,
                created_at,
                started_at,
                completed_at

            FROM ai_content.video_generation_jobs

            WHERE video_job_id = $1
              AND tenant_id = $2
              AND requested_by = $3

        `, [
            jobId,
            req.auth!.tenantId,
            req.auth!.userId
        ]);

        if (!result.rowCount) {

            res.status(404).json({
                success: false,
                message: "Generation job unavailable"
            });

            return;
        }

        res.json({
            success: true,
            data: result.rows[0]
        });
    }
);


// Available narration voices.

router.get(
    "/voices",
    requireTenantPermissions("AI_CONTENT_GENERATE"),
    async (req, res) => {

        const result = await pool.query(`

            SELECT
                voice_profile_id,
                voice_name,
                language_code,
                accent,
                voice_gender,
                voice_style

            FROM ai_content.voice_profiles

            WHERE is_active = TRUE

              AND (
                  tenant_id IS NULL
                  OR tenant_id = $1
              )

              AND language_code IN ('en', 'ta')

            ORDER BY language_code, voice_name
            LIMIT 100

        `, [
            req.auth!.tenantId
        ]);

        res.json({
            success: true,
            count: result.rowCount,
            data: result.rows
        });
    }
);


router.post(
    "/documents/upload",
    requireTenantPermissions("AI_CONTENT_GENERATE"),
    documentUpload,
    async (req, res) => {

        const body = z.object({
            topicId: z.string().uuid(),
            title: z.string().trim().min(3).max(200),
            language: z.enum(["en", "ta"]).default("en")
        }).strict().parse(req.body);

        if (!req.file) {
            res.status(400).json({
                success: false,
                message: "Document required"
            });
            return;
        }

        let extracted;

        try {

            extracted = await extractDocument(
                req.file.buffer,
                req.file.originalname
            );

        } catch {

            res.status(422).json({
                success: false,
                message: "Document extraction failed or unsupported file"
            });

            return;
        }

        const stored = await storeDocument(
            req.file.buffer,
            extracted.extension
        );

        let data;

        try {

            const result = await pool.query(`
                SELECT ai_content.register_extracted_document(
                    $1,$2,$3,$4,$5,$6,
                    $7,$8,$9,$10,$11,$12
                ) AS data
            `, [
                req.auth!.userId,
                req.auth!.tenantId,
                body.topicId,
                body.title,
                req.file.originalname,
                extracted.type,
                extracted.mime,
                req.file.size,
                stored.storageName,
                stored.checksum,
                body.language,
                extracted.text
            ]);

            data = result.rows[0].data;

        } catch (error) {

            await stored.cleanup();
            throw error;

        }

        if (data.status !== "SUCCESS") {

            await stored.cleanup();

            res.status(
                data.status === "FORBIDDEN" ? 403 : 400
            ).json({
                success: false,
                data
            });

            return;
        }

        res.status(201).json({
            success: true,
            data
        });

    }
);

export default router;

