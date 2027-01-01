import "dotenv/config";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = __dirname;
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
export const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || path.join(__dirname, "media"));
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(DATA_DIR, "uploads"));

export const config = {
  port: Number(process.env.PORT || 8000),
  nodeEnv: process.env.NODE_ENV || "development",
  dbClient: (process.env.DB_CLIENT || (process.env.DATABASE_URL ? "auto" : "sqlite")).toLowerCase(),
  databaseUrl: process.env.DATABASE_URL || "",
  sqlitePath: path.resolve(process.env.SQLITE_PATH || path.join(DATA_DIR, "curiovault.db")),
  sessionCookieName: "cv_session",
  csrfCookieName: "cv_csrf",
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 24),
  cookieSecure: process.env.COOKIE_SECURE === "true",
  allowedOrigins: (process.env.ALLOWED_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  ollamaUrl: (process.env.OLLAMA_URL || "http://localhost:11434").replace(/\/+$/, ""),
  ollamaModel: process.env.OLLAMA_MODEL || "qwen2.5:7b",
  ollamaTimeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS || 45000),
  ttsProvider: (process.env.TTS_PROVIDER || "auto").toLowerCase(),
  auditSecret: process.env.AUDIT_SECRET || crypto.createHash("sha256").update("curiovault-local-chain-v1").digest("hex"),
  maxStudentUploadBytes: 5 * 1024 * 1024,
  maxTeacherUploadBytes: 10 * 1024 * 1024,
};
