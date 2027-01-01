import { useEffect, useState } from "react";
import {
  ShieldCheck, Users, Activity, Download, CheckCircle2, AlertTriangle,
  Unlock, UserPlus, KeyRound, MonitorSmartphone, Settings, RefreshCw,
} from "lucide-react";
import { api, formatDate } from "../api";

interface Props {
  onNotify: (msg: string) => void;
}

type AdminTab = "overview" | "users" | "sessions" | "audit" | "policies";

export function AdminSecurityView({ onNotify }: Props) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [selfCheck, setSelfCheck] = useState<any>(null);
  const [chainResult, setChainResult] = useState<any>(null);
  const [logSeverity, setLogSeverity] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [error, setError] = useState("");

  const [newUser, setNewUser] = useState({ fullName: "", email: "", role: "student", gradeLevel: "Grade 10" });
  const [tempPwBanner, setTempPwBanner] = useState<string | null>(null);

  async function loadOverview() {
    setOverview(await api("/api/admin/overview"));
  }
  async function loadUsers() {
    setUsers(await api("/api/admin/users"));
  }
  async function loadSessions() {
    setSessions(await api("/api/admin/sessions"));
  }
  async function loadLogs() {
    const qs = new URLSearchParams();
    if (logSeverity) qs.set("severity", logSeverity);
    if (logSearch) qs.set("q", logSearch);
    setLogs(await api(`/api/admin/audit-logs?${qs.toString()}`));
  }
  async function loadSettings() {
    setSettings(await api("/api/admin/settings"));
  }

  useEffect(() => {
    Promise.all([loadOverview(), loadUsers(), loadSessions(), loadLogs(), loadSettings()]).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    loadLogs().catch(() => {});
  }, [logSeverity, logSearch]);

  async function runSelfCheck() {
    setError("");
    const res = await api<any>("/api/admin/self-check", { method: "POST" });
    setSelfCheck(res);
    onNotify(`Security Self-Check complete: ${res.passed}/${res.total} checks passed!`);
  }

  async function verifyChain() {
    const res = await api<any>("/api/admin/audit-logs/verify");
    setChainResult(res);
    onNotify(res.valid ? `Audit chain verified intact (${res.checkedCount} logs)!` : `TAMPER ALERT: ${res.reason}`);
  }

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const res = await api<any>("/api/admin/users", { method: "POST", body: JSON.stringify(newUser) });
      setTempPwBanner(res.tempPassword ? `Created ${res.user.email} • Temporary Password (shown once): ${res.tempPassword}` : null);
      setNewUser({ fullName: "", email: "", role: "student", gradeLevel: "Grade 10" });
      await Promise.all([loadUsers(), loadOverview()]);
      onNotify(`User ${res.user.email} created!`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function userAction(id: number, payload: any) {
    setError("");
    try {
      const res = await api<any>(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
      if (res.tempPassword) setTempPwBanner(`Temporary Password (shown once): ${res.tempPassword}`);
      await Promise.all([loadUsers(), loadOverview(), loadSessions()]);
      onNotify(res.message || "User updated.");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function killSession(id: number) {
    await api(`/api/admin/sessions/${id}`, { method: "DELETE" });
    await Promise.all([loadSessions(), loadOverview()]);
    onNotify("Session force-revoked.");
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    await api("/api/admin/settings", { method: "PUT", body: JSON.stringify(settings) });
    await loadSettings();
    onNotify("Security policy settings saved & audited!");
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between">
          <div>
            <div className="row" style={{ marginBottom: 6 }}>
              <span className="badge badge-dark"><ShieldCheck size={13} /> Admin Security Portal</span>
              <span className="badge badge-green">RBAC Enforced</span>
            </div>
            <h2 style={{ fontSize: 22 }}>Security Command & Governance Center</h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
              Monitor posture, manage user roles & lockouts, verify tamper-evident audit logs, and enforce school security policy.
            </p>
          </div>
          <div className="row">
            <button className="btn btn-sm" onClick={() => { loadOverview(); loadUsers(); loadSessions(); loadLogs(); }}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button className="btn btn-primary btn-sm" onClick={runSelfCheck}>
              <ShieldCheck size={15} /> Run Security Self-Check
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {tempPwBanner && (
        <div className="alert alert-warn">
          <KeyRound size={18} />
          <div className="mono">{tempPwBanner}</div>
        </div>
      )}

      <div className="studio-tabs">
        <button className={`studio-tab ${tab === "overview" ? "active" : ""}`} onClick={() => setTab("overview")}>
          <ShieldCheck size={15} /> Security Posture
        </button>
        <button className={`studio-tab ${tab === "users" ? "active" : ""}`} onClick={() => setTab("users")}>
          <Users size={15} /> Users & RBAC ({users.length})
        </button>
        <button className={`studio-tab ${tab === "sessions" ? "active" : ""}`} onClick={() => setTab("sessions")}>
          <MonitorSmartphone size={15} /> Active Sessions ({sessions.length})
        </button>
        <button className={`studio-tab ${tab === "audit" ? "active" : ""}`} onClick={() => setTab("audit")}>
          <Activity size={15} /> Audit Logs ({logs.length})
        </button>
        <button className={`studio-tab ${tab === "policies" ? "active" : ""}`} onClick={() => setTab("policies")}>
          <Settings size={15} /> Security Policies
        </button>
      </div>

      {/* ---------- OVERVIEW TAB ---------- */}
      {tab === "overview" && overview && (
        <div className="stack">
          <div className="grid-2">
            <div className="card row" style={{ gap: 20 }}>
              <div className="posture-ring" style={{ ["--pct" as any]: overview.postureScore }}>
                <span>{overview.postureScore}%</span>
              </div>
              <div>
                <h3 style={{ fontSize: 18 }}>Platform Security Posture</h3>
                <p style={{ fontSize: 13.5, marginTop: 4 }}>
                  Audit Chain: <strong style={{ color: overview.auditChain?.valid ? "var(--green)" : "var(--red)" }}>
                    {overview.auditChain?.valid ? "Verified Intact" : "ALERT"}
                  </strong>
                </p>
                <p style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 2 }}>
                  DB: <code>{overview.database?.client}</code> • TTS: <code>{overview.ttsProvider}</code> • Ollama: <code>{overview.ollama?.online ? "Online" : "Local Fallback"}</code>
                </p>
              </div>
            </div>

            <div className="grid-2" style={{ gap: 12 }}>
              <div className="stat-card">
                <div>
                  <div className="stat-val">{overview.users.total}</div>
                  <div className="stat-label">Total Accounts ({overview.users.mfaEnabled} w/ 2FA)</div>
                </div>
              </div>
              <div className="stat-card">
                <div>
                  <div className="stat-val">{overview.activeSessions}</div>
                  <div className="stat-label">Active Hashed Sessions</div>
                </div>
              </div>
              <div className="stat-card">
                <div>
                  <div className="stat-val" style={{ color: overview.users.locked ? "var(--red)" : "var(--green)" }}>{overview.users.locked}</div>
                  <div className="stat-label">Locked Accounts</div>
                </div>
              </div>
              <div className="stat-card">
                <div>
                  <div className="stat-val">{overview.documents.flagged}</div>
                  <div className="stat-label">Flagged Uploads ({overview.documents.total} total)</div>
                </div>
              </div>
            </div>
          </div>

          {selfCheck && (
            <div className="card stack">
              <div className="row-between">
                <h3>Automated Security Self-Check Results ({selfCheck.passed}/{selfCheck.total} Passed)</h3>
                <span className="badge badge-green">Live Verified</span>
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                {selfCheck.checks.map((c: any, i: number) => (
                  <div key={i} className={`alert ${c.status === "pass" ? "alert-success" : "alert-error"}`}>
                    {c.status === "pass" ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                    <div>
                      <strong>{c.name}</strong>
                      <div style={{ fontSize: 12.5 }}>{c.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- USERS & RBAC TAB ---------- */}
      {tab === "users" && (
        <div className="stack">
          <form className="card" onSubmit={createUser}>
            <h3 style={{ fontSize: 16, display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <UserPlus size={17} color="var(--teal)" /> Provision New Account (Auto Temp Password)
            </h3>
            <div className="grid-4">
              <input type="text" placeholder="Full Name" required value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} />
              <input type="email" placeholder="email@curiovault.edu" required value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} />
              <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
                <option value="student">Student</option>
                <option value="teacher">Teacher</option>
                <option value="admin">Admin</option>
              </select>
              <button type="submit" className="btn btn-primary">Create User</button>
            </div>
          </form>

          <div className="card table-wrap">
            <table>
              <thead>
                <tr><th>User</th><th>Role</th><th>Status</th><th>2FA</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.fullName}</strong><div style={{ fontSize: 12, color: "var(--ink-3)" }}>{u.email} • {u.gradeLevel}</div></td>
                    <td>
                      <select
                        value={u.role}
                        onChange={(e) => userAction(u.id, { role: e.target.value })}
                        style={{ minHeight: 32, padding: "4px 8px", width: 118 }}
                      >
                        <option value="student">student</option>
                        <option value="teacher">teacher</option>
                        <option value="admin">admin</option>
                      </select>
                        {u.role !== "admin" && (
                          <select aria-label={`Syllabus for ${u.fullName}`} value={(u as any).board || ""} onChange={(e) => userAction(u.id, { action: "set_board", board: e.target.value })}>
                            <option value="" disabled>Choose syllabus</option>
                            <option value="stateboard">State Board</option>
                            <option value="cbse">CBSE</option>
                            <option value="icse">ICSE</option>
                          </select>
                        )}
                        {(u as any).approval === "pending" && <div>Waiting for approval. Choose a syllabus to approve.</div>}
                    </td>
                    <td>
                      {u.isLocked ? (
                        <span className="badge badge-red">Locked ({u.failedLoginAttempts})</span>
                      ) : (
                        <span className={`badge ${u.status === "active" ? "badge-green" : "badge-red"}`}>{u.status}</span>
                      )}
                    </td>
                    <td>{u.mfaEnabled ? <span className="badge badge-teal">Enabled</span> : <span className="badge">Off</span>}</td>
                    <td>
                      <div className="row" style={{ gap: 5, flexWrap: "nowrap" }}>
                        {u.isLocked && (
                          <button className="btn btn-sm btn-primary" onClick={() => userAction(u.id, { action: "unlock" })}><Unlock size={13} /> Unlock</button>
                        )}
                        <button className="btn btn-sm" onClick={() => userAction(u.id, { action: "reset_password" })}>Reset PW</button>
                        {u.mfaEnabled && <button className="btn btn-sm" onClick={() => userAction(u.id, { action: "reset_mfa" })}>Reset 2FA</button>}
                        {u.status === "active" ? (
                          <button className="btn btn-sm btn-danger" onClick={() => userAction(u.id, { action: "suspend" })}>Suspend</button>
                        ) : (
                          <button className="btn btn-sm btn-primary" onClick={() => userAction(u.id, { action: "activate" })}>Activate</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------- ACTIVE SESSIONS TAB ---------- */}
      {tab === "sessions" && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>User</th><th>Role</th><th>Device</th><th>IP Address</th><th>Last Active</th><th>Action</th></tr></thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.full_name}</strong><div style={{ fontSize: 12, color: "var(--ink-3)" }}>{s.email}</div></td>
                  <td><span className="badge">{s.role}</span></td>
                  <td>{s.device_label} {s.isCurrent && <span className="badge badge-teal">You</span>}</td>
                  <td className="mono">{s.ip_address}</td>
                  <td>{formatDate(s.last_seen_at)}</td>
                  <td>
                    <button className="btn btn-sm btn-danger" onClick={() => killSession(s.id)} disabled={s.isCurrent}>
                      Force Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ---------- AUDIT LOGS TAB ---------- */}
      {tab === "audit" && (
        <div className="stack">
          <div className="card row-between">
            <div className="row">
              <select value={logSeverity} onChange={(e) => setLogSeverity(e.target.value)} style={{ width: 140 }}>
                <option value="">All Severities</option>
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
              <input type="search" placeholder="Search action, user, IP..." value={logSearch} onChange={(e) => setLogSearch(e.target.value)} style={{ width: 250 }} />
            </div>
            <div className="row">
              <button className="btn btn-primary btn-sm" onClick={verifyChain}><ShieldCheck size={14} /> Verify Hash Chain</button>
              <a className="btn btn-sm" href="/api/admin/audit-logs/export"><Download size={14} /> Export CSV</a>
            </div>
          </div>

          {chainResult && (
            <div className={`alert ${chainResult.valid ? "alert-success" : "alert-error"}`}>
              {chainResult.valid ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
              <div>
                <strong>{chainResult.valid ? `Hash Chain Valid (${chainResult.checkedCount} entries verified)` : `Integrity Failure: ${chainResult.reason}`}</strong>
                {chainResult.headHash && <div className="mono" style={{ fontSize: 11.5 }}>Head HMAC-SHA256: {chainResult.headHash}</div>}
              </div>
            </div>
          )}

          <div className="card table-wrap">
            <table>
              <thead><tr><th>#</th><th>Time</th><th>Actor</th><th>Action</th><th>Severity</th><th>IP</th><th>Chain Hash</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="mono">{l.id}</td>
                    <td style={{ fontSize: 12 }}>{formatDate(l.created_at)}</td>
                    <td><strong>{l.actor_email}</strong><div style={{ fontSize: 11, color: "var(--ink-3)" }}>{l.actor_role}</div></td>
                    <td className="mono"><strong>{l.action}</strong><div style={{ fontSize: 11, color: "var(--ink-3)" }}>{l.resource_type} {l.resource_id}</div></td>
                    <td><span className={`badge ${l.severity === "critical" ? "badge-red" : l.severity === "warning" ? "badge-amber" : "badge-teal"}`}>{l.severity}</span></td>
                    <td className="mono">{l.ip_address}</td>
                    <td className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{String(l.entry_hash || "").slice(0, 12)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------- POLICIES TAB ---------- */}
      {tab === "policies" && (
        <form className="card stack" onSubmit={saveSettings}>
          <h3 style={{ fontSize: 17 }}>Global Security Policies</h3>
          <div className="grid-2">
            <div className="field">
              <label>Account Lockout Threshold (Failed Attempts)</label>
              <input type="number" min={3} max={12} value={settings.lockout_threshold || "5"} onChange={(e) => setSettings({ ...settings, lockout_threshold: e.target.value })} />
            </div>
            <div className="field">
              <label>Lockout Duration (Minutes)</label>
              <input type="number" min={1} max={120} value={settings.lockout_minutes || "15"} onChange={(e) => setSettings({ ...settings, lockout_minutes: e.target.value })} />
            </div>
            <div className="field">
              <label>Session Timeout (Hours)</label>
              <input type="number" min={1} max={168} value={settings.session_ttl_hours || "24"} onChange={(e) => setSettings({ ...settings, session_ttl_hours: e.target.value })} />
            </div>
            <div className="field">
              <label>Student Max Upload Size (MB)</label>
              <input type="number" min={1} max={10} value={settings.max_upload_mb_student || "5"} onChange={(e) => setSettings({ ...settings, max_upload_mb_student: e.target.value })} />
            </div>
            <div className="field">
              <label>Teacher/Admin Max Upload Size (MB)</label>
              <input type="number" min={1} max={25} value={settings.max_upload_mb_teacher || "10"} onChange={(e) => setSettings({ ...settings, max_upload_mb_teacher: e.target.value })} />
            </div>
            <div className="field">
              <label>Allow Student Self-Registration</label>
              <select value={settings.allow_self_registration || "true"} onChange={(e) => setSettings({ ...settings, allow_self_registration: e.target.value })}>
                <option value="true">Enabled</option>
                <option value="false">Disabled (Admin Invite Only)</option>
              </select>
            </div>
            <div className="field">
              <label>Remind Staff (Teacher/Admin) to Enable 2FA</label>
              <select value={settings.require_mfa_privileged || "false"} onChange={(e) => setSettings({ ...settings, require_mfa_privileged: e.target.value })}>
                <option value="false">Optional</option>
                <option value="true">Strongly Enforced Notice</option>
              </select>
            </div>
          </div>
          <button type="submit" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>Save & Audit Policy Changes</button>
        </form>
      )}
    </div>
  );
}
