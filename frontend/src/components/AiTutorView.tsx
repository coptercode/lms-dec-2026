import { useEffect, useState } from "react";
import { Sparkles, Send, ShieldCheck, BookOpen, AlertCircle } from "lucide-react";
import { api } from "../api";
import type { CurriculumSelection } from "../types";
import { CurriculumSelector, EMPTY_CURRICULUM_SELECTION } from "./CurriculumSelector";

interface Props {
  initialSelection?: CurriculumSelection | null;
  onNotify: (msg: string) => void;
}

export function AiTutorView({ initialSelection, onNotify }: Props) {
  const [selection, setSelection] = useState<CurriculumSelection>(initialSelection || EMPTY_CURRICULUM_SELECTION);
  const [modes, setModes] = useState<{ id: string; label: string }[]>([]);
  const [mode, setMode] = useState("explain_simply");
  const [targetLang, setTargetLang] = useState<"en" | "ta">("en");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ id: string; label: string }[]>("/api/ops/tutor/modes").then(setModes).catch(() => {});
    api<any[]>("/api/ops/tutor/history").then(setHistory).catch(() => {});
  }, []);

  async function askTutor(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setError("");
    try {
      const reply = await api<any>("/api/ops/tutor/ask", {
        method: "POST",
        body: JSON.stringify({
          mode,
          question,
          targetLang,
          boardCode: selection.boardCode,
          academicYear: selection.academicYear,
          classLevel: selection.classLevel || undefined,
          subjectId: selection.subjectId || undefined,
          subjectName: selection.subjectName,
          chapterId: selection.chapterId || undefined,
          chapterTitle: selection.chapterTitle,
          topicId: selection.topicId || undefined,
          topicTitle: selection.topicTitle,
        }),
      });
      setHistory((prev) => [{
        id: Date.now(),
        mode,
        question,
        answer: reply.answer,
        source_type: reply.sourceType,
        provider: reply.provider,
        citations: reply.citations || [],
        enrichmentNote: reply.enrichmentNote,
      }, ...prev]);
      setQuestion("");
      onNotify("AI Tutor responded with curriculum context!");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div>
            <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
              <Sparkles size={22} color="var(--teal)" /> Curriculum-Grounded AI Personal Tutor
            </h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
              Answers stay grounded in approved syllabus materials, clearly distinguish AI vs fallback output, and enforce child-safe guardrails.
            </p>
          </div>
          <span className="badge badge-teal"><ShieldCheck size={13} /> Prompt-Injection Guarded</span>
        </div>

        <CurriculumSelector value={selection} onChange={setSelection} />
      </div>

      <div className="card">
        <div style={{ marginBottom: 12 }}>
          <label style={{ fontWeight: 700, fontSize: 13, display: "block", marginBottom: 8 }}>Select Tutoring Mode (10 Modes)</label>
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`btn btn-sm ${mode === m.id ? "btn-primary" : ""}`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}

        <form onSubmit={askTutor} className="stack" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 10 }}>
            <input
              type="text"
              placeholder={selection.topicTitle ? `Ask anything about "${selection.topicTitle}"...` : "Select a topic above or ask a study question..."}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              style={{ flex: 1 }}
            />
            {mode === "translate" && (
              <select value={targetLang} onChange={(e) => setTargetLang(e.target.value as "en" | "ta")} style={{ width: 140 }}>
                <option value="ta">To Tamil (TA)</option>
                <option value="en">To English (EN)</option>
              </select>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Send size={15} /> {busy ? "Thinking..." : "Ask Tutor"}
            </button>
          </div>
        </form>
      </div>

      <div className="stack" style={{ gap: 12 }}>
        {history.length === 0 ? (
          <div className="card" style={{ textAlign: "center", padding: 36, color: "var(--ink-3)" }}>
            <BookOpen size={30} style={{ marginBottom: 8 }} />
            <p>Select your Board, Class, Subject, Chapter &amp; Topic above and ask your first question!</p>
          </div>
        ) : history.map((item) => (
          <div key={item.id} className="card">
            <div className="row-between" style={{ marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
              <span className="badge badge-blue">{item.mode}</span>
              <span className={`badge ${String(item.provider).startsWith("ollama") ? "badge-green" : "badge-amber"}`}>
                {String(item.provider).startsWith("ollama") ? `AI: ${item.provider}` : `Grounded Fallback: ${item.provider}`}
              </span>
            </div>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>You asked: {item.question}</div>
            <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, fontSize: 14, color: "var(--ink-2)" }}>{item.answer}</div>
            {item.enrichmentNote && (
              <div style={{ marginTop: 10, fontSize: 12, color: "var(--ink-3)", display: "flex", gap: 6, alignItems: "center" }}>
                <AlertCircle size={13} /> {item.enrichmentNote}
              </div>
            )}
            {item.citations?.length > 0 && (
              <div style={{ marginTop: 12, padding: 10, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                <strong style={{ fontSize: 12, display: "block", marginBottom: 4 }}>Source Citations</strong>
                {item.citations.map((c: any, idx: number) => (
                  <div key={idx} style={{ fontSize: 12.5, color: "var(--ink-2)" }}>
                    • <strong>{c.title}</strong>: “{c.excerpt}”
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
