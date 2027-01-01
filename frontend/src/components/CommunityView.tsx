import { useEffect, useState } from "react";
import { MessageCircle, Megaphone, ThumbsUp, Send, Pin, Trash2, Plus } from "lucide-react";
import { api, formatDate } from "../api";
import type { Course, User } from "../types";

interface Props {
  user: User;
  courses: Course[];
  onNotify: (msg: string) => void;
}

export function CommunityView({ user, courses, onNotify }: Props) {
  const [posts, setPosts] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newBody, setNewBody] = useState("");
  const [courseId, setCourseId] = useState<number>(courses[0]?.id || 0);
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [newAnn, setNewAnn] = useState({ title: "", body: "", priority: "normal" });
  const [showAnnForm, setShowAnnForm] = useState(false);

  async function loadAll() {
    const [d, a] = await Promise.all([api<any[]>("/api/discussions"), api<any[]>("/api/announcements")]);
    setPosts(d);
    setAnnouncements(a);
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  async function postThread(e: React.FormEvent) {
    e.preventDefault();
    if (!newBody.trim()) return;
    await api("/api/discussions", {
      method: "POST",
      body: JSON.stringify({ courseId: Number(courseId || courses[0]?.id), title: newTitle, body: newBody }),
    });
    setNewTitle("");
    setNewBody("");
    await loadAll();
    onNotify("Question posted to class discussion! (+10 XP)");
  }

  async function postReply(parentId: number, parentCourseId: number) {
    if (!replyBody.trim()) return;
    await api("/api/discussions", {
      method: "POST",
      body: JSON.stringify({ courseId: parentCourseId, parentId, body: replyBody }),
    });
    setReplyTo(null);
    setReplyBody("");
    await loadAll();
    onNotify("Reply added! (+10 XP)");
  }

  async function upvote(id: number) {
    await api(`/api/discussions/${id}/upvote`, { method: "POST" });
    await loadAll();
  }

  async function removePost(id: number) {
    await api(`/api/discussions/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function postAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    await api("/api/announcements", { method: "POST", body: JSON.stringify(newAnn) });
    setNewAnn({ title: "", body: "", priority: "normal" });
    setShowAnnForm(false);
    await loadAll();
    onNotify("Announcement published!");
  }

  const roots = posts.filter((p) => !p.parent_id);

  return (
    <div className="grid-2" style={{ gridTemplateColumns: "minmax(0, 1.35fr) minmax(280px, 0.85fr)", alignItems: "start" }}>
      <div className="stack">
        <div className="card">
          <h2 style={{ fontSize: 20, display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <MessageCircle size={20} color="var(--teal)" /> Curiosity Q&A Board
          </h2>
          <form onSubmit={postThread} className="stack" style={{ gap: 10 }}>
            <div className="grid-2">
              <input type="text" placeholder="Curious question title..." value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required />
              <select value={courseId || courses[0]?.id || ""} onChange={(e) => setCourseId(Number(e.target.value))}>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
            <textarea placeholder="Share your curiosity, observation, or question safely with your class..." value={newBody} onChange={(e) => setNewBody(e.target.value)} required style={{ minHeight: 74 }} />
            <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>
              <Send size={14} /> Post Question (+10 XP)
            </button>
          </form>
        </div>

        {roots.map((post) => {
          const replies = posts.filter((r) => r.parent_id === post.id);
          return (
            <div key={post.id} className="card stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div className="row">
                  <div className="avatar" style={{ background: post.avatar_color || "var(--teal)", width: 32, height: 32, fontSize: 12 }}>
                    {post.author_name?.slice(0, 1)}
                  </div>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>{post.author_name}</strong>
                    <div style={{ fontSize: 11.5, color: "var(--ink-3)" }}>{post.course_title} • {formatDate(post.created_at)}</div>
                  </div>
                </div>
                <div className="row">
                  {Number(post.is_pinned) === 1 && <span className="badge badge-amber"><Pin size={11} /> Pinned</span>}
                  <span className="badge">{post.author_role}</span>
                </div>
              </div>
              {post.title && <h3 style={{ fontSize: 16 }}>{post.title}</h3>}
              <p style={{ fontSize: 14, color: "var(--ink)" }}>{post.body}</p>
              <div className="row">
                <button className="btn btn-sm" onClick={() => upvote(post.id)}>
                  <ThumbsUp size={13} /> Helpful ({post.upvotes})
                </button>
                <button className="btn btn-sm" onClick={() => setReplyTo(replyTo === post.id ? null : post.id)}>Reply</button>
                {(user.role !== "student" || Number(post.user_id) === user.id) && (
                  <button className="btn btn-sm btn-ghost" onClick={() => removePost(post.id)} title="Delete"><Trash2 size={14} /></button>
                )}
              </div>

              {replies.length > 0 && (
                <div style={{ borderLeft: "2px solid var(--teal)", paddingLeft: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                  {replies.map((r) => (
                    <div key={r.id} style={{ background: "var(--bg)", padding: 10, borderRadius: 10 }}>
                      <strong style={{ fontSize: 12.5 }}>{r.author_name} <span className="badge" style={{ marginLeft: 4 }}>{r.author_role}</span></strong>
                      <p style={{ fontSize: 13.5, marginTop: 4 }}>{r.body}</p>
                    </div>
                  ))}
                </div>
              )}

              {replyTo === post.id && (
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <input type="text" placeholder="Write a helpful reply..." value={replyBody} onChange={(e) => setReplyBody(e.target.value)} />
                  <button className="btn btn-sm btn-primary" onClick={() => postReply(post.id, post.course_id)}>Send</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="stack">
        <div className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <h3 style={{ fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}>
              <Megaphone size={18} color="var(--amber)" /> Announcements
            </h3>
            {user.role !== "student" && (
              <button className="btn btn-sm btn-blue" onClick={() => setShowAnnForm(!showAnnForm)}>
                <Plus size={14} /> Post
              </button>
            )}
          </div>

          {showAnnForm && (
            <form onSubmit={postAnnouncement} className="stack" style={{ gap: 8, marginBottom: 16, paddingBottom: 14, borderBottom: "1px solid var(--border)" }}>
              <input type="text" placeholder="Title" required value={newAnn.title} onChange={(e) => setNewAnn({ ...newAnn, title: e.target.value })} />
              <select value={newAnn.priority} onChange={(e) => setNewAnn({ ...newAnn, priority: e.target.value })}>
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
              <textarea placeholder="Announcement message..." required value={newAnn.body} onChange={(e) => setNewAnn({ ...newAnn, body: e.target.value })} />
              <button className="btn btn-sm btn-blue" type="submit">Publish Notice</button>
            </form>
          )}

          <div className="stack" style={{ gap: 12 }}>
            {announcements.map((a) => (
              <div key={a.id} style={{ padding: 13, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--border)" }}>
                <div className="row-between" style={{ marginBottom: 4 }}>
                  <span className={`badge ${a.priority === "urgent" ? "badge-red" : a.priority === "important" ? "badge-amber" : "badge-teal"}`}>
                    {a.priority}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{formatDate(a.created_at)}</span>
                </div>
                <strong style={{ display: "block", fontSize: 14, marginTop: 4 }}>{a.title}</strong>
                <p style={{ fontSize: 13, marginTop: 3 }}>{a.body}</p>
                <div style={{ fontSize: 11.5, color: "var(--ink-3)", marginTop: 6 }}>By {a.author_name || "CurioVault"}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
