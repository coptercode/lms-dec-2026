import { useEffect, useState } from "react";
import {
  BookOpen, Lock, CheckCircle2, Bookmark, Sparkles, Upload, Video,
  FileText, ExternalLink, ShieldCheck, AlertTriangle, Play,
} from "lucide-react";
import { api } from "../api";
import type { CurriculumSelection, User } from "../types";
import { CurriculumSelector, EMPTY_CURRICULUM_SELECTION } from "./CurriculumSelector";

interface Props {
  user: User;
  onOpenTutor: (sel: CurriculumSelection) => void;
  onOpenAssessments: () => void;
  onNotify: (msg: string) => void;
}

const SAMPLE_CSV = `subject_code,subject_name,unit_number,unit_title,chapter_number,chapter_title,topic_number,topic_title,summary,learning_outcome
DEMO-PHY-10,Physics (DEMO),1,Optics DEMO,1,Reflection of Light (DEMO),1,Laws of Reflection,"Angle of incidence equals angle of reflection for plane mirrors.","State both laws of reflection."`;

export function CurriculumView({ user, onOpenTutor, onOpenAssessments, onNotify }: Props) {
  const canManage = user.permissions?.includes("curriculum:manage") || ["content_admin", "super_admin", "admin"].includes(user.role);
  const canApprove = user.permissions?.includes("curriculum:approve") || ["content_admin", "super_admin", "admin"].includes(user.role);

  const [tab, setTab] = useState<"explorer" | "governance">("explorer");
  const [selection, setSelection] = useState<CurriculumSelection>(EMPTY_CURRICULUM_SELECTION);
  const [chapters, setChapters] = useState<any[]>([]);
  const [room, setRoom] = useState<any>(null);
  const [roomTab, setRoomTab] = useState<"overview" | "video" | "resources" | "youtube" | "assessments">("overview");
  const [versions, setVersions] = useState<any[]>([]);
  const [newVer, setNewVer] = useState({ boardCode: "TN_STATE", academicYear: "2026-27", classLevel: 11, streamName: "Science", label: "", officialSourceName: "", sourceReferenceUrl: "", verificationStatus: "demo" });
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [csvPreview, setCsvPreview] = useState<any>(null);
  const [targetVersionId, setTargetVersionId] = useState<number>(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!selection.subjectId) { setChapters([]); return; }
    api<{ chapters: any[] }>(`/api/curriculum/subjects/${selection.subjectId}/chapters`)
      .then((res) => setChapters(res.chapters || []))
      .catch(() => {});
  }, [selection.subjectId]);

  useEffect(() => {
    if (!selection.topicId) { setRoom(null); return; }
    api<any>(`/api/curriculum/topics/${selection.topicId}/room`)
      .then((data) => { setRoom(data); setRoomTab("overview"); })
      .catch((e) => setError(e.message));
  }, [selection.topicId]);

  async function loadVersions() {
    const list = await api<any[]>("/api/curriculum/versions");
    setVersions(list);
    if (!targetVersionId && list[0]) setTargetVersionId(list[0].id);
  }

  useEffect(() => {
    if (tab === "governance") loadVersions().catch(() => {});
  }, [tab]);

  async function toggleBookmark() {
    if (!room?.topic) return;
    const next = !room.progress?.is_bookmarked;
    await api(`/api/curriculum/topics/${room.topic.id}/progress`, {
      method: "POST",
      body: JSON.stringify({ isBookmarked: next }),
    });
    setRoom({ ...room, progress: { ...room.progress, is_bookmarked: next ? 1 : 0 } });
    onNotify(next ? "Topic bookmarked!" : "Bookmark removed.");
  }

  async function markNotesRead() {
    if (!room?.topic) return;
    await api(`/api/curriculum/topics/${room.topic.id}/progress`, {
      method: "POST",
      body: JSON.stringify({ notesRead: true }),
    });
    setRoom({ ...room, progress: { ...room.progress, notes_read: 1 } });
    onNotify("Marked notes as read.");
  }

  async function createVersion(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/curriculum/versions", { method: "POST", body: JSON.stringify(newVer) });
      setNewVer({ ...newVer, label: "" });
      await loadVersions();
      onNotify("Curriculum version created (draft).");
    } catch (e) { setError((e as Error).message); }
  }

  async function previewCsv() {
    setError("");
    try {
      const res = await api<any>("/api/curriculum/import/preview", { method: "POST", body: JSON.stringify({ csvText }) });
      setCsvPreview(res);
      onNotify(`CSV validated: ${res.validCount} valid, ${res.duplicateCount} duplicates, ${res.errorCount} errors.`);
    } catch (e) { setError((e as Error).message); }
  }

  async function commitCsv() {
    if (!targetVersionId) return setError("Select a target curriculum version first.");
    setError("");
    try {
      const res = await api<any>("/api/curriculum/import/commit", {
        method: "POST",
        body: JSON.stringify({ versionId: targetVersionId, csvText, filename: "import.csv" }),
      });
      setCsvPreview(null);
      await loadVersions();
      onNotify(`Imported ${res.importedTopics} topics (${res.duplicateCount} duplicates skipped).`);
    } catch (e) { setError((e as Error).message); }
  }

  async function changeVersionStatus(id: number, status: string) {
    setError("");
    try {
      await api(`/api/curriculum/versions/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      await loadVersions();
      onNotify(`Curriculum version marked '${status}'.`);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ fontSize: 22 }}>Multi-Board Curriculum Engine (Classes 9–12)</h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
              Tamil Nadu State Board, CBSE, ICSE (9–10), and ISC (11–12) — kept strictly separate by board, academic year, class &amp; stream.
            </p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className={`btn btn-sm ${tab === "explorer" ? "btn-primary" : ""}`} onClick={() => setTab("explorer")}>
              <BookOpen size={14} /> Explorer &amp; Learning Room
            </button>
            {canManage && (
              <button className={`btn btn-sm ${tab === "governance" ? "btn-dark" : ""}`} onClick={() => setTab("governance")}>
                <ShieldCheck size={14} /> Curriculum Governance
              </button>
            )}
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {tab === "explorer" && (
        <>
          <div className="card">
            <h3 style={{ fontSize: 16, marginBottom: 12 }}>Select Board, Year, Class, Subject, Chapter &amp; Topic</h3>
            <CurriculumSelector value={selection} onChange={setSelection} />
          </div>

          {selection.subjectId && chapters.length > 0 && !room && (
            <div className="card">
              <h3 style={{ fontSize: 17, marginBottom: 12 }}>Chapters in {selection.subjectName}</h3>
              <div className="stack" style={{ gap: 10 }}>
                {chapters.map((ch) => (
                  <div key={ch.id} className="row-between" style={{ padding: 14, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
                    <div>
                      <div className="row" style={{ gap: 8 }}>
                        <strong>Ch {ch.chapter_number}: {ch.chapter_title}</strong>
                        <span className={`badge ${ch.unlockState === "UNLOCKED" ? "badge-green" : ch.unlockState === "OVERRIDE_PENDING" ? "badge-amber" : "badge-red"}`}>
                          {ch.unlockState === "UNLOCKED" ? <CheckCircle2 size={12} /> : <Lock size={12} />} {ch.unlockState}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 4 }}>
                        {ch.topic_count} topic(s) • {ch.video_count} published video(s) • Unlock threshold: &gt; {Number(ch.unlock_threshold || 70).toFixed(2)}%
                        {ch.unlockScoreExact !== null && ` • Your score: ${Number(ch.unlockScoreExact).toFixed(2)}%`}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {room?.topic && (
            <div className="card">
              {room.topic.demoBanner && (
                <div className="alert" style={{ background: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e", marginBottom: 14, display: "flex", gap: 8, alignItems: "center", padding: 10, borderRadius: 10 }}>
                  <AlertTriangle size={16} /> <strong>{room.topic.demoBanner}</strong>
                </div>
              )}
              <div className="row-between" style={{ flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
                <div>
                  <span className="badge badge-teal">{room.topic.board_code} • Class {room.topic.class_level} • {room.topic.academic_year}</span>
                  <h2 style={{ fontSize: 22, marginTop: 6 }}>{room.topic.topic_title}</h2>
                  <p style={{ fontSize: 13, color: "var(--ink-3)" }}>{room.topic.subject_name} → Ch {room.topic.chapter_number}: {room.topic.chapter_title}</p>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn btn-sm" onClick={toggleBookmark}>
                    <Bookmark size={14} fill={room.progress?.is_bookmarked ? "currentColor" : "none"} />
                    {room.progress?.is_bookmarked ? "Bookmarked" : "Bookmark"}
                  </button>
                  <button className="btn btn-sm btn-primary" onClick={() => onOpenTutor(selection)}>
                    <Sparkles size={14} /> Ask AI Tutor
                  </button>
                </div>
              </div>

              <div className="row" style={{ flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
                <button className={`btn btn-sm ${roomTab === "overview" ? "btn-primary" : ""}`} onClick={() => setRoomTab("overview")}>Overview &amp; Notes</button>
                <button className={`btn btn-sm ${roomTab === "video" ? "btn-primary" : ""}`} onClick={() => setRoomTab("video")}>
                  <Video size={14} /> Concept Videos ({room.videos.length})
                </button>
                <button className={`btn btn-sm ${roomTab === "resources" ? "btn-primary" : ""}`} onClick={() => setRoomTab("resources")}>
                  <FileText size={14} /> Resources ({room.resources.length})
                </button>
                <button className={`btn btn-sm ${roomTab === "youtube" ? "btn-primary" : ""}`} onClick={() => setRoomTab("youtube")}>
                  <Play size={14} /> YouTube Refs ({room.youtubeReferences.length})
                </button>
                <button className={`btn btn-sm ${roomTab === "assessments" ? "btn-primary" : ""}`} onClick={() => setRoomTab("assessments")}>
                  Assessments ({room.assessments.length})
                </button>
              </div>

              {roomTab === "overview" && (
                <div className="stack" style={{ gap: 14 }}>
                  <p style={{ fontSize: 15, lineHeight: 1.7 }}>{room.topic.summary}</p>
                  {room.topic.learningOutcomes?.length > 0 && (
                    <div style={{ padding: 14, borderRadius: 12, background: "var(--teal-soft)" }}>
                      <strong style={{ display: "block", marginBottom: 6 }}>Learning Outcomes</strong>
                      {room.topic.learningOutcomes.map((lo: any) => (
                        <div key={lo.id} style={{ fontSize: 13.5 }}>• <strong>{lo.outcome_code}:</strong> {lo.outcome_text}</div>
                      ))}
                    </div>
                  )}
                  {room.topic.workedExamples?.length > 0 && (
                    <div style={{ padding: 14, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
                      <strong style={{ display: "block", marginBottom: 6 }}>Worked Examples</strong>
                      {room.topic.workedExamples.map((ex: string, i: number) => (
                        <div key={i} style={{ fontSize: 13.5, marginTop: 4 }}>{i + 1}. {ex}</div>
                      ))}
                    </div>
                  )}
                  <button className="btn btn-sm btn-primary" style={{ alignSelf: "flex-start" }} onClick={markNotesRead}>
                    <CheckCircle2 size={14} /> {room.progress?.notes_read ? "Notes Completed" : "Mark Notes as Read"}
                  </button>
                </div>
              )}

              {roomTab === "video" && (
                <div className="stack" style={{ gap: 14 }}>
                  {room.videos.length === 0 ? (
                    <p style={{ color: "var(--ink-3)" }}>No approved concept video published for this topic yet. Only Content Administrators can publish official videos.</p>
                  ) : room.videos.map((v: any) => (
                    <div key={v.id} style={{ padding: 14, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
                      <div className="row-between" style={{ marginBottom: 8 }}>
                        <strong>{v.title}</strong>
                        <span className="badge badge-green">Published v{v.version_number}</span>
                      </div>
                      <video controls style={{ width: "100%", borderRadius: 12, background: "#000" }} src={v.video_url}
                        onEnded={() => api(`/api/curriculum/topics/${room.topic.id}/progress`, { method: "POST", body: JSON.stringify({ videoWatchedPct: 100 }) }).catch(() => {})}>
                        <track kind="captions" src={`/api/videos/${v.id}/captions`} srcLang={v.language || "en"} label="Captions" default />
                      </video>
                      {v.transcript && (
                        <details style={{ marginTop: 10 }}>
                          <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>View Transcript</summary>
                          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12.5, background: "#fff", padding: 12, borderRadius: 8, marginTop: 6 }}>{v.transcript}</pre>
                        </details>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {roomTab === "resources" && (
                <div className="stack" style={{ gap: 10 }}>
                  {room.resources.length === 0 ? (
                    <p style={{ color: "var(--ink-3)" }}>No published official study resources linked to this topic yet.</p>
                  ) : room.resources.map((r: any) => (
                    <div key={r.id} className="row-between" style={{ padding: 12, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                      <div>
                        <strong>{r.title}</strong>
                        <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{r.resource_type.toUpperCase()} • v{r.version_number} • {r.license_info}</div>
                      </div>
                      {r.external_url ? (
                        <a href={r.external_url} target="_blank" rel="noreferrer" className="btn btn-sm btn-primary"><ExternalLink size={14} /> Open</a>
                      ) : r.download_allowed ? (
                        <a href={`/api/content/${r.id}/download`} className="btn btn-sm btn-primary">Download</a>
                      ) : <span className="badge badge-amber">View Only</span>}
                    </div>
                  ))}
                </div>
              )}

              {roomTab === "youtube" && (
                <div className="stack" style={{ gap: 12 }}>
                  {room.youtubeReferences.length === 0 ? (
                    <p style={{ color: "var(--ink-3)" }}>No admin-approved YouTube reference links mapped to this topic yet.</p>
                  ) : room.youtubeReferences.map((yt: any) => (
                    <div key={yt.id} className="row-between" style={{ padding: 12, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                      <div>
                        <strong>{yt.title}</strong>
                        <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{yt.description || yt.youtube_url}</div>
                      </div>
                      <a href={yt.youtube_url} target="_blank" rel="noreferrer" className="btn btn-sm btn-blue"><ExternalLink size={14} /> Open on YouTube</a>
                    </div>
                  ))}
                </div>
              )}

              {roomTab === "assessments" && (
                <div className="stack" style={{ gap: 10 }}>
                  {room.assessments.length === 0 ? (
                    <p style={{ color: "var(--ink-3)" }}>No assessments linked to this topic yet.</p>
                  ) : room.assessments.map((a: any) => (
                    <div key={a.id} className="row-between" style={{ padding: 12, borderRadius: 10, background: "var(--bg)", border: "1px solid var(--border)" }}>
                      <div>
                        <strong>{a.title}</strong>
                        <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{a.total_marks} marks • {a.duration_minutes} mins • Unlock threshold: strictly &gt; {Number(a.pass_threshold_strict).toFixed(2)}%</div>
                      </div>
                      <button className="btn btn-sm btn-primary" onClick={onOpenAssessments}>Open Assessments →</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {tab === "governance" && canManage && (
        <div className="stack">
          <div className="card">
            <h3 style={{ fontSize: 17, marginBottom: 12 }}>Create Curriculum Version</h3>
            <form onSubmit={createVersion} className="grid-4" style={{ gap: 10 }}>
              <select value={newVer.boardCode} onChange={(e) => setNewVer({ ...newVer, boardCode: e.target.value })}>
                <option value="TN_STATE">TN State Board</option>
                <option value="CBSE">CBSE</option>
                <option value="ICSE">ICSE (9–10)</option>
                <option value="ISC">ISC (11–12)</option>
              </select>
              <input placeholder="Academic Year (2026-27)" value={newVer.academicYear} onChange={(e) => setNewVer({ ...newVer, academicYear: e.target.value })} />
              <select value={newVer.classLevel} onChange={(e) => setNewVer({ ...newVer, classLevel: Number(e.target.value) })}>
                <option value={9}>Class 9</option><option value={10}>Class 10</option>
                <option value={11}>Class 11</option><option value={12}>Class 12</option>
              </select>
              <select value={newVer.verificationStatus} onChange={(e) => setNewVer({ ...newVer, verificationStatus: e.target.value })}>
                <option value="demo">DEMO (Not Official)</option>
                <option value="unverified">Unverified Draft</option>
                <option value="verified">Verified Official Source</option>
              </select>
              <input placeholder="Version label" value={newVer.label} onChange={(e) => setNewVer({ ...newVer, label: e.target.value })} style={{ gridColumn: "span 2" }} required />
              <input placeholder="Official Source Name" value={newVer.officialSourceName} onChange={(e) => setNewVer({ ...newVer, officialSourceName: e.target.value })} />
              <button type="submit" className="btn btn-primary">Create Version</button>
            </form>
          </div>

          <div className="card">
            <h3 style={{ fontSize: 17, marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
              <Upload size={18} /> CSV Import (Preview, Validate &amp; Duplicate Detection)
            </h3>
            <div className="row" style={{ gap: 10, marginBottom: 10 }}>
              <label style={{ fontSize: 13, fontWeight: 600 }}>Target Version:</label>
              <select value={targetVersionId} onChange={(e) => setTargetVersionId(Number(e.target.value))} style={{ maxWidth: 420 }}>
                {versions.map((v) => <option key={v.id} value={v.id}>#{v.id} {v.board_code} Class {v.class_level} ({v.academic_year}) — {v.label}</option>)}
              </select>
            </div>
            <textarea rows={5} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="mono" style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid var(--border-strong)" }} />
            <div className="row" style={{ gap: 8, marginTop: 10 }}>
              <button className="btn btn-sm" onClick={previewCsv}>Preview &amp; Validate CSV</button>
              {csvPreview && csvPreview.validCount > 0 && (
                <button className="btn btn-sm btn-primary" onClick={commitCsv}>Commit {csvPreview.validCount} Valid Row(s)</button>
              )}
            </div>
            {csvPreview && (
              <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: "var(--bg)", fontSize: 13 }}>
                Valid: <strong>{csvPreview.validCount}</strong> • Duplicates detected: <strong>{csvPreview.duplicateCount}</strong> • Errors: <strong>{csvPreview.errorCount}</strong>
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ fontSize: 17, marginBottom: 12 }}>Curriculum Versions &amp; Rollback</h3>
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Board / Class / Year</th><th>Label</th><th>Source Status</th><th>Workflow</th><th>Actions</th></tr></thead>
                <tbody>
                  {versions.map((v) => (
                    <tr key={v.id}>
                      <td className="mono">#{v.id}</td>
                      <td><strong>{v.board_code}</strong> • Cl {v.class_level} • {v.academic_year}</td>
                      <td>{v.label}<div style={{ fontSize: 11.5, color: "var(--ink-3)" }}>{v.subject_count} subject(s) • v{v.version_number}</div></td>
                      <td><span className={`badge ${v.verification_status === "verified" ? "badge-green" : "badge-amber"}`}>{v.verification_status === "demo" ? "DEMO — NOT OFFICIAL" : v.verification_status}</span></td>
                      <td><span className={`badge ${v.approval_status === "published" ? "badge-teal" : v.approval_status === "rolled_back" ? "badge-red" : "badge-blue"}`}>{v.approval_status}</span></td>
                      <td>
                        {canApprove && (
                          <div className="row" style={{ gap: 4, flexWrap: "wrap" }}>
                            {v.approval_status !== "published" && <button className="btn btn-sm btn-primary" onClick={() => changeVersionStatus(v.id, "published")}>Publish</button>}
                            {v.approval_status === "published" && <button className="btn btn-sm btn-danger" onClick={() => changeVersionStatus(v.id, "rolled_back")}>Rollback</button>}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
