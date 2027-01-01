import { useEffect, useState } from "react";
import { Lock, CheckCircle2, ShieldCheck, ClipboardCheck, Send, AlertTriangle } from "lucide-react";
import { api } from "../api";
import type { User } from "../types";

interface Props {
  user: User;
  onNotify: (msg: string) => void;
}

export function ProgressionView({ user, onNotify }: Props) {
  const isTeacher = user.role === "teacher" || user.role === "school_admin" || user.role === "super_admin" || user.role === "admin";
  const isApprover = ["coordinator", "school_admin", "super_admin", "admin"].includes(user.role);

  const [tab, setTab] = useState<"assessments" | "progression" | "overrides" | "grading">("assessments");
  const [assessments, setAssessments] = useState<any[]>([]);
  const [active, setActive] = useState<{ assessment: any; questions: any[] } | null>(null);
  const [responses, setResponses] = useState<Record<number, any>>({});
  const [result, setResult] = useState<any>(null);
  const [unlocks, setUnlocks] = useState<any[]>([]);
  const [overrides, setOverrides] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [pendingAttempts, setPendingAttempts] = useState<any[]>([]);
  const [gradeDraft, setGradeDraft] = useState<Record<string, string>>({});

  // Override request form (teacher)
  const [ovForm, setOvForm] = useState({ studentId: "", targetChapterId: "", originalScoreExact: "70.00", reasonCode: "REMEDIAL_COMPLETED", evidenceText: "" });

  // Live threshold rule tester
  const [testScore, setTestScore] = useState("70.01");
  const [testResult, setTestResult] = useState<any>(null);
  const [error, setError] = useState("");

  async function loadAll() {
    const [a, u, o] = await Promise.all([
      api<any[]>("/api/assessments-v2"),
      api<any[]>("/api/assessments-v2/progression/mine"),
      api<any[]>("/api/assessments-v2/overrides/list"),
    ]);
    setAssessments(a);
    setUnlocks(u);
    setOverrides(o);
    if (isApprover) {
      api<any[]>("/api/assessments-v2/overrides/history").then(setHistory).catch(() => {});
    }
    if (isTeacher) {
      api<any[]>("/api/assessments-v2/attempts/pending").then(setPendingAttempts).catch(() => {});
    }
  }

  useEffect(() => { loadAll().catch((e) => setError(e.message)); }, []);

  async function openAssessment(id: number) {
    setError(""); setResult(null); setResponses({});
    const data = await api<any>(`/api/assessments-v2/${id}`);
    setActive(data);
  }

  async function submitAttempt() {
    if (!active) return;
    setError("");
    try {
      const res = await api<any>(`/api/assessments-v2/${active.assessment.id}/submit`, {
        method: "POST",
        body: JSON.stringify({ responses }),
      });
      setResult(res);
      await loadAll();
      onNotify(res.requiresManualGrading ? "Submitted! Awaiting teacher grading of subjective items." : `Scored ${res.scoreDisplay}!`);
    } catch (e) { setError((e as Error).message); }
  }

  async function runThresholdCheck(val: string) {
    setTestScore(val);
    const res = await api<any>("/api/assessments-v2/evaluate-threshold", {
      method: "POST",
      body: JSON.stringify({ scorePctExact: Number(val) }),
    });
    setTestResult(res);
  }

  async function requestOverride(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/assessments-v2/overrides", {
        method: "POST",
        body: JSON.stringify({
          studentId: Number(ovForm.studentId),
          targetChapterId: Number(ovForm.targetChapterId),
          originalScoreExact: Number(ovForm.originalScoreExact),
          reasonCode: ovForm.reasonCode,
          evidenceText: ovForm.evidenceText,
        }),
      });
      setOvForm({ ...ovForm, evidenceText: "" });
      await loadAll();
      onNotify("Faculty override request submitted for Coordinator approval.");
    } catch (e) { setError((e as Error).message); }
  }

  async function decideOverride(id: number, decision: "approved" | "rejected" | "revoked") {
    await api(`/api/assessments-v2/overrides/${id}/decision`, {
      method: "PATCH",
      body: JSON.stringify({ decision, reviewNote: `Decision recorded by ${user.fullName}` }),
    });
    await loadAll();
    onNotify(`Override ${decision}. Original assessment score preserved.`);
  }

  async function finalizeAttempt(att: any) {
    const scores: Record<string, number> = {};
    for (const [qId, info] of Object.entries<any>(att.itemScores)) {
      if (info.status === "awaiting_teacher_grading") {
        scores[qId] = Number(gradeDraft[`${att.id}-${qId}`] ?? info.max);
      }
    }
    const res = await api<any>(`/api/assessments-v2/attempts/${att.id}/grade`, {
      method: "POST",
      body: JSON.stringify({ scores }),
    });
    await loadAll();
    onNotify(`Finalized at ${res.scoreDisplay}!`);
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <ClipboardCheck size={22} color="var(--teal)" /> Multi-Type Assessments &amp; Strict &gt;70% Progression
            </h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
              Automatic chapter unlock requires finalized score <strong>strictly greater than 70.00%</strong> (70.01% unlocks; 70.00% &amp; 69.99% stay locked).
            </p>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button className={`btn btn-sm ${tab === "assessments" ? "btn-primary" : ""}`} onClick={() => setTab("assessments")}>Assessments ({assessments.length})</button>
            <button className={`btn btn-sm ${tab === "progression" ? "btn-primary" : ""}`} onClick={() => setTab("progression")}>Chapter Unlocks</button>
            <button className={`btn btn-sm ${tab === "overrides" ? "btn-primary" : ""}`} onClick={() => setTab("overrides")}>Faculty Overrides ({overrides.length})</button>
            {isTeacher && <button className={`btn btn-sm ${tab === "grading" ? "btn-dark" : ""}`} onClick={() => setTab("grading")}>Manual Grading ({pendingAttempts.length})</button>}
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {tab === "assessments" && !active && (
        <div className="grid-2">
          {assessments.map((a) => (
            <div key={a.id} className="card">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span className="badge badge-teal">{a.board_code || "Board"} Cl {a.class_level || "—"}</span>
                <span className="badge badge-blue">{a.question_count} Qs • {a.total_marks} marks</span>
              </div>
              <h3 style={{ fontSize: 16.5 }}>{a.title}</h3>
              <p style={{ fontSize: 13, margin: "6px 0 10px" }}>{a.description}</p>
              {a.unlocks_chapter_title && (
                <div style={{ fontSize: 12, color: "var(--teal-dark)", marginBottom: 10 }}>
                  <Lock size={12} /> Unlocks: <strong>{a.unlocks_chapter_title}</strong> (strictly &gt; 70.00%)
                </div>
              )}
              <button className="btn btn-sm btn-primary" onClick={() => openAssessment(a.id)}>Start / Preview Assessment</button>
            </div>
          ))}
        </div>
      )}

      {tab === "assessments" && active && (
        <div className="card stack" style={{ gap: 14 }}>
          <div className="row-between">
            <div>
              <h3>{active.assessment.title}</h3>
              <div style={{ fontSize: 12.5, color: "var(--ink-3)" }}>Answer keys are strictly withheld from students prior to submission.</div>
            </div>
            <button className="btn btn-sm" onClick={() => setActive(null)}>Back</button>
          </div>

          {active.questions.map((q, idx) => (
            <div key={q.id} style={{ padding: 14, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span className="badge badge-blue">{q.questionType.replace(/_/g, " ")}</span>
                <span style={{ fontSize: 12, color: "var(--ink-3)" }}>{q.marks} mark(s)</span>
              </div>
              <p style={{ fontWeight: 600, marginBottom: 8 }}>Q{idx + 1}. {q.prompt}</p>

              {(q.questionType === "single_mcq" || q.questionType === "assertion_reason" || q.questionType === "diagram_based" || q.questionType === "case_based") && (
                <div className="stack" style={{ gap: 6 }}>
                  {q.options.map((opt: string, oi: number) => (
                    <label key={oi} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                      <input type="radio" name={`q-${q.id}`} checked={responses[q.id] === oi} onChange={() => setResponses({ ...responses, [q.id]: oi })} />
                      {opt}
                    </label>
                  ))}
                </div>
              )}

              {q.questionType === "multiple_select" && (
                <div className="stack" style={{ gap: 6 }}>
                  {q.options.map((opt: string, oi: number) => {
                    const cur: number[] = Array.isArray(responses[q.id]) ? responses[q.id] : [];
                    return (
                      <label key={oi} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                        <input type="checkbox" checked={cur.includes(oi)} onChange={(e) => {
                          const next = e.target.checked ? [...cur, oi] : cur.filter((x) => x !== oi);
                          setResponses({ ...responses, [q.id]: next });
                        }} />
                        {opt}
                      </label>
                    );
                  })}
                </div>
              )}

              {q.questionType === "true_false" && (
                <div className="row" style={{ gap: 16 }}>
                  <label><input type="radio" name={`q-${q.id}`} checked={responses[q.id] === true} onChange={() => setResponses({ ...responses, [q.id]: true })} /> True</label>
                  <label><input type="radio" name={`q-${q.id}`} checked={responses[q.id] === false} onChange={() => setResponses({ ...responses, [q.id]: false })} /> False</label>
                </div>
              )}

              {(q.questionType === "fill_blank" || q.questionType === "numerical") && (
                <input type={q.questionType === "numerical" ? "number" : "text"} step="any" placeholder="Enter your answer..." value={responses[q.id] ?? ""} onChange={(e) => setResponses({ ...responses, [q.id]: e.target.value })} />
              )}

              {(q.questionType === "short_answer" || q.questionType === "long_answer") && (
                <textarea rows={3} placeholder="Write your response (graded by teacher)..." value={responses[q.id] ?? ""} onChange={(e) => setResponses({ ...responses, [q.id]: e.target.value })} />
              )}
            </div>
          ))}

          {result ? (
            <div className="alert" style={{ background: result.progression?.passesStrictGreaterThan70 ? "var(--green-soft)" : "var(--amber-soft)", padding: 14, borderRadius: 12 }}>
              <strong>Exact Score: {result.scoreDisplay}</strong> ({result.earnedMarks}/{result.totalMarks}) — Status: {result.status}
              {result.progression && <div style={{ marginTop: 4 }}>{result.progression.reason}</div>}
            </div>
          ) : (
            <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={submitAttempt}>
              <Send size={15} /> Submit Assessment
            </button>
          )}
        </div>
      )}

      {tab === "progression" && (
        <div className="stack">
          <div className="card">
            <h3 style={{ fontSize: 17, marginBottom: 10 }}>Strict &gt; 70.00% Threshold Rule Verifier</h3>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {["69.99", "70.00", "70.01"].map((v) => (
                <button key={v} className="btn btn-sm" onClick={() => runThresholdCheck(v)}>Test {v}%</button>
              ))}
              <input type="number" step="0.01" value={testScore} onChange={(e) => setTestScore(e.target.value)} style={{ width: 110 }} />
              <button className="btn btn-sm btn-primary" onClick={() => runThresholdCheck(testScore)}>Evaluate</button>
            </div>
            {testResult && (
              <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: testResult.passesStrictGreaterThan70 ? "var(--green-soft)" : "var(--red-soft)", fontSize: 13.5 }}>
                <strong>{testResult.state}</strong> — {testResult.reason}
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ fontSize: 17, marginBottom: 12 }}>Chapter Unlock Status</h3>
            <div className="stack" style={{ gap: 10 }}>
              {unlocks.length === 0 ? <p style={{ color: "var(--ink-3)" }}>No chapter progression records yet.</p> : unlocks.map((u) => (
                <div key={u.id} className="row-between" style={{ padding: 12, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                  <div>
                    <strong>Ch {u.chapter_number}: {u.chapter_title}</strong>
                    <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{u.subject_name} • {u.board_code} Cl {u.class_level} {u.score_pct_exact !== null ? `• Exact score: ${Number(u.score_pct_exact).toFixed(2)}%` : ""}</div>
                  </div>
                  <span className={`badge ${u.state === "UNLOCKED" ? "badge-green" : u.state === "OVERRIDE_PENDING" ? "badge-amber" : "badge-red"}`}>
                    {u.state === "UNLOCKED" ? <CheckCircle2 size={12} /> : <Lock size={12} />} {u.state}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "overrides" && (
        <div className="stack">
          {isTeacher && (
            <form onSubmit={requestOverride} className="card stack" style={{ gap: 10 }}>
              <h3 style={{ fontSize: 17 }}>Request Manual Faculty Override</h3>
              <p style={{ fontSize: 12.5, color: "var(--ink-3)" }}>Original assessment scores are NEVER modified or deleted. All requests are audited append-only.</p>
              <div className="grid-4" style={{ gap: 10 }}>
                <input placeholder="Student User ID" type="number" value={ovForm.studentId} onChange={(e) => setOvForm({ ...ovForm, studentId: e.target.value })} required />
                <input placeholder="Target Chapter ID" type="number" value={ovForm.targetChapterId} onChange={(e) => setOvForm({ ...ovForm, targetChapterId: e.target.value })} required />
                <input placeholder="Original Exact Score %" value={ovForm.originalScoreExact} onChange={(e) => setOvForm({ ...ovForm, originalScoreExact: e.target.value })} required />
                <select value={ovForm.reasonCode} onChange={(e) => setOvForm({ ...ovForm, reasonCode: e.target.value })}>
                  <option value="REMEDIAL_COMPLETED">Remedial Completed</option>
                  <option value="ORAL_MASTERY_VERIFIED">Oral Mastery Verified</option>
                  <option value="MEDICAL_ACCOMMODATION">Medical Accommodation</option>
                </select>
              </div>
              <textarea rows={2} placeholder="Written evidence supporting this override request (15+ chars)..." value={ovForm.evidenceText} onChange={(e) => setOvForm({ ...ovForm, evidenceText: e.target.value })} required />
              <button type="submit" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>Submit Override Request</button>
            </form>
          )}

          <div className="card">
            <h3 style={{ fontSize: 17, marginBottom: 10 }}>Override Requests</h3>
            <div className="stack" style={{ gap: 10 }}>
              {overrides.length === 0 ? <p style={{ color: "var(--ink-3)" }}>No override requests recorded.</p> : overrides.map((o) => (
                <div key={o.id} className="row-between" style={{ padding: 12, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <strong>{o.student_name} → {o.target_chapter_title}</strong>
                    <div style={{ fontSize: 12.5, color: "var(--ink-3)" }}>Original Score: {Number(o.original_score_exact).toFixed(2)}% • Reason: {o.reason_code} • Requested by {o.requested_by_name}</div>
                    <div style={{ fontSize: 12.5, marginTop: 4 }}>{o.evidence_text}</div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className={`badge ${o.status === "approved" ? "badge-green" : o.status === "pending" ? "badge-amber" : "badge-red"}`}>{o.status}</span>
                    {isApprover && o.status === "pending" && (
                      <>
                        <button className="btn btn-sm btn-primary" onClick={() => decideOverride(o.id, "approved")}>Approve</button>
                        <button className="btn btn-sm btn-danger" onClick={() => decideOverride(o.id, "rejected")}>Reject</button>
                      </>
                    )}
                    {isApprover && o.status === "approved" && (
                      <button className="btn btn-sm btn-danger" onClick={() => decideOverride(o.id, "revoked")}>Revoke</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {isApprover && history.length > 0 && (
            <div className="card">
              <h3 style={{ fontSize: 16, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
                <ShieldCheck size={16} /> Append-Only Override Audit History
              </h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Action</th><th>Transition</th><th>Original Score</th><th>Actor</th><th>Note</th></tr></thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="mono"><strong>{h.action}</strong></td>
                        <td>{h.previous_state} → {h.new_state}</td>
                        <td>{Number(h.original_score_exact || 0).toFixed(2)}%</td>
                        <td>{h.actor_role}</td>
                        <td>{h.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "grading" && isTeacher && (
        <div className="stack">
          {pendingAttempts.length === 0 ? (
            <div className="card" style={{ color: "var(--ink-3)" }}>All subjective assessments are graded!</div>
          ) : pendingAttempts.map((att) => (
            <div key={att.id} className="card stack" style={{ gap: 10 }}>
              <strong>{att.student_name} — {att.assessment_title}</strong>
              {Object.entries<any>(att.itemScores).filter(([, info]) => info.status === "awaiting_teacher_grading").map(([qId, info]) => (
                <div key={qId} className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  <span style={{ flex: 1 }}>Q#{qId} response: “{att.responses[qId] || "—"}” (max {info.max})</span>
                  <input type="number" step="0.25" max={info.max} min={0} placeholder={`0-${info.max}`} value={gradeDraft[`${att.id}-${qId}`] ?? ""} onChange={(e) => setGradeDraft({ ...gradeDraft, [`${att.id}-${qId}`]: e.target.value })} style={{ width: 90 }} />
                </div>
              ))}
              <button className="btn btn-sm btn-primary" style={{ alignSelf: "flex-start" }} onClick={() => finalizeAttempt(att)}>Finalize Score &amp; Evaluate &gt;70%</button>
            </div>
          ))}
        </div>
      )}

      <div className="alert" style={{ background: "#f1f5f9", fontSize: 12.5, padding: 10, borderRadius: 10, display: "flex", gap: 8, alignItems: "center" }}>
        <AlertTriangle size={14} /> Exact precision check ensures rounding never unlocks a chapter prematurely.
      </div>
    </div>
  );
}
