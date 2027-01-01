// Safe, idempotent, non-destructive database migrations for CurioVault Multi-Board LMS.
// Preserves all existing data across both SQLite and PostgreSQL.
import { query, execRaw, getDbInfo } from "./db.js";

async function sqliteTableHasColumn(table, column) {
  const { rows } = await query(`PRAGMA table_info(${table})`);
  return rows.some((r) => r.name === column);
}

async function pgTableHasColumn(table, column) {
  const { rows } = await query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`,
    [table, column]
  );
  return rows.length > 0;
}

async function addColumnIfMissing(client, table, column, definitionSql) {
  const exists = client === "postgres"
    ? await pgTableHasColumn(table, column)
    : await sqliteTableHasColumn(table, column);
  if (!exists) {
    await execRaw(`ALTER TABLE ${table} ADD COLUMN ${column} ${definitionSql}`);
  }
}

async function migrateUsersRoleCheck(client) {
  if (client === "postgres") {
    try {
      await execRaw(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check`);
      await execRaw(
        `ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('student','parent','teacher','coordinator','school_admin','content_admin','super_admin','support_agent','admin'))`
      );
    } catch (err) {
      console.warn("[MIGRATE] PG role constraint update note:", err.message);
    }
    return;
  }

  // SQLite: inspect table DDL to see if new roles are already allowed
  const { rows } = await query(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`);
  const ddl = rows[0]?.sql || "";
  if (ddl.includes("content_admin") && ddl.includes("super_admin") && ddl.includes("school_admin")) {
    return;
  }

  console.log("[MIGRATE] Upgrading SQLite users table role CHECK constraint to support all 8 LMS roles (preserving all existing rows)...");
  await execRaw("PRAGMA foreign_keys = OFF;");
  await execRaw("BEGIN TRANSACTION;");
  try {
    await execRaw(`CREATE TABLE users_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student','parent','teacher','coordinator','school_admin','content_admin','super_admin','support_agent','admin')),
      grade_level TEXT DEFAULT '',
      avatar_color TEXT DEFAULT '#0d9488',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret TEXT,
      mfa_recovery_hashes TEXT DEFAULT '[]',
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      xp INTEGER NOT NULL DEFAULT 0,
      streak_days INTEGER NOT NULL DEFAULT 1,
      last_active_date TEXT,
      tenant_id INTEGER DEFAULT 1,
      school_id INTEGER DEFAULT 1,
      board_code TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      class_level INTEGER,
      stream_name TEXT DEFAULT '',
      section_name TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      preferred_language TEXT DEFAULT 'en',
      ai_quota_monthly INTEGER DEFAULT 100,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )`);
    await execRaw(`INSERT INTO users_new
      (id, email, full_name, password_hash, role, grade_level, avatar_color, status,
       mfa_enabled, mfa_secret, mfa_recovery_hashes, failed_login_attempts, locked_until,
       must_change_password, xp, streak_days, last_active_date, created_at, updated_at)
      SELECT
       id, email, full_name, password_hash, role, grade_level, avatar_color, status,
       mfa_enabled, mfa_secret, mfa_recovery_hashes, failed_login_attempts, locked_until,
       must_change_password, xp, streak_days, last_active_date, created_at, updated_at
      FROM users`);
    await execRaw("DROP TABLE users");
    await execRaw("ALTER TABLE users_new RENAME TO users");
    await execRaw("COMMIT;");
  } catch (err) {
    await execRaw("ROLLBACK;");
    throw err;
  } finally {
    await execRaw("PRAGMA foreign_keys = ON;");
  }
}

export async function runMigrations() {
  const { client } = getDbInfo();
  const idCol = client === "postgres" ? "SERIAL PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  const nowDefault = client === "postgres" ? "TIMESTAMPTZ DEFAULT now()" : "TEXT DEFAULT (datetime('now'))";
  const tsCol = client === "postgres" ? "TIMESTAMPTZ" : "TEXT";
  const realCol = client === "postgres" ? "DOUBLE PRECISION" : "REAL";

  await migrateUsersRoleCheck(client);

  // Add tenant/curriculum columns safely to existing tables if missing
  await addColumnIfMissing(client, "users", "tenant_id", "INTEGER DEFAULT 1");
  await addColumnIfMissing(client, "users", "school_id", "INTEGER DEFAULT 1");
  await addColumnIfMissing(client, "users", "board_code", "TEXT DEFAULT ''");
  await addColumnIfMissing(client, "users", "academic_year", "TEXT DEFAULT ''");
  await addColumnIfMissing(client, "users", "class_level", "INTEGER");
  await addColumnIfMissing(client, "users", "stream_name", "TEXT DEFAULT ''");
  await addColumnIfMissing(client, "users", "section_name", "TEXT DEFAULT ''");
  await addColumnIfMissing(client, "users", "phone", "TEXT DEFAULT ''");
  await addColumnIfMissing(client, "users", "preferred_language", "TEXT DEFAULT 'en'");
  await addColumnIfMissing(client, "users", "ai_quota_monthly", "INTEGER DEFAULT 100");

  await addColumnIfMissing(client, "courses", "tenant_id", "INTEGER DEFAULT 1");
  await addColumnIfMissing(client, "courses", "board_code", "TEXT DEFAULT ''");
  await addColumnIfMissing(client, "courses", "academic_year", "TEXT DEFAULT ''");
  await addColumnIfMissing(client, "courses", "class_level", "INTEGER");
  await addColumnIfMissing(client, "courses", "stream_name", "TEXT DEFAULT ''");

  await addColumnIfMissing(client, "assignments", "tenant_id", "INTEGER DEFAULT 1");
  await addColumnIfMissing(client, "assignments", "assignment_type", "TEXT DEFAULT 'homework'");
  await addColumnIfMissing(client, "assignments", "rubric_json", "TEXT DEFAULT '[]'");
  await addColumnIfMissing(client, "assignments", "attachment_resource_id", "INTEGER");
  await addColumnIfMissing(client, "assignments", "allow_resubmit", "INTEGER DEFAULT 1");
  await addColumnIfMissing(client, "assignments", "board_code", "TEXT DEFAULT ''");
  await addColumnIfMissing(client, "assignments", "class_level", "INTEGER");

  await addColumnIfMissing(client, "submissions", "attachment_path", "TEXT");
  await addColumnIfMissing(client, "submissions", "attachment_name", "TEXT");
  await addColumnIfMissing(client, "submissions", "is_draft", "INTEGER DEFAULT 0");
  await addColumnIfMissing(client, "submissions", "revision_requested", "INTEGER DEFAULT 0");

  await addColumnIfMissing(client, "audit_logs", "tenant_id", "INTEGER DEFAULT 1");

  const tables = [
    // ---------- TENANTS, SCHOOLS & CAMPUSES ----------
    `CREATE TABLE IF NOT EXISTS tenants (
      id ${idCol},
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      plan_code TEXT NOT NULL DEFAULT 'school_standard',
      status TEXT NOT NULL DEFAULT 'active',
      seat_limit INTEGER NOT NULL DEFAULT 500,
      storage_limit_mb INTEGER NOT NULL DEFAULT 10240,
      ai_credits_monthly INTEGER NOT NULL DEFAULT 2000,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS schools (
      id ${idCol},
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      board_codes_json TEXT NOT NULL DEFAULT '["TN_STATE","CBSE"]',
      city TEXT DEFAULT '',
      state TEXT DEFAULT '',
      contact_email TEXT DEFAULT '',
      contact_phone TEXT DEFAULT '',
      logo_url TEXT DEFAULT '',
      settings_json TEXT DEFAULT '{}',
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS campuses (
      id ${idCol},
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      address TEXT DEFAULT '',
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS academic_years (
      id ${idCol},
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 0,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS boards (
      id ${idCol},
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      supported_classes_json TEXT NOT NULL,
      official_website TEXT DEFAULT '',
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS school_classes (
      id ${idCol},
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      academic_year TEXT NOT NULL,
      board_code TEXT NOT NULL,
      class_level INTEGER NOT NULL,
      stream_name TEXT DEFAULT '',
      section_name TEXT NOT NULL DEFAULT 'A',
      class_teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      room_label TEXT DEFAULT '',
      created_at ${nowDefault},
      UNIQUE(school_id, academic_year, board_code, class_level, stream_name, section_name)
    )`,
    `CREATE TABLE IF NOT EXISTS guardian_links (
      id ${idCol},
      tenant_id INTEGER NOT NULL DEFAULT 1,
      parent_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      relationship TEXT NOT NULL DEFAULT 'Parent / Guardian',
      consent_verified INTEGER NOT NULL DEFAULT 1,
      consent_date ${nowDefault},
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(parent_id, student_id)
    )`,
    `CREATE TABLE IF NOT EXISTS teacher_allocations (
      id ${idCol},
      tenant_id INTEGER NOT NULL DEFAULT 1,
      school_id INTEGER NOT NULL DEFAULT 1,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      school_class_id INTEGER REFERENCES school_classes(id) ON DELETE CASCADE,
      board_code TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      class_level INTEGER NOT NULL,
      section_name TEXT DEFAULT 'A',
      subject_name TEXT NOT NULL,
      created_at ${nowDefault}
    )`,

    // ---------- MULTI-BOARD CURRICULUM ENGINE ----------
    `CREATE TABLE IF NOT EXISTS curriculum_versions (
      id ${idCol},
      board_code TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      class_level INTEGER NOT NULL,
      stream_name TEXT DEFAULT '',
      version_number INTEGER NOT NULL DEFAULT 1,
      label TEXT NOT NULL,
      official_source_name TEXT DEFAULT '',
      source_reference_url TEXT DEFAULT '',
      import_date TEXT DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'demo' CHECK (verification_status IN ('demo','unverified','verified')),
      approval_status TEXT NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft','in_review','approved','published','archived','rolled_back')),
      is_demo INTEGER NOT NULL DEFAULT 1,
      notes TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      published_at ${tsCol},
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS curriculum_subjects (
      id ${idCol},
      curriculum_version_id INTEGER NOT NULL REFERENCES curriculum_versions(id) ON DELETE CASCADE,
      board_code TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      class_level INTEGER NOT NULL,
      stream_name TEXT DEFAULT '',
      subject_code TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      language_medium TEXT NOT NULL DEFAULT 'English',
      is_compulsory INTEGER NOT NULL DEFAULT 1,
      description TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS curriculum_papers (
      id ${idCol},
      subject_id INTEGER NOT NULL REFERENCES curriculum_subjects(id) ON DELETE CASCADE,
      paper_code TEXT DEFAULT '',
      paper_name TEXT NOT NULL,
      component_type TEXT DEFAULT 'theory',
      position INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS curriculum_units (
      id ${idCol},
      subject_id INTEGER NOT NULL REFERENCES curriculum_subjects(id) ON DELETE CASCADE,
      paper_id INTEGER REFERENCES curriculum_papers(id) ON DELETE SET NULL,
      unit_number INTEGER NOT NULL DEFAULT 1,
      unit_title TEXT NOT NULL,
      description TEXT DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS curriculum_chapters (
      id ${idCol},
      unit_id INTEGER REFERENCES curriculum_units(id) ON DELETE SET NULL,
      subject_id INTEGER NOT NULL REFERENCES curriculum_subjects(id) ON DELETE CASCADE,
      chapter_number INTEGER NOT NULL DEFAULT 1,
      chapter_title TEXT NOT NULL,
      description TEXT DEFAULT '',
      prerequisite_chapter_id INTEGER,
      unlock_threshold ${realCol} NOT NULL DEFAULT 70.0,
      is_demo INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS curriculum_topics (
      id ${idCol},
      chapter_id INTEGER NOT NULL REFERENCES curriculum_chapters(id) ON DELETE CASCADE,
      topic_number INTEGER NOT NULL DEFAULT 1,
      topic_title TEXT NOT NULL,
      summary TEXT DEFAULT '',
      key_concepts_json TEXT DEFAULT '[]',
      worked_examples_json TEXT DEFAULT '[]',
      estimated_minutes INTEGER NOT NULL DEFAULT 25,
      is_demo INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS curriculum_learning_outcomes (
      id ${idCol},
      topic_id INTEGER NOT NULL REFERENCES curriculum_topics(id) ON DELETE CASCADE,
      outcome_code TEXT DEFAULT '',
      outcome_text TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS curriculum_import_history (
      id ${idCol},
      curriculum_version_id INTEGER REFERENCES curriculum_versions(id) ON DELETE SET NULL,
      imported_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      filename TEXT DEFAULT '',
      row_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      error_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'preview',
      snapshot_json TEXT DEFAULT '{}',
      created_at ${nowDefault}
    )`,

    // ---------- OFFICIAL AI VIDEO STUDIO & LIBRARY (ADMIN-CONTROLLED) ----------
    `CREATE TABLE IF NOT EXISTS official_videos (
      id ${idCol},
      title TEXT NOT NULL,
      board_code TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      class_level INTEGER NOT NULL,
      stream_name TEXT DEFAULT '',
      subject_id INTEGER REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
      chapter_id INTEGER REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
      topic_id INTEGER REFERENCES curriculum_topics(id) ON DELETE SET NULL,
      subject_name TEXT DEFAULT '',
      chapter_title TEXT DEFAULT '',
      topic_title TEXT DEFAULT '',
      input_method TEXT NOT NULL CHECK (input_method IN ('curriculum','pdf','pptx','manual_text','upload')),
      source_filename TEXT DEFAULT '',
      source_text TEXT DEFAULT '',
      source_meta_json TEXT DEFAULT '{}',
      language TEXT NOT NULL DEFAULT 'en',
      target_duration_sec INTEGER NOT NULL DEFAULT 180,
      explanation_level TEXT NOT NULL DEFAULT 'standard',
      animation_style TEXT NOT NULL DEFAULT 'educational_diagram',
      voice_profile TEXT NOT NULL DEFAULT 'maya',
      custom_instructions TEXT DEFAULT '',
      lesson_plan_json TEXT,
      scenes_json TEXT,
      transcript TEXT DEFAULT '',
      captions_vtt TEXT DEFAULT '',
      video_storage_path TEXT DEFAULT '',
      video_url TEXT DEFAULT '',
      audio_url TEXT DEFAULT '',
      duration_actual_sec ${realCol} DEFAULT 0,
      file_size INTEGER DEFAULT 0,
      ai_provider TEXT DEFAULT '',
      tts_provider TEXT DEFAULT '',
      prompt_version TEXT DEFAULT 'cv-video-v2',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','generating','ready_for_review','editing','approved','scheduled','published','archived','failed')),
      version_number INTEGER NOT NULL DEFAULT 1,
      scheduled_for ${tsCol},
      published_at ${tsCol},
      review_notes TEXT DEFAULT '',
      rejection_reason TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${nowDefault},
      updated_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS official_video_versions (
      id ${idCol},
      video_id INTEGER NOT NULL REFERENCES official_videos(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      change_note TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS generation_jobs (
      id ${idCol},
      job_type TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','retrying','failed','completed','review-required','published')),
      progress_pct INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 2,
      payload_json TEXT DEFAULT '{}',
      result_json TEXT DEFAULT '{}',
      error_message TEXT DEFAULT '',
      dedupe_key TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      started_at ${tsCol},
      completed_at ${tsCol},
      created_at ${nowDefault}
    )`,

    // ---------- CENTRALIZED DIGITAL CONTENT LIBRARY ----------
    `CREATE TABLE IF NOT EXISTS content_resources (
      id ${idCol},
      tenant_id INTEGER DEFAULT 1,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      resource_type TEXT NOT NULL DEFAULT 'pdf',
      board_code TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      class_level INTEGER,
      stream_name TEXT DEFAULT '',
      subject_id INTEGER REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
      chapter_id INTEGER REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
      topic_id INTEGER REFERENCES curriculum_topics(id) ON DELETE SET NULL,
      original_filename TEXT DEFAULT '',
      storage_path TEXT DEFAULT '',
      external_url TEXT DEFAULT '',
      mime_type TEXT DEFAULT '',
      file_size INTEGER DEFAULT 0,
      sha256_hash TEXT DEFAULT '',
      extracted_text TEXT DEFAULT '',
      metadata_json TEXT DEFAULT '{}',
      scan_status TEXT NOT NULL DEFAULT 'clean',
      scan_notes TEXT DEFAULT '',
      license_info TEXT DEFAULT '',
      download_allowed INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','approved','published','archived')),
      version_number INTEGER NOT NULL DEFAULT 1,
      review_notes TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      published_at ${tsCol},
      created_at ${nowDefault},
      updated_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS content_requests (
      id ${idCol},
      tenant_id INTEGER DEFAULT 1,
      request_type TEXT NOT NULL CHECK (request_type IN ('correction','new_video','new_material','curriculum_issue')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      board_code TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      class_level INTEGER,
      subject_name TEXT DEFAULT '',
      chapter_title TEXT DEFAULT '',
      topic_title TEXT DEFAULT '',
      target_resource_type TEXT DEFAULT '',
      target_resource_id INTEGER,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','rejected')),
      resolution_note TEXT DEFAULT '',
      requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${nowDefault},
      updated_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS youtube_references (
      id ${idCol},
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      youtube_url TEXT NOT NULL,
      youtube_video_id TEXT NOT NULL,
      board_code TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      class_level INTEGER,
      subject_id INTEGER REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
      chapter_id INTEGER REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
      topic_id INTEGER REFERENCES curriculum_topics(id) ON DELETE SET NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      approval_status TEXT NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending','approved','disabled')),
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${nowDefault},
      updated_at ${nowDefault}
    )`,

    // ---------- TOPIC PROGRESS & STRICT >70% PROGRESSION ----------
    `CREATE TABLE IF NOT EXISTS topic_progress (
      id ${idCol},
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      topic_id INTEGER NOT NULL REFERENCES curriculum_topics(id) ON DELETE CASCADE,
      chapter_id INTEGER REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
      video_watched_pct ${realCol} NOT NULL DEFAULT 0,
      last_position_sec ${realCol} NOT NULL DEFAULT 0,
      notes_read INTEGER NOT NULL DEFAULT 0,
      practice_completed INTEGER NOT NULL DEFAULT 0,
      is_bookmarked INTEGER NOT NULL DEFAULT 0,
      updated_at ${nowDefault},
      UNIQUE(user_id, topic_id)
    )`,
    `CREATE TABLE IF NOT EXISTS chapter_unlocks (
      id ${idCol},
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      chapter_id INTEGER NOT NULL REFERENCES curriculum_chapters(id) ON DELETE CASCADE,
      prerequisite_chapter_id INTEGER REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
      assessment_id INTEGER,
      attempt_id INTEGER,
      score_pct_exact ${realCol},
      earned_marks ${realCol},
      total_marks ${realCol},
      state TEXT NOT NULL DEFAULT 'LOCKED' CHECK (state IN ('LOCKED','ELIGIBLE','OVERRIDE_PENDING','UNLOCKED','REVOKED')),
      override_id INTEGER,
      unlocked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      unlocked_at ${tsCol},
      updated_at ${nowDefault},
      UNIQUE(student_id, chapter_id)
    )`,
    `CREATE TABLE IF NOT EXISTS chapter_override_requests (
      id ${idCol},
      tenant_id INTEGER DEFAULT 1,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id INTEGER REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
      topic_id INTEGER REFERENCES curriculum_topics(id) ON DELETE SET NULL,
      assessment_id INTEGER,
      original_score_exact ${realCol} NOT NULL,
      target_chapter_id INTEGER NOT NULL REFERENCES curriculum_chapters(id) ON DELETE CASCADE,
      reason_code TEXT NOT NULL,
      evidence_text TEXT NOT NULL,
      requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','revoked')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT DEFAULT '',
      reviewed_at ${tsCol},
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS chapter_override_history (
      id ${idCol},
      override_request_id INTEGER REFERENCES chapter_override_requests(id) ON DELETE SET NULL,
      student_id INTEGER NOT NULL,
      target_chapter_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      previous_state TEXT DEFAULT '',
      new_state TEXT DEFAULT '',
      original_score_exact ${realCol},
      actor_id INTEGER,
      actor_role TEXT DEFAULT '',
      note TEXT DEFAULT '',
      created_at ${nowDefault}
    )`,

    // ---------- ENHANCED ASSESSMENT & EXAMINATION ENGINE (12 TYPES) ----------
    `CREATE TABLE IF NOT EXISTS assessments (
      id ${idCol},
      tenant_id INTEGER DEFAULT 1,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      assessment_type TEXT NOT NULL DEFAULT 'topic_assessment' CHECK (assessment_type IN ('practice','topic_assessment','chapter_test','unit_test','midterm','final_exam','mock_exam')),
      board_code TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      class_level INTEGER,
      subject_id INTEGER REFERENCES curriculum_subjects(id) ON DELETE SET NULL,
      chapter_id INTEGER REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
      topic_id INTEGER REFERENCES curriculum_topics(id) ON DELETE SET NULL,
      unlocks_chapter_id INTEGER REFERENCES curriculum_chapters(id) ON DELETE SET NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 20,
      attempt_limit INTEGER NOT NULL DEFAULT 3,
      randomize_questions INTEGER NOT NULL DEFAULT 0,
      is_restricted_exam INTEGER NOT NULL DEFAULT 0,
      pass_threshold_strict ${realCol} NOT NULL DEFAULT 70.0,
      total_marks ${realCol} NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','closed')),
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS assessment_questions (
      id ${idCol},
      assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      question_type TEXT NOT NULL CHECK (question_type IN ('single_mcq','multiple_select','true_false','fill_blank','matching','ordering','numerical','short_answer','long_answer','diagram_based','case_based','assertion_reason')),
      prompt TEXT NOT NULL,
      options_json TEXT DEFAULT '[]',
      answer_key_json TEXT NOT NULL,
      explanation TEXT DEFAULT '',
      case_context TEXT DEFAULT '',
      diagram_caption TEXT DEFAULT '',
      marks ${realCol} NOT NULL DEFAULT 1,
      position INTEGER NOT NULL DEFAULT 1,
      difficulty TEXT DEFAULT 'medium',
      board_code TEXT DEFAULT '',
      class_level INTEGER,
      subject_id INTEGER,
      topic_id INTEGER
    )`,
    `CREATE TABLE IF NOT EXISTS assessment_attempts (
      id ${idCol},
      assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      responses_json TEXT DEFAULT '{}',
      item_scores_json TEXT DEFAULT '{}',
      earned_marks ${realCol} DEFAULT 0,
      total_marks ${realCol} DEFAULT 0,
      score_pct_exact ${realCol} DEFAULT 0,
      requires_manual_grading INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','submitted','awaiting_grading','finalized')),
      started_at ${nowDefault},
      submitted_at ${tsCol},
      finalized_at ${tsCol},
      graded_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    )`,

    // ---------- AI PERSONAL TUTOR HISTORY ----------
    `CREATE TABLE IF NOT EXISTS tutor_messages (
      id ${idCol},
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      board_code TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      class_level INTEGER,
      subject_id INTEGER,
      chapter_id INTEGER,
      topic_id INTEGER,
      mode TEXT NOT NULL DEFAULT 'explain_simply',
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'fallback',
      citations_json TEXT DEFAULT '[]',
      provider TEXT DEFAULT '',
      created_at ${nowDefault}
    )`,

    // ---------- ATTENDANCE, TIMETABLE, CALENDAR & LIVE CLASSES ----------
    `CREATE TABLE IF NOT EXISTS attendance_records (
      id ${idCol},
      tenant_id INTEGER NOT NULL DEFAULT 1,
      school_id INTEGER NOT NULL DEFAULT 1,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_role TEXT NOT NULL DEFAULT 'student',
      board_code TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      class_level INTEGER,
      section_name TEXT DEFAULT 'A',
      subject_name TEXT DEFAULT '',
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('present','absent','late','excused')),
      remarks TEXT DEFAULT '',
      marked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at ${nowDefault},
      UNIQUE(user_id, attendance_date, subject_name)
    )`,
    `CREATE TABLE IF NOT EXISTS attendance_history (
      id ${idCol},
      attendance_record_id INTEGER REFERENCES attendance_records(id) ON DELETE SET NULL,
      user_id INTEGER NOT NULL,
      attendance_date TEXT NOT NULL,
      old_status TEXT DEFAULT '',
      new_status TEXT NOT NULL,
      reason TEXT DEFAULT '',
      changed_by INTEGER,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS timetable_entries (
      id ${idCol},
      tenant_id INTEGER NOT NULL DEFAULT 1,
      school_id INTEGER NOT NULL DEFAULT 1,
      academic_year TEXT NOT NULL,
      board_code TEXT NOT NULL,
      class_level INTEGER NOT NULL,
      section_name TEXT NOT NULL DEFAULT 'A',
      day_of_week TEXT NOT NULL,
      period_number INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      room TEXT DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS academic_calendar_events (
      id ${idCol},
      tenant_id INTEGER NOT NULL DEFAULT 1,
      school_id INTEGER NOT NULL DEFAULT 1,
      academic_year TEXT NOT NULL,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK (event_type IN ('holiday','exam','term_start','term_end','event')),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS live_classes (
      id ${idCol},
      tenant_id INTEGER NOT NULL DEFAULT 1,
      school_id INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      board_code TEXT DEFAULT '',
      academic_year TEXT DEFAULT '',
      class_level INTEGER,
      section_name TEXT DEFAULT 'A',
      subject_name TEXT DEFAULT '',
      teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      meeting_provider TEXT NOT NULL DEFAULT 'unconfigured',
      meeting_id TEXT DEFAULT '',
      meeting_url TEXT DEFAULT '',
      scheduled_start TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 45,
      join_policy TEXT NOT NULL DEFAULT 'enrolled_only',
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','completed','cancelled')),
      created_at ${nowDefault}
    )`,

    // ---------- NOTIFICATIONS ----------
    `CREATE TABLE IF NOT EXISTS notifications (
      id ${idCol},
      tenant_id INTEGER DEFAULT 1,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_page TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      delivery_channel TEXT NOT NULL DEFAULT 'in_app',
      delivery_status TEXT NOT NULL DEFAULT 'delivered',
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      in_app INTEGER NOT NULL DEFAULT 1,
      email_enabled INTEGER NOT NULL DEFAULT 0,
      sms_enabled INTEGER NOT NULL DEFAULT 0,
      whatsapp_enabled INTEGER NOT NULL DEFAULT 0,
      digest_mode TEXT NOT NULL DEFAULT 'instant',
      updated_at ${nowDefault}
    )`,

    // ---------- SUBSCRIPTIONS, BILLING, AI USAGE & SUPPORT ----------
    `CREATE TABLE IF NOT EXISTS subscription_plans (
      id ${idCol},
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      target_type TEXT NOT NULL CHECK (target_type IN ('learner','family','school','institution','addon')),
      price_inr INTEGER NOT NULL DEFAULT 0,
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      seat_limit INTEGER NOT NULL DEFAULT 1,
      storage_limit_mb INTEGER NOT NULL DEFAULT 512,
      ai_credits_monthly INTEGER NOT NULL DEFAULT 100,
      features_json TEXT DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS tenant_subscriptions (
      id ${idCol},
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      plan_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','active','past_due','cancelled','paused')),
      seat_limit INTEGER NOT NULL DEFAULT 500,
      storage_limit_mb INTEGER NOT NULL DEFAULT 10240,
      ai_credits_monthly INTEGER NOT NULL DEFAULT 2000,
      ai_credits_used INTEGER NOT NULL DEFAULT 0,
      current_period_start TEXT,
      current_period_end TEXT,
      payment_provider TEXT NOT NULL DEFAULT 'not_configured',
      updated_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS invoices (
      id ${idCol},
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      invoice_number TEXT NOT NULL UNIQUE,
      amount_inr INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid','refunded','void','requires_provider')),
      description TEXT DEFAULT '',
      issued_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id ${idCol},
      tenant_id INTEGER DEFAULT 1,
      user_id INTEGER,
      feature TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT DEFAULT '',
      tokens_est INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ok',
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS support_tickets (
      id ${idCol},
      tenant_id INTEGER DEFAULT 1,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'general',
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
      resolution_note TEXT DEFAULT '',
      created_at ${nowDefault},
      updated_at ${nowDefault}
    )`,
  ];

  for (const ddl of tables) {
    await execRaw(ddl);
  }

  // Create helpful indexes safely
  const indexes = [
    "CREATE INDEX IF NOT EXISTS idx_curr_subjects_lookup ON curriculum_subjects (board_code, academic_year, class_level)",
    "CREATE INDEX IF NOT EXISTS idx_curr_chapters_subject ON curriculum_chapters (subject_id, chapter_number)",
    "CREATE INDEX IF NOT EXISTS idx_curr_topics_chapter ON curriculum_topics (chapter_id, topic_number)",
    "CREATE INDEX IF NOT EXISTS idx_official_videos_status ON official_videos (status, board_code, class_level)",
    "CREATE INDEX IF NOT EXISTS idx_content_resources_status ON content_resources (status, board_code, class_level)",
    "CREATE INDEX IF NOT EXISTS idx_chapter_unlocks_student ON chapter_unlocks (student_id, chapter_id)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, is_read)",
    "CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance_records (tenant_id, attendance_date)",
    "CREATE INDEX IF NOT EXISTS idx_users_tenant_role ON users (tenant_id, role)",
  ];
  for (const idx of indexes) {
    await execRaw(idx);
  }
}
