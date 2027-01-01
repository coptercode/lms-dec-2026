import crypto from "node:crypto";
import { query } from "./db.js";
import { config } from "./config.js";
import { clientIp } from "./security.js";

const GENESIS_HASH = "0".repeat(64);

function computeEntryHash(prevHash, entry) {
  const payload = JSON.stringify({
    prevHash,
    actorId: entry.actorId ?? null,
    actorEmail: entry.actorEmail || "",
    actorRole: entry.actorRole || "",
    action: entry.action,
    resourceType: entry.resourceType || "",
    resourceId: entry.resourceId || "",
    severity: entry.severity || "info",
    details: entry.detailsJson || "{}",
    ip: entry.ipAddress || "",
    createdAt: entry.createdAt,
  });
  return crypto.createHmac("sha256", config.auditSecret).update(payload).digest("hex");
}

let writeQueue = Promise.resolve();

export function logAudit(req, {
  actor = null,
  action,
  resourceType = "",
  resourceId = "",
  severity = "info",
  details = {},
  createdAt = new Date().toISOString(),
}) {
  // Serialize appends so the SHA-256 hash chain stays strictly linear.
  writeQueue = writeQueue.then(async () => {
    try {
      const last = await query("SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1");
      const prevHash = last.rows[0]?.entry_hash || GENESIS_HASH;
      const actorObj = actor || req?.user || null;
      const detailsJson = JSON.stringify(details || {}).slice(0, 2000);
      const ipAddress = req ? clientIp(req) : "system";
      const userAgent = req ? String(req.get("user-agent") || "").slice(0, 240) : "CurioVault-Engine";
      const entry = {
        actorId: actorObj?.id ?? null,
        actorEmail: actorObj?.email || details?.email || "anonymous",
        actorRole: actorObj?.role || "anonymous",
        action,
        resourceType: String(resourceType || ""),
        resourceId: String(resourceId ?? ""),
        severity,
        detailsJson,
        ipAddress,
        createdAt,
      };
      const entryHash = computeEntryHash(prevHash, entry);
      await query(
        `INSERT INTO audit_logs
          (actor_id, actor_email, actor_role, action, resource_type, resource_id, severity, details_json, ip_address, user_agent, prev_hash, entry_hash, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          entry.actorId, entry.actorEmail, entry.actorRole, entry.action,
          entry.resourceType, entry.resourceId, entry.severity, entry.detailsJson,
          entry.ipAddress, userAgent, prevHash, entryHash, entry.createdAt,
        ]
      );
    } catch (err) {
      console.error("[AUDIT ERROR]", err.message);
    }
  });
  return writeQueue;
}

export async function verifyAuditChain() {
  const { rows } = await query("SELECT * FROM audit_logs ORDER BY id ASC");
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.prev_hash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtId: row.id,
        reason: `Broken chain link at log #${row.id} (prev_hash mismatch)`,
      };
    }
    const recomputed = computeEntryHash(row.prev_hash, {
      actorId: row.actor_id,
      actorEmail: row.actor_email || "",
      actorRole: row.actor_role || "",
      action: row.action,
      resourceType: row.resource_type || "",
      resourceId: row.resource_id || "",
      severity: row.severity || "info",
      detailsJson: row.details_json || "{}",
      ipAddress: row.ip_address || "",
      createdAt: row.created_at,
    });
    if (recomputed !== row.entry_hash) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtId: row.id,
        reason: `Tampered payload detected at log #${row.id} (entry_hash mismatch)`,
      };
    }
    expectedPrev = row.entry_hash;
  }
  return {
    valid: true,
    checkedCount: rows.length,
    headHash: expectedPrev,
    verifiedAt: new Date().toISOString(),
  };
}
