import { useEffect, useState } from "react";
import {
  Users, Calendar, Video, Bell, BarChart3, Building2, ShieldCheck,
  HelpCircle, CheckCircle2, AlertCircle, CreditCard, Download,
} from "lucide-react";
import { api } from "../api";
import type { User } from "../types";

export type OpsSection =
  | "parent"
  | "attendance"
  | "live"
  | "analytics"
  | "notifications"
  | "school"
  | "platform"
  | "support";

interface Props {
  user: User;
  section: OpsSection;
  onNotify: (msg: string) => void;
}

export function OperationsView({ user, section, onNotify }: Props) {
  const [data, setData] = useState<any>(null);
  const [childSummary, setChildSummary] = useState<any>(null);
  const [attRecords, setAttRecords] = useState<any[]>([]);
  const [timetable, setTimetable] = useState<any[]>([]);
  const [calendar, setCalendar] = useState<any[]>([]);
  const [liveForm, setLiveForm] = useState({ title: "", meetingUrl: "", scheduledStart: "2027-01-10T10:00:00Z", subjectName: "" });
  const [attForm, setAttForm] = useState({ userId: "", attendanceDate: new Date().toISOString().slice(0, 10), status: "present", remarks: "" });
  const [ticketForm, setTicketForm] = useState({ category: "general", subject: "", description: "", priority: "normal" });
  const [newTenant, setNewTenant] = useState({ name: "", slug: "", planCode: "school_standard" });
  const [csvImport, setCsvImport] = useState("email,full_name,role,board_code,class_level,section_name\nnew.student@curiovault.edu,New Learner,student,TN_STATE,10,A");
  const [error, setError] = useState("");

  async function loadSection() {
    setError("");
    setData(null);
    if (section === "parent") {
      const children = await api<any[]>("/api/ops/parent/children");
      setData(children);
      if (children[0]) {
        setChildSummary(await api<any>(`/api/ops/parent/children/${children[0].id}/summary`));
      }
    } else if (section === "attendance") {
      const [att, tt, cal] = await Promise.all([
        api<any[]>("/api/ops/attendance"),
        api<any[]>("/api/ops/timetable"),
        api<any[]>("/api/ops/calendar"),
      ]);
      setAttRecords(att); setTimetable(tt); setCalendar(cal);
    } else if (section === "live") {
      setData(await api<any[]>("/api/ops/live-classes"));
    } else if (section === "analytics") {
      setData(await api<any>("/api/ops/analytics/overview"));
    } else if (section === "notifications") {
      setData(await api<any>("/api/ops/notifications"));
    } else if (section === "school") {
      setData(await api<any>("/api/ops/school/overview"));
    } else if (section === "platform") {
      const [ov, subs] = await Promise.all([
        api<any>("/api/ops/platform/overview"),
        api<any>("/api/ops/platform/subscriptions"),
      ]);
      setData({ overview: ov, subs });
    } else if (section === "support") {
      setData(await api<any[]>("/api/ops/support/tickets"));
    }
  }

  useEffect(() => {
    loadSection().catch((e) => setError(e.message));
  }, [section]);

  const canMarkAtt = ["teacher", "school_admin", "super_admin", "admin"].includes(user.role);
  const canScheduleLive = ["teacher", "school_admin", "super_admin", "admin"].includes(user.role);
  const isSupport = ["support_agent", "school_admin", "super_admin", "admin"].includes(user.role);

  return (
    <div className="stack">
      {error && <div className="alert alert-error">{error}</div>}

      {/* ---------- PARENT PORTAL ---------- */}
      {section === "parent" && (
        <div className="stack">
          <div className="card">
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <Users size={22} color="var(--teal)" /> Parent / Guardian Portal
            </h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>Showing strictly consent-authorized linked learners only.</p>
          </div>
          {Array.isArray(data) && data.length === 0 && (
            <div className="card" style={{ color: "var(--ink-3)" }}>No consent-linked students found for this account. Contact School Administration.</div>
          )}
          {Array.isArray(data) && data.length > 0 && (
            <div className="row" style={{ gap: 8 }}>
              {data.map((ch: any) => (
                <button key={ch.id} className="btn btn-sm btn-primary" onClick={async () => setChildSummary(await api(`/api/ops/parent/children/${ch.id}/summary`))}>
                  {ch.full_name} ({ch.board_code} Cl {ch.class_level})
                </button>
              ))}
            </div>
          )}
          {childSummary && (
            <div className="grid-2">
              <div className="card">
                <h3 style={{ fontSize: 16, marginBottom: 10 }}>Attendance Summary</h3>
                {childSummary.attendanceSummary?.map((r: any) => (
                  <div key={r.status} className="row-between" style={{ padding: "6px 0" }}>
                    <span style={{ textTransform: "capitalize" }}>{r.status}</span><strong>{r.cnt} day(s)</strong>
                  </div>
                ))}
              </div>
              <div className="card">
                <h3 style={{ fontSize: 16, marginBottom: 10 }}>Chapter Unlock Progress</h3>
                {childSummary.chapterProgress?.map((c: any) => (
                  <div key={c.id} className="row-between" style={{ padding: "6px 0" }}>
                    <span>{c.chapter_title}</span>
                    <span className={`badge ${c.state === "UNLOCKED" ? "badge-green" : "badge-red"}`}>{c.state}</span>
                  </div>
                ))}
              </div>
              <div className="card">
                <h3 style={{ fontSize: 16, marginBottom: 10 }}>Assessments &amp; Marks</h3>
                {childSummary.assessments?.length === 0 ? <p style={{ color: "var(--ink-3)" }}>No assessment attempts yet.</p> : childSummary.assessments?.map((m: any) => (
                  <div key={m.id} className="row-between" style={{ padding: "6px 0" }}>
                    <span>{m.title}</span><strong>{Number(m.score_pct_exact).toFixed(2)}%</strong>
                  </div>
                ))}
              </div>
              <div className="card">
                <h3 style={{ fontSize: 16, marginBottom: 10 }}>Upcoming Exams</h3>
                {childSummary.upcomingExams?.map((ex: any, i: number) => (
                  <div key={i} className="row-between" style={{ padding: "6px 0" }}>
                    <span>{ex.title}</span><span className="mono">{ex.start_date}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- ATTENDANCE, TIMETABLE & CALENDAR ---------- */}
      {section === "attendance" && (
        <div className="stack">
          <div className="card">
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <Calendar size={22} color="var(--teal)" /> Attendance, Timetable &amp; Academic Calendar
            </h2>
          </div>
          {canMarkAtt && (
            <form className="card row" style={{ gap: 10, flexWrap: "wrap" }} onSubmit={async (e) => {
              e.preventDefault();
              await api("/api/ops/attendance", { method: "POST", body: JSON.stringify({ ...attForm, userId: Number(attForm.userId) }) });
              await loadSection();
              onNotify("Attendance saved & audited.");
            }}>
              <input placeholder="Student ID" type="number" value={attForm.userId} onChange={(e) => setAttForm({ ...attForm, userId: e.target.value })} style={{ width: 120 }} required />
              <input type="date" value={attForm.attendanceDate} onChange={(e) => setAttForm({ ...attForm, attendanceDate: e.target.value })} />
              <select value={attForm.status} onChange={(e) => setAttForm({ ...attForm, status: e.target.value })}>
                <option value="present">Present</option><option value="absent">Absent</option>
                <option value="late">Late</option><option value="excused">Excused</option>
              </select>
              <input placeholder="Remarks" value={attForm.remarks} onChange={(e) => setAttForm({ ...attForm, remarks: e.target.value })} style={{ flex: 1 }} />
              <button type="submit" className="btn btn-primary btn-sm">Mark / Update</button>
            </form>
          )}
          <div className="grid-2">
            <div className="card">
              <h3 style={{ fontSize: 16, marginBottom: 10 }}>Recent Attendance</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Name</th><th>Status</th></tr></thead>
                  <tbody>
                    {attRecords.slice(0, 15).map((r) => (
                      <tr key={r.id}>
                        <td className="mono">{r.attendance_date}</td><td>{r.full_name}</td>
                        <td><span className={`badge ${r.status === "present" ? "badge-green" : r.status === "late" ? "badge-amber" : "badge-red"}`}>{r.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <h3 style={{ fontSize: 16, marginBottom: 10 }}>Class Timetable</h3>
              {timetable.map((t) => (
                <div key={t.id} className="row-between" style={{ padding: "7px 0", borderBottom: "1px solid var(--border)" }}>
                  <span><strong>{t.day_of_week}</strong> P{t.period_number} • {t.subject_name}</span>
                  <span className="mono" style={{ fontSize: 12 }}>{t.start_time}–{t.end_time} ({t.room})</span>
                </div>
              ))}
              <h3 style={{ fontSize: 15, margin: "16px 0 8px" }}>Academic Calendar</h3>
              {calendar.map((c) => (
                <div key={c.id} className="row-between" style={{ padding: "6px 0" }}>
                  <span>{c.title}</span><span className="badge badge-blue">{c.start_date}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- LIVE CLASSES ---------- */}
      {section === "live" && (
        <div className="stack">
          <div className="card">
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <Video size={22} color="var(--teal)" /> Live Classes &amp; Doubt Sessions
            </h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>Real HTTPS / Google Meet links only — fake meeting links are never generated.</p>
          </div>
          {canScheduleLive && (
            <form className="card grid-4" style={{ gap: 10 }} onSubmit={async (e) => {
              e.preventDefault();
              await api("/api/ops/live-classes", { method: "POST", body: JSON.stringify(liveForm) });
              setLiveForm({ ...liveForm, title: "", meetingUrl: "" });
              await loadSection();
              onNotify("Live class scheduled.");
            }}>
              <input placeholder="Session Title" value={liveForm.title} onChange={(e) => setLiveForm({ ...liveForm, title: e.target.value })} required />
              <input placeholder="Subject" value={liveForm.subjectName} onChange={(e) => setLiveForm({ ...liveForm, subjectName: e.target.value })} />
              <input placeholder="Real Google Meet URL (optional)" value={liveForm.meetingUrl} onChange={(e) => setLiveForm({ ...liveForm, meetingUrl: e.target.value })} />
              <button type="submit" className="btn btn-primary">Schedule</button>
            </form>
          )}
          <div className="stack" style={{ gap: 10 }}>
            {Array.isArray(data) && data.map((lc: any) => (
              <div key={lc.id} className="card row-between" style={{ flexWrap: "wrap", gap: 10 }}>
                <div>
                  <strong>{lc.title}</strong>
                  <div style={{ fontSize: 12.5, color: "var(--ink-3)" }}>{lc.subject_name} • {lc.scheduled_start} • {lc.duration_minutes} mins</div>
                </div>
                {lc.meeting_url ? (
                  <a href={lc.meeting_url} target="_blank" rel="noreferrer" className="btn btn-sm btn-primary">Join Live Class</a>
                ) : (
                  <span className="badge badge-amber"><AlertCircle size={12} /> Meeting link not configured</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------- AI PERFORMANCE ANALYTICS ---------- */}
      {section === "analytics" && data && (
        <div className="stack">
          <div className="card">
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <BarChart3 size={22} color="var(--teal)" /> Evidence-Based Performance Analytics
            </h2>
            <p style={{ fontSize: 13, color: "var(--ink-3)" }}>
              {data.disclaimer || "Video completion alone is never treated as proof of mastery — assessments verify understanding."}
            </p>
          </div>
          <div className="grid-3">
            <div className="stat-card"><div><div className="stat-val">{data.avgAssessmentScore ?? 0}%</div><div className="stat-label">Avg Assessment Score</div></div></div>
            {data.studentCount !== undefined && <div className="stat-card"><div><div className="stat-val">{data.studentCount}</div><div className="stat-label">Students ({data.scope})</div></div></div>}
            {data.attemptsAtOrBelow70 !== undefined && <div className="stat-card"><div><div className="stat-val">{data.attemptsAtOrBelow70}</div><div className="stat-label">Attempts ≤ 70.00%</div></div></div>}
          </div>
          {data.recommendations && (
            <div className="card stack" style={{ gap: 10 }}>
              <h3 style={{ fontSize: 16 }}>Evidence-Backed Recommendations</h3>
              {data.recommendations.map((rec: any, i: number) => (
                <div key={i} style={{ padding: 12, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                  <strong>{rec.title}</strong>
                  <div style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 4 }}>{rec.evidence}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------- NOTIFICATIONS ---------- */}
      {section === "notifications" && data && (
        <div className="stack">
          <div className="card row-between">
            <div>
              <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
                <Bell size={22} color="var(--teal)" /> Notifications ({data.unreadCount} unread)
              </h2>
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                <span className="badge badge-green">In-App: Active</span>
                <span className="badge badge-amber">Email: {data.externalProviders?.email ? "Configured" : "Config Required"}</span>
                <span className="badge badge-amber">SMS/WhatsApp: {data.externalProviders?.sms ? "Configured" : "Config Required"}</span>
              </div>
            </div>
            <button className="btn btn-sm" onClick={async () => { await api("/api/ops/notifications/read-all", { method: "POST" }); loadSection(); onNotify("All notifications marked read."); }}>Mark All Read</button>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {data.notifications?.map((n: any) => (
              <div key={n.id} className="card row-between" style={{ opacity: n.is_read ? 0.72 : 1 }}>
                <div>
                  <strong>{n.title}</strong>
                  <p style={{ fontSize: 13 }}>{n.body}</p>
                </div>
                {!n.is_read && <button className="btn btn-sm btn-primary" onClick={async () => { await api(`/api/ops/notifications/${n.id}/read`, { method: "POST" }); loadSection(); }}><CheckCircle2 size={14} /></button>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------- SCHOOL ADMINISTRATION ---------- */}
      {section === "school" && data && (
        <div className="stack">
          <div className="card row-between">
            <div>
              <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
                <Building2 size={22} color="var(--teal)" /> School Administration (Tenant-Scoped)
              </h2>
              <p style={{ fontSize: 13, color: "var(--ink-3)" }}>{data.schools?.[0]?.name} • {data.users?.length} accounts • {data.classes?.length} classes</p>
            </div>
            <a href="/api/ops/school/users/export" className="btn btn-sm btn-primary"><Download size={14} /> Export CSV</a>
          </div>
          <div className="card">
            <h3 style={{ fontSize: 16, marginBottom: 10 }}>Bulk CSV User Import</h3>
            <textarea rows={3} className="mono" style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid var(--border-strong)" }} value={csvImport} onChange={(e) => setCsvImport(e.target.value)} />
            <button className="btn btn-sm btn-primary" style={{ marginTop: 8 }} onClick={async () => {
              const res = await api<any>("/api/ops/school/users/import", { method: "POST", body: JSON.stringify({ csvText: csvImport }) });
              await loadSection();
              onNotify(`Imported ${res.importedCount} user(s), skipped ${res.skippedCount}.`);
            }}>Validate &amp; Import CSV</button>
          </div>
          <div className="card">
            <h3 style={{ fontSize: 16, marginBottom: 10 }}>Consent-Linked Guardians</h3>
            {data.guardianLinks?.map((g: any) => (
              <div key={g.id} className="row-between" style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                <span><strong>{g.parent_name}</strong> ({g.relationship}) → {g.student_name}</span>
                <span className="badge badge-green">Consent Verified</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------- SUPER ADMIN PLATFORM & SUBSCRIPTIONS ---------- */}
      {section === "platform" && data?.overview && (
        <div className="stack">
          <div className="card">
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={22} color="var(--teal)" /> Platform Super Admin Console
            </h2>
          </div>
          <div className="card stack" style={{ gap: 10 }}>
            <h3 style={{ fontSize: 16 }}>Register New School Tenant</h3>
            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              <input placeholder="School Tenant Name" value={newTenant.name} onChange={(e) => setNewTenant({ ...newTenant, name: e.target.value })} />
              <input placeholder="slug" value={newTenant.slug} onChange={(e) => setNewTenant({ ...newTenant, slug: e.target.value })} />
              <button className="btn btn-sm btn-primary" onClick={async () => {
                await api("/api/ops/platform/tenants", { method: "POST", body: JSON.stringify(newTenant) });
                setNewTenant({ name: "", slug: "", planCode: "school_standard" });
                await loadSection();
                onNotify("Tenant created!");
              }}>Create Tenant</button>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Tenant</th><th>Plan</th><th>Seats</th><th>Storage MB</th><th>Status</th></tr></thead>
                <tbody>
                  {data.overview.tenants?.map((t: any) => (
                    <tr key={t.id}><td><strong>{t.name}</strong></td><td className="mono">{t.plan_code}</td><td>{t.seat_limit}</td><td>{t.storage_limit_mb}</td><td><span className="badge badge-green">{t.status}</span></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h3 style={{ fontSize: 16, marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
              <CreditCard size={18} /> Subscriptions &amp; Billing
            </h3>
            <div className="alert" style={{ background: "#fef3c7", color: "#92400e", padding: 10, borderRadius: 10, fontSize: 13, marginBottom: 12 }}>
              Payment Gateway Status: <strong>{data.subs?.paymentGateway?.provider}</strong> — {data.subs?.paymentGateway?.note}
            </div>
            <div className="grid-3" style={{ gap: 10 }}>
              {data.subs?.plans?.map((p: any) => (
                <div key={p.code} style={{ padding: 14, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
                  <strong>{p.name}</strong>
                  <div style={{ fontSize: 20, fontWeight: 800, margin: "4px 0" }}>₹{p.price_inr}<span style={{ fontSize: 12, fontWeight: 400 }}>/mo</span></div>
                  <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{p.ai_credits_monthly} AI credits • {p.storage_limit_mb} MB</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- SUPPORT TICKETS ---------- */}
      {section === "support" && (
        <div className="stack">
          <div className="card">
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <HelpCircle size={22} color="var(--teal)" /> Support Desk
            </h2>
          </div>
          <form className="card stack" style={{ gap: 10 }} onSubmit={async (e) => {
            e.preventDefault();
            await api("/api/ops/support/tickets", { method: "POST", body: JSON.stringify(ticketForm) });
            setTicketForm({ category: "general", subject: "", description: "", priority: "normal" });
            await loadSection();
            onNotify("Support ticket created.");
          }}>
            <div className="grid-3" style={{ gap: 10 }}>
              <input placeholder="Ticket Subject" value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} required />
              <select value={ticketForm.category} onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}>
                <option value="general">General</option><option value="curriculum">Curriculum</option><option value="account">Account / Login</option>
              </select>
              <select value={ticketForm.priority} onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}>
                <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
              </select>
            </div>
            <textarea rows={2} placeholder="Describe the issue..." value={ticketForm.description} onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })} required />
            <button type="submit" className="btn btn-sm btn-primary" style={{ alignSelf: "flex-start" }}>Submit Ticket</button>
          </form>
          <div className="stack" style={{ gap: 10 }}>
            {Array.isArray(data) && data.map((t: any) => (
              <div key={t.id} className="card row-between" style={{ flexWrap: "wrap", gap: 10 }}>
                <div>
                  <strong>{t.subject}</strong> <span className={`badge ${t.status === "resolved" ? "badge-green" : "badge-amber"}`}>{t.status}</span>
                  <p style={{ fontSize: 13 }}>{t.description}</p>
                  <div style={{ fontSize: 11.5, color: "var(--ink-3)" }}>By {t.reporter_name} ({t.reporter_role})</div>
                </div>
                {isSupport && t.status !== "resolved" && (
                  <button className="btn btn-sm btn-primary" onClick={async () => {
                    await api(`/api/ops/support/tickets/${t.id}`, { method: "PATCH", body: JSON.stringify({ status: "resolved", resolutionNote: "Resolved by Support" }) });
                    loadSection(); onNotify("Ticket resolved.");
                  }}>Resolve</button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
