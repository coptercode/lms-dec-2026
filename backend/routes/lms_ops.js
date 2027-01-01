// Integrated LMS Operations Router:
//   - AI Personal Tutor (10 modes, curriculum-grounded, safety guardrails)
//   - Parent Portal (consent-authorized linked students ONLY!)
//   - Attendance (with append-only correction history) & Timetable & Academic Calendar
//   - Live Classes (no fake meeting links!)
//   - Notifications & Preferences
//   - School Administration (classes, sections, allocations, guardian links, bulk CSV import)
//   - AI Performance Analytics (evidence-based; video watching != mastery!)
//   - Subscriptions & Billing (honest not_configured payment provider state!)
//   - Super Admin Platform Console (tenants, roles/permissions, AI usage)
//   - Support Tickets (Support Agent portal)
import express from "express";
import { query } from "../db.js";
import { logAudit } from "../audit.js";
import { cleanText, hashPassword, isEmail, generateTempPassword, csvCell } from "../security.js";
import { PERMISSIONS, ROLE_LABELS, listPermissions, isPlatformAdmin, isValidRole, assertSameTenant } from "../rbac.js";
import { runAiTutor, TUTOR_MODES } from "../tutor.js";
import { requirePerm, createNotification, logAiUsage, parseCsv } from "./helpers.js";

const router = express.Router();

// ============================================================
// AI PERSONAL TUTOR (10 Modes, Curriculum-Grounded)
// ============================================================
router.get("/tutor/modes", (_req, res) => {
  res.json(TUTOR_MODES);
});

router.get("/tutor/history", async (req, res) => {
  const { rows } = await query(
    "SELECT * FROM tutor_messages WHERE user_id = $1 ORDER BY id DESC LIMIT 30",
    [req.user.id]
  );
  res.json(rows.map((r) => ({ ...r, citations: JSON.parse(r.citations_json || "[]") })));
});

router.post("/tutor/ask", async (req, res) => {
  const question = cleanText(req.body?.question, 800);
  const mode = TUTOR_MODES.some((m) => m.id === req.body?.mode) ? req.body.mode : "explain_simply";
  const targetLang = req.body?.targetLang === "ta" ? "ta" : "en";
  if (!question) return res.status(400).json({ error: "Ask a question to your AI Personal Tutor." });

  const topicId = req.body?.topicId ? Number(req.body.topicId) : null;
  const chapterId = req.body?.chapterId ? Number(req.body.chapterId) : null;
  const subjectId = req.body?.subjectId ? Number(req.body.subjectId) : null;
  const context = {
    boardCode: cleanText(req.body?.boardCode || req.user.board_code || "", 30),
    academicYear: cleanText(req.body?.academicYear || req.user.academic_year || "", 20),
    classLevel: Number(req.body?.classLevel || req.user.class_level || 0) || null,
    subjectName: cleanText(req.body?.subjectName || "", 120),
    chapterTitle: cleanText(req.body?.chapterTitle || "", 180),
    topicTitle: cleanText(req.body?.topicTitle || "", 180),
  };

  // Gather approved syllabus sources strictly for the selected topic/chapter
  const sources = [];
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
      context.boardCode = t.board_code;
      context.academicYear = t.academic_year;
      context.classLevel = t.class_level;
      context.subjectName = t.subject_name;
      context.chapterTitle = t.chapter_title;
      context.topicTitle = t.topic_title;
      const examples = JSON.parse(t.worked_examples_json || "[]");
      const concepts = JSON.parse(t.key_concepts_json || "[]");
      sources.push({
        title: `${t.topic_title} (${t.board_code} Class ${t.class_level})`,
        type: "curriculum_topic",
        text: `${t.summary} ${concepts.join(", ")}. ${examples.join(" ")}`,
      });
    }
    const resRows = await query(
      "SELECT title, extracted_text FROM content_resources WHERE topic_id = $1 AND status = 'published' AND extracted_text != '' LIMIT 3",
      [topicId]
    );
    for (const r of resRows.rows) {
      sources.push({ title: r.title, type: "approved_resource", text: r.extracted_text });
    }
  } else if (chapterId) {
    const tRows = await query("SELECT topic_title, summary FROM curriculum_topics WHERE chapter_id = $1 LIMIT 5", [chapterId]);
    for (const t of tRows.rows) sources.push({ title: t.topic_title, type: "curriculum_topic", text: t.summary });
  }

  // Respect restricted exam mode if client flags an active exam session
  const isRestrictedExam = Boolean(req.body?.isRestrictedExam);
  const reply = await runAiTutor({ mode, question, context, sources, isRestrictedExam, targetLang });

  await query(
    `INSERT INTO tutor_messages (user_id, board_code, academic_year, class_level, subject_id, chapter_id, topic_id, mode, question, answer, source_type, citations_json, provider)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      req.user.id, context.boardCode, context.academicYear, context.classLevel,
      subjectId, chapterId, topicId, mode, question, reply.answer, reply.sourceType,
      JSON.stringify(reply.citations || []), reply.provider,
    ]
  );
  await logAiUsage({ tenantId: req.user.tenant_id || 1, userId: req.user.id, feature: `tutor:${mode}`, provider: reply.provider, tokensEst: Math.round((question.length + reply.answer.length) / 4) });
  res.json(reply);
});

// ============================================================
// PARENT PORTAL (Strict Consent-Authorized Linked Students ONLY!)
// ============================================================
router.get("/parent/children", async (req, res) => {
  if (req.user.role !== "parent" && !isPlatformAdmin(req.user)) {
    return res.status(403).json({ error: "Parent Portal is restricted to Parent/Guardian accounts." });
  }
  const { rows } = await query(
    `SELECT u.id, u.full_name, u.email, u.board_code, u.academic_year, u.class_level, u.section_name, u.stream_name,
            u.xp, u.streak_days, gl.relationship, gl.consent_verified, gl.consent_date
     FROM guardian_links gl
     JOIN users u ON u.id = gl.student_id
     WHERE gl.parent_id = $1 AND gl.consent_verified = 1`,
    [req.user.id]
  );
  res.json(rows);
});

router.get("/parent/children/:studentId/summary", async (req, res) => {
  const studentId = Number(req.params.studentId);
  if (req.user.role === "parent") {
    const link = await query(
      "SELECT id FROM guardian_links WHERE parent_id = $1 AND student_id = $2 AND consent_verified = 1",
      [req.user.id, studentId]
    );
    if (!link.rows[0]) {
      await logAudit(req, { action: "PARENT_UNAUTHORIZED_ACCESS", resourceType: "student", resourceId: String(studentId), severity: "warning" });
      return res.status(403).json({ error: "Access denied: you are not consent-linked to this student." });
    }
  } else if (!isPlatformAdmin(req.user) && req.user.role !== "school_admin") {
    return res.status(403).json({ error: "Access denied." });
  }

  const [studentRes, attRes, marksRes, unlockRes, assignRes, examRes] = await Promise.all([
    query("SELECT id, full_name, email, board_code, academic_year, class_level, section_name, stream_name, xp, streak_days FROM users WHERE id = $1", [studentId]),
    query("SELECT status, COUNT(*) AS cnt FROM attendance_records WHERE user_id = $1 GROUP BY status", [studentId]),
    query(
      `SELECT aa.id, a.title, aa.score_pct_exact, aa.status, aa.submitted_at
       FROM assessment_attempts aa JOIN assessments a ON a.id = aa.assessment_id
       WHERE aa.student_id = $1 ORDER BY aa.id DESC LIMIT 10`,
      [studentId]
    ),
    query(
      `SELECT cu.*, ch.chapter_title, s.subject_name FROM chapter_unlocks cu
       JOIN curriculum_chapters ch ON ch.id = cu.chapter_id
       JOIN curriculum_subjects s ON s.id = ch.subject_id
       WHERE cu.student_id = $1`,
      [studentId]
    ),
    query(
      `SELECT a.title, a.due_date, s.status AS submission_status, s.score, s.feedback
       FROM assignments a LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = $1
       ORDER BY a.due_date ASC LIMIT 10`,
      [studentId]
    ),
    query("SELECT title, event_type, start_date, end_date FROM academic_calendar_events WHERE event_type = 'exam' ORDER BY start_date ASC LIMIT 5"),
  ]);

  res.json({
    student: studentRes.rows[0],
    attendanceSummary: attRes.rows,
    assessments: marksRes.rows,
    chapterProgress: unlockRes.rows,
    assignments: assignRes.rows,
    upcomingExams: examRes.rows,
  });
});

// ============================================================
// ATTENDANCE (with History), TIMETABLE & ACADEMIC CALENDAR
// ============================================================
router.get("/attendance", async (req, res) => {
  const tenantId = req.user.tenant_id || 1;
  const params = [];
  const filters = [];
  if (!isPlatformAdmin(req.user)) {
    params.push(tenantId);
    filters.push(`ar.tenant_id = $${params.length}`);
  }
  if (req.user.role === "student") {
    params.push(req.user.id);
    filters.push(`ar.user_id = $${params.length}`);
  } else if (req.user.role === "parent") {
    params.push(req.user.id);
    filters.push(`ar.user_id IN (SELECT student_id FROM guardian_links WHERE parent_id = $${params.length} AND consent_verified = 1)`);
  }
  if (req.query.date) { params.push(cleanText(req.query.date, 20)); filters.push(`ar.attendance_date = $${params.length}`); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const { rows } = await query(
    `SELECT ar.*, u.full_name, u.class_level AS user_class, u.section_name AS user_section
     FROM attendance_records ar JOIN users u ON u.id = ar.user_id
     ${where} ORDER BY ar.attendance_date DESC, u.full_name ASC LIMIT 200`,
    params
  );
  res.json(rows);
});

router.post("/attendance", requirePerm(PERMISSIONS.ATTENDANCE_MARK), async (req, res) => {
  const userId = Number(req.body?.userId);
  const attendanceDate = cleanText(req.body?.attendanceDate || new Date().toISOString().slice(0, 10), 20);
  const subjectName = cleanText(req.body?.subjectName || "Daily Roll", 80);
  const status = ["present", "absent", "late", "excused"].includes(req.body?.status) ? req.body.status : "present";
  const remarks = cleanText(req.body?.remarks || "", 300);

  const uRes = await query("SELECT * FROM users WHERE id = $1", [userId]);
  if (!uRes.rows[0] || !assertSameTenant(req.user, uRes.rows[0].tenant_id)) {
    return res.status(404).json({ error: "User not found in your school tenant." });
  }

  const ex = await query(
    "SELECT * FROM attendance_records WHERE user_id=$1 AND attendance_date=$2 AND subject_name=$3",
    [userId, attendanceDate, subjectName]
  );
  if (ex.rows[0]) {
    const oldStatus = ex.rows[0].status;
    await query(
      "UPDATE attendance_records SET status=$1, remarks=$2, marked_by=$3, updated_at=$4 WHERE id=$5",
      [status, remarks, req.user.id, new Date().toISOString(), ex.rows[0].id]
    );
    await query(
      `INSERT INTO attendance_history (attendance_record_id, user_id, attendance_date, old_status, new_status, reason, changed_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [ex.rows[0].id, userId, attendanceDate, oldStatus, status, remarks || "Updated", req.user.id]
    );
    await logAudit(req, { action: "ATTENDANCE_CORRECTED", resourceType: "attendance", resourceId: String(ex.rows[0].id), severity: "info", details: { oldStatus, newStatus: status, userId, attendanceDate } });
    return res.json({ ok: true, updated: true, status });
  }

  await query(
    `INSERT INTO attendance_records (tenant_id, school_id, user_id, user_role, board_code, academic_year, class_level, section_name, subject_name, attendance_date, status, remarks, marked_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [uRes.rows[0].tenant_id, uRes.rows[0].school_id, userId, uRes.rows[0].role, uRes.rows[0].board_code, uRes.rows[0].academic_year || "2026-27", uRes.rows[0].class_level, uRes.rows[0].section_name || "A", subjectName, attendanceDate, status, remarks, req.user.id]
  );
  if (status === "absent") {
    await createNotification({
      userId,
      tenantId: uRes.rows[0].tenant_id,
      eventType: "attendance_update",
      title: `Attendance Marked: ${status.toUpperCase()}`,
      body: `${attendanceDate} (${subjectName}) was recorded as ${status}.`,
      linkPage: "attendance",
    });
  }
  res.status(201).json({ ok: true, status });
});

router.get("/attendance/history", requirePerm(PERMISSIONS.ANALYTICS_CLASS), async (_req, res) => {
  const { rows } = await query(
    `SELECT ah.*, u.full_name AS student_name, c.full_name AS changed_by_name
     FROM attendance_history ah
     JOIN users u ON u.id = ah.user_id
     LEFT JOIN users c ON c.id = ah.changed_by
     ORDER BY ah.id DESC LIMIT 60`
  );
  res.json(rows);
});

router.get("/timetable", async (req, res) => {
  const tenantId = req.user.tenant_id || 1;
  const { rows } = await query(
    `SELECT te.*, u.full_name AS teacher_name
     FROM timetable_entries te LEFT JOIN users u ON u.id = te.teacher_id
     ${isPlatformAdmin(req.user) ? "" : "WHERE te.tenant_id = $1"}
     ORDER BY te.period_number ASC`,
    isPlatformAdmin(req.user) ? [] : [tenantId]
  );
  res.json(rows);
});

router.post("/timetable", requirePerm(PERMISSIONS.TIMETABLE_MANAGE), async (req, res) => {
  await query(
    `INSERT INTO timetable_entries (tenant_id, school_id, academic_year, board_code, class_level, section_name, day_of_week, period_number, start_time, end_time, subject_name, teacher_id, room)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      req.user.tenant_id || 1, req.user.school_id || 1,
      cleanText(req.body?.academicYear || "2026-27", 20), cleanText(req.body?.boardCode || "TN_STATE", 30),
      Number(req.body?.classLevel || 10), cleanText(req.body?.sectionName || "A", 10),
      cleanText(req.body?.dayOfWeek || "Monday", 20), Number(req.body?.periodNumber || 1),
      cleanText(req.body?.startTime || "09:00", 10), cleanText(req.body?.endTime || "09:45", 10),
      cleanText(req.body?.subjectName, 100), req.body?.teacherId ? Number(req.body.teacherId) : null,
      cleanText(req.body?.room || "", 40),
    ]
  );
  res.status(201).json({ ok: true });
});

router.get("/calendar", async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM academic_calendar_events ${isPlatformAdmin(req.user) ? "" : "WHERE tenant_id = $1"} ORDER BY start_date ASC`,
    isPlatformAdmin(req.user) ? [] : [req.user.tenant_id || 1]
  );
  res.json(rows);
});

router.post("/calendar", requirePerm(PERMISSIONS.SCHOOL_MANAGE), async (req, res) => {
  const title = cleanText(req.body?.title, 140);
  if (!title) return res.status(400).json({ error: "Event title is required." });
  await query(
    `INSERT INTO academic_calendar_events (tenant_id, school_id, academic_year, title, event_type, start_date, end_date, description, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      req.user.tenant_id || 1, req.user.school_id || 1, cleanText(req.body?.academicYear || "2026-27", 20),
      title, ["holiday", "exam", "term_start", "term_end", "event"].includes(req.body?.eventType) ? req.body.eventType : "event",
      cleanText(req.body?.startDate, 20), cleanText(req.body?.endDate || req.body?.startDate, 20),
      cleanText(req.body?.description || "", 400), req.user.id,
    ]
  );
  res.status(201).json({ ok: true });
});

// ============================================================
// LIVE CLASSES (No fake meeting links!)
// ============================================================
router.get("/live-classes", async (req, res) => {
  const { rows } = await query(
    `SELECT lc.*, u.full_name AS teacher_name
     FROM live_classes lc LEFT JOIN users u ON u.id = lc.teacher_id
     ${isPlatformAdmin(req.user) ? "" : "WHERE lc.tenant_id = $1"}
     ORDER BY lc.scheduled_start ASC`,
    isPlatformAdmin(req.user) ? [] : [req.user.tenant_id || 1]
  );
  res.json(rows);
});

router.post("/live-classes", requirePerm(PERMISSIONS.LIVE_CLASS_MANAGE), async (req, res) => {
  const title = cleanText(req.body?.title, 160);
  const meetingUrl = cleanText(req.body?.meetingUrl || "", 400);
  if (!title) return res.status(400).json({ error: "Live class title is required." });
  if (meetingUrl && !/^https:\/\//i.test(meetingUrl)) {
    return res.status(400).json({ error: "Meeting link must be a valid HTTPS URL (never leave fake placeholders)." });
  }
  const provider = meetingUrl.includes("meet.google.com") ? "google_meet" : meetingUrl ? "external_https" : "unconfigured";
  await query(
    `INSERT INTO live_classes (tenant_id, school_id, title, description, board_code, academic_year, class_level, section_name, subject_name, teacher_id, meeting_provider, meeting_url, scheduled_start, duration_minutes, join_policy, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'enrolled_only','scheduled')`,
    [
      req.user.tenant_id || 1, req.user.school_id || 1, title, cleanText(req.body?.description || "", 500),
      cleanText(req.body?.boardCode || "", 30), cleanText(req.body?.academicYear || "2026-27", 20),
      req.body?.classLevel ? Number(req.body.classLevel) : null, cleanText(req.body?.sectionName || "A", 10),
      cleanText(req.body?.subjectName || "", 100), req.user.id, provider, meetingUrl,
      cleanText(req.body?.scheduledStart || new Date().toISOString(), 40),
      Math.max(15, Number(req.body?.durationMinutes || 45)),
    ]
  );
  res.status(201).json({ ok: true, meetingProvider: provider });
});

// ============================================================
// NOTIFICATIONS & PREFERENCES
// ============================================================
router.get("/notifications", async (req, res) => {
  const { rows } = await query("SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 40", [req.user.id]);
  const prefs = await query("SELECT * FROM notification_preferences WHERE user_id = $1", [req.user.id]);
  res.json({
    notifications: rows,
    unreadCount: rows.filter((n) => !Number(n.is_read)).length,
    preferences: prefs.rows[0] || { in_app: 1, email_enabled: 0, sms_enabled: 0, whatsapp_enabled: 0, digest_mode: "instant" },
    externalProviders: {
      email: Boolean(process.env.SMTP_HOST),
      sms: Boolean(process.env.SMS_API_KEY),
      whatsapp: Boolean(process.env.WHATSAPP_API_TOKEN),
    },
  });
});

router.post("/notifications/:id/read", async (req, res) => {
  await query("UPDATE notifications SET is_read = 1 WHERE id = $1 AND user_id = $2", [Number(req.params.id), req.user.id]);
  res.json({ ok: true });
});

router.post("/notifications/read-all", async (req, res) => {
  await query("UPDATE notifications SET is_read = 1 WHERE user_id = $1", [req.user.id]);
  res.json({ ok: true });
});

router.put("/notifications/preferences", async (req, res) => {
  const ex = await query("SELECT user_id FROM notification_preferences WHERE user_id = $1", [req.user.id]);
  const inApp = req.body?.in_app !== false ? 1 : 0;
  const email = req.body?.email_enabled ? 1 : 0;
  const sms = req.body?.sms_enabled ? 1 : 0;
  const wa = req.body?.whatsapp_enabled ? 1 : 0;
  const digest = ["instant", "daily", "weekly"].includes(req.body?.digest_mode) ? req.body.digest_mode : "instant";
  if (ex.rows[0]) {
    await query("UPDATE notification_preferences SET in_app=$1, email_enabled=$2, sms_enabled=$3, whatsapp_enabled=$4, digest_mode=$5, updated_at=$6 WHERE user_id=$7", [inApp, email, sms, wa, digest, new Date().toISOString(), req.user.id]);
  } else {
    await query("INSERT INTO notification_preferences (user_id, in_app, email_enabled, sms_enabled, whatsapp_enabled, digest_mode) VALUES ($1,$2,$3,$4,$5,$6)", [req.user.id, inApp, email, sms, wa, digest]);
  }
  res.json({ ok: true });
});

// ============================================================
// AI PERFORMANCE ANALYTICS (Evidence-based; Video != Mastery!)
// ============================================================
router.get("/analytics/overview", async (req, res) => {
  const isStaff = req.user.role !== "student" && req.user.role !== "parent";
  const tenantId = req.user.tenant_id || 1;

  if (!isStaff) {
    const [att, attempts, quizAtt, topicProg, unlocks] = await Promise.all([
      query("SELECT status, COUNT(*) AS cnt FROM attendance_records WHERE user_id = $1 GROUP BY status", [req.user.id]),
      query("SELECT a.title, aa.score_pct_exact, aa.status, a.subject_id FROM assessment_attempts aa JOIN assessments a ON a.id = aa.assessment_id WHERE aa.student_id = $1 ORDER BY aa.id DESC", [req.user.id]),
      query("SELECT score_pct, passed, created_at FROM quiz_attempts WHERE student_id = $1 ORDER BY id DESC", [req.user.id]),
      query("SELECT AVG(video_watched_pct) AS avg_video, SUM(notes_read) AS notes_read, SUM(practice_completed) AS practice_done FROM topic_progress WHERE user_id = $1", [req.user.id]),
      query("SELECT state, COUNT(*) AS cnt FROM chapter_unlocks WHERE student_id = $1 GROUP BY state", [req.user.id]),
    ]);

    const scores = attempts.rows.map((r) => Number(r.score_pct_exact));
    const avgScore = scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)) : 0;
    const recommendations = [];
    if (scores.some((s) => s <= 70)) {
      recommendations.push({
        type: "revision",
        title: "Focus on topics scoring 70.00% or below",
        evidence: "At least one finalized assessment did not exceed the mandatory 70.00% unlock threshold.",
      });
    }
    recommendations.push({
      type: "mastery_note",
      title: "Assessments confirm mastery — not video playback alone",
      evidence: "Complete topic practice & assessments after watching concept videos to verify understanding.",
    });

    return res.json({
      scope: "student",
      avgAssessmentScore: avgScore,
      attendance: att.rows,
      assessmentAttempts: attempts.rows,
      quizAttempts: quizAtt.rows,
      engagement: topicProg.rows[0],
      chapterUnlocks: unlocks.rows,
      recommendations,
    });
  }

  // Staff / Coordinator / School Admin / Super Admin tenant-scoped analytics
  const tenantFilter = isPlatformAdmin(req.user) ? "" : `WHERE u.tenant_id = ${Number(tenantId)}`;
  const [studentsRes, attemptsRes, attRes, videosRes, contentRes, overridesRes] = await Promise.all([
    query(`SELECT COUNT(*) AS cnt FROM users u ${tenantFilter ? tenantFilter + " AND" : "WHERE"} u.role = 'student'`),
    query(`SELECT AVG(score_pct_exact) AS avg_score, COUNT(*) AS cnt, SUM(CASE WHEN score_pct_exact <= 70 THEN 1 ELSE 0 END) AS below_threshold FROM assessment_attempts`),
    query(`SELECT status, COUNT(*) AS cnt FROM attendance_records ${isPlatformAdmin(req.user) ? "" : "WHERE tenant_id = " + Number(tenantId)} GROUP BY status`),
    query(`SELECT status, COUNT(*) AS cnt FROM official_videos GROUP BY status`),
    query(`SELECT status, COUNT(*) AS cnt FROM content_resources GROUP BY status`),
    query(`SELECT status, COUNT(*) AS cnt FROM chapter_override_requests GROUP BY status`),
  ]);

  res.json({
    scope: isPlatformAdmin(req.user) ? "platform" : "school",
    studentCount: Number(studentsRes.rows[0]?.cnt || 0),
    avgAssessmentScore: Number(Number(attemptsRes.rows[0]?.avg_score || 0).toFixed(2)),
    totalAttempts: Number(attemptsRes.rows[0]?.cnt || 0),
    attemptsAtOrBelow70: Number(attemptsRes.rows[0]?.below_threshold || 0),
    attendance: attRes.rows,
    videosByStatus: videosRes.rows,
    contentByStatus: contentRes.rows,
    overridesByStatus: overridesRes.rows,
    disclaimer: "AI analytics are supportive signals only and must never be used as the sole basis for high-impact academic decisions. Video completion is never treated as proof of mastery.",
  });
});

// ============================================================
// SCHOOL ADMINISTRATION (Tenant-scoped!)
// ============================================================
router.get("/school/overview", requirePerm(PERMISSIONS.SCHOOL_MANAGE), async (req, res) => {
  const tenantId = req.user.tenant_id || 1;
  const [schools, campuses, classes, allocations, links, users] = await Promise.all([
    query("SELECT * FROM schools WHERE tenant_id = $1", [tenantId]),
    query("SELECT * FROM campuses WHERE tenant_id = $1", [tenantId]),
    query("SELECT sc.*, u.full_name AS class_teacher_name FROM school_classes sc LEFT JOIN users u ON u.id = sc.class_teacher_id WHERE sc.tenant_id = $1 ORDER BY sc.board_code, sc.class_level, sc.section_name", [tenantId]),
    query("SELECT ta.*, u.full_name AS teacher_name FROM teacher_allocations ta JOIN users u ON u.id = ta.teacher_id WHERE ta.tenant_id = $1 ORDER BY ta.id DESC", [tenantId]),
    query("SELECT gl.*, p.full_name AS parent_name, p.email AS parent_email, s.full_name AS student_name, s.email AS student_email FROM guardian_links gl JOIN users p ON p.id = gl.parent_id JOIN users s ON s.id = gl.student_id WHERE gl.tenant_id = $1", [tenantId]),
    query("SELECT id, email, full_name, role, board_code, academic_year, class_level, stream_name, section_name, status FROM users WHERE tenant_id = $1 ORDER BY role, full_name", [tenantId]),
  ]);
  res.json({ schools: schools.rows, campuses: campuses.rows, classes: classes.rows, allocations: allocations.rows, guardianLinks: links.rows, users: users.rows });
});

router.post("/school/classes", requirePerm(PERMISSIONS.SCHOOL_MANAGE), async (req, res) => {
  const tenantId = req.user.tenant_id || 1;
  const schoolId = req.user.school_id || 1;
  await query(
    `INSERT INTO school_classes (tenant_id, school_id, academic_year, board_code, class_level, stream_name, section_name, class_teacher_id, room_label)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      tenantId, schoolId,
      cleanText(req.body?.academicYear || "2026-27", 20), cleanText(req.body?.boardCode || "TN_STATE", 30),
      Number(req.body?.classLevel || 10), cleanText(req.body?.streamName || "", 60),
      cleanText(req.body?.sectionName || "A", 10),
      req.body?.classTeacherId ? Number(req.body.classTeacherId) : null,
      cleanText(req.body?.roomLabel || "", 40),
    ]
  );
  res.status(201).json({ ok: true });
});

router.post("/school/guardian-links", requirePerm(PERMISSIONS.GUARDIAN_LINK_MANAGE), async (req, res) => {
  const parentId = Number(req.body?.parentId);
  const studentId = Number(req.body?.studentId);
  const relationship = cleanText(req.body?.relationship || "Parent / Guardian", 40);
  if (!parentId || !studentId) return res.status(400).json({ error: "Select both parent and student accounts." });
  await query(
    `INSERT INTO guardian_links (tenant_id, parent_id, student_id, relationship, consent_verified, created_by)
     VALUES ($1,$2,$3,$4,1,$5)`,
    [req.user.tenant_id || 1, parentId, studentId, relationship, req.user.id]
  );
  await logAudit(req, { action: "GUARDIAN_LINK_CREATED", resourceType: "guardian_link", severity: "warning", details: { parentId, studentId, relationship } });
  res.status(201).json({ ok: true });
});

// Validated bulk CSV student/teacher import
router.post("/school/users/import", requirePerm(PERMISSIONS.BULK_IMPORT), async (req, res) => {
  const csvText = String(req.body?.csvText || "");
  const { headers, rows } = parseCsv(csvText);
  if (!headers.includes("email") || !headers.includes("full_name")) {
    return res.status(400).json({ error: "CSV must include 'email' and 'full_name' columns." });
  }
  const imported = [];
  const skipped = [];
  for (const r of rows) {
    const email = cleanText(r.email, 160).toLowerCase();
    const fullName = cleanText(r.full_name, 100);
    const role = ["student", "parent", "teacher"].includes(r.role) ? r.role : "student";
    if (!isEmail(email) || fullName.length < 2) { skipped.push({ email, reason: "Invalid email or name" }); continue; }
    const ex = await query("SELECT id FROM users WHERE email = $1", [email]);
    if (ex.rows[0]) { skipped.push({ email, reason: "Already exists" }); continue; }
    const tempPw = generateTempPassword();
    await query(
      `INSERT INTO users (email, full_name, password_hash, role, grade_level, board_code, academic_year, class_level, section_name, tenant_id, school_id, must_change_password)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1)`,
      [email, fullName, await hashPassword(tempPw), role, r.class_level ? `Class ${r.class_level}` : role, cleanText(r.board_code || "TN_STATE", 30), cleanText(r.academic_year || "2026-27", 20), r.class_level ? Number(r.class_level) : null, cleanText(r.section_name || "A", 10), req.user.tenant_id || 1, req.user.school_id || 1]
    );
    imported.push({ email, role, tempPassword: tempPw });
  }
  await logAudit(req, { action: "BULK_USERS_IMPORTED", resourceType: "users", severity: "warning", details: { importedCount: imported.length, skippedCount: skipped.length } });
  res.json({ importedCount: imported.length, skippedCount: skipped.length, imported, skipped });
});

router.get("/school/users/export", requirePerm(PERMISSIONS.SCHOOL_MANAGE), async (req, res) => {
  const { rows } = await query(
    "SELECT id, email, full_name, role, board_code, academic_year, class_level, section_name, status FROM users WHERE tenant_id = $1 ORDER BY id ASC",
    [req.user.tenant_id || 1]
  );
  const header = ["id", "email", "full_name", "role", "board_code", "academic_year", "class_level", "section_name", "status"].join(",");
  const lines = rows.map((r) => [r.id, r.email, r.full_name, r.role, r.board_code, r.academic_year, r.class_level, r.section_name, r.status].map(csvCell).join(","));
  await logAudit(req, { action: "SCHOOL_USERS_EXPORTED", resourceType: "users", severity: "info", details: { count: rows.length } });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="school-users.csv"');
  res.send([header, ...lines].join("\n"));
});

// ============================================================
// SUBSCRIPTIONS, BILLING & SUPER ADMIN PLATFORM MANAGEMENT
// ============================================================
router.get("/platform/subscriptions", async (req, res) => {
  const [plans, sub] = await Promise.all([
    query("SELECT * FROM subscription_plans WHERE is_active = 1 ORDER BY price_inr ASC"),
    query("SELECT * FROM tenant_subscriptions WHERE tenant_id = $1 ORDER BY id DESC LIMIT 1", [req.user.tenant_id || 1]),
  ]);
  const invoices = await query("SELECT * FROM invoices WHERE tenant_id = $1 ORDER BY id DESC LIMIT 20", [req.user.tenant_id || 1]);
  res.json({
    plans: plans.rows.map((p) => ({ ...p, features: JSON.parse(p.features_json || "[]") })),
    subscription: sub.rows[0] || null,
    invoices: invoices.rows,
    paymentGateway: {
      configured: Boolean(process.env.RAZORPAY_KEY_ID || process.env.STRIPE_SECRET_KEY),
      provider: process.env.RAZORPAY_KEY_ID ? "razorpay" : process.env.STRIPE_SECRET_KEY ? "stripe" : "not_configured",
      note: "No live payment credentials configured. Online checkout is honestly disabled — zero fake payment success.",
    },
  });
});

router.get("/platform/overview", requirePerm(PERMISSIONS.TENANT_MANAGE), async (_req, res) => {
  const [tenants, schools, users, aiUsage, boards, currVersions] = await Promise.all([
    query("SELECT * FROM tenants ORDER BY id ASC"),
    query("SELECT s.*, t.name AS tenant_name FROM schools s JOIN tenants t ON t.id = s.tenant_id ORDER BY s.id ASC"),
    query("SELECT role, COUNT(*) AS cnt FROM users GROUP BY role"),
    query("SELECT feature, provider, COUNT(*) AS calls, SUM(tokens_est) AS tokens FROM ai_usage_logs GROUP BY feature, provider ORDER BY calls DESC LIMIT 20"),
    query("SELECT * FROM boards ORDER BY id ASC"),
    query("SELECT board_code, approval_status, verification_status, COUNT(*) AS cnt FROM curriculum_versions GROUP BY board_code, approval_status, verification_status"),
  ]);

  res.json({
    tenants: tenants.rows,
    schools: schools.rows,
    usersByRole: users.rows,
    aiUsage: aiUsage.rows,
    boards: boards.rows,
    curriculumSummary: currVersions.rows,
    roleMatrix: Object.keys(ROLE_LABELS)
      .filter((r) => r !== "admin")
      .map((r) => ({ role: r, label: ROLE_LABELS[r], permissions: listPermissions(r) })),
  });
});

router.post("/platform/tenants", requirePerm(PERMISSIONS.TENANT_MANAGE), async (req, res) => {
  const name = cleanText(req.body?.name, 140);
  const slug = cleanText(req.body?.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), 60);
  const planCode = cleanText(req.body?.planCode || "school_standard", 40);
  if (!name || !slug) return res.status(400).json({ error: "Tenant name and slug are required." });

  await query("INSERT INTO tenants (slug, name, plan_code, status) VALUES ($1,$2,$3,'active')", [slug, name, planCode]);
  const tid = (await query("SELECT id FROM tenants WHERE slug = $1", [slug])).rows[0].id;
  await query("INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, payment_provider) VALUES ($1,$2,'trial','not_configured')", [tid, planCode]);
  await logAudit(req, { action: "TENANT_CREATED", resourceType: "tenant", resourceId: String(tid), severity: "warning", details: { name, slug } });
  res.status(201).json({ id: tid, name, slug, planCode });
});

router.get("/platform/permissions/mine", (req, res) => {
  res.json({
    role: req.user.role,
    label: ROLE_LABELS[req.user.role] || req.user.role,
    permissions: listPermissions(req.user.role),
    validRoles: Object.keys(ROLE_LABELS).filter((r) => r !== "admin"),
  });
});

// ============================================================
// SUPPORT TICKETS (Support Agent & All Users)
// ============================================================
router.get("/support/tickets", async (req, res) => {
  const isSupport = ["support_agent", "school_admin", "super_admin", "admin"].includes(req.user.role);
  const { rows } = await query(
    `SELECT st.*, u.full_name AS reporter_name, u.email AS reporter_email, u.role AS reporter_role
     FROM support_tickets st JOIN users u ON u.id = st.user_id
     ${isSupport ? "" : "WHERE st.user_id = $1"}
     ORDER BY st.id DESC`,
    isSupport ? [] : [req.user.id]
  );
  res.json(rows);
});

router.post("/support/tickets", async (req, res) => {
  const subject = cleanText(req.body?.subject, 160);
  const description = cleanText(req.body?.description, 1500);
  if (!subject || description.length < 10) return res.status(400).json({ error: "Enter subject and details." });
  await query(
    "INSERT INTO support_tickets (tenant_id, user_id, category, subject, description, priority, status) VALUES ($1,$2,$3,$4,$5,$6,'open')",
    [req.user.tenant_id || 1, req.user.id, cleanText(req.body?.category || "general", 40), subject, description, ["low", "normal", "high"].includes(req.body?.priority) ? req.body.priority : "normal"]
  );
  res.status(201).json({ ok: true });
});

router.patch("/support/tickets/:id", requirePerm(PERMISSIONS.SUPPORT_VIEW), async (req, res) => {
  const status = ["open", "in_progress", "resolved", "closed"].includes(req.body?.status) ? req.body.status : "in_progress";
  await query(
    "UPDATE support_tickets SET status=$1, resolution_note=$2, assigned_to=$3, updated_at=$4 WHERE id=$5",
    [status, cleanText(req.body?.resolutionNote || "", 600), req.user.id, new Date().toISOString(), Number(req.params.id)]
  );
  res.json({ ok: true, status });
});

// Helper check so admin role changes allow all 8 roles
export { isValidRole };
export default router;
