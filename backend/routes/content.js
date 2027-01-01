// Centralized Admin-Managed Digital Content Library (PDF, DOCX, PPTX, images, audio, video, notes, worksheets, links).
// Teachers/Students have READ-ONLY access to published official resources.
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";
import mammoth from "mammoth";
import pdf from "pdf-parse/lib/pdf-parse.js";
import { query } from "../db.js";
import { logAudit } from "../audit.js";
import { UPLOAD_DIR } from "../config.js";
import { assertSafePath, cleanText, sanitizeFilename, sha256Hex, scanExtractedText } from "../security.js";
import { PERMISSIONS, isContentManager } from "../rbac.js";
import { extractPptx } from "../pptx.js";
import { requirePerm } from "./helpers.js";

const router = express.Router();
const CONTENT_DIR = path.join(UPLOAD_DIR, "official-content");
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 1 } });
const ALLOWED_EXTS = new Set([".pdf", ".docx", ".pptx", ".txt", ".md", ".png", ".jpg", ".jpeg", ".mp3", ".mp4"]);

function validateOfficialFile(file) {
  const safeName = sanitizeFilename(file.originalname);
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) {
    return { ok: false, error: `Unsupported file type '${ext}'. Allowed: PDF, DOCX, PPTX, TXT, MD, PNG, JPG, MP3, MP4.` };
  }
  const buf = file.buffer;
  if (ext === ".pdf" && buf.subarray(0, 5).toString("latin1") !== "%PDF-") {
    return { ok: false, error: "File signature does not match PDF format." };
  }
  if ((ext === ".docx" || ext === ".pptx") && (buf[0] !== 0x50 || buf[1] !== 0x4b)) {
    return { ok: false, error: `File signature does not match ${ext.toUpperCase()} OOXML format.` };
  }
  return { ok: true, safeName, ext, sha256: sha256Hex(buf) };
}

router.get("/", async (req, res) => {
  const adminView = isContentManager(req.user);
  const filters = adminView ? [] : ["cr.status = 'published'"];
  const params = [];
  if (adminView && req.query.status) { params.push(cleanText(req.query.status, 30)); filters.push(`cr.status = $${params.length}`); }
  if (req.query.boardCode) { params.push(cleanText(req.query.boardCode, 30)); filters.push(`cr.board_code = $${params.length}`); }
  if (req.query.classLevel) { params.push(Number(req.query.classLevel)); filters.push(`cr.class_level = $${params.length}`); }
  if (req.query.subjectId) { params.push(Number(req.query.subjectId)); filters.push(`cr.subject_id = $${params.length}`); }
  if (req.query.chapterId) { params.push(Number(req.query.chapterId)); filters.push(`cr.chapter_id = $${params.length}`); }
  if (req.query.topicId) { params.push(Number(req.query.topicId)); filters.push(`cr.topic_id = $${params.length}`); }

  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const { rows } = await query(
    `SELECT cr.id, cr.title, cr.description, cr.resource_type, cr.board_code, cr.academic_year,
            cr.class_level, cr.stream_name, cr.subject_id, cr.chapter_id, cr.topic_id,
            cr.original_filename, cr.external_url, cr.mime_type, cr.file_size, cr.sha256_hash,
            cr.scan_status, cr.scan_notes, cr.license_info, cr.download_allowed, cr.status,
            cr.version_number, cr.review_notes, cr.published_at, cr.created_at,
            u.full_name AS creator_name, s.subject_name, ch.chapter_title, t.topic_title
     FROM content_resources cr
     LEFT JOIN users u ON u.id = cr.created_by
     LEFT JOIN curriculum_subjects s ON s.id = cr.subject_id
     LEFT JOIN curriculum_chapters ch ON ch.id = cr.chapter_id
     LEFT JOIN curriculum_topics t ON t.id = cr.topic_id
     ${where}
     ORDER BY cr.id DESC`,
    params
  );
  const q = cleanText(req.query.q || "", 80).toLowerCase();
  res.json(q ? rows.filter((r) => `${r.title} ${r.description} ${r.original_filename} ${r.subject_name || ""}`.toLowerCase().includes(q)) : rows);
});

// Upload official resource (CONTENT ADMIN / SCHOOL ADMIN / SUPER ADMIN ONLY — Teachers get 403!)
router.post("/", requirePerm(PERMISSIONS.OFFICIAL_CONTENT_MANAGE), upload.single("file"), async (req, res) => {
  await fs.mkdir(CONTENT_DIR, { recursive: true });
  const title = cleanText(req.body?.title, 160);
  if (!title) return res.status(400).json({ error: "Resource title is required." });

  const resourceType = cleanText(req.body?.resourceType || "pdf", 30);
  const externalUrl = cleanText(req.body?.externalUrl || "", 400);
  let safeName = "", storagePath = "", mimeType = "", fileSize = 0, sha256 = "", extractedText = "", scanStatus = "clean", scanNotes = "External link validated";

  if (req.file) {
    const check = validateOfficialFile(req.file);
    if (!check.ok) return res.status(400).json({ error: check.error });
    safeName = check.safeName;
    sha256 = check.sha256;
    mimeType = req.file.mimetype || "application/octet-stream";
    fileSize = req.file.size;
    const storedName = `${crypto.randomUUID()}${check.ext}`;
    storagePath = assertSafePath(CONTENT_DIR, path.join(CONTENT_DIR, storedName));
    await fs.writeFile(storagePath, req.file.buffer);
    storagePath = storedName;

    try {
      if (check.ext === ".pdf") extractedText = (await pdf(req.file.buffer)).text || "";
      else if (check.ext === ".docx") extractedText = (await mammoth.extractRawText({ buffer: req.file.buffer })).value || "";
      else if (check.ext === ".pptx") extractedText = (await extractPptx(req.file.buffer)).text || "";
      else if (check.ext === ".txt" || check.ext === ".md") extractedText = req.file.buffer.toString("utf8");
    } catch {
      extractedText = "";
    }
    const scan = scanExtractedText(extractedText);
    extractedText = scan.cleaned.slice(0, 20000);
    scanStatus = scan.status;
    scanNotes = scan.warnings.length ? scan.warnings.join("; ") : "Passed magic-byte & payload scan";
  } else if (!externalUrl) {
    return res.status(400).json({ error: "Upload a file or provide an external resource URL." });
  } else if (!/^https?:\/\//i.test(externalUrl)) {
    return res.status(400).json({ error: "External URL must start with http:// or https://." });
  }

  await query(
    `INSERT INTO content_resources
      (tenant_id, title, description, resource_type, board_code, academic_year, class_level, stream_name,
       subject_id, chapter_id, topic_id, original_filename, storage_path, external_url, mime_type, file_size,
       sha256_hash, extracted_text, scan_status, scan_notes, license_info, download_allowed, status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,'draft',$23)`,
    [
      req.user.tenant_id || 1, title, cleanText(req.body?.description || "", 1000), resourceType,
      cleanText(req.body?.boardCode || "", 30), cleanText(req.body?.academicYear || "", 20),
      req.body?.classLevel ? Number(req.body.classLevel) : null, cleanText(req.body?.streamName || "", 60),
      req.body?.subjectId ? Number(req.body.subjectId) : null,
      req.body?.chapterId ? Number(req.body.chapterId) : null,
      req.body?.topicId ? Number(req.body.topicId) : null,
      safeName, storagePath, externalUrl, mimeType, fileSize, sha256, extractedText,
      scanStatus, scanNotes, cleanText(req.body?.licenseInfo || "All rights reserved", 200),
      req.body?.downloadAllowed === "false" ? 0 : 1, req.user.id,
    ]
  );
  const { rows } = await query("SELECT * FROM content_resources ORDER BY id DESC LIMIT 1");
  await logAudit(req, { action: "OFFICIAL_CONTENT_UPLOADED", resourceType: "content_resource", resourceId: String(rows[0].id), severity: "info", details: { title, resourceType, scanStatus } });
  res.status(201).json(rows[0]);
});

// Download protected official resource
router.get("/:id/download", async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await query("SELECT * FROM content_resources WHERE id = $1", [id]);
  const r = rows[0];
  if (!r || !r.storage_path) return res.status(404).json({ error: "Resource file not found." });
  if (r.status !== "published" && !isContentManager(req.user)) {
    return res.status(403).json({ error: "Unpublished resources are restricted." });
  }
  if (!Number(r.download_allowed) && !isContentManager(req.user)) {
    return res.status(403).json({ error: "Downloads are disabled for this resource." });
  }
  const target = assertSafePath(CONTENT_DIR, path.join(CONTENT_DIR, r.storage_path));
  const buf = await fs.readFile(target);
  if (r.sha256_hash && sha256Hex(buf) !== r.sha256_hash) {
    await logAudit(req, { action: "CONTENT_INTEGRITY_MISMATCH", resourceType: "content_resource", resourceId: String(id), severity: "critical" });
    return res.status(500).json({ error: "Integrity check failed!" });
  }
  res.setHeader("Content-Disposition", `attachment; filename="${sanitizeFilename(r.original_filename)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(buf);
});

// Transition lifecycle (review / approve / publish / archive)
router.patch("/:id/status", requirePerm(PERMISSIONS.OFFICIAL_CONTENT_PUBLISH), async (req, res) => {
  const id = Number(req.params.id);
  const status = cleanText(req.body?.status, 30);
  if (!["draft", "in_review", "approved", "published", "archived"].includes(status)) {
    return res.status(400).json({ error: "Invalid resource status." });
  }
  const now = new Date().toISOString();
  await query(
    `UPDATE content_resources SET status=$1, review_notes=$2, approved_by=$3,
     published_at=CASE WHEN $1='published' THEN $4 ELSE published_at END, updated_at=$4 WHERE id=$5`,
    [status, cleanText(req.body?.reviewNotes || "", 500), req.user.id, now, id]
  );
  await logAudit(req, { action: `OFFICIAL_CONTENT_${status.toUpperCase()}`, resourceType: "content_resource", resourceId: String(id), severity: "warning" });
  res.json({ ok: true, status });
});

router.delete("/:id", requirePerm(PERMISSIONS.OFFICIAL_CONTENT_MANAGE), async (req, res) => {
  const id = Number(req.params.id);
  const ex = await query("SELECT title, storage_path FROM content_resources WHERE id = $1", [id]);
  if (!ex.rows[0]) return res.status(404).json({ error: "Resource not found." });
  await query("DELETE FROM content_resources WHERE id = $1", [id]);
  if (ex.rows[0].storage_path) {
    await fs.rm(assertSafePath(CONTENT_DIR, path.join(CONTENT_DIR, ex.rows[0].storage_path)), { force: true });
  }
  await logAudit(req, { action: "OFFICIAL_CONTENT_DELETED", resourceType: "content_resource", resourceId: String(id), severity: "critical", details: { title: ex.rows[0].title } });
  res.json({ ok: true });
});

export default router;
