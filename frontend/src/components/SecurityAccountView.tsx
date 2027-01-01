import { useEffect, useState } from "react";
import { ShieldCheck, KeyRound, Lock, MonitorSmartphone, LogOut, Copy, CheckCircle2, History } from "lucide-react";
import { api, formatDate } from "../api";
import type { User } from "../types";

interface Props {
  user: User;
  onRefreshUser: () => void;
  onNotify: (msg: string) => void;
}

export function SecurityAccountView({ user, onRefreshUser, onNotify }: Props) {
  const [sessions, setSessions] = useState<any[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Password change
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  // TOTP 2FA setup
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePw, setDisablePw] = useState("");

  async function loadSecurityData() {
    const [s, a] = await Promise.all([api<any[]>("/api/auth/sessions"), api<any[]>("/api/auth/activity")]);
    setSessions(s);
    setActivity(a);
  }

  useEffect(() => {
    loadSecurityData().catch((e) => setError(e.message));
  }, []);

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setSuccess("");
    try {
      const res = await api<{ message: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setSuccess(res.message);
      await loadSecurityData();
      onNotify("Password updated & other devices signed out!");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function startMfaSetup() {
    setError(""); setSuccess(""); setRecoveryCodes(null);
    try {
      const res = await api<{ secret: string; otpauthUri: string }>("/api/auth/mfa/setup", { method: "POST" });
      setMfaSetup(res);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function confirmMfa(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const res = await api<{ recoveryCodes: string[] }>("/api/auth/mfa/enable", {
        method: "POST",
        body: JSON.stringify({ code: totpCode }),
      });
      setRecoveryCodes(res.recoveryCodes);
      setMfaSetup(null);
      setTotpCode("");
      onRefreshUser();
      loadSecurityData();
      onNotify("2FA enabled! Earned +40 XP & 2FA Guardian badge!");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function disableMfa(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/auth/mfa/disable", { method: "POST", body: JSON.stringify({ password: disablePw }) });
      setDisablePw("");
      onRefreshUser();
      loadSecurityData();
      onNotify("2FA disabled.");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function revokeSession(id: number) {
    await api(`/api/auth/sessions/${id}`, { method: "DELETE" });
    await loadSecurityData();
    onNotify("Session revoked.");
  }

  async function revokeOthers() {
    await api("/api/auth/sessions/revoke-others", { method: "POST" });
    await loadSecurityData();
    onNotify("All other devices signed out!");
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between">
          <div>
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={22} color="var(--teal)" /> Account & Security Center
            </h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
              Manage your password, TOTP two-factor authentication (RFC 6238), active devices, and personal security log.
            </p>
          </div>
          <span className={`badge ${user.mfaEnabled ? "badge-green" : "badge-amber"}`}>
            {user.mfaEnabled ? <><CheckCircle2 size={13} /> 2FA Protected</> : "2FA Recommended"}
          </span>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="grid-2" style={{ alignItems: "start" }}>
        {/* Password Change */}
        <div className="card">
          <h3 style={{ fontSize: 16, display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <Lock size={17} color="var(--teal)" /> Change Password
          </h3>
          <form onSubmit={handlePasswordChange}>
            <div className="field">
              <label>Current Password</label>
              <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </div>
            <div className="field">
              <label>New Strong Password</label>
              <input type="password" required placeholder="8+ chars, upper, lower, digit, symbol" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary btn-sm">Update Password & Revoke Other Sessions</button>
          </form>
        </div>

        {/* TOTP 2FA */}
        <div className="card stack">
          <h3 style={{ fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
            <KeyRound size={17} color="var(--blue)" /> Two-Factor Authentication (TOTP 2FA)
          </h3>

          {recoveryCodes && (
            <div className="alert alert-warn" style={{ flexDirection: "column" }}>
              <strong>Save these single-use recovery codes safely!</strong>
              <p style={{ fontSize: 12.5 }}>They are stored hashed in the database and cannot be viewed again.</p>
              <div className="grid-2 mono" style={{ gap: 6, width: "100%", marginTop: 6 }}>
                {recoveryCodes.map((c) => (
                  <div key={c} style={{ background: "#fff", padding: "6px 8px", borderRadius: 6, textAlign: "center", fontWeight: 700 }}>{c}</div>
                ))}
              </div>
              <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(recoveryCodes.join("\n"))}>
                <Copy size={13} /> Copy Recovery Codes
              </button>
            </div>
          )}

          {user.mfaEnabled ? (
            <form onSubmit={disableMfa} className="stack" style={{ gap: 10 }}>
              <div className="alert alert-success">
                <CheckCircle2 size={18} /> Two-Factor Authentication is active on your account.
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Confirm Password to Disable 2FA</label>
                <input type="password" required value={disablePw} onChange={(e) => setDisablePw(e.target.value)} />
              </div>
              <button className="btn btn-danger btn-sm" type="submit" style={{ alignSelf: "flex-start" }}>Disable 2FA</button>
            </form>
          ) : mfaSetup ? (
            <form onSubmit={confirmMfa} className="stack" style={{ gap: 10 }}>
              <p style={{ fontSize: 13 }}>Add this secret key to Google Authenticator, Microsoft Authenticator, or Authy:</p>
              <div className="row" style={{ background: "var(--bg)", padding: 12, borderRadius: 10, border: "1px solid var(--border)", justifyContent: "space-between" }}>
                <code style={{ fontWeight: 700, wordBreak: "break-all" }}>{mfaSetup.secret}</code>
                <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(mfaSetup.secret)}>
                  <Copy size={13} /> Copy
                </button>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Enter 6-Digit Verification Code</label>
                <input type="text" maxLength={6} placeholder="123456" className="mono" required value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
              </div>
              <div className="row">
                <button type="submit" className="btn btn-primary btn-sm">Verify & Enable 2FA</button>
                <button type="button" className="btn btn-sm" onClick={() => setMfaSetup(null)}>Cancel</button>
              </div>
            </form>
          ) : (
            <div>
              <p style={{ fontSize: 13.5, marginBottom: 12 }}>
                Add an extra layer of protection with 30-second rotating codes (RFC 6238). Even if someone guesses your password, they cannot sign in.
              </p>
              <button className="btn btn-blue btn-sm" onClick={startMfaSetup}>Set Up TOTP 2FA (+40 XP)</button>
            </div>
          )}
        </div>
      </div>

      {/* Active Sessions */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h3 style={{ fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
            <MonitorSmartphone size={17} color="var(--teal)" /> Active Devices & Sessions ({sessions.length})
          </h3>
          {sessions.length > 1 && (
            <button className="btn btn-danger btn-sm" onClick={revokeOthers}>
              <LogOut size={13} /> Sign Out All Other Devices
            </button>
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Device</th><th>IP Address</th><th>Last Active</th><th>Expires</th><th>Action</th></tr></thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.device_label}</strong> {s.isCurrent && <span className="badge badge-teal" style={{ marginLeft: 6 }}>This Device</span>}</td>
                  <td className="mono">{s.ip_address}</td>
                  <td>{formatDate(s.last_seen_at)}</td>
                  <td>{formatDate(s.expires_at)}</td>
                  <td>
                    {!s.isCurrent ? (
                      <button className="btn btn-sm btn-danger" onClick={() => revokeSession(s.id)}>Revoke</button>
                    ) : <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Current</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Personal Activity Log */}
      <div className="card">
        <h3 style={{ fontSize: 16, display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <History size={17} color="var(--ink-2)" /> Your Recent Security Activity
        </h3>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Event</th><th>Severity</th><th>Resource</th><th>IP</th><th>Timestamp</th></tr></thead>
            <tbody>
              {activity.map((ev) => (
                <tr key={ev.id}>
                  <td className="mono"><strong>{ev.action}</strong></td>
                  <td><span className={`badge ${ev.severity === "critical" ? "badge-red" : ev.severity === "warning" ? "badge-amber" : "badge-teal"}`}>{ev.severity}</span></td>
                  <td>{ev.resource_type || "—"}</td>
                  <td className="mono">{ev.ip_address}</td>
                  <td>{formatDate(ev.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
