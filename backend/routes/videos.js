// Admin-Controlled Official AI Concept Video Studio, Review Workflow,
// Video Library, YouTube Reference Links, and Teacher Content Requests.
// CRITICAL: Teachers/Students/Parents/Coordinators/Support receive 403 Forbidden
// on ALL official video upload, generate, edit, replace, publish, archive, delete endpoints!
import express from "express";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import pdf from "pdf-parse/lib/pdf-parse.js";
import { query } from "../db.js";
import { logAudit } from "../audit.js";
import { MEDIA_DIR } from "../config.js";
import { assertSafePath, cleanText, sanitizeFilename } from "../security.js";
import { PERMISSIONS, isContentManager } from "../rbac.js";
import { extractPptx } from "../pptx.js";
import { generateStructuredLessonPlan } from "../tutor.js";
import { renderOfficialEducationalVideo } from "../video.js";
import { detectTtsCapabilities } from "../tts.js";
import { requirePerm, extractYouTubeVideoId, logAiUsage } from "./helpers.js";

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 1 } });

const OFFICIAL_VIDEO_DIR = path.join(MEDIA_DIR, "official-videos");

async function saveVideoVersion(videoId, changeNote, userId) {
  const { rows } = await query("SELECT * FROM official_videos WHERE id = $1", [videoId]);
  if (!rows[0]) return;
  await query(
    `INSERT INTO official_video_versions (video_id, version_number, snapshot_json, change_note, created_by)
     VALUES ($1,$2,$3,$4,$5)`,
    [videoId, rows[0].version_number, JSON.stringify(rows[0]), changeNote, userId]
  );
}

// TTS & Language capabilities (strictly honest!)
router.get("/capabilities", async (_req, res) => {
  const tts = await detectTtsCapabilities();
  res.json({
    tts,
    inputMethods: [
      { id: "curriculum", label: "Curriculum-Based (No Upload Needed)", supported: true },
      { id: "pdf", label: "PDF Upload (.pdf)", supported: true },
      { id: "pptx", label: "PPTX Presentation (.pptx)", supported: true, note: "Legacy binary .ppt is not supported." },
      { id: "manual_text", label: "Manual Text Input", supported: true },
    ],
    youtubeAutoUpload: {
      configured: false,
      note: "Administrator-managed YouTube reference links are supported. Automatic YouTube API video upload requires OAuth credentials & explicit admin action.",
    },
  });
});

// List videos (Teachers/Students see PUBLISHED only; Content Admins/School Admins/Super Admins see ALL workflow states!)
router.get("/", async (req, res) => {
  const adminView = isContentManager(req.user);
  const filters = [];
  const params = [];

  if (!adminView) {
    filters.push("ov.status = 'published'");
  } else if (req.query.status) {
    params.push(cleanText(req.query.status, 30));
    filters.push(`ov.status = $${params.length}`);
  }
  if (req.query.boardCode) {
    params.push(cleanText(req.query.boardCode, 30));
    filters.push(`ov.board_code = $${params.length}`);
  }
  if (req.query.academicYear) {
    params.push(cleanText(req.query.academicYear, 20));
    filters.push(`ov.academic_year = $${params.length}`);
  }
  if (req.query.classLevel) {
    params.push(Number(req.query.classLevel));
    filters.push(`ov.class_level = $${params.length}`);
  }
  if (req.query.subjectId) {
    params.push(Number(req.query.subjectId));
    filters.push(`ov.subject_id = $${params.length}`);
  }
  if (req.query.chapterId) {
    params.push(Number(req.query.chapterId));
    filters.push(`ov.chapter_id = $${params.length}`);
  }
  if (req.query.topicId) {
    params.push(Number(req.query.topicId));
    filters.push(`ov.topic_id = $${params.length}`);
  }

  const whereSql = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const { rows } = await query(
    `SELECT ov.*, u.full_name AS creator_name, r.full_name AS reviewer_name
     FROM official_videos ov
     LEFT JOIN users u ON u.id = ov.created_by
     LEFT JOIN users r ON r.id = ov.reviewed_by
     ${whereSql}
     ORDER BY ov.id DESC`,
    params
  );
  const q = cleanText(req.query.q || "", 80).toLowerCase();
  const list = q
    ? rows.filter((v) => `${v.title} ${v.subject_name} ${v.chapter_title} ${v.topic_title}`.toLowerCase().includes(q))
    : rows;

  res.json(list.map((v) => ({
    ...v,
    lessonPlan: v.lesson_plan_json ? JSON.parse(v.lesson_plan_json) : null,
    scenes: v.scenes_json ? JSON.parse(v.scenes_json) : [],
    lesson_plan_json: undefined,
    scenes_json: undefined,
  })));
});

// Get single video
router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Invalid video ID." });
  const { rows } = await query("SELECT * FROM official_videos WHERE id = $1", [id]);
  const v = rows[0];
  if (!v) return res.status(404).json({ error: "Video not found." });
  if (v.status !== "published" && !isContentManager(req.user)) {
    return res.status(403).json({ error: "Unpublished official videos are restricted to Content Administrators." });
  }
  res.json({
    ...v,
    lessonPlan: v.lesson_plan_json ? JSON.parse(v.lesson_plan_json) : null,
    scenes: v.scenes_json ? JSON.parse(v.scenes_json) : [],
    lesson_plan_json: undefined,
    scenes_json: undefined,
  });
});

// Protected video stream with HTTP 206 Range support
router.get("/:id/stream", async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await query("SELECT * FROM official_videos WHERE id = $1", [id]);
  const v = rows[0];
  if (!v) return res.status(404).json({ error: "Video not found." });
  if (v.status !== "published" && !isContentManager(req.user)) {
    return res.status(403).json({ error: "Access denied to unpublished video." });
  }
  const filePath = assertSafePath(OFFICIAL_VIDEO_DIR, path.join(OFFICIAL_VIDEO_DIR, String(id), "video.mp4"));
  let stat;
  try {
    stat = await fs.stat(filePath);
  } catch {
    return res.status(404).json({ error: "Rendered MP4 not available yet." });
  }
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= stat.size) {
      return res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    res.setHeader("Content-Length", String(end - start + 1));
    fsSync.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.setHeader("Content-Length", String(stat.size));
    fsSync.createReadStream(filePath).pipe(res);
  }
});

// Protected WebVTT captions stream
router.get("/:id/captions", async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await query("SELECT status, captions_vtt FROM official_videos WHERE id = $1", [id]);
  const v = rows[0];
  if (!v) return res.status(404).json({ error: "Not found." });
  if (v.status !== "published" && !isContentManager(req.user)) {
    return res.status(403).json({ error: "Access denied." });
  }
  res.setHeader("Content-Type", "text/vtt; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(v.captions_vtt || "WEBVTT\n\n");
});

// ---------- GENERATE AI ANIMATED CONCEPT VIDEO (4 input methods — ADMIN/CONTENT ADMIN ONLY!) ----------
router.post("/generate", requirePerm(PERMISSIONS.OFFICIAL_VIDEO_GENERATE), upload.single("file"), async (req, res) => {
  const inputMethod = cleanText(req.body?.inputMethod || "curriculum", 30);
  if (!["curriculum", "pdf", "pptx", "manual_text"].includes(inputMethod)) {
    return res.status(400).json({ error: "Invalid input method. Use curriculum, pdf, pptx, or manual_text." });
  }

  const boardCode = cleanText(req.body?.boardCode || "TN_STATE", 30);
  const academicYear = cleanText(req.body?.academicYear || "2026-27", 20);
  const classLevel = Number(req.body?.classLevel || 10);
  const streamName = cleanText(req.body?.streamName || "", 60);
  const subjectId = req.body?.subjectId ? Number(req.body.subjectId) : null;
  const chapterId = req.body?.chapterId ? Number(req.body.chapterId) : null;
  const topicId = req.body?.topicId ? Number(req.body.topicId) : null;
  const language = cleanText(req.body?.language || "en", 10);
  const targetDurationSec = Math.max(30, Math.min(600, Number(req.body?.targetDurationSec || 120)));
  const explanationLevel = cleanText(req.body?.explanationLevel || "standard", 30);
  const animationStyle = cleanText(req.body?.animationStyle || "educational_diagram", 40);
  const voiceProfile = cleanText(req.body?.voiceProfile || "maya", 20);
  const silentMode = req.body?.silentMode === "true" || req.body?.silentMode === true;
  const customInstructions = cleanText(req.body?.customInstructions || "", 800);

  let subjectName = cleanText(req.body?.subjectName || "", 120);
  let chapterTitle = cleanText(req.body?.chapterTitle || "", 180);
  let topicTitle = cleanText(req.body?.topicTitle || "", 180);
  let sourceText = "";
  let sourceFilename = "";
  let sourceMeta = {};

  // Resolve curriculum context if linked
  if (topicId) {
    const tRes = await query(
      `SELECT t.*, ch.chapter_title, s.subject_name, s.board_code, s.academic_year, s.class_level
       FROM curriculum_topics t
       JOIN curriculum_chapters ch ON ch.id = t.chapter_id
       JOIN curriculum_subjects s ON s.id = ch.subject_id
       WHERE t.id = $1`,
      [topicId]
    );
    if (tRes.rows[0]) {
      const t = tRes.rows[0];
      subjectName = subjectName || t.subject_name;
      chapterTitle = chapterTitle || t.chapter_title;
      topicTitle = topicTitle || t.topic_title;
      if (inputMethod === "curriculum") {
        const lo = await query("SELECT outcome_text FROM curriculum_learning_outcomes WHERE topic_id = $1", [topicId]);
        const concepts = JSON.parse(t.key_concepts_json || "[]");
        const examples = JSON.parse(t.worked_examples_json || "[]");
        sourceText = [
          `Topic: ${t.topic_title}`,
          t.summary,
          concepts.length ? `Key Concepts: ${concepts.join(", ")}.` : "",
          examples.length ? `Examples: ${examples.join(" ")}` : "",
          lo.rows.length ? `Learning Outcomes: ${lo.rows.map((x) => x.outcome_text).join(" ")}` : "",
        ].filter(Boolean).join("\n");
      }
    }
  }

  if (inputMethod === "curriculum" && !sourceText.trim()) {
    return res.status(400).json({ error: "Select a configured curriculum topic with syllabus content (no file upload required)." });
  }

  if (inputMethod === "manual_text") {
    sourceText = cleanText(req.body?.manualText || "", 12000);
    if (sourceText.length < 20) return res.status(400).json({ error: "Enter at least 20 characters of manual lesson content." });
  }

  if (inputMethod === "pdf") {
    if (!req.file) return res.status(400).json({ error: "Upload a PDF file." });
    const header = req.file.buffer.subarray(0, 5).toString("latin1");
    if (header !== "%PDF-") return res.status(400).json({ error: "File signature does not match PDF format." });
    sourceFilename = sanitizeFilename(req.file.originalname);
    const parsed = await pdf(req.file.buffer);
    sourceText = cleanText(parsed.text || "", 12000);
    if (!sourceText) return res.status(400).json({ error: "No extractable text found in PDF (scanned PDFs require an OCR provider)." });
    sourceMeta = { pages: parsed.numpages || 0, ocrUsed: false };
  }

  if (inputMethod === "pptx") {
    if (!req.file) return res.status(400).json({ error: "Upload a .pptx presentation file." });
    const ext = path.extname(req.file.originalname || "").toLowerCase();
    if (ext === ".ppt") {
      return res.status(400).json({ error: "Legacy binary .ppt is not supported. Please convert to .pptx." });
    }
    if (ext !== ".pptx") return res.status(400).json({ error: "Only .pptx presentations are accepted." });
    sourceFilename = sanitizeFilename(req.file.originalname);
    try {
      const extracted = await extractPptx(req.file.buffer);
      sourceText = cleanText(extracted.text, 12000);
      sourceMeta = {
        slideCount: extracted.slideCount,
        embeddedImagesCount: extracted.embeddedImagesCount,
      };
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  const title = cleanText(req.body?.title || topicTitle || sourceFilename || "Untitled Concept Video", 160);

  // Create draft video record immediately
  await query(
    `INSERT INTO official_videos
      (title, board_code, academic_year, class_level, stream_name, subject_id, chapter_id, topic_id,
       subject_name, chapter_title, topic_title, input_method, source_filename, source_text, source_meta_json,
       language, target_duration_sec, explanation_level, animation_style, voice_profile, custom_instructions,
       status, version_number, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'generating',1,$22)`,
    [
      title, boardCode, academicYear, classLevel, streamName, subjectId, chapterId, topicId,
      subjectName, chapterTitle, topicTitle, inputMethod, sourceFilename, sourceText, JSON.stringify(sourceMeta),
      language, targetDurationSec, explanationLevel, animationStyle, voiceProfile, customInstructions,
      req.user.id,
    ]
  );
  const videoId = (await query("SELECT id FROM official_videos ORDER BY id DESC LIMIT 1")).rows[0].id;

  // Create background job record
  const dedupeKey = `${inputMethod}:${topicId || title}:${Date.now()}`;
  await query(
    `INSERT INTO generation_jobs (job_type, target_type, target_id, status, progress_pct, attempts, payload_json, dedupe_key, created_by, started_at)
     VALUES ('video_generation','official_video',$1,'running',10,1,$2,$3,$4,$5)`,
    [videoId, JSON.stringify({ inputMethod, language, silentMode }), dedupeKey, req.user.id, new Date().toISOString()]
  );
  const jobId = (await query("SELECT id FROM generation_jobs ORDER BY id DESC LIMIT 1")).rows[0].id;

  // Run generation synchronously or asynchronously — return job status immediately if async requested
  const runRender = async () => {
    try {
      const lessonPlan = await generateStructuredLessonPlan({
        title, sourceText, boardCode, academicYear, classLevel, subjectName, chapterTitle, topicTitle,
        explanationLevel, language, customInstructions,
      });
      await query("UPDATE generation_jobs SET progress_pct = 45 WHERE id = $1", [jobId]);

      const outputDir = assertSafePath(OFFICIAL_VIDEO_DIR, path.join(OFFICIAL_VIDEO_DIR, String(videoId)));
      const rendered = await renderOfficialEducationalVideo({
        scenes: lessonPlan.scenes,
        outputDir,
        badgeText: `${boardCode} • CLASS ${classLevel}`,
        subjectHint: `${subjectName} ${title}`,
        voiceProfile,
        language,
        silentMode,
      });

      const streamUrl = `/api/videos/${videoId}/stream`;
      await query(
        `UPDATE official_videos SET
          lesson_plan_json=$1, scenes_json=$2, transcript=$3, captions_vtt=$4,
          video_storage_path=$5, video_url=$6, duration_actual_sec=$7, file_size=$8,
          ai_provider=$9, tts_provider=$10, status='ready_for_review', updated_at=$11
         WHERE id=$12`,
        [
          JSON.stringify(lessonPlan), JSON.stringify(lessonPlan.scenes),
          rendered.transcript, rendered.captionsVtt,
          rendered.videoPath, streamUrl, rendered.durationActualSec, rendered.fileSize,
          lessonPlan.provider, rendered.ttsProvider, new Date().toISOString(), videoId,
        ]
      );
      await saveVideoVersion(videoId, `Initial generation (${inputMethod})`, req.user.id);
      await query(
        `UPDATE generation_jobs SET status='review-required', progress_pct=100, result_json=$1, completed_at=$2 WHERE id=$3`,
        [JSON.stringify({ videoId, videoUrl: streamUrl, durationSec: rendered.durationActualSec }), new Date().toISOString(), jobId]
      );
      await logAiUsage({
        tenantId: req.user.tenant_id || 1,
        userId: req.user.id,
        feature: "official_video_generate",
        provider: `${lessonPlan.provider} + ${rendered.ttsProvider}`,
        tokensEst: Math.round(sourceText.length / 4),
      });
      await logAudit(req, {
        action: "OFFICIAL_VIDEO_GENERATED",
        resourceType: "official_video",
        resourceId: String(videoId),
        severity: "info",
        details: { title, inputMethod, boardCode, classLevel, aiProvider: lessonPlan.provider, ttsProvider: rendered.ttsProvider },
      });
    } catch (err) {
      await query("UPDATE official_videos SET status='failed', review_notes=$1, updated_at=$2 WHERE id=$3", [
        String(err.message).slice(0, 500), new Date().toISOString(), videoId,
      ]);
      await query(
        `UPDATE generation_jobs SET status='failed', error_message=$1, completed_at=$2 WHERE id=$3`,
        [String(err.message).slice(0, 500), new Date().toISOString(), jobId]
      );
      throw err;
    }
  };

  if (req.body?.sync === "true" || req.body?.sync === true) {
    try {
      await runRender();
      const { rows } = await query("SELECT * FROM official_videos WHERE id = $1", [videoId]);
      return res.status(201).json({
        video: {
          ...rows[0],
          lessonPlan: rows[0].lesson_plan_json ? JSON.parse(rows[0].lesson_plan_json) : null,
          scenes: rows[0].scenes_json ? JSON.parse(rows[0].scenes_json) : [],
        },
        jobId,
        status: "ready_for_review",
      });
    } catch (err) {
      return res.status(500).json({ error: `Video rendering failed: ${err.message}`, videoId, jobId });
    }
  }

  // Queue background render and respond immediately
  setImmediate(() => { runRender().catch(() => {}); });
  res.status(202).json({ videoId, jobId, status: "running", message: "Concept video generation queued." });
});

// Direct MP4 upload (ADMIN/CONTENT ADMIN ONLY — Teachers get 403!)
router.post("/upload", requirePerm(PERMISSIONS.OFFICIAL_VIDEO_UPLOAD), upload.single("video"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Select an MP4 video file." });
  const ext = path.extname(req.file.originalname || "").toLowerCase();
  if (ext !== ".mp4") return res.status(400).json({ error: "Only MP4 video files are supported." });
  // Check MP4 ftyp magic header at bytes 4..8
  const box = req.file.buffer.subarray(4, 8).toString("latin1");
  if (box !== "ftyp") return res.status(400).json({ error: "Security check failed: file signature does not match MP4 format." });

  const title = cleanText(req.body?.title || req.file.originalname, 160);
  const boardCode = cleanText(req.body?.boardCode || "TN_STATE", 30);
  const academicYear = cleanText(req.body?.academicYear || "2026-27", 20);
  const classLevel = Number(req.body?.classLevel || 10);

  await query(
    `INSERT INTO official_videos (title, board_code, academic_year, class_level, subject_id, chapter_id, topic_id, input_method, source_filename, file_size, status, version_number, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'upload',$8,$9,'ready_for_review',1,$10)`,
    [
      title, boardCode, academicYear, classLevel,
      req.body?.subjectId ? Number(req.body.subjectId) : null,
      req.body?.chapterId ? Number(req.body.chapterId) : null,
      req.body?.topicId ? Number(req.body.topicId) : null,
      sanitizeFilename(req.file.originalname), req.file.size, req.user.id,
    ]
  );
  const videoId = (await query("SELECT id FROM official_videos ORDER BY id DESC LIMIT 1")).rows[0].id;
  const dir = assertSafePath(OFFICIAL_VIDEO_DIR, path.join(OFFICIAL_VIDEO_DIR, String(videoId)));
  await fs.mkdir(dir, { recursive: true });
  const dest = assertSafePath(OFFICIAL_VIDEO_DIR, path.join(dir, "video.mp4"));
  await fs.writeFile(dest, req.file.buffer);
  await query("UPDATE official_videos SET video_storage_path=$1, video_url=$2 WHERE id=$3", [dest, `/api/videos/${videoId}/stream`, videoId]);
  await saveVideoVersion(videoId, "Uploaded MP4 video", req.user.id);
  await logAudit(req, { action: "OFFICIAL_VIDEO_UPLOADED", resourceType: "official_video", resourceId: String(videoId), severity: "warning", details: { title, boardCode, classLevel } });
  res.status(201).json({ id: videoId, videoUrl: `/api/videos/${videoId}/stream`, status: "ready_for_review" });
});

// Edit video script / scenes / metadata (ADMIN/CONTENT ADMIN ONLY)
router.patch("/:id", requirePerm(PERMISSIONS.OFFICIAL_VIDEO_EDIT), async (req, res) => {
  const id = Number(req.params.id);
  const ex = await query("SELECT * FROM official_videos WHERE id = $1", [id]);
  if (!ex.rows[0]) return res.status(404).json({ error: "Video not found." });

  const nextVer = Number(ex.rows[0].version_number || 1) + 1;
  const title = req.body?.title ? cleanText(req.body.title, 160) : ex.rows[0].title;
  const scenesJson = Array.isArray(req.body?.scenes) ? JSON.stringify(req.body.scenes) : ex.rows[0].scenes_json;
  const transcript = req.body?.transcript !== undefined ? cleanText(req.body.transcript, 20000) : ex.rows[0].transcript;
  const voiceProfile = req.body?.voiceProfile ? cleanText(req.body.voiceProfile, 20) : ex.rows[0].voice_profile;
  const changeNote = cleanText(req.body?.changeNote || "Edited script/scenes", 240);

  await query(
    `UPDATE official_videos SET title=$1, scenes_json=$2, transcript=$3, voice_profile=$4, status='editing', version_number=$5, updated_at=$6 WHERE id=$7`,
    [title, scenesJson, transcript, voiceProfile, nextVer, new Date().toISOString(), id]
  );
  await saveVideoVersion(id, changeNote, req.user.id);
  await logAudit(req, { action: "OFFICIAL_VIDEO_EDITED", resourceType: "official_video", resourceId: String(id), severity: "info", details: { version: nextVer, changeNote } });
  res.json({ ok: true, versionNumber: nextVer });
});

// Re-render video after editing scenes (ADMIN/CONTENT ADMIN ONLY)
router.post("/:id/rerender", requirePerm(PERMISSIONS.OFFICIAL_VIDEO_GENERATE), async (req, res) => {
  const id = Number(req.params.id);
  const ex = await query("SELECT * FROM official_videos WHERE id = $1", [id]);
  const v = ex.rows[0];
  if (!v) return res.status(404).json({ error: "Video not found." });
  const scenes = v.scenes_json ? JSON.parse(v.scenes_json) : [];
  if (!scenes.length) return res.status(400).json({ error: "No scenes to render." });

  const outputDir = assertSafePath(OFFICIAL_VIDEO_DIR, path.join(OFFICIAL_VIDEO_DIR, String(id)));
  const rendered = await renderOfficialEducationalVideo({
    scenes,
    outputDir,
    badgeText: `${v.board_code} • CLASS ${v.class_level}`,
    subjectHint: `${v.subject_name} ${v.title}`,
    voiceProfile: req.body?.voiceProfile || v.voice_profile || "maya",
    language: req.body?.language || v.language || "en",
    silentMode: Boolean(req.body?.silentMode),
  });
  await query(
    `UPDATE official_videos SET video_url=$1, captions_vtt=$2, transcript=$3, duration_actual_sec=$4, file_size=$5, tts_provider=$6, status='ready_for_review', updated_at=$7 WHERE id=$8`,
    [`/api/videos/${id}/stream`, rendered.captionsVtt, rendered.transcript, rendered.durationActualSec, rendered.fileSize, rendered.ttsProvider, new Date().toISOString(), id]
  );
  await saveVideoVersion(id, "Re-rendered MP4 video", req.user.id);
  res.json({ ok: true, videoUrl: `/api/videos/${id}/stream`, durationSec: rendered.durationActualSec, ttsProvider: rendered.ttsProvider });
});

// Review / Publish / Schedule / Archive / Restore workflow (ADMIN/CONTENT ADMIN ONLY)
router.post("/:id/transition", async (req, res) => {
  const id = Number(req.params.id);
  const target = cleanText(req.body?.status, 30);
  const allowed = ["draft", "ready_for_review", "editing", "approved", "scheduled", "published", "archived"];
  if (!allowed.includes(target)) return res.status(400).json({ error: "Invalid video workflow status." });

  // Strict per-action RBAC
  const perm = target === "archived"
    ? PERMISSIONS.OFFICIAL_VIDEO_ARCHIVE
    : target === "published" || target === "scheduled"
      ? PERMISSIONS.OFFICIAL_VIDEO_PUBLISH
      : PERMISSIONS.OFFICIAL_VIDEO_REVIEW;

  return requirePerm(perm)(req, res, async () => {
    const ex = await query("SELECT * FROM official_videos WHERE id = $1", [id]);
    if (!ex.rows[0]) return res.status(404).json({ error: "Video not found." });
    const now = new Date().toISOString();
    const reviewNotes = cleanText(req.body?.reviewNotes || "", 600);
    const rejectionReason = cleanText(req.body?.rejectionReason || "", 600);
    const scheduledFor = target === "scheduled" ? cleanText(req.body?.scheduledFor || now, 40) : null;

    await query(
      `UPDATE official_videos SET
        status=$1, review_notes=$2, rejection_reason=$3, scheduled_for=$4,
        reviewed_by=$5,
        approved_by=CASE WHEN $1 IN ('approved','published') THEN $5 ELSE approved_by END,
        published_at=CASE WHEN $1 = 'published' THEN $6 ELSE published_at END,
        updated_at=$6
       WHERE id=$7`,
      [target, reviewNotes, rejectionReason, scheduledFor, req.user.id, now, id]
    );
    await logAudit(req, {
      action: `OFFICIAL_VIDEO_${target.toUpperCase()}`,
      resourceType: "official_video",
      resourceId: String(id),
      severity: "warning",
      details: { title: ex.rows[0].title, status: target, rejectionReason },
    });
    res.json({ ok: true, status: target });
  });
});

// Version history & comparison
router.get("/:id/versions", async (req, res) => {
  if (!isContentManager(req.user)) return res.status(403).json({ error: "Forbidden." });
  const { rows } = await query(
    `SELECT vv.id, vv.video_id, vv.version_number, vv.change_note, vv.created_at, vv.snapshot_json, u.full_name AS created_by_name
     FROM official_video_versions vv LEFT JOIN users u ON u.id = vv.created_by
     WHERE vv.video_id = $1 ORDER BY vv.version_number DESC`,
    [Number(req.params.id)]
  );
  res.json(rows.map((r) => ({ ...r, snapshot: JSON.parse(r.snapshot_json || "{}"), snapshot_json: undefined })));
});

// Delete official video (ADMIN/CONTENT ADMIN ONLY)
router.delete("/:id", requirePerm(PERMISSIONS.OFFICIAL_VIDEO_DELETE), async (req, res) => {
  const id = Number(req.params.id);
  const ex = await query("SELECT title FROM official_videos WHERE id = $1", [id]);
  if (!ex.rows[0]) return res.status(404).json({ error: "Video not found." });
  await query("DELETE FROM official_videos WHERE id = $1", [id]);
  await fs.rm(assertSafePath(OFFICIAL_VIDEO_DIR, path.join(OFFICIAL_VIDEO_DIR, String(id))), { recursive: true, force: true });
  await logAudit(req, { action: "OFFICIAL_VIDEO_DELETED", resourceType: "official_video", resourceId: String(id), severity: "critical", details: { title: ex.rows[0].title } });
  res.json({ ok: true });
});

// Generation jobs status
router.get("/jobs/list", requirePerm(PERMISSIONS.OFFICIAL_VIDEO_GENERATE), async (_req, res) => {
  const { rows } = await query("SELECT * FROM generation_jobs ORDER BY id DESC LIMIT 40");
  res.json(rows);
});

// ---------- YouTube Reference Links (Admin-controlled, zero fake links!) ----------
router.get("/youtube/list", async (req, res) => {
  const adminView = isContentManager(req.user);
  const params = [];
  const filters = adminView ? [] : ["is_enabled = 1", "approval_status = 'approved'"];
  if (req.query.boardCode) { params.push(cleanText(req.query.boardCode, 30)); filters.push(`board_code = $${params.length}`); }
  if (req.query.chapterId) { params.push(Number(req.query.chapterId)); filters.push(`chapter_id = $${params.length}`); }
  if (req.query.topicId) { params.push(Number(req.query.topicId)); filters.push(`topic_id = $${params.length}`); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const { rows } = await query(`SELECT * FROM youtube_references ${where} ORDER BY id DESC`, params);
  res.json(rows);
});

router.post("/youtube", requirePerm(PERMISSIONS.YOUTUBE_REF_MANAGE), async (req, res) => {
  const title = cleanText(req.body?.title, 160);
  const url = cleanText(req.body?.youtubeUrl, 400);
  const videoId = extractYouTubeVideoId(url);
  if (!title || !videoId) {
    return res.status(400).json({ error: "Enter a title and a valid YouTube URL (e.g. https://www.youtube.com/watch?v=XXXXXXXXXXX)." });
  }
  await query(
    `INSERT INTO youtube_references (title, description, youtube_url, youtube_video_id, board_code, academic_year, class_level, subject_id, chapter_id, topic_id, is_enabled, approval_status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1,'approved',$11)`,
    [
      title, cleanText(req.body?.description || "", 500), url, videoId,
      cleanText(req.body?.boardCode || "", 30), cleanText(req.body?.academicYear || "", 20),
      req.body?.classLevel ? Number(req.body.classLevel) : null,
      req.body?.subjectId ? Number(req.body.subjectId) : null,
      req.body?.chapterId ? Number(req.body.chapterId) : null,
      req.body?.topicId ? Number(req.body.topicId) : null,
      req.user.id,
    ]
  );
  const { rows } = await query("SELECT * FROM youtube_references ORDER BY id DESC LIMIT 1");
  await logAudit(req, { action: "YOUTUBE_REF_ADDED", resourceType: "youtube_ref", resourceId: String(rows[0].id), severity: "info", details: { title, videoId } });
  res.status(201).json(rows[0]);
});

router.patch("/youtube/:id", requirePerm(PERMISSIONS.YOUTUBE_REF_MANAGE), async (req, res) => {
  const id = Number(req.params.id);
  const ex = await query("SELECT * FROM youtube_references WHERE id = $1", [id]);
  if (!ex.rows[0]) return res.status(404).json({ error: "YouTube reference not found." });
  const isEnabled = req.body?.isEnabled !== undefined ? (req.body.isEnabled ? 1 : 0) : ex.rows[0].is_enabled;
  const title = req.body?.title ? cleanText(req.body.title, 160) : ex.rows[0].title;
  const approvalStatus = ["pending", "approved", "disabled"].includes(req.body?.approvalStatus) ? req.body.approvalStatus : ex.rows[0].approval_status;
  await query(
    "UPDATE youtube_references SET title=$1, is_enabled=$2, approval_status=$3, updated_at=$4 WHERE id=$5",
    [title, isEnabled, approvalStatus, new Date().toISOString(), id]
  );
  res.json({ ok: true });
});

router.delete("/youtube/:id", requirePerm(PERMISSIONS.YOUTUBE_REF_MANAGE), async (req, res) => {
  await query("DELETE FROM youtube_references WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
});

// ---------- Teacher / Staff Content Requests ----------
router.get("/requests/list", async (req, res) => {
  const isReviewer = isContentManager(req.user);
  const { rows } = await query(
    `SELECT cr.*, u.full_name AS requested_by_name, u.role AS requested_by_role, h.full_name AS handled_by_name
     FROM content_requests cr
     JOIN users u ON u.id = cr.requested_by
     LEFT JOIN users h ON h.id = cr.handled_by
     ${isReviewer ? "" : "WHERE cr.requested_by = $1"}
     ORDER BY cr.id DESC`,
    isReviewer ? [] : [req.user.id]
  );
  res.json(rows);
});

router.post("/requests", requirePerm(PERMISSIONS.CONTENT_REQUEST_CREATE), async (req, res) => {
  const requestType = ["correction", "new_video", "new_material", "curriculum_issue"].includes(req.body?.requestType)
    ? req.body.requestType
    : "new_video";
  const title = cleanText(req.body?.title, 160);
  const description = cleanText(req.body?.description, 1500);
  if (!title || description.length < 10) return res.status(400).json({ error: "Provide a clear title and description." });
  await query(
    `INSERT INTO content_requests (tenant_id, request_type, title, description, board_code, academic_year, class_level, subject_name, chapter_title, topic_title, status, requested_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'open',$11)`,
    [
      req.user.tenant_id || 1, requestType, title, description,
      cleanText(req.body?.boardCode || "", 30), cleanText(req.body?.academicYear || "", 20),
      req.body?.classLevel ? Number(req.body.classLevel) : null,
      cleanText(req.body?.subjectName || "", 120), cleanText(req.body?.chapterTitle || "", 160), cleanText(req.body?.topicTitle || "", 160),
      req.user.id,
    ]
  );
  const { rows } = await query("SELECT * FROM content_requests ORDER BY id DESC LIMIT 1");
  await logAudit(req, { action: "CONTENT_REQUEST_CREATED", resourceType: "content_request", resourceId: String(rows[0].id), severity: "info", details: { title, requestType } });
  res.status(201).json(rows[0]);
});

router.patch("/requests/:id", requirePerm(PERMISSIONS.CONTENT_REQUEST_REVIEW), async (req, res) => {
  const id = Number(req.params.id);
  const status = ["open", "in_progress", "resolved", "rejected"].includes(req.body?.status) ? req.body.status : "in_progress";
  const note = cleanText(req.body?.resolutionNote || "", 600);
  await query(
    "UPDATE content_requests SET status=$1, resolution_note=$2, handled_by=$3, updated_at=$4 WHERE id=$5",
    [status, note, req.user.id, new Date().toISOString(), id]
  );
  res.json({ ok: true, status });
});

export default router;
