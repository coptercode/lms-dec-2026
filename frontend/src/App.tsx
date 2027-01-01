import { useEffect, useState } from "react";
import {
  LayoutDashboard, BookOpen, FileText, Sparkles, ClipboardCheck, MessageCircle,
  ShieldCheck, Lock, LogOut, Menu, Flame, Award, Lightbulb, Trophy, Users,
  CheckCircle2, GraduationCap, Video, FolderOpen, BarChart3, Calendar, Bell,
  Building2, HelpCircle, Bot,
} from "lucide-react";
import { api, setCsrfToken } from "./api";
import type { Badge, Course, CurriculumSelection, DocItem, LevelInfo, User } from "./types";
import { AuthScreen } from "./components/AuthScreen";
import { NotebookStudio } from "./components/NotebookStudio";
import { CoursesView } from "./components/CoursesView";
import { DocumentsView } from "./components/DocumentsView";
import { AssessmentsView } from "./components/AssessmentsView";
import { CommunityView } from "./components/CommunityView";
import { SecurityAccountView } from "./components/SecurityAccountView";
import { AdminSecurityView } from "./components/AdminSecurityView";
import { CurriculumView } from "./components/CurriculumView";
import { AiTutorView } from "./components/AiTutorView";
import { VideoStudioView } from "./components/VideoStudioView";
import { ContentLibraryView } from "./components/ContentLibraryView";
import { ProgressionView } from "./components/ProgressionView";
import { OperationsView, type OpsSection } from "./components/OperationsView";

type PageKey =
  | "dashboard"
  | "curriculum"
  | "tutor"
  | "videos"
  | "content"
  | "progression"
  | "courses"
  | "documents"
  | "studio"
  | "assessments"
  | "community"
  | "parent"
  | "attendance"
  | "live"
  | "analytics"
  | "notifications"
  | "school"
  | "platform"
  | "support"
  | "security"
  | "admin";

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
  const [tutorSeed, setTutorSeed] = useState<CurriculumSelection | null>(null);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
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
    api<{ unreadCount: number }>("/api/ops/notifications")
      .then((n) => setUnreadNotifs(n.unreadCount || 0))
      .catch(() => {});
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
    setPage(u.role === "parent" ? "parent" : u.role === "content_admin" ? "videos" : u.role === "support_agent" ? "support" : "dashboard");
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

  function openTutorWithContext(sel: CurriculumSelection) {
    setTutorSeed(sel);
    setPage("tutor");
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

  const isAdmin = ["super_admin", "admin", "school_admin"].includes(user.role);
  const isSuperAdmin = ["super_admin", "admin"].includes(user.role);
  const isParent = user.role === "parent";
  const isContentAdmin = user.role === "content_admin";

  const multiBoardNav: { key: PageKey; label: string; icon: React.ReactNode; show: boolean }[] = [
    { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={18} />, show: true },
    { key: "parent", label: "Parent Portal", icon: <Users size={18} />, show: isParent || isSuperAdmin },
    { key: "curriculum", label: "Multi-Board Curriculum", icon: <GraduationCap size={18} />, show: true },
    { key: "tutor", label: "AI Personal Tutor", icon: <Bot size={18} />, show: true },
    { key: "videos", label: isContentAdmin || isAdmin ? "AI Video Studio" : "Official Videos", icon: <Video size={18} />, show: true },
    { key: "content", label: "Content Library", icon: <FolderOpen size={18} />, show: true },
    { key: "progression", label: "Assessments & >70%", icon: <ClipboardCheck size={18} />, show: true },
    { key: "attendance", label: "Attendance & Timetable", icon: <Calendar size={18} />, show: true },
    { key: "live", label: "Live Classes", icon: <Video size={18} />, show: true },
    { key: "analytics", label: "Performance Analytics", icon: <BarChart3 size={18} />, show: true },
    { key: "notifications", label: unreadNotifs ? `Notifications (${unreadNotifs})` : "Notifications", icon: <Bell size={18} />, show: true },
  ];

  const classicNav: { key: PageKey; label: string; icon: React.ReactNode }[] = [
    { key: "courses", label: user.role === "student" ? "My Courses" : "Courses", icon: <BookOpen size={18} /> },
    { key: "documents", label: "Document Vault", icon: <FileText size={18} /> },
    { key: "studio", label: "NotebookLM Studio", icon: <Sparkles size={18} /> },
    { key: "assessments", label: "Assignments & Quizzes", icon: <ClipboardCheck size={18} /> },
    { key: "community", label: "Q&A & Notices", icon: <MessageCircle size={18} /> },
  ];

  const pageTitles: Record<PageKey, string> = {
    dashboard: `${user.roleLabel || user.role.toUpperCase()} Hub`,
    curriculum: "Multi-Board Curriculum Engine (Classes 9–12)",
    tutor: "AI Personal Tutor (10 Modes)",
    videos: "Official AI Concept Video Studio & Library",
    content: "Centralized Digital Content Library",
    progression: "Multi-Type Assessments & Strict >70% Progression",
    courses: "Courses & Interactive Lessons",
    documents: "Safe Document Vault",
    studio: "NotebookLM Audio & Video Studio",
    assessments: "Assignments & Mastery Quizzes",
    community: "Class Q&A & Announcements",
    parent: "Parent / Guardian Portal",
    attendance: "Attendance, Timetable & Calendar",
    live: "Live Classes & Doubt Sessions",
    analytics: "Evidence-Based Performance Analytics",
    notifications: "Notifications & Delivery Preferences",
    school: "School Administration",
    platform: "Platform Super Admin & Subscriptions",
    support: "Support Desk",
    security: "Account & Security Center",
    admin: "Admin Security Portal",
  };

  const opsSections: OpsSection[] = ["parent", "attendance", "live", "analytics", "notifications", "school", "platform", "support"];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "open" : ""}`}>
        <div className="sidebar-logo">
          <div className="sidebar-logo-mark"><ShieldCheck size={20} /></div>
          <div>
            <strong style={{ fontFamily: "var(--font-display)", fontSize: 16, display: "block", lineHeight: 1.1 }}>CurioVault</strong>
            <span style={{ fontSize: 11, color: "var(--ink-3)", fontWeight: 600 }}>Multi-Board LMS • Cl 9–12</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary Navigation">
          <div className="nav-section-label">Multi-Board LMS</div>
          {multiBoardNav.filter((n) => n.show).map((item) => (
            <button key={item.key} className={`nav-item ${page === item.key ? "active" : ""}`} onClick={() => navigate(item.key)}>
              {item.icon}<span>{item.label}</span>
            </button>
          ))}

          <div className="nav-section-label">Coursework &amp; Studio</div>
          {classicNav.map((item) => (
            <button key={item.key} className={`nav-item ${page === item.key ? "active" : ""}`} onClick={() => navigate(item.key)}>
              {item.icon}<span>{item.label}</span>
            </button>
          ))}

          <div className="nav-section-label">Administration &amp; Security</div>
          {isAdmin && (
            <button className={`nav-item ${page === "school" ? "active" : ""}`} onClick={() => navigate("school")}>
              <Building2 size={18} /><span>School Admin</span>
            </button>
          )}
          {isSuperAdmin && (
            <button className={`nav-item ${page === "platform" ? "active" : ""}`} onClick={() => navigate("platform")}>
              <ShieldCheck size={18} /><span>Platform &amp; Billing</span>
            </button>
          )}
          <button className={`nav-item ${page === "support" ? "active" : ""}`} onClick={() => navigate("support")}>
            <HelpCircle size={18} /><span>Support Desk</span>
          </button>
          <button className={`nav-item ${page === "security" ? "active" : ""}`} onClick={() => navigate("security")}>
            <Lock size={18} /><span>Account &amp; Security</span>
          </button>
          {isSuperAdmin && (
            <button className={`nav-item ${page === "admin" ? "active-admin" : ""}`} onClick={() => navigate("admin")}>
              <ShieldCheck size={18} /><span>Security Command</span>
            </button>
          )}
        </nav>

        <div className="sidebar-user">
          <div className="user-card">
            <div className="avatar" style={{ background: user.avatarColor }}>{user.fullName.slice(0, 1)}</div>
            <div className="user-meta" style={{ minWidth: 0 }}>
              <strong style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user.fullName}</strong>
              <span>{user.roleLabel || user.role} {user.boardCode ? `• ${user.boardCode}` : ""}</span>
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
            <span className={`badge ${isSuperAdmin ? "badge-dark" : user.role === "teacher" ? "badge-blue" : "badge-teal"}`}>
              <ShieldCheck size={13} /> {(user.roleLabel || user.role).toUpperCase()}
            </span>
          </div>
        </header>

        <main className="content">
          {page === "dashboard" && dashboard && (
            <div className="stack">
              <section className="spark-banner">
                <div>
                  <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", marginBottom: 10 }}>
                    {user.role === "student" ? `${user.boardCode || "Multi-Board"} • Class ${user.classLevel || "9–12"} • Lvl ${level?.level || 1}` : `${(user.roleLabel || user.role).toUpperCase()} PORTAL`}
                  </span>
                  <h2>Hello, {greetingName(user.fullName)}!</h2>
                  <p>
                    Unified multi-board LMS for Tamil Nadu State Board, CBSE, ICSE (9–10), and ISC (11–12) — with strict &gt;70.00% progression, admin-controlled video studio, and zero-trust security.
                  </p>
                  <div className="row" style={{ marginTop: 16, flexWrap: "wrap", gap: 8 }}>
                    <button className="btn btn-amber btn-sm" onClick={() => navigate("curriculum")}>
                      <GraduationCap size={15} /> Explore Curriculum
                    </button>
                    <button className="btn btn-sm" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.3)" }} onClick={() => navigate("videos")}>
                      <Video size={15} /> {isContentAdmin || isAdmin ? "Open Video Studio" : "Watch Official Videos"}
                    </button>
                    <button className="btn btn-sm" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.3)" }} onClick={() => navigate("tutor")}>
                      <Bot size={15} /> Ask AI Tutor
                    </button>
                  </div>
                </div>
                {dashboard.spark && (
                  <div className="spark-box">
                    <strong><Lightbulb size={15} /> Daily Curiosity Spark • {dashboard.spark.topic}</strong>
                    <p>{dashboard.spark.question}</p>
                    {showHint ? (
                      <div className="spark-hint">💡 {dashboard.spark.hint}</div>
                    ) : (
                      <button className="btn btn-sm" style={{ marginTop: 10, background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.28)" }} onClick={() => setShowHint(true)}>
                        Reveal Clue
                      </button>
                    )}
                  </div>
                )}
              </section>

              {user.role === "student" && (
                <>
                  <div className="grid-4">
                    <div className="stat-card"><div className="stat-icon" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)" }}><BookOpen size={22} /></div><div><div className="stat-val">{dashboard.stats.courses}</div><div className="stat-label">Courses</div></div></div>
                    <div className="stat-card"><div className="stat-icon" style={{ background: "var(--blue-soft)", color: "var(--blue)" }}><FileText size={22} /></div><div><div className="stat-val">{dashboard.stats.documents}</div><div className="stat-label">Vault Docs</div></div></div>
                    <div className="stat-card"><div className="stat-icon" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}><Trophy size={22} /></div><div><div className="stat-val">{dashboard.stats.avgScore}%</div><div className="stat-label">Avg Quiz Score</div></div></div>
                    <div className="stat-card"><div className="stat-icon" style={{ background: "var(--coral-soft)", color: "var(--coral)" }}><Flame size={22} /></div><div><div className="stat-val">{dashboard.streakDays} Days</div><div className="stat-label">Streak</div></div></div>
                  </div>
                </>
              )}

              {user.role === "teacher" && (
                <div className="grid-4">
                  <div className="stat-card"><div className="stat-icon" style={{ background: "var(--blue-soft)", color: "var(--blue)" }}><BookOpen size={22} /></div><div><div className="stat-val">{dashboard.stats.courses}</div><div className="stat-label">Courses</div></div></div>
                  <div className="stat-card"><div className="stat-icon" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)" }}><Users size={22} /></div><div><div className="stat-val">{dashboard.stats.enrollments}</div><div className="stat-label">Enrollments</div></div></div>
                  <div className="stat-card"><div className="stat-icon" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}><ClipboardCheck size={22} /></div><div><div className="stat-val">{dashboard.stats.pendingGrading}</div><div className="stat-label">To Grade</div></div></div>
                  <div className="stat-card"><div className="stat-icon" style={{ background: "var(--green-soft)", color: "var(--green)" }}><Sparkles size={22} /></div><div><div className="stat-val">{dashboard.stats.studioMedia}</div><div className="stat-label">Studio Media</div></div></div>
                </div>
              )}

              {!["student", "teacher"].includes(user.role) && (
                <div className="grid-4">
                  <div className="stat-card"><div className="stat-icon" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)" }}><Users size={22} /></div><div><div className="stat-val">{dashboard.stats.users}</div><div className="stat-label">Accounts ({dashboard.stats.mfaEnabled} 2FA)</div></div></div>
                  <div className="stat-card"><div className="stat-icon" style={{ background: "var(--blue-soft)", color: "var(--blue)" }}><Video size={22} /></div><div><div className="stat-val">{dashboard.stats.publishedVideos}/{dashboard.stats.officialVideos}</div><div className="stat-label">Official Videos Published</div></div></div>
                  <div className="stat-card"><div className="stat-icon" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}><Lock size={22} /></div><div><div className="stat-val">{dashboard.stats.pendingOverrides}</div><div className="stat-label">Pending Overrides</div></div></div>
                  <div className="stat-card"><div className="stat-icon" style={{ background: "var(--green-soft)", color: "var(--green)" }}><ShieldCheck size={22} /></div><div><div className="stat-val">{dashboard.auditChainValid ? "Intact" : "Alert"}</div><div className="stat-label">Audit Chain</div></div></div>
                </div>
              )}
            </div>
          )}

          {page === "curriculum" && <CurriculumView user={user} onOpenTutor={openTutorWithContext} onOpenAssessments={() => navigate("progression")} onNotify={notify} />}
          {page === "tutor" && <AiTutorView initialSelection={tutorSeed} onNotify={notify} />}
          {page === "videos" && <VideoStudioView user={user} onNotify={notify} />}
          {page === "content" && <ContentLibraryView user={user} onNotify={notify} />}
          {page === "progression" && <ProgressionView user={user} onNotify={notify} />}
          {opsSections.includes(page as OpsSection) && <OperationsView user={user} section={page as OpsSection} onNotify={notify} />}

          {page === "courses" && <CoursesView user={user} courses={courses} onRefresh={loadWorkspaceData} onOpenStudio={openStudio} onNotify={notify} />}
          {page === "documents" && <DocumentsView user={user} docs={docs} courses={courses} onRefresh={loadWorkspaceData} onOpenStudio={openStudio} onNotify={notify} />}
          {page === "studio" && <NotebookStudio user={user} docs={docs} initialDocId={studioDocId} onRefreshDocs={loadWorkspaceData} onNotify={notify} />}
          {page === "assessments" && <AssessmentsView user={user} courses={courses} onRefreshDashboard={loadWorkspaceData} onNotify={notify} />}
          {page === "community" && <CommunityView user={user} courses={courses} onNotify={notify} />}
          {page === "security" && <SecurityAccountView user={user} onRefreshUser={async () => { await refreshSession(); }} onNotify={notify} />}
          {page === "admin" && isSuperAdmin && <AdminSecurityView onNotify={notify} />}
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
