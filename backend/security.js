import crypto from "node:crypto";
import path from "node:path";
import { config } from "./config.js";

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

const COMMON_PASSWORDS = new Set([
  "password", "password123", "12345678", "123456789", "qwerty123",
  "admin123", "letmein123", "welcome123", "student123", "teacher123",
  "iloveyou", "abc12345", "pass@123", "changeme",
]);

// ---------- Password Hashing (scrypt + timingSafeEqual) ----------
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(String(password), salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== "string" || !storedHash.startsWith("scrypt$")) {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 6) return false;
  const [, n, r, p, salt, expectedHex] = parts;
  const expected = Buffer.from(expectedHex, "hex");
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(
      String(password),
      salt,
      expected.length,
      { N: Number(n), r: Number(r), p: Number(p) },
      (err, key) => (err ? reject(err) : resolve(key))
    );
  });
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// Dummy hash used to normalize timing when a login email does not exist.
let dummyHashPromise = null;
export async function burnPasswordCheckTime(password) {
  if (!dummyHashPromise) dummyHashPromise = hashPassword("CurioVault!DummyTimingSalt#99");
  const dummy = await dummyHashPromise;
  await verifyPassword(password || "invalid", dummy);
}

export function validatePasswordStrength(password) {
  const p = String(password || "");
  const errors = [];
  if (p.length < 8) errors.push("At least 8 characters long");
  if (p.length > 128) errors.push("No longer than 128 characters");
  if (!/[A-Z]/.test(p)) errors.push("Include at least one uppercase letter");
  if (!/[a-z]/.test(p)) errors.push("Include at least one lowercase letter");
  if (!/[0-9]/.test(p)) errors.push("Include at least one number");
  if (!/[^A-Za-z0-9]/.test(p)) errors.push("Include at least one special character (e.g. ! @ # $)");
  if (COMMON_PASSWORDS.has(p.toLowerCase())) errors.push("Too common — choose a unique passphrase");
  return { valid: errors.length === 0, errors };
}

// ---------- Opaque Token & Hash Helpers ----------
export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ""));
  const bufB = Buffer.from(String(b || ""));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateJoinCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const buf = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) out += chars[buf[i] % chars.length];
  return out;
}

export function generateTempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const bytes = crypto.randomBytes(14);
  let out = "Cv!";
  for (let i = 0; i < 11; i++) out += chars[bytes[i] % chars.length];
  return out + "9";
}

// ---------- RFC 6238 TOTP Two-Factor Authentication ----------
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecret(byteLength = 20) {
  const buf = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function decodeBase32(secret) {
  const clean = String(secret || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function computeTotp(secret, timeStepOffset = 0, stepSeconds = 30) {
  const key = decodeBase32(secret);
  const counter = Math.floor(Date.now() / 1000 / stepSeconds) + timeStepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotp(secret, token) {
  const clean = String(token || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  for (const offset of [-1, 0, 1]) {
    if (safeEqual(computeTotp(secret, offset), clean)) return true;
  }
  return false;
}

export function buildOtpAuthUri(email, secret, issuer = "CurioVault LMS") {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function generateRecoveryCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

// ---------- Cookie Parsing & Formatting ----------
export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  for (const pair of cookieHeader.split(";")) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function setCookie(res, name, value, opts = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${opts.path || "/"}`];
  if (opts.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(opts.maxAge)}`);
  if (opts.httpOnly) parts.push("HttpOnly");
  if (opts.sameSite) parts.push(`SameSite=${opts.sameSite}`);
  if (opts.secure) parts.push("Secure");
  const prev = res.getHeader("Set-Cookie");
  const list = Array.isArray(prev) ? prev : prev ? [String(prev)] : [];
  list.push(parts.join("; "));
  res.setHeader("Set-Cookie", list);
}

export function clearCookie(res, name, opts = {}) {
  setCookie(res, name, "", { ...opts, maxAge: 0 });
}

// ---------- Security Headers Middleware ----------
export function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-XSS-Protection", "0");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "script-src 'self'",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ")
  );
  if (config.cookieSecure) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  res.removeHeader("X-Powered-By");
  next();
}

// ---------- Origin / CORS Guard ----------
export function corsGuard(req, res, next) {
  const origin = req.get("origin");
  if (origin) {
    const isAllowed =
      config.allowedOrigins.includes(origin) ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (isAllowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    } else if (req.method !== "GET" && req.method !== "HEAD") {
      return res.status(403).json({ error: "Cross-origin request blocked by security policy" });
    }
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
}

// ---------- Sliding-Window Rate Limiter ----------
const buckets = new Map();
setInterval(() => {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [k, stamps] of buckets.entries()) {
    const fresh = stamps.filter((t) => t > cutoff);
    if (fresh.length === 0) buckets.delete(k);
    else buckets.set(k, fresh);
  }
}, 5 * 60 * 1000).unref();

export function createRateLimiter({ name, windowMs, max, message, keyFn }) {
  return (req, res, next) => {
    const now = Date.now();
    const id = keyFn ? keyFn(req) : req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${name}:${id}`;
    const start = now - windowMs;
    const stamps = (buckets.get(key) || []).filter((t) => t > start);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - stamps.length - 1)));
    if (stamps.length >= max) {
      const retryAfter = Math.ceil((stamps[0] + windowMs - now) / 1000);
      res.setHeader("Retry-After", String(Math.max(1, retryAfter)));
      return res.status(429).json({
        error: message || "Too many requests. Please slow down and try again.",
        retryAfterSeconds: Math.max(1, retryAfter),
      });
    }
    stamps.push(now);
    buckets.set(key, stamps);
    next();
  };
}

// ---------- Path Containment & File Upload Validation ----------
export function assertSafePath(baseDir, candidatePath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(candidatePath);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error("Blocked unsafe file path outside storage boundary");
  }
  return resolvedTarget;
}

export function sanitizeFilename(name) {
  const base = path.basename(String(name || "document.txt")).replace(/[\r\n\0]/g, "");
  return base.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 120) || "document.txt";
}

const ALLOWED_EXTENSIONS = new Set([".txt", ".md", ".pdf", ".docx"]);

export function validateUploadedFile(file, maxBytes) {
  if (!file) return { ok: false, error: "Choose a file to upload" };
  if (file.size === 0) return { ok: false, error: "Uploaded file is empty" };
  if (file.size > maxBytes) {
    return { ok: false, error: `File exceeds limit (${Math.round(maxBytes / 1024 / 1024)} MB max)` };
  }
  const safeName = sanitizeFilename(file.originalname);
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { ok: false, error: "Only .txt, .md, .pdf, and .docx files are allowed" };
  }
  const buf = file.buffer;
  // Magic-byte verification prevents disguised executables (.exe renamed to .pdf)
  if (ext === ".pdf") {
    const header = buf.subarray(0, 5).toString("latin1");
    if (header !== "%PDF-") {
      return { ok: false, error: "Security check failed: file signature does not match PDF format" };
    }
  } else if (ext === ".docx") {
    if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b || (buf[2] !== 0x03 && buf[2] !== 0x05)) {
      return { ok: false, error: "Security check failed: file signature does not match DOCX/ZIP format" };
    }
  } else if (ext === ".txt" || ext === ".md") {
    const sample = buf.subarray(0, Math.min(buf.length, 4096));
    if (sample.includes(0x00)) {
      return { ok: false, error: "Security check failed: binary data detected inside text file" };
    }
  }
  return { ok: true, safeName, ext, sha256: sha256Hex(buf) };
}

export function scanExtractedText(text) {
  const warnings = [];
  const patterns = [
    { re: /<script[\s>]/i, label: "Embedded script tag detected" },
    { re: /javascript\s*:/i, label: "JavaScript URI scheme detected" },
    { re: /on(error|load|click|mouseover)\s*=/i, label: "Inline HTML event handler detected" },
    { re: /(powershell\s+-enc|cmd\.exe\s+\/c|eval\s*\()/i, label: "Suspicious executable snippet detected" },
  ];
  for (const p of patterns) {
    if (p.re.test(text)) warnings.push(p.label);
  }
  // Always strip control chars except newline/tab
  const cleaned = String(text || "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim();
  const status = warnings.length > 0 ? "flagged" : "clean";
  return { cleaned, status, warnings };
}

// ---------- Validation & Escaping Helpers ----------
export function isEmail(val) {
  const s = String(val || "").trim();
  return s.length >= 5 && s.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

export function cleanText(val, maxLen = 500) {
  return String(val ?? "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim()
    .slice(0, maxLen);
}

export function escapeXml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function csvCell(val) {
  let s = String(val ?? "");
  // Defend against CSV spreadsheet formula injection (=, +, -, @, \t, \r)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

export function parseDeviceLabel(userAgent) {
  const ua = String(userAgent || "");
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";
  else if (/curl/i.test(ua)) browser = "CLI Client";
  else if (/node|fetch/i.test(ua)) browser = "API Client";

  let os = "Device";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad/i.test(ua)) os = "iOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return `${browser} on ${os}`;
}

export function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.ip || req.socket?.remoteAddress || "unknown")
    .split(",")[0]
    .trim()
    .replace(/^::ffff:/, "");
}
