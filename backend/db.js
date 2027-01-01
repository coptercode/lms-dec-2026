import fs from "node:fs/promises";
import path from "node:path";
import { config, DATA_DIR, MEDIA_DIR, UPLOAD_DIR } from "./config.js";

let backend = null; // "sqlite" | "postgres"
let sqliteDb = null;
let pgPool = null;

export function getDbInfo() {
  return {
    client: backend || config.dbClient,
    location: backend === "postgres" ? "PostgreSQL (DATABASE_URL)" : config.sqlitePath,
  };
}

function toSqliteSql(sql) {
  // Replace $1, $2, ... with ? while ignoring single-quoted string literals.
  const out = [];
  let inStr = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out.push(ch);
      if (inStr && sql[i + 1] === "'") {
        out.push("'");
        i++;
      } else {
        inStr = !inStr;
      }
      continue;
    }
    if (!inStr && ch === "$" && /\d/.test(sql[i + 1] || "")) {
      while (i + 1 < sql.length && /\d/.test(sql[i + 1])) i++;
      out.push("?");
      continue;
    }
    out.push(ch);
  }
  return out.join("");
}

function rewriteSqliteParams(sql, params) {
  // Expand positional $n references in order so reused $1 works properly in SQLite.
  const expanded = [];
  let inStr = false;
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inStr && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inStr = !inStr;
      }
      continue;
    }
    if (!inStr && ch === "$" && /\d/.test(sql[i + 1] || "")) {
      let numStr = "";
      while (i + 1 < sql.length && /\d/.test(sql[i + 1])) {
        numStr += sql[i + 1];
        i++;
      }
      const idx = Number(numStr) - 1;
      expanded.push(params[idx]);
      out += "?";
      continue;
    }
    out += ch;
  }
  return { sql: out, params: expanded };
}

export async function query(sql, params = []) {
  if (backend === "postgres") {
    return pgPool.query(sql, params);
  }
  const normalized = rewriteSqliteParams(sql, params);
  const cleanSql = normalized.sql.trim();
  const stmt = sqliteDb.prepare(cleanSql);
  const isReader = /^(SELECT|PRAGMA|WITH)\b/i.test(cleanSql) || /\bRETURNING\b/i.test(cleanSql);
  const safeParams = normalized.params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    if (p instanceof Date) return p.toISOString();
    return p;
  });
  if (isReader) {
    const rows = stmt.all(...safeParams);
    return { rows, rowCount: rows.length };
  }
  const info = stmt.run(...safeParams);
  return { rows: [], rowCount: info.changes, lastInsertRowid: Number(info.lastInsertRowid) };
}

export async function execRaw(sql) {
  if (backend === "postgres") return pgPool.query(sql);
  return sqliteDb.exec(sql);
}

export async function initDb() {
  await Promise.all([
    fs.mkdir(DATA_DIR, { recursive: true }),
    fs.mkdir(MEDIA_DIR, { recursive: true }),
    fs.mkdir(UPLOAD_DIR, { recursive: true }),
  ]);

  if ((config.dbClient === "postgres" || config.dbClient === "auto") && config.databaseUrl) {
    try {
      const pg = (await import("pg")).default;
      const pool = new pg.Pool({ connectionString: config.databaseUrl, connectionTimeoutMillis: 3000 });
      await pool.query("SELECT 1");
      pgPool = pool;
      backend = "postgres";
    } catch (err) {
      if (config.dbClient === "postgres") throw err;
      console.warn(`[DB] PostgreSQL unavailable (${err.message}); falling back to persistent SQLite at ${config.sqlitePath}`);
    }
  }

  if (!backend) {
    await fs.mkdir(path.dirname(config.sqlitePath), { recursive: true });
    const { DatabaseSync } = await import("node:sqlite");
    sqliteDb = new DatabaseSync(config.sqlitePath);
    sqliteDb.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    backend = "sqlite";
  }

  await runSchema();
  return getDbInfo();
}

async function runSchema() {
  const idCol = backend === "postgres" ? "SERIAL PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
  const nowDefault = backend === "postgres" ? "TIMESTAMPTZ DEFAULT now()" : "TEXT DEFAULT (datetime('now'))";
  const tsCol = backend === "postgres" ? "TIMESTAMPTZ" : "TEXT";

  const tables = [
    `CREATE TABLE IF NOT EXISTS users (
      id ${idCol},
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student','teacher','admin')),
      grade_level TEXT DEFAULT '',
      avatar_color TEXT DEFAULT '#0d9488',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret TEXT,
      mfa_recovery_hashes TEXT DEFAULT '[]',
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until ${tsCol},
      must_change_password INTEGER NOT NULL DEFAULT 0,
      xp INTEGER NOT NULL DEFAULT 0,
      streak_days INTEGER NOT NULL DEFAULT 1,
      last_active_date TEXT,
      created_at ${nowDefault},
      updated_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id ${idCol},
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf_token TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      device_label TEXT,
      created_at ${nowDefault},
      last_seen_at ${nowDefault},
      expires_at ${tsCol} NOT NULL,
      revoked_at ${tsCol}
    )`,
    `CREATE TABLE IF NOT EXISTS mfa_challenges (
      id ${idCol},
      ticket_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ip_address TEXT,
      user_agent TEXT,
      expires_at ${tsCol} NOT NULL,
      used_at ${tsCol}
    )`,
    `CREATE TABLE IF NOT EXISTS courses (
      id ${idCol},
      code TEXT NOT NULL UNIQUE,
      join_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      description TEXT DEFAULT '',
      subject TEXT NOT NULL,
      grade_band TEXT NOT NULL DEFAULT '9-12',
      cover_image TEXT DEFAULT '/images/course-biology.jpg',
      accent_color TEXT DEFAULT '#0d9488',
      teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS enrollments (
      id ${idCol},
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      enrolled_at ${nowDefault},
      UNIQUE(course_id, student_id)
    )`,
    `CREATE TABLE IF NOT EXISTS modules (
      id ${idCol},
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      summary TEXT DEFAULT '',
      position INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS lessons (
      id ${idCol},
      module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      fun_fact TEXT DEFAULT '',
      key_takeaways_json TEXT DEFAULT '[]',
      est_minutes INTEGER NOT NULL DEFAULT 10,
      position INTEGER NOT NULL DEFAULT 1,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS lesson_progress (
      id ${idCol},
      lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      completed_at ${nowDefault},
      UNIQUE(lesson_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS documents (
      id ${idCol},
      title TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      storage_path TEXT,
      mime_type TEXT DEFAULT 'text/plain',
      file_size INTEGER DEFAULT 0,
      sha256_hash TEXT NOT NULL,
      content TEXT NOT NULL,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      visibility TEXT NOT NULL CHECK (visibility IN ('course','private')),
      scan_status TEXT NOT NULL DEFAULT 'clean',
      scan_notes TEXT DEFAULT '',
      audio_url TEXT,
      video_url TEXT,
      audio_script_json TEXT,
      video_scenes_json TEXT,
      study_pack_json TEXT,
      media_provider TEXT,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS assignments (
      id ${idCol},
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL,
      due_date TEXT,
      max_points INTEGER NOT NULL DEFAULT 100,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS submissions (
      id ${idCol},
      assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      response_text TEXT NOT NULL,
      document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
      score INTEGER,
      feedback TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','graded')),
      submitted_at ${nowDefault},
      graded_at ${tsCol},
      graded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(assignment_id, student_id)
    )`,
    `CREATE TABLE IF NOT EXISTS quizzes (
      id ${idCol},
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      pass_score INTEGER NOT NULL DEFAULT 60,
      xp_reward INTEGER NOT NULL DEFAULT 50,
      time_limit_min INTEGER NOT NULL DEFAULT 10,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS quiz_questions (
      id ${idCol},
      quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      prompt TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      explanation TEXT DEFAULT '',
      position INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS quiz_attempts (
      id ${idCol},
      quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      answers_json TEXT NOT NULL,
      score_pct INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      total_count INTEGER NOT NULL,
      passed INTEGER NOT NULL DEFAULT 0,
      xp_earned INTEGER NOT NULL DEFAULT 0,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS discussions (
      id ${idCol},
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES discussions(id) ON DELETE CASCADE,
      title TEXT DEFAULT '',
      body TEXT NOT NULL,
      upvotes INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS announcements (
      id ${idCol},
      course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
      author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','important','urgent')),
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS badges (
      id ${idCol},
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      badge_code TEXT NOT NULL,
      badge_name TEXT NOT NULL,
      badge_desc TEXT NOT NULL,
      earned_at ${nowDefault},
      UNIQUE(user_id, badge_code)
    )`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id ${idCol},
      actor_id INTEGER,
      actor_email TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      resource_type TEXT,
      resource_id TEXT,
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','critical')),
      details_json TEXT DEFAULT '{}',
      ip_address TEXT,
      user_agent TEXT,
      prev_hash TEXT NOT NULL,
      entry_hash TEXT NOT NULL,
      created_at ${nowDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS security_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by INTEGER,
      updated_at ${nowDefault}
    )`,
  ];

  for (const ddl of tables) {
    await execRaw(ddl);
  }
  for (const col of ["users ADD COLUMN board TEXT NOT NULL DEFAULT ''", "users ADD COLUMN approval TEXT NOT NULL DEFAULT 'approved'", "courses ADD COLUMN board TEXT NOT NULL DEFAULT ''"]) {
    try { await execRaw(`ALTER TABLE ${col}`); } catch (e) { if (!/duplicate|exists/i.test(e.message)) throw e; }
  }
}

export async function getSetting(key, fallback) {
  const { rows } = await query("SELECT value FROM security_settings WHERE key = $1", [key]);
  if (!rows[0]) return fallback;
  return rows[0].value;
}

export async function setSetting(key, value, updatedBy = null) {
  const existing = await query("SELECT key FROM security_settings WHERE key = $1", [key]);
  const now = new Date().toISOString();
  if (existing.rows[0]) {
    await query(
      "UPDATE security_settings SET value = $1, updated_by = $2, updated_at = $3 WHERE key = $4",
      [String(value), updatedBy, now, key]
    );
  } else {
    await query(
      "INSERT INTO security_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, $4)",
      [key, String(value), updatedBy, now]
    );
  }
}

export { toSqliteSql };
