// Shared middleware & service helpers for CurioVault Multi-Board LMS routers.
import { query } from "../db.js";
import { logAudit } from "../audit.js";
import { hasPermission } from "../rbac.js";

export function requirePerm(permission) {
  return (req, res, next) => {
    if (!req.user || !hasPermission(req.user, permission)) {
      logAudit(req, {
        action: "ACCESS_DENIED",
        resourceType: "permission",
        resourceId: `${permission} (${req.originalUrl})`,
        severity: "warning",
        details: {
          requiredPermission: permission,
          actualRole: req.user?.role || "none",
          method: req.method,
        },
      });
      return res.status(403).json({
        error: `Forbidden: Your role (${req.user?.role || "unknown"}) does not have permission '${permission}'.`,
        requiredPermission: permission,
      });
    }
    next();
  };
}

export async function createNotification({ userId, tenantId = 1, eventType, title, body, linkPage = "" }) {
  if (!userId) return;
  try {
    await query(
      `INSERT INTO notifications (tenant_id, user_id, event_type, title, body, link_page, delivery_channel, delivery_status)
       VALUES ($1,$2,$3,$4,$5,$6,'in_app','delivered')`,
      [tenantId || 1, userId, eventType, String(title).slice(0, 140), String(body).slice(0, 600), linkPage]
    );
  } catch (err) {
    console.warn("[NOTIFICATION] Insert failed:", err.message);
  }
}

export async function logAiUsage({ tenantId = 1, userId = null, feature, provider, model = "", tokensEst = 0, status = "ok" }) {
  try {
    await query(
      `INSERT INTO ai_usage_logs (tenant_id, user_id, feature, provider, model, tokens_est, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [tenantId || 1, userId, feature, provider || "local", model, tokensEst, status]
    );
    await query(
      `UPDATE tenant_subscriptions SET ai_credits_used = ai_credits_used + 1 WHERE tenant_id = $1`,
      [tenantId || 1]
    );
  } catch {
    // non-fatal metering
  }
}

export function extractYouTubeVideoId(url) {
  const raw = String(url || "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = parsed.pathname.slice(1).split("/")[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const v = parsed.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const m = parsed.pathname.match(/^\/(embed|shorts|v)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[2];
    }
  } catch {
    return null;
  }
  return null;
}

export function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseCsv(text) {
  const lines = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const rows = lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i] ?? ""; });
    return obj;
  });
  return { headers, rows };
}

export const MISSING_CURRICULUM_MSG =
  "Curriculum not configured. Please contact the authorized curriculum administrator.";
