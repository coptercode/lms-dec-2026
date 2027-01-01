import { useEffect, useState } from "react";
import {
  Headphones, Video, BookOpen, MessageSquare, Sparkles, RefreshCw, Play, Square,
  Send, CheckCircle2, RotateCw, ChevronLeft, ChevronRight, Lock, Globe, ShieldCheck, Loader2,
} from "lucide-react";
import { api } from "../api";
import type { DocItem, User, StudyPack, PodcastScript, VideoScene } from "../types";

interface Props {
  user: User;
  docs: DocItem[];
  initialDocId?: number | null;
  onRefreshDocs: () => void;
  onNotify: (msg: string) => void;
}

type StudioTab = "audio" | "video" | "study" | "ask";

export function NotebookStudio({ user, docs, initialDocId, onRefreshDocs, onNotify }: Props) {
  const [selectedId, setSelectedId] = useState<number | null>(initialDocId || docs[0]?.id || null);
  const [doc, setDoc] = useState<DocItem | null>(null);
  const [tab, setTab] = useState<StudioTab>("audio");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  // Podcast state
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [script, setScript] = useState<PodcastScript | null>(null);
  const [speakingIdx, setSpeakingIdx] = useState<number>(-1);
  const [mediaVersion, setMediaVersion] = useState(1);

  // Video state
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [scenes, setScenes] = useState<VideoScene[] | null>(null);

  // Study Pack state
  const [studyPack, setStudyPack] = useState<StudyPack | null>(null);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizChecked, setQuizChecked] = useState(false);

  // Grounded Q&A state
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "ai"; text: string; citations?: string[] }[]>([]);

  useEffect(() => {
    if (initialDocId) {
      setSelectedId(initialDocId);
    } else if (!selectedId && docs.length > 0) {
      const preferred = docs.find((d) => d.hasAudio || d.hasVideo) || docs[0];
      setSelectedId(preferred.id);
    }
  }, [initialDocId, docs]);

  useEffect(() => {
    stopSpeech();
    if (!selectedId) { setDoc(null); return; }
    let active = true;
    setError("");
    api<DocItem>(`/api/documents/${selectedId}`)
      .then((d) => {
        if (!active) return;
        setDoc(d);
        setAudioUrl(d.audio_url);
        setScript(d.audioScript || null);
        setVideoUrl(d.video_url);
        setScenes(d.videoScenes || null);
        setStudyPack(d.studyPack || null);
        setCardIdx(0);
        setFlipped(false);
        setQuizAnswers({});
        setQuizChecked(false);
        setMessages([]);
      })
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [selectedId]);

  function stopSpeech() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIdx(-1);
  }

  function playBrowserPodcast() {
    if (!script?.turns?.length) return;
    if (!("speechSynthesis" in window)) {
      onNotify("Your browser doesn't support live speech preview — play the generated MP3 above!");
      return;
    }
    stopSpeech();
    const voices = window.speechSynthesis.getVoices();
    const playTurn = (idx: number) => {
      if (idx >= script.turns.length) { setSpeakingIdx(-1); return; }
      const turn = script.turns[idx];
      const utter = new SpeechSynthesisUtterance(turn.text);
      const isArjun = turn.speaker.toLowerCase().includes("arjun");
      utter.pitch = isArjun ? 0.85 : 1.15;
      utter.rate = isArjun ? 0.96 : 1.03;
      const picked = voices.find((v) => v.lang.startsWith("en") && (isArjun ? /male|david|daniel|rishi|google uk english male/i.test(v.name) : /female|zira|samantha|lekha|google uk english female/i.test(v.name)));
      if (picked) utter.voice = picked;
      utter.onstart = () => setSpeakingIdx(idx);
      utter.onend = () => playTurn(idx + 1);
      utter.onerror = () => setSpeakingIdx(-1);
      window.speechSynthesis.speak(utter);
    };
    playTurn(0);
  }

  async function generateAudio(regenerate = false) {
    if (!doc) return;
    setBusy("Writing 2-host podcast script & synthesizing voices...");
    setError("");
    try {
      const res = await api<{ url: string; script: PodcastScript; provider: string }>(
        `/api/documents/${doc.id}/audio`,
        { method: "POST", body: JSON.stringify({ regenerate }) }
      );
      setAudioUrl(res.url);
      setScript(res.script);
      setMediaVersion((v) => v + 1);
      onRefreshDocs();
      onNotify(`Audio Overview ready! (+20 XP • ${res.provider})`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function generateVideo(regenerate = false) {
    if (!doc) return;
    setBusy("Designing storyboard scenes & rendering HD MP4 video...");
    setError("");
    try {
      const res = await api<{ url: string; scenes: VideoScene[]; provider: string }>(
        `/api/documents/${doc.id}/video`,
        { method: "POST", body: JSON.stringify({ regenerate }) }
      );
      setVideoUrl(res.url);
      setScenes(res.scenes);
      setMediaVersion((v) => v + 1);
      onRefreshDocs();
      onNotify(`HD Video Overview ready! (+25 XP • ${res.provider})`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function generateStudy(regenerate = false) {
    if (!doc) return;
    setBusy("Building summary, flashcards & practice quiz...");
    setError("");
    try {
      const res = await api<{ studyPack: StudyPack }>(
        `/api/documents/${doc.id}/study-pack`,
        { method: "POST", body: JSON.stringify({ regenerate }) }
      );
      setStudyPack(res.studyPack);
      setCardIdx(0);
      setFlipped(false);
      setQuizAnswers({});
      setQuizChecked(false);
      onRefreshDocs();
      onNotify("Interactive Study Pack ready! (+15 XP)");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function publishQuizToCourse() {
    if (!doc) return;
    setBusy("Publishing quiz to course...");
    try {
      const q = await api<{ title: string }>(`/api/documents/${doc.id}/save-quiz`, { method: "POST", body: JSON.stringify({}) });
      onNotify(`Published "${q.title}" for your students!`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function askQuestion(promptText?: string) {
    const q = (promptText ?? question).trim();
    if (!doc || !q) return;
    setMessages((m) => [...m, { role: "user", text: q }]);
    if (!promptText) setQuestion("");
    setBusy("Searching your source document for exact citations...");
    try {
      const res = await api<{ answer: string; citations: string[] }>(`/api/documents/${doc.id}/ask`, {
        method: "POST",
        body: JSON.stringify({ question: q }),
      });
      setMessages((m) => [...m, { role: "ai", text: res.answer, citations: res.citations }]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  if (docs.length === 0) {
    return (
      <div className="card empty-state">
        <Sparkles size={32} color="var(--teal)" />
        <h3>No source documents yet</h3>
        <p>Upload a lesson or study note in the Document Vault to generate podcasts, videos, and flashcards.</p>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between" style={{ alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 320px" }}>
            <div className="row" style={{ marginBottom: 6 }}>
              <span className="badge badge-teal"><Sparkles size={13} /> NotebookLM Studio</span>
              <span className="badge badge-dark"><ShieldCheck size={13} /> Source-Grounded & RBAC Protected</span>
              {user.role === "teacher" && <span className="badge badge-blue">Teacher Author Mode</span>}
            </div>
            <h2 style={{ fontSize: 22 }}>Turn documents into Podcasts, Videos & Study Packs</h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)", marginTop: 2 }}>
              Available to both students and teachers — media streams securely through authenticated endpoints only.
            </p>
          </div>
          <div style={{ minWidth: 280, flex: "0 1 340px" }}>
            <label htmlFor="studio-source" style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--ink-3)", marginBottom: 5 }}>
              Active Source Document
            </label>
            <select
              id="studio-source"
              value={selectedId || ""}
              onChange={(e) => setSelectedId(Number(e.target.value))}
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} {d.visibility === "private" ? " (Private)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {doc && (
          <div className="row" style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)", justifyContent: "space-between" }}>
            <div className="row">
              <span className={`badge ${doc.visibility === "private" ? "badge-amber" : "badge-green"}`}>
                {doc.visibility === "private" ? <><Lock size={12} /> Private Note (Only You)</> : <><Globe size={12} /> Course Resource</>}
              </span>
              {doc.course_title && <span className="badge">{doc.course_title}</span>}
              <span className="badge mono">SHA-256: {doc.sha256_hash.slice(0, 12)}…</span>
            </div>
            {doc.media_provider && <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Engine: <code>{doc.media_provider}</code></span>}
          </div>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {busy && (
        <div className="alert alert-info">
          <Loader2 size={18} className="spin" />
          <span>{busy}</span>
        </div>
      )}

      <div className="card card-lg">
        <div className="studio-tabs" role="tablist">
          <button className={`studio-tab ${tab === "audio" ? "active" : ""}`} onClick={() => setTab("audio")}>
            <Headphones size={16} /> Audio Podcast Overview
          </button>
          <button className={`studio-tab ${tab === "video" ? "active" : ""}`} onClick={() => setTab("video")}>
            <Video size={16} /> HD Explainer Video
          </button>
          <button className={`studio-tab ${tab === "study" ? "active" : ""}`} onClick={() => setTab("study")}>
            <BookOpen size={16} /> Flashcards & Study Pack
          </button>
          <button className={`studio-tab ${tab === "ask" ? "active" : ""}`} onClick={() => setTab("ask")}>
            <MessageSquare size={16} /> Ask Source (Cited Q&A)
          </button>
        </div>

        {/* ---------- AUDIO TAB ---------- */}
        {tab === "audio" && (
          <div className="stack">
            <div className="row-between">
              <div>
                <h3>Two-Host Audio Overview (Maya & Arjun)</h3>
                <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
                  A lively Grades 9–12 conversation unpacking key ideas, everyday analogies, and exam takeaways.
                </p>
              </div>
              <div className="row">
                {audioUrl && (
                  <button className="btn btn-sm" onClick={() => generateAudio(true)} disabled={Boolean(busy)}>
                    <RefreshCw size={14} /> Regenerate
                  </button>
                )}
                <button className="btn btn-primary" onClick={() => generateAudio(false)} disabled={Boolean(busy)}>
                  <Headphones size={16} /> {audioUrl ? "Load Audio Overview" : "Generate Podcast MP3"}
                </button>
              </div>
            </div>

            {audioUrl && (
              <div style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 14, padding: 18 }}>
                <div className="row-between">
                  <div>
                    <strong style={{ fontSize: 15 }}>{script?.title || `${doc?.title} — Audio Overview`}</strong>
                    {script?.summary && <p style={{ fontSize: 13, color: "var(--ink-3)", marginTop: 2 }}>{script.summary}</p>}
                  </div>
                  <div className="row">
                    {speakingIdx >= 0 ? (
                      <button className="btn btn-danger btn-sm" onClick={stopSpeech}><Square size={13} /> Stop Sync Read</button>
                    ) : (
                      <button className="btn btn-sm" onClick={playBrowserPodcast} disabled={!script?.turns?.length}>
                        <Play size={13} /> Read Live with Highlight
                      </button>
                    )}
                  </div>
                </div>
                <audio
                  key={`${audioUrl}-${mediaVersion}`}
                  controls
                  src={`${audioUrl}?v=${mediaVersion}`}
                  className="media-player"
                  style={{ background: "transparent" }}
                />
              </div>
            )}

            {script?.turns && script.turns.length > 0 && (
              <div>
                <h4 style={{ marginBottom: 10, fontSize: 14, color: "var(--ink-2)" }}>Synced Podcast Transcript</h4>
                <div className="transcript-list">
                  {script.turns.map((turn, i) => {
                    const isArjun = turn.speaker.toLowerCase().includes("arjun");
                    return (
                      <div key={i} className={`transcript-turn ${isArjun ? "arjun" : ""} ${speakingIdx === i ? "speaking" : ""}`}>
                        <div className="transcript-speaker" style={{ color: isArjun ? "var(--blue)" : "var(--teal-dark)" }}>
                          {turn.speaker} {isArjun ? "• Explainer" : "• Curious Host"}
                        </div>
                        <p style={{ fontSize: 14, color: "var(--ink)" }}>{turn.text}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!audioUrl && (
              <div className="empty-state" style={{ background: "var(--bg)", borderRadius: 14, border: "1px dashed var(--border-strong)" }}>
                <Headphones size={34} color="var(--teal)" />
                <strong>Ready to turn this lesson into a podcast?</strong>
                <p>Click <strong>Generate Podcast MP3</strong> to synthesize a real dual-voice spoken overview with transcript.</p>
              </div>
            )}
          </div>
        )}

        {/* ---------- VIDEO TAB ---------- */}
        {tab === "video" && (
          <div className="stack">
            <div className="row-between">
              <div>
                <h3>HD Animated Explainer Video (1280×720)</h3>
                <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
                  Step-by-step illustrated slides with sequential icon reveals, progress bar, and real spoken voiceover.
                </p>
              </div>
              <div className="row">
                {videoUrl && (
                  <button className="btn btn-sm" onClick={() => generateVideo(true)} disabled={Boolean(busy)}>
                    <RefreshCw size={14} /> Regenerate Video
                  </button>
                )}
                <button className="btn btn-dark" onClick={() => generateVideo(false)} disabled={Boolean(busy)}>
                  <Video size={16} /> {videoUrl ? "Load Explainer Video" : "Generate HD Video MP4"}
                </button>
              </div>
            </div>

            {videoUrl ? (
              <div>
                <video
                  key={`${videoUrl}-${mediaVersion}`}
                  controls
                  src={`${videoUrl}?v=${mediaVersion}`}
                  className="media-player"
                  style={{ maxHeight: 460 }}
                />
                {scenes && scenes.length > 0 && (
                  <div style={{ marginTop: 18 }}>
                    <h4 style={{ fontSize: 14, color: "var(--ink-2)" }}>Storyboard Scenes ({scenes.length})</h4>
                    <div className="scene-strip">
                      {scenes.map((sc, i) => (
                        <div key={i} className="scene-chip">
                          <span className="badge badge-teal" style={{ marginBottom: 6 }}>Scene {i + 1}</span>
                          <strong>{sc.title}</strong>
                          <span>{sc.caption}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="empty-state" style={{ background: "var(--bg)", borderRadius: 14, border: "1px dashed var(--border-strong)" }}>
                <Video size={34} color="var(--blue)" />
                <strong>Create a visual video lesson in seconds</strong>
                <p>Renders real H.264/AAC MP4 slides with full XML security escaping and authenticated Range streaming.</p>
              </div>
            )}
          </div>
        )}

        {/* ---------- STUDY PACK TAB ---------- */}
        {tab === "study" && (
          <div className="stack">
            <div className="row-between">
              <div>
                <h3>Interactive Study Pack & Flip Flashcards</h3>
                <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>Summary notes, glossary, flip flashcards, and self-check practice questions.</p>
              </div>
              <div className="row">
                {studyPack && user.role !== "student" && doc?.course_id && (
                  <button className="btn btn-amber btn-sm" onClick={publishQuizToCourse} disabled={Boolean(busy)}>
                    <Sparkles size={14} /> Publish as Course Quiz
                  </button>
                )}
                <button className="btn btn-primary" onClick={() => generateStudy(Boolean(studyPack))} disabled={Boolean(busy)}>
                  <BookOpen size={16} /> {studyPack ? "Regenerate Pack" : "Generate Study Pack"}
                </button>
              </div>
            </div>

            {studyPack ? (
              <div className="stack">
                <div className="grid-2">
                  <div style={{ background: "var(--bg)", borderRadius: 12, padding: 16, border: "1px solid var(--border)" }}>
                    <h4 style={{ fontSize: 14, marginBottom: 6 }}>Executive Summary</h4>
                    <p style={{ fontSize: 13.5 }}>{studyPack.summary}</p>
                  </div>
                  <div style={{ background: "var(--teal-soft)", borderRadius: 12, padding: 16, border: "1px solid #99f6e4" }}>
                    <h4 style={{ fontSize: 14, color: "var(--teal-dark)", marginBottom: 6 }}>Why This Matters</h4>
                    <p style={{ fontSize: 13.5, color: "#134e4a" }}>{studyPack.whyItMatters}</p>
                  </div>
                </div>

                {studyPack.flashcards?.length > 0 && (
                  <div>
                    <div className="row-between" style={{ marginBottom: 10 }}>
                      <h4>Interactive Flip Flashcards ({cardIdx + 1} / {studyPack.flashcards.length})</h4>
                      <div className="row">
                        <button className="btn btn-sm" onClick={() => { setFlipped(false); setCardIdx((i) => Math.max(0, i - 1)); }} disabled={cardIdx === 0}>
                          <ChevronLeft size={15} /> Prev
                        </button>
                        <button className="btn btn-sm" onClick={() => setFlipped((f) => !f)}>
                          <RotateCw size={14} /> Flip Card
                        </button>
                        <button className="btn btn-sm" onClick={() => { setFlipped(false); setCardIdx((i) => Math.min(studyPack.flashcards.length - 1, i + 1)); }} disabled={cardIdx === studyPack.flashcards.length - 1}>
                          Next <ChevronRight size={15} />
                        </button>
                      </div>
                    </div>
                    <div className="flashcard-stage" onClick={() => setFlipped((f) => !f)}>
                      <div className={`flashcard-inner ${flipped ? "flipped" : ""}`}>
                        <div className="flashcard-face">
                          <span className="badge badge-teal">Question • Click to Flip</span>
                          <h3 style={{ fontSize: 20, maxWidth: 560 }}>{studyPack.flashcards[cardIdx]?.front}</h3>
                        </div>
                        <div className="flashcard-face flashcard-back">
                          <span className="badge badge-amber">Answer</span>
                          <p style={{ maxWidth: 580 }}>{studyPack.flashcards[cardIdx]?.back}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {studyPack.keyTerms?.length > 0 && (
                  <div>
                    <h4 style={{ marginBottom: 10 }}>Key Terms Glossary</h4>
                    <div className="grid-2">
                      {studyPack.keyTerms.map((kt, i) => (
                        <div key={i} style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg)" }}>
                          <strong style={{ color: "var(--teal-dark)", fontSize: 13.5 }}>{kt.term}</strong>
                          <p style={{ fontSize: 13, marginTop: 3 }}>{kt.definition}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {studyPack.quiz?.length > 0 && (
                  <div style={{ borderTop: "1px solid var(--border)", paddingTop: 18 }}>
                    <div className="row-between" style={{ marginBottom: 12 }}>
                      <h4>Quick Practice Quiz (Self-Check)</h4>
                      <button className="btn btn-primary btn-sm" onClick={() => setQuizChecked(true)}>
                        <CheckCircle2 size={15} /> Check Answers
                      </button>
                    </div>
                    <div className="stack">
                      {studyPack.quiz.map((q, qi) => (
                        <div key={qi} style={{ padding: 14, borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg)" }}>
                          <strong style={{ display: "block", marginBottom: 10, fontSize: 14 }}>{qi + 1}. {q.question}</strong>
                          <div className="grid-2" style={{ gap: 8 }}>
                            {q.options.map((opt, oi) => {
                              const selected = quizAnswers[qi] === oi;
                              let cls = "quiz-option";
                              if (quizChecked) {
                                if (oi === q.correctIndex) cls += " correct";
                                else if (selected) cls += " wrong";
                              } else if (selected) cls += " selected";
                              return (
                                <button key={oi} type="button" className={cls} onClick={() => !quizChecked && setQuizAnswers((a) => ({ ...a, [qi]: oi }))}>
                                  <span>{String.fromCharCode(65 + oi)}.</span> {opt}
                                </button>
                              );
                            })}
                          </div>
                          {quizChecked && <p style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 8 }}>{q.explanation}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="empty-state" style={{ background: "var(--bg)", borderRadius: 14, border: "1px dashed var(--border-strong)" }}>
                <BookOpen size={34} color="var(--amber)" />
                <strong>Build a complete revision kit in one click</strong>
                <p>Generates an executive summary, key terms, flip flashcards, and practice MCQs grounded in this document.</p>
              </div>
            )}
          </div>
        )}

        {/* ---------- GROUNDED Q&A TAB ---------- */}
        {tab === "ask" && (
          <div className="stack">
            <div>
              <h3>Ask This Source (Grounded Tutor)</h3>
              <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
                Answers strictly from <strong>{doc?.title}</strong> with supporting quotes — no hallucinations!
              </p>
            </div>

            <div className="row" style={{ gap: 8 }}>
              {(studyPack?.curiosityPrompts || [
                `What is the main idea of ${doc?.title || "this lesson"}?`,
                "Which key terms should I revise first?",
                "How does each step connect together?",
              ]).slice(0, 4).map((p, i) => (
                <button key={i} className="btn btn-sm" onClick={() => askQuestion(p)}>
                  <Sparkles size={13} color="var(--amber)" /> {p}
                </button>
              ))}
            </div>

            <div className="chat-box" style={{ minHeight: 180, background: "var(--bg)", borderRadius: 12, padding: 14, border: "1px solid var(--border)" }}>
              {messages.length === 0 ? (
                <div className="empty-state">
                  <MessageSquare size={26} color="var(--teal)" />
                  <p>Ask any question above or type your own below.</p>
                </div>
              ) : (
                messages.map((m, i) => (
                  <div key={i} className={`chat-msg ${m.role}`}>
                    <div>{m.text}</div>
                    {m.citations && m.citations.length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        {m.citations.map((c, ci) => (
                          <div key={ci} className="citation">“{c}”</div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <form
              className="row"
              style={{ flexWrap: "nowrap" }}
              onSubmit={(e) => { e.preventDefault(); askQuestion(); }}
            >
              <input
                type="text"
                placeholder="Ask a question about this document..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !question.trim()}>
                <Send size={15} /> Ask
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
