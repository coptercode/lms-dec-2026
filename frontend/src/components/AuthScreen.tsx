import { useState } from "react";
import { ShieldCheck, Lock, Headphones, Video, Sparkles, KeyRound, Eye, EyeOff, ArrowRight } from "lucide-react";
import { api, setCsrfToken } from "../api";
import type { User } from "../types";

interface Props {
  onAuthenticated: (user: User) => void;
}

const DEMO_USERS = [
  { role: "Student", label: "Ananya (Gr 10)", email: "ananya.s@curiovault.edu", pass: "LearnBio#2026" },
  { role: "Teacher", label: "Prof. Maya Patel", email: "maya.patel@curiovault.edu", pass: "TeachSci#2026" },
  { role: "Admin", label: "Dr. Meera Nair", email: "admin@curiovault.edu", pass: "AdminVault#2026" },
];

function passwordScore(pw: string) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

export function AuthScreen({ onAuthenticated }: Props) {
  const invite = new URLSearchParams(window.location.search).get("invite") || "";
  const [mode, setMode] = useState<"login" | "register">(invite ? "register" : "login");
  const [role, setRole] = useState("student");
  const [board, setBoard] = useState("stateboard");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [gradeLevel, setGradeLevel] = useState("Grade 10");
  const [showPw, setShowPw] = useState(false);

  const [mfaTicket, setMfaTicket] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const pwScore = passwordScore(password);
  const pwLabels = ["Enter a password", "Weak", "Fair", "Good", "Strong"];
  const pwClasses = ["", "weak", "fair", "good", "strong"];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mfaTicket) {
        const res = await api<{ user: User; csrfToken: string }>("/api/auth/mfa/verify", {
          method: "POST",
          body: JSON.stringify({ mfaTicket, code: mfaCode }),
        });
        setCsrfToken(res.csrfToken);
        onAuthenticated(res.user);
        return;
      }
      if (mode === "login") {
        const res = await api<{ user?: User; csrfToken?: string; mfaRequired?: boolean; mfaTicket?: string }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        if (res.mfaRequired && res.mfaTicket) {
          setMfaTicket(res.mfaTicket);
          setMfaCode("");
          return;
        }
        if (res.csrfToken) setCsrfToken(res.csrfToken);
        if (res.user) onAuthenticated(res.user);
      } else {
        const res = await api<{ user: User; csrfToken: string; pending?: boolean; message?: string }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ email, password, fullName, gradeLevel, role, board, invite }),
        });
        if (res.pending) { setMode("login"); setError(res.message || ""); return; }
        setCsrfToken(res.csrfToken);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string, demoPass: string) {
    setMode("login");
    setMfaTicket(null);
    setEmail(demoEmail);
    setPassword(demoPass);
    setError("");
  }

  return (
    <div className="auth-shell">
      <section className="auth-visual">
        <div className="auth-brand">
          <div className="auth-brand-mark"><ShieldCheck size={22} /></div>
          <div>
            <div className="auth-brand-title">CurioVault LMS</div>
            <div className="auth-brand-sub">Grades 9–12 Secure Learning Studio</div>
          </div>
        </div>

        <div className="auth-hero-copy">
          <h1>Where curiosity meets bulletproof security.</h1>
          <p>
            Turn any textbook chapter or study note into an interactive two-host audio podcast,
            HD explainer video, flip flashcards, and practice quiz — all inside a hardened
            Student, Teacher, and Admin portal.
          </p>
          <img
            src="/images/hero-campus.jpg"
            alt="High school students collaborating curiously in a sunlit study studio"
            className="auth-hero-art"
          />
        </div>

        <div className="auth-pillars">
          <div className="auth-pillar">
            <Lock size={18} color="#5eead4" />
            <strong>Zero-Trust Portals</strong>
            <span>Salted scrypt, HttpOnly sessions, CSRF, RBAC & optional TOTP 2FA.</span>
          </div>
          <div className="auth-pillar">
            <Headphones size={18} color="#fde68a" />
            <strong>NotebookLM Audio</strong>
            <span>Two-host podcast overviews with synced transcript for students & teachers.</span>
          </div>
          <div className="auth-pillar">
            <Video size={18} color="#93c5fd" />
            <strong>HD Explainer Videos</strong>
            <span>Source-grounded slide videos streamed strictly to authorized users.</span>
          </div>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="row" style={{ gap: 8 }}>
            <span className="badge badge-teal"><ShieldCheck size={13} /> Verified Encrypted Session</span>
            <span className="badge badge-amber"><Sparkles size={13} /> Grades 9–12</span>
          </div>

          <h2 style={{ fontSize: 28, marginTop: 14 }}>
            {mfaTicket ? "Two-Factor Verification" : mode === "login" ? "Welcome back" : "Create student account"}
          </h2>
          <p style={{ fontSize: 14, color: "var(--ink-3)", marginTop: 4 }}>
            {mfaTicket
              ? "Enter the 6-digit code from your authenticator app or a recovery code."
              : mode === "login"
                ? "Sign in with your CurioVault email to access your secure portal."
                : "Join courses using your teacher's code and start generating AI study packs."}
          </p>

          {!mfaTicket && (
            <div className="auth-tabs" role="tablist">
              <button type="button" className={`auth-tab ${mode === "login" ? "active" : ""}`} onClick={() => { setMode("login"); setError(""); }}>
                Sign In
              </button>
              <button type="button" className={`auth-tab ${mode === "register" ? "active" : ""}`} onClick={() => { setMode("register"); setError(""); }}>
                Student Sign Up
              </button>
            </div>
          )}

          {error && <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div>}

          <form onSubmit={handleSubmit}>
            {mfaTicket ? (
              <div className="field">
                <label htmlFor="mfa-code"><KeyRound size={14} /> Authenticator or Recovery Code</label>
                <input
                  id="mfa-code"
                  type="text"
                  autoFocus
                  placeholder="123456 or ABCD-1234"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  className="mono"
                  required
                />
              </div>
            ) : (
              <>
                {mode === "register" && (
                  <>
                    <div className="field">
                      <label htmlFor="auth-name">Full Name</label>
                      <input id="auth-name" type="text" placeholder="e.g. Riya Kulkarni" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                    </div>
                    {invite ? <p>Your teacher invited you. Create your account to join the course.</p> : <>
                    <div className="field">
                      <label htmlFor="auth-role">I am a</label>
                      <select id="auth-role" value={role} onChange={(e) => setRole(e.target.value)}>
                        <option value="student">Student</option>
                        <option value="teacher">Teacher (needs admin approval)</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="auth-board">Syllabus</label>
                      <select id="auth-board" value={board} onChange={(e) => setBoard(e.target.value)}>
                        <option value="stateboard">Tamil Nadu State Board</option>
                        <option value="cbse">CBSE</option>
                        <option value="icse">ICSE</option>
                      </select>
                    </div>
                    {role === "student" && <div className="field">
                      <label htmlFor="auth-grade">Standard / Grade</label>
                      <select id="auth-grade" value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)}>
                        <option>Grade 9</option>
                        <option>Grade 10</option>
                        <option>Grade 11</option>
                        <option>Grade 12</option>
                      </select>
                    </div>}
                    </>}
                  </>
                )}

                <div className="field">
                  <label htmlFor="auth-email">School Email</label>
                  <input id="auth-email" type="email" placeholder="you@curiovault.edu" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
                </div>

                <div className="field">
                  <label htmlFor="auth-password">Password</label>
                  <div style={{ position: "relative" }}>
                    <input
                      id="auth-password"
                      type={showPw ? "text" : "password"}
                      placeholder="Enter your strong password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      style={{ paddingRight: 42 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(!showPw)}
                      aria-label={showPw ? "Hide password" : "Show password"}
                      style={{ position: "absolute", right: 6, top: 4, width: 32, height: 32, border: "none", background: "transparent", cursor: "pointer", color: "var(--ink-3)" }}
                    >
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {mode === "register" && (
                    <>
                      <div className="pw-meter">
                        {[1, 2, 3, 4].map((n) => (
                          <div key={n} className={`pw-meter-bar ${pwScore >= n ? pwClasses[pwScore] : ""}`} />
                        ))}
                      </div>
                      <span style={{ fontSize: 12, color: "var(--ink-3)" }}>
                        Strength: <strong>{pwLabels[pwScore]}</strong> (8+ chars, upper, lower, number, symbol)
                      </span>
                    </>
                  )}
                </div>
              </>
            )}

            <button type="submit" className="btn btn-primary btn-lg" style={{ width: "100%", marginTop: 6 }} disabled={loading}>
              {loading ? "Verifying securely..." : mfaTicket ? "Verify & Enter Portal" : mode === "login" ? "Sign In Securely" : "Create Student Account"}
              <ArrowRight size={17} />
            </button>

            {mfaTicket && (
              <button type="button" className="btn btn-ghost" style={{ width: "100%", marginTop: 8 }} onClick={() => setMfaTicket(null)}>
                Back to Sign In
              </button>
            )}
          </form>

          {!mfaTicket && (
            <div className="demo-accounts">
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Quick-Fill Team Evaluation Accounts
              </div>
              <div className="demo-grid">
                {DEMO_USERS.map((d) => (
                  <button key={d.email} type="button" className="demo-chip" onClick={() => fillDemo(d.email, d.pass)}>
                    <strong>{d.role}</strong>
                    <span>{d.label}</span>
                  </button>
                ))}
              </div>
              <p style={{ fontSize: 11.5, color: "var(--ink-3)", marginTop: 10 }}>
                Demo accounts use real scrypt-hashed passwords verified server-side. Click a card to fill the login form, then press <strong>Sign In Securely</strong>.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
