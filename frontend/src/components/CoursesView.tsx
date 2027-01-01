import { useEffect, useState } from "react";
import {
  BookOpen, Plus, CheckCircle2, Clock, Lightbulb, ArrowLeft, Users, Sparkles, KeyRound, FileText,
} from "lucide-react";
import { api } from "../api";
import type { Course, CourseModule, DocItem, Lesson, User } from "../types";

interface Props {
  user: User;
  courses: Course[];
  onRefresh: () => void;
  onOpenStudio: (docId: number) => void;
  onNotify: (msg: string) => void;
}

export function CoursesView({ user, courses, onRefresh, onOpenStudio, onNotify }: Props) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<{ course: Course; modules: CourseModule[]; documents: DocItem[]; roster: any[] } | null>(null);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [catalog, setCatalog] = useState<Course[]>([]);
  const [showJoin, setShowJoin] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [showCreateCourse, setShowCreateCourse] = useState(false);
  const [newCourse, setNewCourse] = useState({ title: "", subtitle: "", subject: "Biology", gradeBand: "Grades 9–12", description: "" });
  const [newModuleTitle, setNewModuleTitle] = useState("");
  const [newLesson, setNewLesson] = useState({ moduleId: 0, title: "", content: "", funFact: "", estMinutes: 10 });
  const [error, setError] = useState("");

  useEffect(() => {
    if (user.role === "student") {
      api<Course[]>("/api/courses/catalog").then(setCatalog).catch(() => {});
    }
  }, [user.role, courses.length]);

  async function openCourse(id: number) {
    setSelectedId(id);
    setError("");
    try {
      const data = await api<any>(`/api/courses/${id}`);
      setDetail(data);
      const firstLesson = data.modules?.[0]?.lessons?.[0] || null;
      setActiveLesson(firstLesson);
      if (data.modules?.[0]) setNewLesson((l) => ({ ...l, moduleId: data.modules[0].id }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleJoinCourse(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const res = await api<{ course: Course; alreadyEnrolled?: boolean }>("/api/courses/join", {
        method: "POST",
        body: JSON.stringify({ joinCode }),
      });
      onNotify(res.alreadyEnrolled ? `You're already in ${res.course.title}!` : `Enrolled in ${res.course.title}! (+20 XP)`);
      setJoinCode("");
      setShowJoin(false);
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const c = await api<Course>("/api/courses", { method: "POST", body: JSON.stringify(newCourse) });
      onNotify(`Created "${c.title}" • Join Code: ${c.join_code}`);
      setShowCreateCourse(false);
      setNewCourse({ title: "", subtitle: "", subject: "Biology", gradeBand: "Grades 9–12", description: "" });
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function markLessonComplete(lessonId: number) {
    try {
      const res = await api<{ xpAwarded: number }>(`/api/lessons/${lessonId}/complete`, { method: "POST" });
      onNotify(res.xpAwarded ? `Lesson completed! +${res.xpAwarded} XP earned!` : "Lesson already marked complete.");
      if (selectedId) openCourse(selectedId);
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleAddModule(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !newModuleTitle.trim()) return;
    try {
      await api(`/api/courses/${selectedId}/modules`, { method: "POST", body: JSON.stringify({ title: newModuleTitle }) });
      setNewModuleTitle("");
      openCourse(selectedId);
      onNotify("Module added!");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleAddLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId) return;
    try {
      await api(`/api/courses/${selectedId}/lessons`, { method: "POST", body: JSON.stringify(newLesson) });
      setNewLesson((l) => ({ ...l, title: "", content: "", funFact: "" }));
      openCourse(selectedId);
      onNotify("Lesson published to module!");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (selectedId && detail) {
    const c = detail.course;
    return (
      <div className="stack">
        <div className="row-between">
          <button className="btn btn-sm" onClick={() => { setSelectedId(null); setDetail(null); }}>
            <ArrowLeft size={15} /> All Courses
          </button>
          <div className="row">
            <span className="badge badge-teal">{c.subject}</span>
            <span className="badge badge-dark">{c.grade_band}</span>
            <span className="badge badge-amber mono"><KeyRound size={12} /> Join Code: {c.join_code}</span>
            <button className="btn btn-sm" onClick={() => navigator.clipboard.writeText(`${window.location.origin}/?invite=${c.join_code}`).then(() => onNotify("Invite link copied."))}>Copy invite link</button>
          </div>
        </div>

        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <img src={c.cover_image} alt={c.title} style={{ width: "100%", height: 170, objectFit: "cover", display: "block" }} />
          <div style={{ padding: 22 }}>
            <h2 style={{ fontSize: 24 }}>{c.title}</h2>
            <p style={{ marginTop: 4 }}>{c.description || c.subtitle}</p>
            <div className="row" style={{ marginTop: 10 }}>
              <span style={{ fontSize: 13, color: "var(--ink-3)" }}>Instructor: <strong>{c.teacher_name}</strong></span>
              <span style={{ fontSize: 13, color: "var(--ink-3)" }}>• Course Code: <code>{c.code}</code></span>
            </div>
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <div className="grid-2" style={{ gridTemplateColumns: "minmax(260px, 0.85fr) minmax(0, 1.45fr)", alignItems: "start" }}>
          <div className="stack">
            <div className="card">
              <h3 style={{ fontSize: 16, marginBottom: 12 }}>Course Modules</h3>
              {detail.modules.length === 0 && <p style={{ fontSize: 13, color: "var(--ink-3)" }}>No modules added yet.</p>}
              <div className="stack" style={{ gap: 12 }}>
                {detail.modules.map((mod) => (
                  <div key={mod.id}>
                    <strong style={{ fontSize: 13.5, display: "block", marginBottom: 6 }}>{mod.title}</strong>
                    <div className="stack" style={{ gap: 6 }}>
                      {mod.lessons.map((l) => (
                        <button
                          key={l.id}
                          className={`nav-item ${activeLesson?.id === l.id ? "active" : ""}`}
                          style={{ border: "1px solid var(--border)", justifyContent: "space-between" }}
                          onClick={() => setActiveLesson(l)}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            {l.isCompleted ? <CheckCircle2 size={15} color="var(--green)" /> : <BookOpen size={15} />}
                            <span style={{ fontSize: 13 }}>{l.title}</span>
                          </span>
                          <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{l.est_minutes}m</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {(user.role === "teacher" || user.role === "admin") && (
                <form onSubmit={handleAddModule} style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-3)", display: "block", marginBottom: 6 }}>Add New Module</label>
                  <div className="row" style={{ flexWrap: "nowrap" }}>
                    <input type="text" placeholder="Module title..." value={newModuleTitle} onChange={(e) => setNewModuleTitle(e.target.value)} />
                    <button className="btn btn-sm btn-primary" type="submit"><Plus size={14} /></button>
                  </div>
                </form>
              )}
            </div>

            <div className="card">
              <h3 style={{ fontSize: 16, marginBottom: 10 }}>Course Documents ({detail.documents.length})</h3>
              {detail.documents.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--ink-3)" }}>Upload documents in the Document Vault to attach them here.</p>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {detail.documents.map((d) => (
                    <div key={d.id} className="row-between" style={{ padding: 10, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                          <FileText size={14} color="var(--teal)" /> {d.title}
                        </strong>
                      </div>
                      <button className="btn btn-sm btn-primary" onClick={() => onOpenStudio(d.id)}>
                        <Sparkles size={13} /> Studio
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="stack">
            {activeLesson ? (
              <div className="card card-lg stack">
                <div className="row-between">
                  <div>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <span className="badge badge-teal"><Clock size={12} /> {activeLesson.est_minutes} min read</span>
                      {activeLesson.isCompleted && <span className="badge badge-green"><CheckCircle2 size={12} /> Completed</span>}
                    </div>
                    <h2 style={{ fontSize: 22 }}>{activeLesson.title}</h2>
                  </div>
                  {user.role === "student" && (
                    <button className="btn btn-primary btn-sm" onClick={() => markLessonComplete(activeLesson.id)}>
                      <CheckCircle2 size={15} /> {activeLesson.isCompleted ? "Completed" : "Complete (+30 XP)"}
                    </button>
                  )}
                </div>

                <p style={{ fontSize: 15, lineHeight: 1.75, color: "var(--ink)", whiteSpace: "pre-wrap" }}>{activeLesson.content}</p>

                {activeLesson.keyTakeaways?.length > 0 && (
                  <div style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 12, padding: 16 }}>
                    <h4 style={{ fontSize: 14, marginBottom: 8 }}>Key Takeaways</h4>
                    <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 5 }}>
                      {activeLesson.keyTakeaways.map((kt, i) => (
                        <li key={i} style={{ fontSize: 13.5, color: "var(--ink-2)" }}>{kt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeLesson.fun_fact && (
                  <div className="fun-fact">
                    <Lightbulb size={22} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong style={{ fontSize: 12.5, color: "#92400e", textTransform: "uppercase", letterSpacing: "0.04em" }}>Did You Know?</strong>
                      <p style={{ fontSize: 13.5, color: "#78350f", marginTop: 2 }}>{activeLesson.fun_fact}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="card empty-state"><p>Select a lesson from the left to start learning.</p></div>
            )}

            {(user.role === "teacher" || user.role === "admin") && detail.modules.length > 0 && (
              <div className="card">
                <h3 style={{ fontSize: 16, marginBottom: 12 }}>Publish New Lesson</h3>
                <form onSubmit={handleAddLesson}>
                  <div className="grid-2">
                    <div className="field">
                      <label>Target Module</label>
                      <select value={newLesson.moduleId} onChange={(e) => setNewLesson({ ...newLesson, moduleId: Number(e.target.value) })}>
                        {detail.modules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>Estimated Minutes</label>
                      <input type="number" min={3} max={90} value={newLesson.estMinutes} onChange={(e) => setNewLesson({ ...newLesson, estMinutes: Number(e.target.value) })} />
                    </div>
                  </div>
                  <div className="field">
                    <label>Lesson Title</label>
                    <input type="text" placeholder="e.g. Light-Dependent Reactions" value={newLesson.title} onChange={(e) => setNewLesson({ ...newLesson, title: e.target.value })} required />
                  </div>
                  <div className="field">
                    <label>Lesson Content</label>
                    <textarea placeholder="Explain the topic clearly for Grades 9–12 students..." value={newLesson.content} onChange={(e) => setNewLesson({ ...newLesson, content: e.target.value })} required />
                  </div>
                  <div className="field">
                    <label>Curiosity "Did You Know?" Fun Fact (Optional)</label>
                    <input type="text" placeholder="A surprising fact that sparks student curiosity..." value={newLesson.funFact} onChange={(e) => setNewLesson({ ...newLesson, funFact: e.target.value })} />
                  </div>
                  <button type="submit" className="btn btn-blue"><Plus size={15} /> Publish Lesson</button>
                </form>
              </div>
            )}

            {(user.role === "teacher" || user.role === "admin") && detail.roster?.length > 0 && (
              <div className="card">
                <h3 style={{ fontSize: 16, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                  <Users size={17} color="var(--teal)" /> Enrolled Students Progress ({detail.roster.length})
                </h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Student</th><th>Grade</th><th>Completed Lessons</th><th>Avg Quiz</th><th>XP</th></tr>
                    </thead>
                    <tbody>
                      {detail.roster.map((st) => (
                        <tr key={st.id}>
                          <td><strong>{st.full_name}</strong><div style={{ fontSize: 12, color: "var(--ink-3)" }}>{st.email}</div></td>
                          <td>{st.grade_level}</td>
                          <td>{st.completed_lessons}</td>
                          <td>{st.avg_quiz_score != null ? `${Math.round(st.avg_quiz_score)}%` : "—"}</td>
                          <td><span className="badge badge-amber">{st.xp} XP</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h2 style={{ fontSize: 22 }}>{user.role === "student" ? "My Learning Courses" : "Course Management"}</h2>
          <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
            {user.role === "student"
              ? "Explore interactive Grades 9–12 lessons or join a new class using your teacher's 6-character code."
              : "Build modules, publish curiosity-sparking lessons, and track student progress."}
          </p>
        </div>
        {user.role === "student" ? (
          <button className="btn btn-primary" onClick={() => setShowJoin(!showJoin)}>
            <KeyRound size={15} /> Join with Code
          </button>
        ) : (
          <button className="btn btn-blue" onClick={() => setShowCreateCourse(!showCreateCourse)}>
            <Plus size={15} /> New Course
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {showJoin && (
        <form onSubmit={handleJoinCourse} className="card">
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div className="field" style={{ flex: 1, marginBottom: 0 }}>
              <label>Teacher Join Code (Try <code>HIS104</code>)</label>
              <input type="text" placeholder="Enter 6-char code" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} maxLength={10} required />
            </div>
            <button className="btn btn-primary" type="submit">Enroll Now</button>
          </div>
        </form>
      )}

      {showCreateCourse && (
        <form onSubmit={handleCreateCourse} className="card">
          <h3 style={{ fontSize: 16, marginBottom: 14 }}>Create New Course</h3>
          <div className="grid-2">
            <div className="field"><label>Course Title</label><input type="text" value={newCourse.title} onChange={(e) => setNewCourse({ ...newCourse, title: e.target.value })} required /></div>
            <div className="field"><label>Subject</label>
              <select value={newCourse.subject} onChange={(e) => setNewCourse({ ...newCourse, subject: e.target.value })}>
                <option>Biology</option><option>Physics</option><option>Chemistry</option>
                <option>Mathematics</option><option>Computer Science</option><option>History</option>
              </select>
            </div>
          </div>
          <div className="field"><label>Short Subtitle</label><input type="text" value={newCourse.subtitle} onChange={(e) => setNewCourse({ ...newCourse, subtitle: e.target.value })} /></div>
          <div className="field"><label>Description</label><textarea value={newCourse.description} onChange={(e) => setNewCourse({ ...newCourse, description: e.target.value })} /></div>
          <button type="submit" className="btn btn-blue">Create Course & Generate Join Code</button>
        </form>
      )}

      <div className="grid-3">
        {courses.map((c) => {
          const total = Number(c.total_lessons || 0);
          const done = Number(c.completed_lessons || 0);
          const pct = total ? Math.round((done / total) * 100) : 0;
          return (
            <article key={c.id} className="course-card" onClick={() => openCourse(c.id)}>
              <img src={c.cover_image} alt={c.title} className="course-cover" />
              <div className="course-body">
                <div className="row-between">
                  <span className="badge badge-teal">{c.subject}</span>
                  <span style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>{c.grade_band}</span>
                </div>
                <h3>{c.title}</h3>
                <p>{c.subtitle || c.description}</p>
                {user.role === "student" ? (
                  <div>
                    <div className="row-between" style={{ fontSize: 12, color: "var(--ink-3)", marginBottom: 5 }}>
                      <span>{done}/{total} lessons</span><span>{pct}%</span>
                    </div>
                    <div className="progress-track"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
                  </div>
                ) : (
                  <div className="row-between" style={{ fontSize: 12.5, color: "var(--ink-3)", paddingTop: 6, borderTop: "1px solid var(--border)" }}>
                    <span>{c.student_count || 0} student(s)</span>
                    <span className="mono">Code: <strong>{c.join_code}</strong></span>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {user.role === "student" && catalog.filter((c) => !c.is_enrolled).length > 0 && (
        <div className="card">
          <h3 style={{ fontSize: 16, marginBottom: 10 }}>Discover More School Courses</h3>
          <p style={{ fontSize: 13, color: "var(--ink-3)", marginBottom: 12 }}>Ask your teacher for the Join Code to unlock these courses.</p>
          <div className="grid-3">
            {catalog.filter((c) => !c.is_enrolled).map((c) => (
              <div key={c.id} style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 14, background: "var(--bg)" }}>
                <span className="badge badge-amber">{c.subject}</span>
                <strong style={{ display: "block", marginTop: 8 }}>{c.title}</strong>
                <p style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 3 }}>{c.subtitle}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
