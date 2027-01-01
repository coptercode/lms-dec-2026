import { useEffect, useState } from "react";
import {
  Video, ShieldCheck, Lock, Send, RefreshCw, ExternalLink, Plus,
  CheckCircle2, Archive, Trash2, History, AlertCircle,
} from "lucide-react";
import { api } from "../api";
import type { CurriculumSelection, User } from "../types";
import { CurriculumSelector, EMPTY_CURRICULUM_SELECTION } from "./CurriculumSelector";

interface Props {
  user: User;
  onNotify: (msg: string) => void;
}

export function VideoStudioView({ user, onNotify }: Props) {
  const isContentAdmin = user.permissions?.includes("official_video:publish") || ["content_admin", "school_admin", "super_admin", "admin"].includes(user.role);
  const canRequest = user.permissions?.includes("content_request:create") || user.role === "teacher" || user.role === "coordinator";

  const [tab, setTab] = useState<"library" | "generate" | "youtube" | "requests">(isContentAdmin ? "generate" : "library");
  const [videos, setVideos] = useState<any[]>([]);
  const [caps, setCaps] = useState<any>(null);
  const [ytRefs, setYtRefs] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [selection, setSelection] = useState<CurriculumSelection>(EMPTY_CURRICULUM_SELECTION);
  const [inputMethod, setInputMethod] = useState<"curriculum" | "pdf" | "pptx" | "manual_text">("curriculum");
  const [form, setForm] = useState({ title: "", manualText: "", language: "en", voiceProfile: "maya", explanationLevel: "standard", silentMode: false, customInstructions: "" });
  const [file, setFile] = useState<File | null>(null);
  const [generating, setGenerating] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [ytForm, setYtForm] = useState({ title: "", youtubeUrl: "", description: "" });
  const [reqForm, setReqForm] = useState({ requestType: "new_video", title: "", description: "", boardCode: "TN_STATE", classLevel: 10, subjectName: "", chapterTitle: "" });
  const [filterBoard, setFilterBoard] = useState("");
  const [error, setError] = useState("");

  async function loadAll() {
    const qs = filterBoard ? `?boardCode=${encodeURIComponent(filterBoard)}` : "";
    const [v, c, yt, reqs] = await Promise.all([
      api<any[]>(`/api/videos${qs}`),
      api<any>("/api/videos/capabilities"),
      api<any[]>("/api/videos/youtube/list"),
      api<any[]>("/api/videos/requests/list"),
    ]);
    setVideos(v);
    setCaps(c);
    setYtRefs(yt);
    setRequests(reqs);
  }

  useEffect(() => {
    loadAll().catch((e) => setError(e.message));
  }, [filterBoard]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setGenerating(true);
    try {
      const fd = new FormData();
      fd.append("inputMethod", inputMethod);
      fd.append("boardCode", selection.boardCode || "TN_STATE");
      fd.append("academicYear", selection.academicYear || "2026-27");
      fd.append("classLevel", String(selection.classLevel || 10));
      if (selection.subjectId) fd.append("subjectId", String(selection.subjectId));
      if (selection.chapterId) fd.append("chapterId", String(selection.chapterId));
      if (selection.topicId) fd.append("topicId", String(selection.topicId));
      fd.append("subjectName", selection.subjectName);
      fd.append("chapterTitle", selection.chapterTitle);
      fd.append("topicTitle", selection.topicTitle);
      fd.append("title", form.title || selection.topicTitle || "Concept Video");
      fd.append("language", form.language);
      fd.append("voiceProfile", form.voiceProfile);
      fd.append("explanationLevel", form.explanationLevel);
      fd.append("silentMode", String(form.silentMode));
      fd.append("customInstructions", form.customInstructions);
      fd.append("sync", "true");
      if (inputMethod === "manual_text") fd.append("manualText", form.manualText);
      if ((inputMethod === "pdf" || inputMethod === "pptx") && file) fd.append("file", file);

      const res = await api<any>("/api/videos/generate", { method: "POST", body: fd });
      setSelectedVideo(res.video);
      await loadAll();
      setTab("library");
      onNotify("AI Concept Video rendered and ready for review!");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  async function transition(videoId: number, status: string, rejectionReason = "") {
    setError("");
    try {
      await api(`/api/videos/${videoId}/transition`, {
        method: "POST",
        body: JSON.stringify({ status, rejectionReason }),
      });
      await loadAll();
      if (selectedVideo?.id === videoId) setSelectedVideo({ ...selectedVideo, status });
      onNotify(`Video status updated to '${status}'.`);
    } catch (e) { setError((e as Error).message); }
  }

  async function deleteVideo(videoId: number) {
    if (!confirm("Permanently delete this official video?")) return;
    await api(`/api/videos/${videoId}`, { method: "DELETE" });
    setSelectedVideo(null);
    await loadAll();
    onNotify("Official video deleted.");
  }

  async function openVersions(videoId: number) {
    const list = await api<any[]>(`/api/videos/${videoId}/versions`);
    setVersions(list);
  }

  async function addYouTube(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/videos/youtube", {
        method: "POST",
        body: JSON.stringify({
          ...ytForm,
          boardCode: selection.boardCode,
          academicYear: selection.academicYear,
          classLevel: selection.classLevel || undefined,
          subjectId: selection.subjectId || undefined,
          chapterId: selection.chapterId || undefined,
          topicId: selection.topicId || undefined,
        }),
      });
      setYtForm({ title: "", youtubeUrl: "", description: "" });
      await loadAll();
      onNotify("YouTube reference link added & approved!");
    } catch (e) { setError((e as Error).message); }
  }

  async function submitContentRequest(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/videos/requests", { method: "POST", body: JSON.stringify(reqForm) });
      setReqForm({ ...reqForm, title: "", description: "" });
      await loadAll();
      onNotify("Content request sent to Content Administrator!");
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <div className="row" style={{ gap: 8, marginBottom: 6 }}>
              <span className={`badge ${isContentAdmin ? "badge-teal" : "badge-amber"}`}>
                {isContentAdmin ? <ShieldCheck size={12} /> : <Lock size={12} />}
                {isContentAdmin ? "CONTENT GOVERNANCE ADMIN" : "READ-ONLY PUBLISHED LIBRARY"}
              </span>
            </div>
            <h2 style={{ fontSize: 22 }}>Official AI Concept Video Studio &amp; Library</h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
              {isContentAdmin
                ? "Generate animated topic-specific MP4 videos via Curriculum, PDF, PPTX, or Manual Text. Review, version, and publish."
                : "Teachers & students have read-only access to published official videos. Teachers may submit Content Requests below."}
            </p>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            {isContentAdmin && (
              <button className={`btn btn-sm ${tab === "generate" ? "btn-primary" : ""}`} onClick={() => setTab("generate")}>
                <Plus size={14} /> Generate Video
              </button>
            )}
            <button className={`btn btn-sm ${tab === "library" ? "btn-primary" : ""}`} onClick={() => setTab("library")}>
              <Video size={14} /> Video Library ({videos.length})
            </button>
            <button className={`btn btn-sm ${tab === "youtube" ? "btn-primary" : ""}`} onClick={() => setTab("youtube")}>
              <ExternalLink size={14} /> YouTube Refs ({ytRefs.length})
            </button>
            {(canRequest || isContentAdmin) && (
              <button className={`btn btn-sm ${tab === "requests" ? "btn-primary" : ""}`} onClick={() => setTab("requests")}>
                <Send size={14} /> Requests ({requests.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {caps && isContentAdmin && (
        <div className="alert" style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "10px 14px", borderRadius: 10, fontSize: 12.5, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <AlertCircle size={15} />
          <span><strong>TTS Engine:</strong> {caps.tts.defaultProvider}</span>
          {caps.tts.languages.map((l: any) => (
            <span key={l.code} className={`badge ${l.configured ? "badge-green" : "badge-amber"}`}>
              {l.label}: {l.configured ? "Ready" : "Not Configured (silent fallback)"}
            </span>
          ))}
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {tab === "generate" && isContentAdmin && (
        <form onSubmit={handleGenerate} className="card stack" style={{ gap: 14 }}>
          <h3 style={{ fontSize: 18 }}>1. Choose Input Method</h3>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            {([
              ["curriculum", "Curriculum-Based (No Upload)"],
              ["pdf", "PDF Upload (.pdf)"],
              ["pptx", "PPTX Upload (.pptx)"],
              ["manual_text", "Manual Text Input"],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" className={`btn btn-sm ${inputMethod === id ? "btn-dark" : ""}`} onClick={() => setInputMethod(id)}>
                {label}
              </button>
            ))}
          </div>

          <h3 style={{ fontSize: 16 }}>2. Map to Curriculum Hierarchy</h3>
          <CurriculumSelector value={selection} onChange={setSelection} includeDrafts />

          <div className="grid-3" style={{ gap: 10 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Video Title</label>
              <input placeholder={selection.topicTitle || "e.g. Prism Dispersion Explained"} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Narration Language</label>
              <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                <option value="en">English</option>
                <option value="ta">Tamil (falls back to silent if TTS unconfigured)</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Voice Profile</label>
              <select value={form.voiceProfile} onChange={(e) => setForm({ ...form, voiceProfile: e.target.value })}>
                <option value="maya">Maya (Warm / Clear)</option>
                <option value="arjun">Arjun (Calm / Explainer)</option>
              </select>
            </div>
          </div>

          {(inputMethod === "pdf" || inputMethod === "pptx") && (
            <div className="field">
              <label>Upload {inputMethod.toUpperCase()} File {inputMethod === "pptx" && "(Legacy binary .ppt is not supported)"}</label>
              <input type="file" accept={inputMethod === "pdf" ? ".pdf" : ".pptx"} onChange={(e) => setFile(e.target.files?.[0] || null)} required />
            </div>
          )}

          {inputMethod === "manual_text" && (
            <div className="field">
              <label>Manual Structured Lesson Content</label>
              <textarea rows={5} placeholder="Paste headings, equations, definitions, and examples..." value={form.manualText} onChange={(e) => setForm({ ...form, manualText: e.target.value })} required />
            </div>
          )}

          <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5 }}>
              <input type="checkbox" checked={form.silentMode} onChange={(e) => setForm({ ...form, silentMode: e.target.checked })} />
              Silent Mode (no TTS narration; captions + transcript still generated)
            </label>
            <button type="submit" className="btn btn-primary" disabled={generating}>
              <RefreshCw size={15} /> {generating ? "Rendering Animated MP4…" : "Generate Animated Concept Video"}
            </button>
          </div>
        </form>
      )}

      {tab === "library" && (
        <div className="stack">
          <div className="row" style={{ gap: 10 }}>
            <select value={filterBoard} onChange={(e) => setFilterBoard(e.target.value)} style={{ maxWidth: 240 }}>
              <option value="">All Boards</option>
              <option value="TN_STATE">TN State Board</option>
              <option value="CBSE">CBSE</option>
              <option value="ICSE">ICSE</option>
              <option value="ISC">ISC</option>
            </select>
          </div>

          {selectedVideo && (
            <div className="card">
              <div className="row-between" style={{ marginBottom: 10 }}>
                <div>
                  <span className={`badge ${selectedVideo.status === "published" ? "badge-green" : "badge-amber"}`}>{selectedVideo.status} • v{selectedVideo.version_number}</span>
                  <h3 style={{ fontSize: 19, marginTop: 4 }}>{selectedVideo.title}</h3>
                  <div style={{ fontSize: 12.5, color: "var(--ink-3)" }}>
                    {selectedVideo.board_code} Class {selectedVideo.class_level} • Input: {selectedVideo.input_method} • AI: {selectedVideo.ai_provider} • TTS: {selectedVideo.tts_provider}
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setSelectedVideo(null)}>Close Preview</button>
              </div>
              {selectedVideo.video_url && (
                <video controls style={{ width: "100%", borderRadius: 12, background: "#000" }} src={selectedVideo.video_url}>
                  <track kind="captions" src={`/api/videos/${selectedVideo.id}/captions`} srcLang={selectedVideo.language || "en"} label="Captions" default />
                </video>
              )}
              {isContentAdmin && (
                <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  <button className="btn btn-sm btn-primary" onClick={() => transition(selectedVideo.id, "approved")}><CheckCircle2 size={14} /> Approve</button>
                  <button className="btn btn-sm btn-blue" onClick={() => transition(selectedVideo.id, "published")}><Video size={14} /> Publish</button>
                  <button className="btn btn-sm" onClick={() => transition(selectedVideo.id, "archived")}><Archive size={14} /> Archive</button>
                  <button className="btn btn-sm" onClick={() => openVersions(selectedVideo.id)}><History size={14} /> Versions</button>
                  <button className="btn btn-sm btn-danger" onClick={() => deleteVideo(selectedVideo.id)}><Trash2 size={14} /> Delete</button>
                </div>
              )}
              {versions.length > 0 && (
                <div style={{ marginTop: 12, fontSize: 12.5 }}>
                  <strong>Version History:</strong>
                  {versions.map((ver) => (
                    <div key={ver.id} style={{ padding: "4px 0" }}>• v{ver.version_number} — {ver.change_note} ({ver.created_by_name})</div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid-2">
            {videos.length === 0 ? (
              <div className="card" style={{ gridColumn: "1 / -1", textAlign: "center", padding: 36, color: "var(--ink-3)" }}>
                No {isContentAdmin ? "" : "published "}official videos yet.
              </div>
            ) : videos.map((v) => (
              <div key={v.id} className="card">
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <span className="badge badge-teal">{v.board_code} Cl {v.class_level}</span>
                  <span className={`badge ${v.status === "published" ? "badge-green" : "badge-amber"}`}>{v.status}</span>
                </div>
                <h3 style={{ fontSize: 16 }}>{v.title}</h3>
                <div style={{ fontSize: 12.5, color: "var(--ink-3)", margin: "6px 0 12px" }}>
                  {v.subject_name || "General"} • {v.duration_actual_sec ? `${v.duration_actual_sec}s` : "—"} • v{v.version_number}
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn btn-sm btn-primary" onClick={() => { setSelectedVideo(v); setVersions([]); }}>Preview &amp; Transcript</button>
                  {isContentAdmin && v.status !== "published" && (
                    <button className="btn btn-sm btn-blue" onClick={() => transition(v.id, "published")}>Publish</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "youtube" && (
        <div className="stack">
          {isContentAdmin && (
            <form onSubmit={addYouTube} className="card stack" style={{ gap: 10 }}>
              <h3 style={{ fontSize: 17 }}>Add Admin-Controlled YouTube Reference Link</h3>
              <p style={{ fontSize: 12.5, color: "var(--ink-3)" }}>Only real YouTube URLs are accepted. Auto-uploading AI videos to YouTube requires OAuth credentials.</p>
              <div className="grid-3" style={{ gap: 10 }}>
                <input placeholder="Reference Title" value={ytForm.title} onChange={(e) => setYtForm({ ...ytForm, title: e.target.value })} required />
                <input placeholder="https://www.youtube.com/watch?v=..." value={ytForm.youtubeUrl} onChange={(e) => setYtForm({ ...ytForm, youtubeUrl: e.target.value })} required />
                <button type="submit" className="btn btn-primary">Add Reference</button>
              </div>
            </form>
          )}
          <div className="stack" style={{ gap: 10 }}>
            {ytRefs.length === 0 ? <div className="card" style={{ color: "var(--ink-3)" }}>No YouTube references configured yet.</div> : ytRefs.map((yt) => (
              <div key={yt.id} className="card row-between">
                <div>
                  <strong>{yt.title}</strong>
                  <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{yt.youtube_url}</div>
                </div>
                <a href={yt.youtube_url} target="_blank" rel="noreferrer" className="btn btn-sm btn-blue"><ExternalLink size={14} /> Open</a>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "requests" && (
        <div className="stack">
          {canRequest && (
            <form onSubmit={submitContentRequest} className="card stack" style={{ gap: 10 }}>
              <h3 style={{ fontSize: 17 }}>Request a New Video or Content Correction</h3>
              <p style={{ fontSize: 12.5, color: "var(--ink-3)" }}>Teachers cannot publish or alter official videos directly — submit requests for the Content Administrator here.</p>
              <div className="grid-3" style={{ gap: 10 }}>
                <select value={reqForm.requestType} onChange={(e) => setReqForm({ ...reqForm, requestType: e.target.value })}>
                  <option value="new_video">New Concept Video</option>
                  <option value="correction">Correction to Existing Content</option>
                  <option value="new_material">New Learning Material</option>
                  <option value="curriculum_issue">Curriculum Issue</option>
                </select>
                <input placeholder="Request Title" value={reqForm.title} onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })} required />
                <input placeholder="Subject / Chapter" value={reqForm.subjectName} onChange={(e) => setReqForm({ ...reqForm, subjectName: e.target.value })} />
              </div>
              <textarea rows={3} placeholder="Describe what is needed or what should be corrected..." value={reqForm.description} onChange={(e) => setReqForm({ ...reqForm, description: e.target.value })} required />
              <button type="submit" className="btn btn-primary" style={{ alignSelf: "flex-start" }}><Send size={14} /> Submit Request</button>
            </form>
          )}
          <div className="stack" style={{ gap: 10 }}>
            {requests.map((r) => (
              <div key={r.id} className="card row-between" style={{ flexWrap: "wrap", gap: 10 }}>
                <div>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="badge badge-blue">{r.request_type}</span>
                    <span className={`badge ${r.status === "resolved" ? "badge-green" : "badge-amber"}`}>{r.status}</span>
                  </div>
                  <strong style={{ display: "block", marginTop: 6 }}>{r.title}</strong>
                  <p style={{ fontSize: 13 }}>{r.description}</p>
                  <div style={{ fontSize: 11.5, color: "var(--ink-3)", marginTop: 4 }}>Requested by {r.requested_by_name}</div>
                </div>
                {isContentAdmin && r.status !== "resolved" && (
                  <button className="btn btn-sm btn-primary" onClick={async () => {
                    await api(`/api/videos/requests/${r.id}`, { method: "PATCH", body: JSON.stringify({ status: "resolved", resolutionNote: "Handled by Content Admin" }) });
                    await loadAll();
                    onNotify("Request marked resolved.");
                  }}>Mark Resolved</button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
