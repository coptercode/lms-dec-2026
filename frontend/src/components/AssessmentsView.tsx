import { useEffect, useState } from "react";
import { ClipboardCheck, Trophy, Plus, Send, CheckCircle2, Clock, Award, Sparkles } from "lucide-react";
import { api } from "../api";
import type { Course, User } from "../types";

interface Props {
  user: User;
  courses: Course[];
  onRefreshDashboard: () => void;
  onNotify: (msg: string) => void;
}

export function AssessmentsView({ user, courses, onRefreshDashboard, onNotify }: Props) {
  const [subTab, setSubTab] = useState<"assignments" | "quizzes">("assignments");
  const [assignments, setAssignments] = useState<any[]>([]);
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [error, setError] = useState("");

  // Student submit state
  const [submitTarget, setSubmitTarget] = useState<number | null>(null);
  const [responseText, setResponseText] = useState("");

  // Teacher grading state
  const [gradingData, setGradingData] = useState<{ assignment: any; submissions: any[] } | null>(null);
  const [gradeInputs, setGradeInputs] = useState<Record<number, { score: string; feedback: string }>>({});

  // Teacher new assignment
  const [newAssign, setNewAssign] = useState({ courseId: courses[0]?.id || 0, title: "", instructions: "", dueDate: "", maxPoints: 100 });
  const [showNewAssign, setShowNewAssign] = useState(false);

  // Quiz taking state
  const [activeQuiz, setActiveQuiz] = useState<{ quiz: any; questions: any[] } | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [quizResult, setQuizResult] = useState<any | null>(null);

  // Teacher new quiz
  const [showNewQuiz, setShowNewQuiz] = useState(false);
  const [newQuiz, setNewQuiz] = useState({
    courseId: courses[0]?.id || 0,
    title: "",
    description: "",
    prompt: "",
    optA: "",
    optB: "",
    optC: "",
    optD: "",
    correctIndex: 0,
    explanation: "",
  });

  async function loadAll() {
    const [a, q] = await Promise.all([api<any[]>("/api/assignments"), api<any[]>("/api/quizzes")]);
    setAssignments(a);
    setQuizzes(q);
  }

  useEffect(() => {
    loadAll().catch((e) => setError(e.message));
  }, []);

  async function submitAssignment(id: number) {
    setError("");
    try {
      await api(`/api/assignments/${id}/submit`, { method: "POST", body: JSON.stringify({ responseText }) });
      setSubmitTarget(null);
      setResponseText("");
      await loadAll();
      onRefreshDashboard();
      onNotify("Assignment submitted securely! (+35 XP)");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function openSubmissions(id: number) {
    setError("");
    try {
      const data = await api<any>(`/api/assignments/${id}/submissions`);
      setGradingData(data);
      const map: Record<number, { score: string; feedback: string }> = {};
      for (const s of data.submissions) {
        map[s.id] = { score: s.score != null ? String(s.score) : "90", feedback: s.feedback || "" };
      }
      setGradeInputs(map);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function gradeSubmission(subId: number) {
    const g = gradeInputs[subId];
    if (!g) return;
    try {
      await api(`/api/submissions/${subId}/grade`, {
        method: "POST",
        body: JSON.stringify({ score: Number(g.score), feedback: g.feedback }),
      });
      onNotify("Grade & feedback saved!");
      if (gradingData) openSubmissions(gradingData.assignment.id);
      loadAll();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function createAssignment(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/assignments", {
        method: "POST",
        body: JSON.stringify({ ...newAssign, courseId: Number(newAssign.courseId || courses[0]?.id) }),
      });
      setShowNewAssign(false);
      setNewAssign({ courseId: courses[0]?.id || 0, title: "", instructions: "", dueDate: "", maxPoints: 100 });
      loadAll();
      onNotify("Assignment published!");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function startQuiz(id: number) {
    setError("");
    setQuizResult(null);
    try {
      const data = await api<any>(`/api/quizzes/${id}`);
      setActiveQuiz(data);
      setAnswers(new Array(data.questions.length).fill(-1));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function submitQuiz() {
    if (!activeQuiz) return;
    try {
      const res = await api<any>(`/api/quizzes/${activeQuiz.quiz.id}/attempt`, {
        method: "POST",
        body: JSON.stringify({ answers }),
      });
      setQuizResult(res);
      loadAll();
      onRefreshDashboard();
      onNotify(`Quiz graded: ${res.scorePct}% (+${res.xpEarned} XP)`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function createQuiz(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/quizzes", {
        method: "POST",
        body: JSON.stringify({
          courseId: Number(newQuiz.courseId || courses[0]?.id),
          title: newQuiz.title,
          description: newQuiz.description,
          questions: [{
            prompt: newQuiz.prompt,
            options: [newQuiz.optA, newQuiz.optB, newQuiz.optC, newQuiz.optD].filter(Boolean),
            correctIndex: Number(newQuiz.correctIndex),
            explanation: newQuiz.explanation,
          }],
        }),
      });
      setShowNewQuiz(false);
      setNewQuiz({ courseId: courses[0]?.id || 0, title: "", description: "", prompt: "", optA: "", optB: "", optC: "", optD: "", correctIndex: 0, explanation: "" });
      loadAll();
      onNotify("Quiz created!");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h2 style={{ fontSize: 22 }}>Assignments & Mastery Quizzes</h2>
          <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
            Server-graded quizzes never expose answer keys before submission — keeping assessments fair and secure.
          </p>
        </div>
        <div className="studio-tabs" style={{ margin: 0, border: "none", padding: 0 }}>
          <button className={`studio-tab ${subTab === "assignments" ? "active" : ""}`} onClick={() => setSubTab("assignments")}>
            <ClipboardCheck size={15} /> Assignments ({assignments.length})
          </button>
          <button className={`studio-tab ${subTab === "quizzes" ? "active" : ""}`} onClick={() => { setSubTab("quizzes"); setActiveQuiz(null); }}>
            <Trophy size={15} /> Quizzes ({quizzes.length})
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {/* ---------- ASSIGNMENTS ---------- */}
      {subTab === "assignments" && (
        <div className="stack">
          {user.role !== "student" && (
            <div className="row-between">
              <span />
              <button className="btn btn-blue btn-sm" onClick={() => setShowNewAssign(!showNewAssign)}>
                <Plus size={14} /> Create Assignment
              </button>
            </div>
          )}

          {showNewAssign && (
            <form className="card" onSubmit={createAssignment}>
              <h3 style={{ fontSize: 16, marginBottom: 12 }}>New Assignment</h3>
              <div className="grid-3">
                <div className="field"><label>Course</label>
                  <select value={newAssign.courseId || courses[0]?.id || ""} onChange={(e) => setNewAssign({ ...newAssign, courseId: Number(e.target.value) })}>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </select>
                </div>
                <div className="field"><label>Due Date</label><input type="date" value={newAssign.dueDate} onChange={(e) => setNewAssign({ ...newAssign, dueDate: e.target.value })} /></div>
                <div className="field"><label>Max Points</label><input type="number" min={10} max={200} value={newAssign.maxPoints} onChange={(e) => setNewAssign({ ...newAssign, maxPoints: Number(e.target.value) })} /></div>
              </div>
              <div className="field"><label>Title</label><input type="text" required value={newAssign.title} onChange={(e) => setNewAssign({ ...newAssign, title: e.target.value })} /></div>
              <div className="field"><label>Instructions</label><textarea required value={newAssign.instructions} onChange={(e) => setNewAssign({ ...newAssign, instructions: e.target.value })} /></div>
              <button type="submit" className="btn btn-blue">Publish Assignment</button>
            </form>
          )}

          {gradingData && (
            <div className="card stack" style={{ borderColor: "var(--blue)" }}>
              <div className="row-between">
                <h3>Grading: {gradingData.assignment.title}</h3>
                <button className="btn btn-sm" onClick={() => setGradingData(null)}>Close</button>
              </div>
              {gradingData.submissions.length === 0 ? (
                <p style={{ color: "var(--ink-3)" }}>No student submissions yet.</p>
              ) : (
                gradingData.submissions.map((s) => (
                  <div key={s.id} style={{ padding: 14, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
                    <div className="row-between">
                      <strong>{s.student_name} <span style={{ fontWeight: 400, color: "var(--ink-3)" }}>({s.grade_level})</span></strong>
                      <span className={`badge ${s.status === "graded" ? "badge-green" : "badge-amber"}`}>{s.status}</span>
                    </div>
                    <p style={{ marginTop: 8, fontSize: 13.5, color: "var(--ink)" }}>{s.response_text}</p>
                    <div className="row" style={{ marginTop: 10, alignItems: "flex-end" }}>
                      <div style={{ width: 110 }}>
                        <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-3)" }}>Score / {gradingData.assignment.max_points}</label>
                        <input
                          type="number"
                          min={0}
                          max={gradingData.assignment.max_points}
                          value={gradeInputs[s.id]?.score || ""}
                          onChange={(e) => setGradeInputs({ ...gradeInputs, [s.id]: { ...gradeInputs[s.id], score: e.target.value } })}
                        />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-3)" }}>Constructive Feedback</label>
                        <input
                          type="text"
                          placeholder="Great analogy! Next time explain..."
                          value={gradeInputs[s.id]?.feedback || ""}
                          onChange={(e) => setGradeInputs({ ...gradeInputs, [s.id]: { ...gradeInputs[s.id], feedback: e.target.value } })}
                        />
                      </div>
                      <button className="btn btn-primary btn-sm" onClick={() => gradeSubmission(s.id)}>Save Grade</button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="grid-2">
            {assignments.map((a) => (
              <div key={a.id} className="card stack" style={{ gap: 10 }}>
                <div className="row-between">
                  <span className="badge badge-teal">{a.course_title}</span>
                  <span className="badge badge-dark"><Clock size={11} /> Due {a.due_date || "TBA"}</span>
                </div>
                <h3 style={{ fontSize: 17 }}>{a.title}</h3>
                <p style={{ fontSize: 13.5 }}>{a.instructions}</p>

                {user.role === "student" ? (
                  <>
                    {a.submission_status === "graded" && (
                      <div className="alert alert-success">
                        <Award size={18} />
                        <div>
                          <strong>Score: {a.score} / {a.max_points}</strong>
                          {a.feedback && <div>{a.feedback}</div>}
                        </div>
                      </div>
                    )}
                    {a.submission_status === "submitted" && (
                      <div className="alert alert-info">
                        <CheckCircle2 size={16} /> Submitted — waiting for teacher grading.
                      </div>
                    )}
                    {submitTarget === a.id ? (
                      <div className="stack" style={{ gap: 8 }}>
                        <textarea
                          placeholder="Write your clear answer here..."
                          value={responseText}
                          onChange={(e) => setResponseText(e.target.value)}
                        />
                        <div className="row">
                          <button className="btn btn-primary btn-sm" onClick={() => submitAssignment(a.id)}>
                            <Send size={13} /> Submit Work
                          </button>
                          <button className="btn btn-sm" onClick={() => setSubmitTarget(null)}>Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <button className="btn btn-sm btn-primary" style={{ alignSelf: "flex-start" }} onClick={() => { setSubmitTarget(a.id); setResponseText(a.response_text || ""); }}>
                        {a.submission_status ? "Update Submission" : "Submit Answer (+35 XP)"}
                      </button>
                    )}
                  </>
                ) : (
                  <div className="row-between" style={{ paddingTop: 8, borderTop: "1px solid var(--border)" }}>
                    <span style={{ fontSize: 13, color: "var(--ink-3)" }}>
                      {a.submission_count || 0} submission(s) • <strong>{a.ungraded_count || 0} ungraded</strong>
                    </span>
                    <button className="btn btn-sm btn-blue" onClick={() => openSubmissions(a.id)}>Review & Grade</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------- QUIZZES ---------- */}
      {subTab === "quizzes" && (
        <div className="stack">
          {user.role !== "student" && !activeQuiz && (
            <div className="row-between">
              <span style={{ fontSize: 13, color: "var(--ink-3)" }}>Tip: You can also auto-generate & publish quizzes from NotebookLM Studio!</span>
              <button className="btn btn-blue btn-sm" onClick={() => setShowNewQuiz(!showNewQuiz)}>
                <Plus size={14} /> Quick Quiz
              </button>
            </div>
          )}

          {showNewQuiz && (
            <form className="card" onSubmit={createQuiz}>
              <h3 style={{ fontSize: 16, marginBottom: 12 }}>Create Mastery Quiz</h3>
              <div className="grid-2">
                <div className="field"><label>Course</label>
                  <select value={newQuiz.courseId || courses[0]?.id || ""} onChange={(e) => setNewQuiz({ ...newQuiz, courseId: Number(e.target.value) })}>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </select>
                </div>
                <div className="field"><label>Quiz Title</label><input type="text" required value={newQuiz.title} onChange={(e) => setNewQuiz({ ...newQuiz, title: e.target.value })} /></div>
              </div>
              <div className="field"><label>Question Prompt</label><input type="text" required value={newQuiz.prompt} onChange={(e) => setNewQuiz({ ...newQuiz, prompt: e.target.value })} /></div>
              <div className="grid-2">
                <div className="field"><label>Option A</label><input type="text" required value={newQuiz.optA} onChange={(e) => setNewQuiz({ ...newQuiz, optA: e.target.value })} /></div>
                <div className="field"><label>Option B</label><input type="text" required value={newQuiz.optB} onChange={(e) => setNewQuiz({ ...newQuiz, optB: e.target.value })} /></div>
                <div className="field"><label>Option C</label><input type="text" value={newQuiz.optC} onChange={(e) => setNewQuiz({ ...newQuiz, optC: e.target.value })} /></div>
                <div className="field"><label>Option D</label><input type="text" value={newQuiz.optD} onChange={(e) => setNewQuiz({ ...newQuiz, optD: e.target.value })} /></div>
              </div>
              <div className="grid-2">
                <div className="field"><label>Correct Option</label>
                  <select value={newQuiz.correctIndex} onChange={(e) => setNewQuiz({ ...newQuiz, correctIndex: Number(e.target.value) })}>
                    <option value={0}>Option A</option><option value={1}>Option B</option><option value={2}>Option C</option><option value={3}>Option D</option>
                  </select>
                </div>
                <div className="field"><label>Explanation</label><input type="text" value={newQuiz.explanation} onChange={(e) => setNewQuiz({ ...newQuiz, explanation: e.target.value })} /></div>
              </div>
              <button className="btn btn-blue" type="submit">Publish Quiz</button>
            </form>
          )}

          {activeQuiz ? (
            <div className="card card-lg stack">
              <div className="row-between">
                <div>
                  <span className="badge badge-teal">{activeQuiz.quiz.course_title}</span>
                  <h3 style={{ fontSize: 22, marginTop: 6 }}>{activeQuiz.quiz.title}</h3>
                </div>
                <button className="btn btn-sm" onClick={() => { setActiveQuiz(null); setQuizResult(null); }}>Back to Quizzes</button>
              </div>

              {quizResult && (
                <div className={`alert ${quizResult.passed ? "alert-success" : "alert-warn"}`}>
                  <Trophy size={22} />
                  <div>
                    <strong style={{ fontSize: 16 }}>
                      {quizResult.passed ? "Awesome work! Quiz Passed!" : "Good try — review the explanations below!"} ({quizResult.scorePct}%)
                    </strong>
                    <div>{quizResult.correctCount} / {quizResult.totalCount} correct • Earned +{quizResult.xpEarned} XP</div>
                  </div>
                </div>
              )}

              <div className="stack">
                {activeQuiz.questions.map((q, qi) => {
                  const rev = quizResult?.review?.[qi];
                  return (
                    <div key={q.id} style={{ padding: 16, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
                      <strong style={{ display: "block", marginBottom: 10, fontSize: 14.5 }}>{qi + 1}. {q.prompt}</strong>
                      <div className="grid-2" style={{ gap: 8 }}>
                        {q.options.map((opt: string, oi: number) => {
                          let cls = "quiz-option";
                          if (rev) {
                            if (oi === rev.correctIndex) cls += " correct";
                            else if (oi === rev.selectedIndex && !rev.isCorrect) cls += " wrong";
                          } else if (answers[qi] === oi) {
                            cls += " selected";
                          }
                          return (
                            <button key={oi} type="button" className={cls} disabled={Boolean(quizResult) || user.role !== "student"} onClick={() => {
                              const next = [...answers];
                              next[qi] = oi;
                              setAnswers(next);
                            }}>
                              <span>{String.fromCharCode(65 + oi)}.</span> {opt}
                            </button>
                          );
                        })}
                      </div>
                      {rev?.explanation && <p style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 8 }}>💡 {rev.explanation}</p>}
                    </div>
                  );
                })}
              </div>

              {user.role === "student" && !quizResult && (
                <button className="btn btn-primary btn-lg" style={{ alignSelf: "flex-start" }} onClick={submitQuiz}>
                  <CheckCircle2 size={17} /> Submit Quiz for Grading
                </button>
              )}
            </div>
          ) : (
            <div className="grid-2">
              {quizzes.map((q) => (
                <div key={q.id} className="card stack" style={{ gap: 10 }}>
                  <div className="row-between">
                    <span className="badge badge-blue">{q.course_title}</span>
                    <span className="badge badge-amber"><Sparkles size={11} /> +{q.xp_reward} XP</span>
                  </div>
                  <h3>{q.title}</h3>
                  <p style={{ fontSize: 13.5 }}>{q.description}</p>
                  <div className="row-between" style={{ paddingTop: 8, borderTop: "1px solid var(--border)" }}>
                    <span style={{ fontSize: 12.5, color: "var(--ink-3)" }}>
                      {q.question_count} questions • {user.role === "student" ? `Best: ${q.best_score != null ? `${q.best_score}%` : "Not attempted"}` : `${q.attempt_count || 0} attempts`}
                    </span>
                    <button className="btn btn-sm btn-primary" onClick={() => startQuiz(q.id)}>
                      {user.role === "student" ? "Start Quiz" : "Preview"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
