// Multi-Board Curriculum Engine Router (TN State Board, CBSE, ICSE [9-10], ISC [11-12]).
// Never mixes boards, never duplicates official syllabus per teacher, never fabricates official status.
import express from "express";
import { query } from "../db.js";
import { logAudit } from "../audit.js";
import { cleanText } from "../security.js";
import { PERMISSIONS, isContentManager } from "../rbac.js";
import { requirePerm, parseCsv, MISSING_CURRICULUM_MSG } from "./helpers.js";

const router = express.Router();

// ---------- Reference Metadata ----------
router.get("/boards", async (_req, res) => {
  const { rows } = await query("SELECT * FROM boards WHERE is_active = 1 ORDER BY id ASC");
  res.json(rows.map((b) => ({
    ...b,
    supportedClasses: JSON.parse(b.supported_classes_json || "[9,10,11,12]"),
  })));
});

router.get("/academic-years", async (_req, res) => {
  const { rows } = await query("SELECT * FROM academic_years ORDER BY code DESC");
  res.json(rows);
});

// Dependent dropdown: available streams/groups for a given board + year + class
router.get("/streams", async (req, res) => {
  const boardCode = cleanText(req.query.boardCode || "", 30);
  const academicYear = cleanText(req.query.academicYear || "", 20);
  const classLevel = Number(req.query.classLevel || 0);
  if (!boardCode || !academicYear || !classLevel) return res.json([]);
  const { rows } = await query(
    `SELECT DISTINCT stream_name FROM curriculum_versions
     WHERE board_code = $1 AND academic_year = $2 AND class_level = $3 AND approval_status != 'rolled_back'
     ORDER BY stream_name ASC`,
    [boardCode, academicYear, classLevel]
  );
  res.json(rows.map((r) => r.stream_name));
});

// Dependent dropdown: subjects strictly filtered by board + year + class (+ optional stream)
router.get("/subjects", async (req, res) => {
  const boardCode = cleanText(req.query.boardCode || "", 30);
  const academicYear = cleanText(req.query.academicYear || "", 20);
  const classLevel = Number(req.query.classLevel || 0);
  const streamName = cleanText(req.query.streamName || "", 60);
  const includeDrafts = isContentManager(req.user) && req.query.includeDrafts === "true";

  if (!boardCode || !academicYear || !classLevel) {
    return res.status(400).json({ error: "Select Board, Academic Year, and Class first." });
  }

  // Enforce ICSE (9-10) vs ISC (11-12) separation strictly
  const bRes = await query("SELECT supported_classes_json FROM boards WHERE code = $1", [boardCode]);
  if (!bRes.rows[0]) return res.status(404).json({ error: "Board not found." });
  const allowedClasses = JSON.parse(bRes.rows[0].supported_classes_json || "[]");
  if (!allowedClasses.includes(classLevel)) {
    return res.json({
      configured: false,
      message: `${boardCode} does not cover Class ${classLevel}. Supported classes: ${allowedClasses.join(", ")}.`,
      subjects: [],
      isDemo: false,
    });
  }

  const params = [boardCode, academicYear, classLevel];
  let whereExtra = "";
  if (streamName) {
    params.push(streamName);
    whereExtra += ` AND s.stream_name = $${params.length}`;
  }
  if (!includeDrafts) {
    whereExtra += ` AND v.approval_status = 'published'`;
  }

  const { rows } = await query(
    `SELECT s.*, v.version_number, v.verification_status, v.approval_status,
            v.official_source_name, v.source_reference_url, v.import_date, v.label AS version_label
     FROM curriculum_subjects s
     JOIN curriculum_versions v ON v.id = s.curriculum_version_id
     WHERE s.board_code = $1 AND s.academic_year = $2 AND s.class_level = $3 ${whereExtra}
     ORDER BY s.subject_name ASC`,
    params
  );

  if (rows.length === 0) {
    return res.json({
      configured: false,
      message: MISSING_CURRICULUM_MSG,
      subjects: [],
      isDemo: false,
    });
  }

  res.json({
    configured: true,
    isDemo: rows.some((r) => Number(r.is_demo) === 1 || r.verification_status === "demo"),
    demoBanner: rows.some((r) => Number(r.is_demo) === 1) ? "DEMO — NOT OFFICIAL CURRICULUM" : null,
    subjects: rows,
  });
});

// Dependent dropdown: units + chapters for a subject
router.get("/subjects/:subjectId/chapters", async (req, res) => {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId)) return res.status(400).json({ error: "Invalid subject ID" });

  const unitsRes = await query("SELECT * FROM curriculum_units WHERE subject_id = $1 ORDER BY unit_number ASC", [subjectId]);
  const chaptersRes = await query(
    `SELECT ch.*,
      (SELECT COUNT(*) FROM curriculum_topics t WHERE t.chapter_id = ch.id) AS topic_count,
      (SELECT COUNT(*) FROM official_videos ov WHERE ov.chapter_id = ch.id AND ov.status = 'published') AS video_count
     FROM curriculum_chapters ch
     WHERE ch.subject_id = $1
     ORDER BY ch.chapter_number ASC`,
    [subjectId]
  );

  // Attach student unlock state when viewer is a student
  let unlockMap = {};
  if (req.user?.role === "student") {
    const uRes = await query(
      "SELECT * FROM chapter_unlocks WHERE student_id = $1 AND chapter_id IN (SELECT id FROM curriculum_chapters WHERE subject_id = $2)",
      [req.user.id, subjectId]
    );
    for (const u of uRes.rows) unlockMap[u.chapter_id] = u;
  }

  const chapters = chaptersRes.rows.map((ch, idx) => {
    const u = unlockMap[ch.id];
    const defaultUnlocked = idx === 0 || !ch.prerequisite_chapter_id;
    return {
      ...ch,
      unlockState: u ? u.state : (defaultUnlocked ? "UNLOCKED" : "LOCKED"),
      unlockScoreExact: u?.score_pct_exact ?? null,
    };
  });

  res.json({ units: unitsRes.rows, chapters });
});

// Dependent dropdown: topics for a chapter
router.get("/chapters/:chapterId/topics", async (req, res) => {
  const chapterId = Number(req.params.chapterId);
  if (!Number.isInteger(chapterId)) return res.status(400).json({ error: "Invalid chapter ID" });

  const { rows } = await query(
    `SELECT t.*,
      (SELECT COUNT(*) FROM official_videos ov WHERE ov.topic_id = t.id AND ov.status = 'published') AS video_count,
      (SELECT COUNT(*) FROM content_resources cr WHERE cr.topic_id = t.id AND cr.status = 'published') AS resource_count
     FROM curriculum_topics t WHERE t.chapter_id = $1 ORDER BY t.topic_number ASC`,
    [chapterId]
  );
  const outcomesRes = await query(
    `SELECT * FROM curriculum_learning_outcomes WHERE topic_id IN (SELECT id FROM curriculum_topics WHERE chapter_id = $1)`,
    [chapterId]
  );
  let progMap = {};
  if (req.user?.id) {
    const pRes = await query(
      `SELECT * FROM topic_progress WHERE user_id = $1 AND topic_id IN (SELECT id FROM curriculum_topics WHERE chapter_id = $2)`,
      [req.user.id, chapterId]
    );
    for (const p of pRes.rows) progMap[p.topic_id] = p;
  }

  res.json(rows.map((t) => ({
    ...t,
    keyConcepts: JSON.parse(t.key_concepts_json || "[]"),
    workedExamples: JSON.parse(t.worked_examples_json || "[]"),
    learningOutcomes: outcomesRes.rows.filter((o) => o.topic_id === t.id),
    progress: progMap[t.id] || { video_watched_pct: 0, notes_read: 0, practice_completed: 0, is_bookmarked: 0 },
  })));
});

// Topic Learning Room — full integrated bundle (only approved/published content for students!)
router.get("/topics/:topicId/room", async (req, res) => {
  const topicId = Number(req.params.topicId);
  if (!Number.isInteger(topicId)) return res.status(400).json({ error: "Invalid topic ID" });

  const tRes = await query(
    `SELECT t.*, ch.chapter_title, ch.chapter_number, ch.unlock_threshold, ch.subject_id,
            s.subject_name, s.board_code, s.academic_year, s.class_level, s.stream_name,
            v.verification_status, v.official_source_name, v.is_demo
     FROM curriculum_topics t
     JOIN curriculum_chapters ch ON ch.id = t.chapter_id
     JOIN curriculum_subjects s ON s.id = ch.subject_id
     JOIN curriculum_versions v ON v.id = s.curriculum_version_id
     WHERE t.id = $1`,
    [topicId]
  );
  const topic = tRes.rows[0];
  if (!topic) return res.status(404).json({ error: "Topic not found." });

  const [outcomes, videos, resources, ytRefs, assessments, prog] = await Promise.all([
    query("SELECT * FROM curriculum_learning_outcomes WHERE topic_id = $1", [topicId]),
    query(
      `SELECT id, title, video_url, audio_url, duration_actual_sec, language, transcript, status, ai_provider, tts_provider, version_number, published_at
       FROM official_videos WHERE topic_id = $1 AND status = 'published' ORDER BY published_at DESC`,
      [topicId]
    ),
    query(
      `SELECT id, title, description, resource_type, original_filename, external_url, file_size, download_allowed, license_info, status, version_number
       FROM content_resources WHERE topic_id = $1 AND status = 'published' ORDER BY id DESC`,
      [topicId]
    ),
    query(
      `SELECT id, title, description, youtube_url, youtube_video_id
       FROM youtube_references WHERE (topic_id = $1 OR chapter_id = $2) AND is_enabled = 1 AND approval_status = 'approved' ORDER BY id DESC`,
      [topicId, topic.chapter_id]
    ),
    query(
      `SELECT id, title, description, assessment_type, duration_minutes, attempt_limit, pass_threshold_strict, total_marks, unlocks_chapter_id
       FROM assessments WHERE (topic_id = $1 OR chapter_id = $2) AND status = 'published'`,
      [topicId, topic.chapter_id]
    ),
    query("SELECT * FROM topic_progress WHERE user_id = $1 AND topic_id = $2", [req.user.id, topicId]),
  ]);

  res.json({
    topic: {
      ...topic,
      keyConcepts: JSON.parse(topic.key_concepts_json || "[]"),
      workedExamples: JSON.parse(topic.worked_examples_json || "[]"),
      learningOutcomes: outcomes.rows,
      demoBanner: Number(topic.is_demo) === 1 ? "DEMO — NOT OFFICIAL CURRICULUM" : null,
    },
    videos: videos.rows,
    resources: resources.rows,
    youtubeReferences: ytRefs.rows,
    assessments: assessments.rows,
    progress: prog.rows[0] || { video_watched_pct: 0, last_position_sec: 0, notes_read: 0, practice_completed: 0, is_bookmarked: 0 },
  });
});

// Save student topic bookmark / reading progress / resume position
router.post("/topics/:topicId/progress", async (req, res) => {
  const topicId = Number(req.params.topicId);
  const tRes = await query("SELECT chapter_id FROM curriculum_topics WHERE id = $1", [topicId]);
  if (!tRes.rows[0]) return res.status(404).json({ error: "Topic not found." });

  const ex = await query("SELECT * FROM topic_progress WHERE user_id = $1 AND topic_id = $2", [req.user.id, topicId]);
  const videoWatchedPct = req.body?.videoWatchedPct !== undefined
    ? Math.max(ex.rows[0]?.video_watched_pct || 0, Math.min(100, Number(req.body.videoWatchedPct)))
    : (ex.rows[0]?.video_watched_pct || 0);
  const lastPositionSec = req.body?.lastPositionSec !== undefined
    ? Math.max(0, Number(req.body.lastPositionSec))
    : (ex.rows[0]?.last_position_sec || 0);
  const notesRead = req.body?.notesRead !== undefined ? (req.body.notesRead ? 1 : 0) : (ex.rows[0]?.notes_read || 0);
  const practiceCompleted = req.body?.practiceCompleted !== undefined ? (req.body.practiceCompleted ? 1 : 0) : (ex.rows[0]?.practice_completed || 0);
  const isBookmarked = req.body?.isBookmarked !== undefined ? (req.body.isBookmarked ? 1 : 0) : (ex.rows[0]?.is_bookmarked || 0);

  if (ex.rows[0]) {
    await query(
      `UPDATE topic_progress SET video_watched_pct=$1, last_position_sec=$2, notes_read=$3, practice_completed=$4, is_bookmarked=$5, updated_at=$6
       WHERE id=$7`,
      [videoWatchedPct, lastPositionSec, notesRead, practiceCompleted, isBookmarked, new Date().toISOString(), ex.rows[0].id]
    );
  } else {
    await query(
      `INSERT INTO topic_progress (user_id, topic_id, chapter_id, video_watched_pct, last_position_sec, notes_read, practice_completed, is_bookmarked)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [req.user.id, topicId, tRes.rows[0].chapter_id, videoWatchedPct, lastPositionSec, notesRead, practiceCompleted, isBookmarked]
    );
  }
  res.json({ ok: true, videoWatchedPct, lastPositionSec, notesRead: Boolean(notesRead), practiceCompleted: Boolean(practiceCompleted), isBookmarked: Boolean(isBookmarked) });
});

// ---------- Curriculum Versions & Governance (Content Admin / Super Admin ONLY) ----------
router.get("/versions", requirePerm(PERMISSIONS.CURRICULUM_VIEW), async (req, res) => {
  const boardCode = cleanText(req.query.boardCode || "", 30);
  const where = boardCode ? "WHERE board_code = $1" : "";
  const params = boardCode ? [boardCode] : [];
  const { rows } = await query(
    `SELECT v.*, u.full_name AS created_by_name, a.full_name AS approved_by_name,
      (SELECT COUNT(*) FROM curriculum_subjects s WHERE s.curriculum_version_id = v.id) AS subject_count
     FROM curriculum_versions v
     LEFT JOIN users u ON u.id = v.created_by
     LEFT JOIN users a ON a.id = v.approved_by
     ${where}
     ORDER BY v.id DESC`,
    params
  );
  res.json(rows);
});

router.post("/versions", requirePerm(PERMISSIONS.CURRICULUM_MANAGE), async (req, res) => {
  const boardCode = cleanText(req.body?.boardCode, 30);
  const academicYear = cleanText(req.body?.academicYear, 20);
  const classLevel = Number(req.body?.classLevel);
  const streamName = cleanText(req.body?.streamName || "", 60);
  const label = cleanText(req.body?.label, 140);
  const officialSourceName = cleanText(req.body?.officialSourceName || "", 200);
  const sourceReferenceUrl = cleanText(req.body?.sourceReferenceUrl || "", 400);
  const verificationStatus = ["demo", "unverified", "verified"].includes(req.body?.verificationStatus) ? req.body.verificationStatus : "unverified";
  const isDemo = verificationStatus === "demo" ? 1 : 0;

  if (!boardCode || !academicYear || ![9, 10, 11, 12].includes(classLevel) || !label) {
    return res.status(400).json({ error: "Provide Board, Academic Year, Class (9-12), and Version Label." });
  }
  const bRes = await query("SELECT supported_classes_json FROM boards WHERE code = $1", [boardCode]);
  if (!bRes.rows[0]) return res.status(400).json({ error: "Invalid board code." });
  const allowedClasses = JSON.parse(bRes.rows[0].supported_classes_json || "[]");
  if (!allowedClasses.includes(classLevel)) {
    return res.status(400).json({ error: `${boardCode} only supports Classes ${allowedClasses.join(", ")}.` });
  }

  const prev = await query(
    "SELECT MAX(version_number) AS max_v FROM curriculum_versions WHERE board_code=$1 AND academic_year=$2 AND class_level=$3 AND stream_name=$4",
    [boardCode, academicYear, classLevel, streamName]
  );
  const nextVer = Number(prev.rows[0]?.max_v || 0) + 1;

  await query(
    `INSERT INTO curriculum_versions
      (board_code, academic_year, class_level, stream_name, version_number, label, official_source_name, source_reference_url, import_date, verification_status, approval_status, is_demo, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'draft',$11,$12,$13)`,
    [boardCode, academicYear, classLevel, streamName, nextVer, label, officialSourceName, sourceReferenceUrl, new Date().toISOString().slice(0, 10), verificationStatus, isDemo, cleanText(req.body?.notes || "", 1000), req.user.id]
  );
  const { rows } = await query("SELECT * FROM curriculum_versions ORDER BY id DESC LIMIT 1");
  await logAudit(req, {
    action: "CURRICULUM_VERSION_CREATED",
    resourceType: "curriculum_version",
    resourceId: String(rows[0].id),
    severity: "info",
    details: { boardCode, academicYear, classLevel, verificationStatus },
  });
  res.status(201).json(rows[0]);
});

// CSV Import Preview (validation + duplicate detection BEFORE importing!)
router.post("/import/preview", requirePerm(PERMISSIONS.CURRICULUM_MANAGE), async (req, res) => {
  const csvText = String(req.body?.csvText || "");
  if (!csvText.trim()) return res.status(400).json({ error: "Paste CSV content to preview." });
  const { headers, rows } = parseCsv(csvText);
  const required = ["subject_code", "subject_name", "chapter_number", "chapter_title", "topic_title"];
  const missingCols = required.filter((c) => !headers.includes(c));
  if (missingCols.length > 0) {
    return res.status(400).json({ error: `Missing required CSV columns: ${missingCols.join(", ")}` });
  }

  const seenKeys = new Set();
  const duplicates = [];
  const errors = [];
  const validRows = [];

  rows.forEach((r, idx) => {
    const lineNum = idx + 2;
    if (!r.subject_code || !r.subject_name || !r.chapter_title || !r.topic_title) {
      errors.push({ line: lineNum, error: "Empty required field (subject_code, subject_name, chapter_title, or topic_title)." });
      return;
    }
    const key = `${r.subject_code}|${r.chapter_number}|${r.topic_number || "1"}|${r.topic_title}`.toLowerCase();
    if (seenKeys.has(key)) {
      duplicates.push({ line: lineNum, key, row: r });
      return;
    }
    seenKeys.add(key);
    validRows.push(r);
  });

  res.json({
    totalRows: rows.length,
    validCount: validRows.length,
    duplicateCount: duplicates.length,
    errorCount: errors.length,
    preview: validRows.slice(0, 25),
    duplicates,
    errors,
  });
});

// Commit validated CSV import into a curriculum version
router.post("/import/commit", requirePerm(PERMISSIONS.CURRICULUM_MANAGE), async (req, res) => {
  const versionId = Number(req.body?.versionId);
  const csvText = String(req.body?.csvText || "");
  const vRes = await query("SELECT * FROM curriculum_versions WHERE id = $1", [versionId]);
  const ver = vRes.rows[0];
  if (!ver) return res.status(404).json({ error: "Curriculum version not found." });

  const { rows } = parseCsv(csvText);
  if (!rows.length) return res.status(400).json({ error: "No rows to import." });

  const subjectCache = new Map();
  const unitCache = new Map();
  const chapterCache = new Map();
  let importedTopics = 0;
  let duplicateCount = 0;
  const seenKeys = new Set();

  for (const r of rows) {
    const sCode = cleanText(r.subject_code, 40);
    const sName = cleanText(r.subject_name, 120);
    const chNum = Math.max(1, Number(r.chapter_number || 1));
    const chTitle = cleanText(r.chapter_title, 180);
    const tpNum = Math.max(1, Number(r.topic_number || 1));
    const tpTitle = cleanText(r.topic_title, 200);
    if (!sCode || !sName || !chTitle || !tpTitle) continue;

    const key = `${sCode}|${chNum}|${tpNum}|${tpTitle}`.toLowerCase();
    if (seenKeys.has(key)) { duplicateCount++; continue; }
    seenKeys.add(key);

    let subjectId = subjectCache.get(sCode);
    if (!subjectId) {
      const ex = await query("SELECT id FROM curriculum_subjects WHERE curriculum_version_id=$1 AND subject_code=$2", [versionId, sCode]);
      if (ex.rows[0]) {
        subjectId = ex.rows[0].id;
      } else {
        await query(
          `INSERT INTO curriculum_subjects (curriculum_version_id, board_code, academic_year, class_level, stream_name, subject_code, subject_name, language_medium, is_demo)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [versionId, ver.board_code, ver.academic_year, ver.class_level, ver.stream_name, sCode, sName, cleanText(r.language_medium || "English", 40), ver.is_demo]
        );
        subjectId = (await query("SELECT id FROM curriculum_subjects WHERE curriculum_version_id=$1 AND subject_code=$2", [versionId, sCode])).rows[0].id;
      }
      subjectCache.set(sCode, subjectId);
    }

    const uNum = Math.max(1, Number(r.unit_number || 1));
    const uTitle = cleanText(r.unit_title || `Unit ${uNum}`, 160);
    const uKey = `${subjectId}|${uNum}`;
    let unitId = unitCache.get(uKey);
    if (!unitId) {
      const ex = await query("SELECT id FROM curriculum_units WHERE subject_id=$1 AND unit_number=$2", [subjectId, uNum]);
      if (ex.rows[0]) {
        unitId = ex.rows[0].id;
      } else {
        await query("INSERT INTO curriculum_units (subject_id, unit_number, unit_title) VALUES ($1,$2,$3)", [subjectId, uNum, uTitle]);
        unitId = (await query("SELECT id FROM curriculum_units WHERE subject_id=$1 AND unit_number=$2", [subjectId, uNum])).rows[0].id;
      }
      unitCache.set(uKey, unitId);
    }

    const chKey = `${subjectId}|${chNum}`;
    let chapterId = chapterCache.get(chKey);
    if (!chapterId) {
      const ex = await query("SELECT id FROM curriculum_chapters WHERE subject_id=$1 AND chapter_number=$2", [subjectId, chNum]);
      if (ex.rows[0]) {
        chapterId = ex.rows[0].id;
      } else {
        await query(
          `INSERT INTO curriculum_chapters (unit_id, subject_id, chapter_number, chapter_title, unlock_threshold, is_demo)
           VALUES ($1,$2,$3,$4,70.0,$5)`,
          [unitId, subjectId, chNum, chTitle, ver.is_demo]
        );
        chapterId = (await query("SELECT id FROM curriculum_chapters WHERE subject_id=$1 AND chapter_number=$2", [subjectId, chNum])).rows[0].id;
      }
      chapterCache.set(chKey, chapterId);
    }

    await query(
      `INSERT INTO curriculum_topics (chapter_id, topic_number, topic_title, summary, is_demo)
       VALUES ($1,$2,$3,$4,$5)`,
      [chapterId, tpNum, tpTitle, cleanText(r.summary || "", 1500), ver.is_demo]
    );
    const tpId = (await query("SELECT id FROM curriculum_topics WHERE chapter_id=$1 ORDER BY id DESC LIMIT 1", [chapterId])).rows[0].id;
    if (r.learning_outcome) {
      await query(
        "INSERT INTO curriculum_learning_outcomes (topic_id, outcome_code, outcome_text) VALUES ($1,$2,$3)",
        [tpId, cleanText(r.outcome_code || `LO-${tpId}`, 30), cleanText(r.learning_outcome, 400)]
      );
    }
    importedTopics++;
  }

  await query(
    `INSERT INTO curriculum_import_history (curriculum_version_id, imported_by, filename, row_count, duplicate_count, status)
     VALUES ($1,$2,$3,$4,$5,'committed')`,
    [versionId, req.user.id, cleanText(req.body?.filename || "curriculum.csv", 120), importedTopics, duplicateCount]
  );
  await logAudit(req, {
    action: "CURRICULUM_IMPORTED",
    resourceType: "curriculum_version",
    resourceId: String(versionId),
    severity: "warning",
    details: { importedTopics, duplicateCount },
  });
  res.json({ ok: true, importedTopics, duplicateCount });
});

// Approve / Publish / Rollback curriculum versions
router.patch("/versions/:id/status", requirePerm(PERMISSIONS.CURRICULUM_APPROVE), async (req, res) => {
  const versionId = Number(req.params.id);
  const status = cleanText(req.body?.status, 30);
  if (!["in_review", "approved", "published", "archived", "rolled_back"].includes(status)) {
    return res.status(400).json({ error: "Invalid curriculum status." });
  }
  const ex = await query("SELECT * FROM curriculum_versions WHERE id = $1", [versionId]);
  if (!ex.rows[0]) return res.status(404).json({ error: "Version not found." });

  const now = new Date().toISOString();
  await query(
    `UPDATE curriculum_versions SET approval_status = $1, approved_by = $2,
     published_at = CASE WHEN $1 = 'published' THEN $3 ELSE published_at END
     WHERE id = $4`,
    [status, req.user.id, now, versionId]
  );
  await logAudit(req, {
    action: `CURRICULUM_${status.toUpperCase()}`,
    resourceType: "curriculum_version",
    resourceId: String(versionId),
    severity: "warning",
    details: { label: ex.rows[0].label, status },
  });
  res.json({ ok: true, status });
});

router.get("/imports/history", requirePerm(PERMISSIONS.CURRICULUM_VIEW), async (_req, res) => {
  const { rows } = await query(
    `SELECT h.*, v.label AS version_label, v.board_code, u.full_name AS imported_by_name
     FROM curriculum_import_history h
     LEFT JOIN curriculum_versions v ON v.id = h.curriculum_version_id
     LEFT JOIN users u ON u.id = h.imported_by
     ORDER BY h.id DESC LIMIT 40`
  );
  res.json(rows);
});

export default router;
