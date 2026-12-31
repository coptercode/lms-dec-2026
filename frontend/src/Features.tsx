import { useEffect, useState, type FormEvent } from "react";
import { api, type Chapter, type Locked, type Question } from "./api";
import { Empty, Loading, Notice, label } from "./ui";

export function Courses({ search, onChange }: { search: string; onChange: () => void }) {
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [test, setTest] = useState<{ chapter: Chapter; questions: Question[] } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const fail = (e: Error) => setMessage(e.message);
  const load = () => api.chapters().then(setChapters).catch((e) => { setChapters([]); fail(e); });
  useEffect(() => { load(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const answers = Object.fromEntries(new FormData(event.currentTarget));
    if (!confirm("Submit your answers? This attempt will be recorded.")) return;
    setBusy(true);
    try {
      const r = await api.submitTest(test!.chapter.id, answers);
      setMessage(`You scored ${r.percentage}%. ${r.passed ? "Next chapter unlocked!" : "You need more than 70%. Revise and retry."}`);
      setTest(null); load(); onChange();
    } catch (e) { fail(e as Error); }
    setBusy(false);
  }
  if (!chapters) return <Loading />;
  if (test) return (
    <form onSubmit={submit} className="card space-y-4">
      <h2 className="font-display text-2xl">{test.chapter.title}</h2>
      <p>Answer every question. You need more than 70% to pass.</p>
      <Notice text={message} />
      {test.questions.map((q, i) => (
        <fieldset key={q.id} className="rounded-2xl border-2 border-violet/30 p-3"><legend className="px-2 font-bold">{i + 1}. {q.prompt}</legend>
          {q.options.map((o) => <label key={o.key} className="mr-6 inline-flex min-h-11 items-center gap-2"><input type="radio" name={q.id} value={o.key} required />{o.text}</label>)}
        </fieldset>))}
      <button className="btn" disabled={busy}>{busy ? "Submitting..." : "Submit test"}</button>{" "}
      <button type="button" className="min-h-11 px-4 underline" onClick={() => setTest(null)}>Cancel</button>
    </form>
  );
  const shown = chapters.filter((c) => c.title.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <Notice text={message} />
      {!shown.length && <div className="card"><Empty text="No chapters found." /></div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((c) => (
          <article key={c.id} className={`card border-t-8 transition hover:-translate-y-1 ${c.status === "locked" ? "border-violet/30" : "border-cyan"}`}>
            <h2 className="font-display text-xl">{c.title}</h2><p className="my-2">{label(c.status)}</p>
            {c.has_test && c.status !== "locked" && <button className="btn" onClick={() => { setMessage(""); api.test(c.id).then((questions) => setTest({ chapter: c, questions })).catch(fail); }}>Take test</button>}
          </article>))}
      </div>
    </>
  );
}

export function Reviews() {
  const [list, setList] = useState<Locked[] | null>(null);
  const [message, setMessage] = useState("");
  const load = () => api.locked().then(setList).catch((e) => { setList([]); setMessage(e.message); });
  useEffect(() => { load(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>, r: Locked) {
    event.preventDefault();
    const body = { ...Object.fromEntries(new FormData(event.currentTarget)), student_id: r.student_id, chapter_id: r.chapter_id };
    if (!confirm(`Unlock ${r.chapter} for ${r.student}? This is recorded in the audit log.`)) return;
    try { await api.override(body); setMessage("Chapter unlocked and recorded."); load(); }
    catch (e) { setMessage((e as Error).message); }
  }
  if (!list) return <Loading />;
  return (
    <>
      <Notice text={message} />
      {!list.length && <div className="card"><Empty text="No students are waiting for review." /></div>}
      {list.map((r) => (
        <form key={r.student_id + r.chapter_id} onSubmit={(e) => submit(e, r)} className="card mb-4 grid gap-3 md:grid-cols-3">
          <p className="md:col-span-3"><b>{r.student}</b>, {r.chapter}, scored {r.score}%</p>
          <label>Reason<select className="field" name="code" required><option value="">Choose</option><option>Class participation</option><option>Oral questioning</option><option>Assignment quality</option><option>Improvement trend</option></select></label>
          <label>Evidence (10+ characters)<input className="field" name="evidence" minLength={10} required /></label>
          <button className="btn self-end">Unlock chapter</button>
        </form>))}
    </>
  );
}
