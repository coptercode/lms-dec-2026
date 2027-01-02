import { useEffect, useState, type FormEvent } from "react";
import { api, type Chapter, type Locked, type Role, type TestSession } from "./api";
import { ChapterLearning } from "./modules/LearnerExperience";
import { Empty, Loading, Notice, label } from "./ui";

export function Courses({ search, onChange }: { search: string; onChange: () => void }) {
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [selected,setSelected]=useState<Chapter|null>(null);
  const [test, setTest] = useState<TestSession | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const fail = (e: Error) => setMessage(e.message);
  const load = () => api.chapters().then(c => { setChapters(c); setLoadFailed(false); }).catch((e) => { setChapters([]); setLoadFailed(true); fail(e); });
  useEffect(() => { void load(); }, []);

  async function start(id: string, resume = false) {
    if (busy || (!resume && !confirm("Start this timed assessment? It will use one of your available attempts."))) return;
    setBusy(true); setMessage("");
    try { setTest(await api.test(id)); } catch(e) { fail(e as Error); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!test || busy) return;
    const data = new FormData(event.currentTarget);
    const responses = test.questions.map(q => ({
      assessmentItemId: q.id,
      answer: q.questionType === "MCQ_MULTI" ? data.getAll(q.id).map(String) : String(data.get(q.id) ?? ""),
    }));
    if (responses.some(r => typeof r.answer === "string" ? !r.answer.trim() : !r.answer.length)) {
      setMessage("Answer every question before submitting."); return;
    }
    if (!confirm("Submit your answers? This attempt will be recorded.")) return;
    setBusy(true);
    try {
      const r = await api.submitTest(test, responses);
      setMessage(r.attempt.status === "PENDING_GRADING" ? "Submitted. Your teacher will grade the written answers." : "Assessment submitted. Released scores and chapter access will be updated by the backend.");
      setTest(null); await load(); onChange();
    } catch (e) { fail(e as Error); }
    finally { setBusy(false); }
  }
  if (!chapters) return <Loading />;
  if (test) return (
    <form onSubmit={submit} className="card space-y-4">
      <h2 className="font-display text-2xl">{test.title}</h2>
      <p>Answer every question. The current progression threshold is strictly above {test.threshold}%.</p>
      <Notice text={message} />
      {test.questions.map((q, i) => (
        <fieldset key={q.id} className="rounded-2xl border-2 border-violet/30 p-3">
          <legend className="px-2 font-bold">{i + 1}. {q.prompt} ({q.marks} marks)</legend>
          {q.questionType === "MCQ_SINGLE" || q.questionType === "MCQ_MULTI" || q.questionType === "TRUE_FALSE" ?
            (q.options?.length ? q.options : q.questionType === "TRUE_FALSE" ? ["true", "false"] : []).map((option, j) =>
              <label key={j} className="mr-6 inline-flex min-h-11 items-center gap-2">
                <input type={q.questionType === "MCQ_MULTI" ? "checkbox" : "radio"} name={q.id} value={option} required={q.questionType !== "MCQ_MULTI"} />{option}
              </label>)
            : q.questionType === "NUMERIC" ? <input className="field" type="number" step="any" name={q.id} required aria-label="Numeric answer" />
              : <textarea className="field" name={q.id} required aria-label="Written answer" rows={3} />}
        </fieldset>))}
      <button className="btn" disabled={busy}>{busy ? "Submitting..." : "Submit test"}</button>
      <button type="button" className="min-h-11 px-4 underline" disabled={busy} onClick={() => {
        if (confirm("Leaving does not cancel the server-side timed attempt. Return to chapters?")) { setTest(null); void load(); }
      }}>Back to chapters</button>
    </form>
  );
  if(selected) return <ChapterLearning id={selected.syllabusVersionId} chapterId={selected.id} onBack={()=>{setSelected(null);void load()}}/>;
  const shown = chapters.filter(c => `${c.title} ${c.subject}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <Notice text={message} />
    {loadFailed && <button className="btn mb-4" onClick={() => { setMessage(""); void load(); }}>Retry loading chapters</button>}
    {!shown.length && !loadFailed && <div className="card"><Empty text="No assigned chapters found." /></div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {shown.map(c => <article key={c.id} className={`card border-t-8 transition hover:-translate-y-1 ${c.status === "LOCKED" ? "border-violet/30" : "border-cyan"}`}>
        <p className="text-sm text-slate-500">{c.subject}</p><h2 className="font-display text-xl">{c.title}</h2>
        <p className="my-2">{label(c.status)}</p><button className="btn" disabled={c.status!=="UNLOCKED"} onClick={()=>setSelected(c)}>{c.status==="UNLOCKED"?"Open chapter":"Chapter locked"}</button>
        {c.score != null && <p>Best released score: {c.score}%</p>}
        {c.tests.map(t => {
          const available = c.status === "UNLOCKED" && !t.isUpcoming && t.attemptsUsed < t.maxAttempts && (!t.availableUntil || Date.parse(t.availableUntil) > Date.now()) && t.status !== "IN_PROGRESS" && t.status !== "CANCELLED";
          return <div key={t.assessmentId} className="mt-3 border-t border-slate-200 pt-3">
            <p className="font-semibold">{t.title}</p><p className="text-xs">{label(t.status)} · {t.attemptsUsed}/{t.maxAttempts} attempts used</p>
            {available && <button className="btn mt-2" disabled={busy} onClick={() => void start(t.assessmentId)}>Take test</button>}
            {c.status === "UNLOCKED" && t.status === "IN_PROGRESS" && <button className="btn mt-2" disabled={busy} onClick={() => void start(t.assessmentId, true)}>Resume attempt</button>}
          </div>;
        })}
      </article>)}
    </div>
  </>;
}

type ReviewOptions = { students: Awaited<ReturnType<typeof api.reviewStudents>>; syllabi: Awaited<ReturnType<typeof api.syllabi>>; assessments: Awaited<ReturnType<typeof api.assessments>> };
export function Reviews({ role }: { role: Role }) {
  const [options, setOptions] = useState<ReviewOptions | null>(null);
  const [studentId, setStudentId] = useState("");
  const [syllabusId, setSyllabusId] = useState("");
  const [list, setList] = useState<Locked[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const teacher = role === "TEACHER";
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.reviewStudents(role), api.syllabi(), teacher ? api.assessments() : Promise.resolve([])])
      .then(([students, syllabi, assessments]) => { if (!cancelled) setOptions({students, syllabi, assessments}); })
      .catch(e => { if (!cancelled) { setMessage(e.message); setOptions({students: [], syllabi: [], assessments: []}); } });
    return () => { cancelled = true; };
  }, [role, teacher]);

  async function load() {
    const student = options?.students.find(s => s.id === studentId);
    if (!student || !syllabusId) return;
    setBusy(true); setMessage(""); setList([]); setLoaded(false);
    try {
      if (teacher) {
        // The backend does not expose another student's progression to a teacher.
        // Teachers may request an override using an allocated assessment.
        const syllabus = await api.syllabusDetail(syllabusId);
        const chapters = syllabus.units.flatMap(u => u.chapters);
        setList(chapters.flatMap((c, i) => i > 0 && options!.assessments.some(a => a.syllabusVersionId === syllabusId && a.chapterId === chapters[i-1].id && a.status === "PUBLISHED") ? [{
          studentUserId: student.id, student: student.fullName, sourceChapterId: chapters[i-1].id,
          targetChapterId: c.id, chapter: c.title, score: null
        }] : []));
      } else setList(await api.locked(syllabusId, student));
      setLoaded(true);
    } catch(e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>, r: Locked) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    if (!confirm(`Request an override for ${r.chapter} for ${r.student}? This action is audited.`)) return;
    setBusy(true); setMessage("");
    try {
      const result = await api.override({
        studentUserId: r.studentUserId, sourceChapterId: r.sourceChapterId, targetChapterId: r.targetChapterId,
        ...(teacher ? { assessmentId: String(values.get("assessmentId")) } : {}),
        reasonCode: String(values.get("reasonCode")), writtenEvidence: String(values.get("writtenEvidence")),
      }, String(values.get("password")));
      form.reset();
      setList(existing => existing.filter(x => x.targetChapterId !== r.targetChapterId));
      setMessage(result.override.status === "PENDING_APPROVAL" ? "Override requested. Coordinator approval is pending." : `Override recorded. Chapter state: ${label(result.chapterUnlock.state)}.`);
    } catch(e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  if (!options) return <Loading />;
  return <>
    <Notice text={message}/>
    <form className="card mb-4 grid gap-3 md:grid-cols-3" onSubmit={e => { e.preventDefault(); void load(); }}>
      <label>Learner<select className="field" value={studentId} required disabled={busy} onChange={e => { setStudentId(e.target.value); setList([]); setLoaded(false); }}><option value="">Select learner</option>{options.students.map(s => <option key={s.id} value={s.id}>{s.fullName}</option>)}</select></label>
      <label>Syllabus<select className="field" value={syllabusId} required disabled={busy} onChange={e => { setSyllabusId(e.target.value); setList([]); setLoaded(false); }}><option value="">Select syllabus</option>{options.syllabi.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      <button className="btn self-end" disabled={busy}>{teacher ? "Find override options" : "Find locked chapters"}</button>
      {teacher && <p className="text-sm text-slate-500 md:col-span-3">Teachers can request overrides using allocated assessments. Only school admins and coordinators can view another learner's chapter lock state.</p>}
    </form>
    {loaded && !list.length && <div className="card"><Empty text="No matching review options." /></div>}
    {list.map(r => <form key={r.studentUserId + r.targetChapterId} onSubmit={e => void submit(e, r)} className="card mb-4 grid gap-3 md:grid-cols-3">
      <p className="md:col-span-3"><b>{r.student}</b> · {r.chapter}{r.score != null && ` · Previous chapter score: ${r.score}%`}</p>
      {teacher && <label>Assessment<select name="assessmentId" required className="field"><option value="">Select assessment</option>{options.assessments.filter(a => a.syllabusVersionId === syllabusId && a.chapterId === r.sourceChapterId && a.status === "PUBLISHED").map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select></label>}
      <label>Reason<select className="field" name="reasonCode" required><option value="">Choose</option><option value="CLASS_PARTICIPATION">Class participation</option><option value="ORAL_QUESTIONING">Oral questioning</option><option value="ASSIGNMENT_QUALITY">Assignment quality</option><option value="IMPROVEMENT_TREND">Improvement trend</option></select></label>
      <label>Evidence (10+ characters)<input className="field" name="writtenEvidence" minLength={10} maxLength={2000} required /></label>
      <label>Confirm your password<input type="password" name="password" className="field" autoComplete="current-password" required /></label>
      <button className="btn self-end" disabled={busy}>Request override</button>
    </form>)}
  </>;
}
