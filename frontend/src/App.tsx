import { useEffect, useState } from "react";
import {
  LayoutDashboard, BookOpen, FileText, Sparkles, ClipboardCheck, MessageCircle,
  ShieldCheck, Lock, LogOut, Menu, Flame, Award, Lightbulb, Trophy, Users, CheckCircle2,
} from "lucide-react";
import { api, setCsrfToken } from "./api";
import type { Badge, Course, DocItem, LevelInfo, User } from "./types";
import { AuthScreen } from "./components/AuthScreen";
import { NotebookStudio } from "./components/NotebookStudio";
import { CoursesView } from "./components/CoursesView";
import { DocumentsView } from "./components/DocumentsView";
import { AssessmentsView } from "./components/AssessmentsView";
import { CommunityView } from "./components/CommunityView";
import { SecurityAccountView } from "./components/SecurityAccountView";
import { AdminSecurityView } from "./components/AdminSecurityView";

type PageKey = "dashboard" | "courses" | "documents" | "studio" | "assessments" | "community" | "security" | "admin";

export function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [level, setLevel] = useState<LevelInfo | null>(null);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [page, setPage] = useState<PageKey>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<any>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [studioDocId, setStudioDocId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  }

  function greetingName(fullName: string) {
    const parts = String(fullName || "").trim().split(/\s+/);
    if (parts.length > 1 && /^(dr|prof|mr|ms|mrs)\.?$/i.test(parts[0])) return parts[1];
    return parts[0] || "Learner";
  }

  async function refreshSession() {
    try {
      const me = await api<{ user: User; csrfToken: string; level: LevelInfo; badges: Badge[] }>("/api/auth/me");
      setCsrfToken(me.csrfToken);
      setUser(me.user);
      const invite = new URLSearchParams(window.location.search).get("invite");
      if (invite) {
        window.history.replaceState({}, "", window.location.pathname);
        if (me.user.role === "student") await api("/api/courses/join", { method: "POST", body: JSON.stringify({ joinCode: invite }) }).catch((e) => alert(e.message));
      }
      setLevel(me.level);
      setBadges(me.badges || []);
      return me.user;
    } catch {
      setUser(null);
      return null;
    }
  }

  async function loadWorkspaceData() {
    const [d, c, docList] = await Promise.all([
      api<any>("/api/dashboard"),
      api<Course[]>("/api/courses"),
      api<DocItem[]>("/api/documents"),
    ]);
    setDashboard(d);
    setCourses(c);
    setDocs(docList);
    if (d.level) setLevel(d.level);
    if (d.badges) setBadges(d.badges);
  }

  useEffect(() => {
    const hasSessionHint = document.cookie.includes("cv_csrf=");
    if (!hasSessionHint) {
      setBooting(false);
      return;
    }
    refreshSession().then((u) => {
      if (u) loadWorkspaceData().catch(() => {});
      setBooting(false);
    });
  }, []);

  async function handleAuthenticated(u: User) {
    setUser(u);
    setPage("dashboard");
    await refreshSession();
    await loadWorkspaceData();
    notify(`Welcome back, ${greetingName(u.fullName)}!`);
  }

  async function handleLogout() {
    try { await api("/api/auth/logout", { method: "POST" }); } catch { /* ignore */ }
    setCsrfToken("");
    setUser(null);
    setDashboard(null);
    setCourses([]);
    setDocs([]);
    setPage("dashboard");
  }

  function openStudio(docId: number) {
    setStudioDocId(docId);
    setPage("studio");
    setMobileMenuOpen(false);
  }

  function navigate(target: PageKey) {
    setPage(target);
    setMobileMenuOpen(false);
    setShowHint(false);
  }

  if (booting) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
        <div className="stack" style={{ alignItems: "center" }}>
          <div className="sidebar-logo-mark" style={{ width: 48, height: 48 }}><ShieldCheck size={26} /></div>
          <p style={{ fontWeight: 600 }}>Initializing CurioVault secure session…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const navItems: { key: PageKey; label: string; icon: React.ReactNode }[] = [
    { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={18} /> },
    { key: "courses", label: user.role === "student" ? "My Courses" : "Courses", icon: <BookOpen size={18} /> },
    { key: "documents", label: "Document Vault", icon: <FileText size={18} /> },
    { key: "studio", label: "NotebookLM Studio", icon: <Sparkles size={18} /> },
    { key: "assessments", label: "Assignments & Quizzes", icon: <ClipboardCheck size={18} /> },
    { key: "community", label: "Q&A & Notices", icon: <MessageCircle size={18} /> },
  ];

  const pageTitles: Record<PageKey, string> = {
    dashboard: user.role === "student" ? "Student Learning Hub" : user.role === "teacher" ? "Teacher Studio" : "Admin Command Center",
    courses: "Courses & Interactive Lessons",
    documents: "Safe Document Vault",
    studio: "NotebookLM Audio & Video Studio",
    assessments: "Assignments & Mastery Quizzes",
    community: "Class Q&A & Announcements",
    security: "Account & Security Center",
    admin: "Admin Security Portal",
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "open" : ""}`}>
        <div className="sidebar-logo">
          <div className="sidebar-logo-mark"><ShieldCheck size={20} /></div>
          <div>
            <strong style={{ fontFamily: "var(--font-display)", fontSize: 16, display: "block", lineHeight: 1.1 }}>CurioVault</strong>
            <span style={{ fontSize: 11, color: "var(--ink-3)", fontWeight: 600 }}>Secure LMS • Gr 9–12</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary Navigation">
          <div className="nav-section-label">Learning Workspace</div>
          {navItems.map((item) => (
            <button
              key={item.key}
              className={`nav-item ${page === item.key ? "active" : ""}`}
              onClick={() => navigate(item.key)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}

          <div className="nav-section-label">Security & Governance</div>
          <button className={`nav-item ${page === "security" ? "active" : ""}`} onClick={() => navigate("security")}>
            <Lock size={18} />
            <span>Account & Security</span>
          </button>
          {user.role === "admin" && (
            <button className={`nav-item ${page === "admin" ? "active-admin" : ""}`} onClick={() => navigate("admin")}>
              <ShieldCheck size={18} />
              <span>Admin Security Portal</span>
            </button>
          )}
        </nav>

        <div className="sidebar-user">
          <div className="user-card">
            <div className="avatar" style={{ background: user.avatarColor }}>{user.fullName.slice(0, 1)}</div>
            <div className="user-meta" style={{ minWidth: 0 }}>
              <strong style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user.fullName}</strong>
              <span>{user.role} • {user.gradeLevel}</span>
            </div>
          </div>
          <button className="btn btn-sm" onClick={handleLogout} style={{ width: "100%" }}>
            <LogOut size={14} /> Sign Out Securely
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="btn btn-sm btn-ghost mobile-menu-btn" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label="Toggle Menu">
              <Menu size={20} />
            </button>
            <h1 className="topbar-title">{pageTitles[page]}</h1>
          </div>

          <div className="topbar-right">
            {user.role === "student" && level && (
              <>
                <span className="streak-pill" title="Daily learning streak">
                  <Flame size={14} /> {user.streakDays}d
                </span>
                <span className="xp-pill" title={`${level.title} — ${level.xp} XP`}>
                  <Award size={14} /> Lvl {level.level} <span className="hide-sm">• {level.xp} XP</span>
                </span>
              </>
            )}
            <span className={`badge ${user.role === "admin" ? "badge-dark" : user.role === "teacher" ? "badge-blue" : "badge-teal"}`}>
              <ShieldCheck size={13} /> {user.role.toUpperCase()} PORTAL
            </span>
          </div>
        </header>

        <main className="content">
          {/* ---------- DASHBOARD ---------- */}
          {page === "dashboard" && dashboard && (
            <div className="stack">
              <section className="spark-banner">
                <div>
                  <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", marginBottom: 10 }}>
                    {user.role === "student" ? `Level ${level?.level || 1} • ${level?.title || "Curious Explorer"}` : `${user.role.toUpperCase()} WORKSPACE`}
                  </span>
                  <h2>Hello, {greetingName(user.fullName)}! Ready to discover something amazing?</h2>
                  <p>
                    {user.role === "student"
                      ? "Your courses, private notes, audio podcasts, and HD video explainers are all protected inside your personal vault."
                      : user.role === "teacher"
                        ? "Build engaging lessons, generate NotebookLM podcasts & videos for your class, and grade student work smoothly."
                        : "Every portal is running with scrypt hashing, HttpOnly CSRF-guarded sessions, protected media streaming, and hash-chained audit logs."}
                  </p>
                  <div className="row" style={{ marginTop: 16 }}>
                    <button className="btn btn-amber btn-sm" onClick={() => navigate("studio")}>
                      <Sparkles size={15} /> Open NotebookLM Studio
                    </button>
                    {user.role === "admin" ? (
                      <button className="btn btn-sm" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.3)" }} onClick={() => navigate("admin")}>
                        <ShieldCheck size={15} /> Open Security Portal
                      </button>
                    ) : (
                      <button className="btn btn-sm" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.3)" }} onClick={() => navigate("courses")}>
                        <BookOpen size={15} /> Browse Courses
                      </button>
                    )}
                  </div>
                </div>

                {dashboard.spark && (
                  <div className="spark-box">
                    <strong><Lightbulb size={15} /> Daily Curiosity Spark • {dashboard.spark.topic}</strong>
                    <p>{dashboard.spark.question}</p>
                    {showHint ? (
                      <div className="spark-hint">💡 {dashboard.spark.hint}</div>
                    ) : (
                      <button
                        className="btn btn-sm"
                        style={{ marginTop: 10, background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.28)" }}
                        onClick={() => setShowHint(true)}
                      >
                        Reveal Clue
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* STUDENT STATS */}
              {user.role === "student" && (
                <>
                  <div className="grid-4">
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)" }}><BookOpen size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.courses}</div><div className="stat-label">Enrolled Courses</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--blue-soft)", color: "var(--blue)" }}><FileText size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.documents}</div><div className="stat-label">Study Documents</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}><Trophy size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.avgScore}%</div><div className="stat-label">Avg Quiz Score</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--coral-soft)", color: "var(--coral)" }}><Flame size={22} /></div>
                      <div><div className="stat-val">{dashboard.streakDays} Days</div><div className="stat-label">Learning Streak</div></div>
                    </div>
                  </div>

                  <div>
                    <div className="row-between" style={{ marginBottom: 12 }}>
                      <h2 style={{ fontSize: 19 }}>Continue Learning</h2>
                      <button className="btn btn-sm btn-ghost" onClick={() => navigate("courses")}>View all →</button>
                    </div>
                    <div className="grid-4">
                      {dashboard.courses?.map((c: Course) => {
                        const pct = c.total_lessons ? Math.round((Number(c.completed_lessons || 0) / Number(c.total_lessons)) * 100) : 0;
                        return (
                          <div key={c.id} className="course-card" onClick={() => navigate("courses")}>
                            <img src={c.cover_image} alt={c.title} className="course-cover" style={{ height: 118 }} />
                            <div className="course-body" style={{ padding: 13 }}>
                              <span className="badge badge-teal" style={{ alignSelf: "flex-start" }}>{c.subject}</span>
                              <h3 style={{ fontSize: 14.5 }}>{c.title}</h3>
                              <div className="progress-track"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
                              <span style={{ fontSize: 11.5, color: "var(--ink-3)" }}>{pct}% completed</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid-2" style={{ alignItems: "start" }}>
                    <div className="card">
                      <h3 style={{ fontSize: 16, marginBottom: 12 }}>Upcoming Assignments</h3>
                      <div className="stack" style={{ gap: 10 }}>
                        {dashboard.upcomingAssignments?.map((a: any) => (
                          <div key={a.id} className="row-between" style={{ padding: 12, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                            <div>
                              <strong style={{ fontSize: 13.5 }}>{a.title}</strong>
                              <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{a.course_title} • Due {a.due_date}</div>
                            </div>
                            <span className={`badge ${a.submission_status === "graded" ? "badge-green" : a.submission_status === "submitted" ? "badge-blue" : "badge-amber"}`}>
                              {a.submission_status || "Pending"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="card">
                      <h3 style={{ fontSize: 16, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                        <Award size={18} color="var(--amber)" /> Earned Badges ({badges.length})
                      </h3>
                      <div className="stack" style={{ gap: 10 }}>
                        {badges.length === 0 ? <p style={{ fontSize: 13, color: "var(--ink-3)" }}>Complete lessons, quizzes, or enable 2FA to unlock badges!</p> : badges.map((b) => (
                          <div key={b.badge_code} className="row" style={{ padding: 11, borderRadius: 10, background: "var(--amber-soft)" }}>
                            <Trophy size={18} color="var(--amber)" />
                            <div>
                              <strong style={{ fontSize: 13.5, color: "#78350f" }}>{b.badge_name}</strong>
                              <div style={{ fontSize: 12, color: "#92400e" }}>{b.badge_desc}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* TEACHER STATS */}
              {user.role === "teacher" && (
                <>
                  <div className="grid-4">
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--blue-soft)", color: "var(--blue)" }}><BookOpen size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.courses}</div><div className="stat-label">Courses Teaching</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)" }}><Users size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.enrollments}</div><div className="stat-label">Student Enrollments</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}><ClipboardCheck size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.pendingGrading}</div><div className="stat-label">Pending to Grade</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--green-soft)", color: "var(--green)" }}><Sparkles size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.studioMedia}</div><div className="stat-label">AI Audio/Videos Ready</div></div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="row-between" style={{ marginBottom: 12 }}>
                      <h3 style={{ fontSize: 17 }}>Grading Queue</h3>
                      <button className="btn btn-sm btn-blue" onClick={() => navigate("assessments")}>Open Grading Console</button>
                    </div>
                    {dashboard.pendingGrading?.length === 0 ? (
                      <p style={{ color: "var(--ink-3)" }}>All caught up! Zero ungraded submissions.</p>
                    ) : (
                      <div className="stack" style={{ gap: 10 }}>
                        {dashboard.pendingGrading?.map((s: any) => (
                          <div key={s.id} className="row-between" style={{ padding: 12, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                            <div>
                              <strong>{s.student_name}</strong> — {s.assignment_title}
                              <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{s.course_title}</div>
                            </div>
                            <span className="badge badge-amber">Needs Review</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* ADMIN STATS */}
              {user.role === "admin" && (
                <>
                  <div className="grid-4">
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)" }}><Users size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.users}</div><div className="stat-label">Total Accounts ({dashboard.stats.mfaEnabled} 2FA)</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--blue-soft)", color: "var(--blue)" }}><Lock size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.activeSessions}</div><div className="stat-label">Active Sessions</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: dashboard.auditChainValid ? "var(--green-soft)" : "var(--red-soft)", color: dashboard.auditChainValid ? "var(--green)" : "var(--red)" }}><ShieldCheck size={22} /></div>
                      <div><div className="stat-val">{dashboard.auditChainValid ? "Intact" : "Alert"}</div><div className="stat-label">Audit Hash Chain</div></div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}><FileText size={22} /></div>
                      <div><div className="stat-val">{dashboard.stats.documents}</div><div className="stat-label">Vault Documents</div></div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="row-between" style={{ marginBottom: 12 }}>
                      <h3 style={{ fontSize: 17 }}>Latest Security Audit Events</h3>
                      <button className="btn btn-sm btn-primary" onClick={() => navigate("admin")}>Full Security Portal →</button>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Event</th><th>Actor</th><th>Severity</th><th>IP</th></tr></thead>
                        <tbody>
                          {dashboard.recentAudit?.map((ev: any) => (
                            <tr key={ev.id}>
                              <td className="mono"><strong>{ev.action}</strong></td>
                              <td>{ev.actor_email}</td>
                              <td><span className={`badge ${ev.severity === "critical" ? "badge-red" : ev.severity === "warning" ? "badge-amber" : "badge-teal"}`}>{ev.severity}</span></td>
                              <td className="mono">{ev.ip_address}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {page === "courses" && (
            <CoursesView
              user={user}
              courses={courses}
              onRefresh={loadWorkspaceData}
              onOpenStudio={openStudio}
              onNotify={notify}
            />
          )}

          {page === "documents" && (
            <DocumentsView
              user={user}
              docs={docs}
              courses={courses}
              onRefresh={loadWorkspaceData}
              onOpenStudio={openStudio}
              onNotify={notify}
            />
          )}

          {page === "studio" && (
            <NotebookStudio
              user={user}
              docs={docs}
              initialDocId={studioDocId}
              onRefreshDocs={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {page === "assessments" && (
            <AssessmentsView
              user={user}
              courses={courses}
              onRefreshDashboard={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {page === "community" && (
            <CommunityView user={user} courses={courses} onNotify={notify} />
          )}

          {page === "security" && (
            <SecurityAccountView
              user={user}
              onRefreshUser={async () => { await refreshSession(); }}
              onNotify={notify}
            />
          )}

          {page === "admin" && user.role === "admin" && (
            <AdminSecurityView onNotify={notify} />
          )}
        </main>
      </div>

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} color="#5eead4" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
