import { useEffect, useState } from "react";
import { FolderOpen, Upload, ShieldCheck, Lock, ExternalLink, Download, Trash2, CheckCircle2 } from "lucide-react";
import { api, formatBytes } from "../api";
import type { CurriculumSelection, User } from "../types";
import { CurriculumSelector, EMPTY_CURRICULUM_SELECTION } from "./CurriculumSelector";

interface Props {
  user: User;
  onNotify: (msg: string) => void;
}

export function ContentLibraryView({ user, onNotify }: Props) {
  const canManage = user.permissions?.includes("official_content:manage") || ["content_admin", "school_admin", "super_admin", "admin"].includes(user.role);
  const [items, setItems] = useState<any[]>([]);
  const [selection, setSelection] = useState<CurriculumSelection>(EMPTY_CURRICULUM_SELECTION);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [resourceType, setResourceType] = useState("pdf");
  const [licenseInfo, setLicenseInfo] = useState("All rights reserved");
  const [externalUrl, setExternalUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  async function load() {
    setItems(await api<any[]>("/api/content"));
  }

  useEffect(() => { load().catch((e) => setError(e.message)); }, []);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const fd = new FormData();
      fd.append("title", title);
      fd.append("description", description);
      fd.append("resourceType", resourceType);
      fd.append("licenseInfo", licenseInfo);
      if (selection.boardCode) fd.append("boardCode", selection.boardCode);
      if (selection.academicYear) fd.append("academicYear", selection.academicYear);
      if (selection.classLevel) fd.append("classLevel", String(selection.classLevel));
      if (selection.subjectId) fd.append("subjectId", String(selection.subjectId));
      if (selection.chapterId) fd.append("chapterId", String(selection.chapterId));
      if (selection.topicId) fd.append("topicId", String(selection.topicId));
      if (file) fd.append("file", file);
      if (externalUrl) fd.append("externalUrl", externalUrl);

      await api("/api/content", { method: "POST", body: fd });
      setTitle(""); setDescription(""); setFile(null); setExternalUrl("");
      await load();
      onNotify("Official resource uploaded to Content Library (draft).");
    } catch (e) { setError((e as Error).message); }
  }

  async function setStatus(id: number, status: string) {
    await api(`/api/content/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
    await load();
    onNotify(`Resource status updated to '${status}'.`);
  }

  async function remove(id: number) {
    if (!confirm("Delete this official resource permanently?")) return;
    await api(`/api/content/${id}`, { method: "DELETE" });
    await load();
    onNotify("Resource deleted.");
  }

  return (
    <div className="stack">
      <div className="card row-between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
            <FolderOpen size={22} color="var(--teal)" /> Official Digital Content Library
          </h2>
          <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
            Admin-managed PDF, DOCX, PPTX, worksheets, diagrams, audio &amp; external references mapped to exact curriculum topics.
          </p>
        </div>
        <span className={`badge ${canManage ? "badge-teal" : "badge-amber"}`}>
          {canManage ? <ShieldCheck size={13} /> : <Lock size={13} />}
          {canManage ? "Content Manager Access" : "Read-Only Published View"}
        </span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {canManage && (
        <form onSubmit={handleUpload} className="card stack" style={{ gap: 12 }}>
          <h3 style={{ fontSize: 17 }}>Upload Official Learning Resource</h3>
          <CurriculumSelector value={selection} onChange={setSelection} includeDrafts />
          <div className="grid-3" style={{ gap: 10 }}>
            <input placeholder="Resource Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <select value={resourceType} onChange={(e) => setResourceType(e.target.value)}>
              <option value="pdf">PDF Notes</option><option value="docx">DOCX Worksheet</option>
              <option value="pptx">PPTX Presentation</option><option value="diagram">Diagram / Image</option>
              <option value="link">External Link</option>
            </select>
            <input placeholder="License / Copyright Info" value={licenseInfo} onChange={(e) => setLicenseInfo(e.target.value)} />
          </div>
          <input placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid-2" style={{ gap: 10 }}>
            <input type="file" accept=".pdf,.docx,.pptx,.txt,.md,.png,.jpg,.jpeg,.mp3,.mp4" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            <input placeholder="Or External HTTPS URL" value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" style={{ alignSelf: "flex-start" }}><Upload size={15} /> Upload &amp; Scan Resource</button>
        </form>
      )}

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Resource</th><th>Curriculum</th><th>Type</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--ink-3)", padding: 24 }}>No official resources available yet.</td></tr>
              ) : items.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.title}</strong><div style={{ fontSize: 12, color: "var(--ink-3)" }}>{r.original_filename || r.external_url} {r.file_size ? `• ${formatBytes(r.file_size)}` : ""}</div></td>
                  <td>{r.board_code || "—"} {r.class_level ? `Cl ${r.class_level}` : ""}<div style={{ fontSize: 11.5, color: "var(--ink-3)" }}>{r.subject_name || ""}</div></td>
                  <td><span className="badge badge-blue">{r.resource_type}</span></td>
                  <td><span className={`badge ${r.status === "published" ? "badge-green" : "badge-amber"}`}>{r.status}</span></td>
                  <td>
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      {r.external_url ? (
                        <a href={r.external_url} target="_blank" rel="noreferrer" className="btn btn-sm"><ExternalLink size={13} /></a>
                      ) : r.download_allowed ? (
                        <a href={`/api/content/${r.id}/download`} className="btn btn-sm"><Download size={13} /></a>
                      ) : null}
                      {canManage && r.status !== "published" && (
                        <button className="btn btn-sm btn-primary" onClick={() => setStatus(r.id, "published")}><CheckCircle2 size={13} /> Publish</button>
                      )}
                      {canManage && (
                        <button className="btn btn-sm btn-danger" onClick={() => remove(r.id)}><Trash2 size={13} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
