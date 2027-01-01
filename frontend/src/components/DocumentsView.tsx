import { useRef, useState } from "react";
import {
  Upload, ShieldCheck, Lock, Globe, Download, Trash2, Sparkles,
  FileText, AlertTriangle, CheckCircle2, Headphones, Video,
} from "lucide-react";
import { api, formatBytes, formatDate } from "../api";
import type { Course, DocItem, User } from "../types";

interface Props {
  user: User;
  docs: DocItem[];
  courses: Course[];
  onRefresh: () => void;
  onOpenStudio: (docId: number) => void;
  onNotify: (msg: string) => void;
}

export function DocumentsView({ user, docs, courses, onRefresh, onOpenStudio, onNotify }: Props) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState<string>(courses[0]?.id ? String(courses[0].id) : "");
  const [visibility, setVisibility] = useState<"course" | "private">(user.role === "student" ? "private" : "course");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (title.trim()) fd.append("title", title.trim());
      if (courseId) fd.append("courseId", courseId);
      fd.append("visibility", user.role === "student" ? "private" : visibility);
      const res = await api<{ id: number; title: string; scan_status: string; sha256_hash: string }>("/api/documents", {
        method: "POST",
        body: fd,
      });
      setTitle("");
      if (fileRef.current) fileRef.current.value = "";
      onRefresh();
      onNotify(`Uploaded "${res.title}" • Verified SHA-256 (${res.scan_status})`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(doc: DocItem) {
    if (!confirm(`Permanently delete "${doc.title}" and its generated media?`)) return;
    try {
      await api(`/api/documents/${doc.id}`, { method: "DELETE" });
      onRefresh();
      onNotify(`Deleted "${doc.title}".`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const filtered = docs.filter((d) =>
    `${d.title} ${d.original_filename} ${d.course_title || ""} ${d.owner_name || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div className="stack">
      {user.role !== "student" && (
      <div className="card">
        <div className="row-between" style={{ marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: 22 }}>Safe Document Vault</h2>
            <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>
              Every upload passes magic-byte signature verification, payload scanning, UUID storage isolation & SHA-256 hashing.
            </p>
          </div>
          <span className="badge badge-teal"><ShieldCheck size={14} /> Zero-Trust Storage</span>
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: 14 }}>{error}</div>}

        <div className="grid-3" style={{ marginBottom: 14 }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Custom Title (Optional)</label>
            <input type="text" placeholder="e.g. Chapter 4 Revision Notes" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Link to Course</label>
            <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">No specific course</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Visibility / Access Control</label>
            {(user.role as string) === "student" ? (
              <input type="text" value="Private (Only visible to you)" disabled />
            ) : (
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as "course" | "private")}>
                <option value="course">Course Students & Teachers</option>
                <option value="private">Private (Only Me)</option>
              </select>
            )}
          </div>
        </div>

        <div className="dropzone">
          <Upload size={26} color="var(--teal)" />
          <p style={{ fontWeight: 600, color: "var(--ink)", marginTop: 6 }}>
            {uploading ? "Scanning & encrypting document..." : "Upload .txt, .md, .pdf, or .docx"}
          </p>
          <p style={{ fontSize: 12.5, color: "var(--ink-3)", marginBottom: 12 }}>
            Max size: {(user.role as string) === "student" ? "5 MB" : "10 MB"} • Disguised executables are automatically blocked.
          </p>
          <input
            ref={fileRef}
            id="vault-file-input"
            type="file"
            accept=".txt,.md,.pdf,.docx"
            onChange={(e) => handleFile(e.target.files?.[0])}
            disabled={uploading}
            style={{ maxWidth: 280 }}
          />
        </div>
      </div>
      )}

      <div className="card">
        <div className="row-between" style={{ marginBottom: 14 }}>
          <h3>Authorized Documents ({filtered.length})</h3>
          <input
            type="search"
            placeholder="Search documents..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: 260 }}
          />
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <FileText size={28} color="var(--ink-3)" />
            <p>No documents match your filter.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Access Scope</th>
                  <th>Security Scan & SHA-256</th>
                  <th>AI Media</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong style={{ display: "block" }}>{d.title}</strong>
                      <span style={{ fontSize: 12, color: "var(--ink-3)" }}>
                        {d.course_title || "Personal Vault"} • {formatBytes(d.file_size)} • {formatDate(d.created_at)}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${d.visibility === "private" ? "badge-amber" : "badge-green"}`}>
                        {d.visibility === "private" ? <><Lock size={11} /> Private</> : <><Globe size={11} /> Course</>}
                      </span>
                    </td>
                    <td>
                      <div className="stack" style={{ gap: 4 }}>
                        <span className={`badge ${d.scan_status === "clean" ? "badge-teal" : "badge-red"}`}>
                          {d.scan_status === "clean" ? <><CheckCircle2 size={11} /> Clean</> : <><AlertTriangle size={11} /> Flagged</>}
                        </span>
                        <code style={{ fontSize: 11, color: "var(--ink-3)" }}>{d.sha256_hash.slice(0, 14)}…</code>
                      </div>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 5 }}>
                        {d.hasAudio && <span className="badge badge-teal"><Headphones size={11} /> Audio</span>}
                        {d.hasVideo && <span className="badge badge-blue"><Video size={11} /> Video</span>}
                        {!d.hasAudio && !d.hasVideo && <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Not generated</span>}
                      </div>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                        <button className="btn btn-sm btn-primary" onClick={() => onOpenStudio(d.id)}>
                          <Sparkles size={13} /> Studio
                        </button>
                        <a className="btn btn-sm" href={`/api/documents/${d.id}/download`} title="Integrity-verified download">
                          <Download size={13} />
                        </a>
                        {user.role !== "student" && (
                          <button className="btn btn-sm btn-danger" onClick={() => handleDelete(d)} title="Delete document">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
