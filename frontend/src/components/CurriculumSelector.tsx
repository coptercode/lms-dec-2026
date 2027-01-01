import { useEffect, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { api } from "../api";
import type { AcademicYear, Board, CurriculumSelection } from "../types";

interface Props {
  value: CurriculumSelection;
  onChange: (next: CurriculumSelection) => void;
  showChapterTopic?: boolean;
  includeDrafts?: boolean;
}

export const EMPTY_CURRICULUM_SELECTION: CurriculumSelection = {
  boardCode: "",
  academicYear: "",
  classLevel: "",
  streamName: "",
  subjectId: "",
  subjectName: "",
  chapterId: "",
  chapterTitle: "",
  topicId: "",
  topicTitle: "",
  isDemo: false,
};

export function CurriculumSelector({ value, onChange, showChapterTopic = true, includeDrafts = false }: Props) {
  const [boards, setBoards] = useState<Board[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [streams, setStreams] = useState<string[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [chapters, setChapters] = useState<any[]>([]);
  const [topics, setTopics] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [demoBanner, setDemoBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<Board[]>("/api/curriculum/boards"),
      api<AcademicYear[]>("/api/curriculum/academic-years"),
    ])
      .then(([b, y]) => {
        setBoards(b);
        setYears(y);
      })
      .catch((e) => setError(e.message));
  }, []);

  const selectedBoard = boards.find((b) => b.code === value.boardCode);
  const allowedClasses = selectedBoard?.supportedClasses || [];

  // Fetch streams + subjects when Board + Year + Class are selected
  useEffect(() => {
    if (!value.boardCode || !value.academicYear || !value.classLevel) {
      setStreams([]);
      setSubjects([]);
      setNotice(null);
      setDemoBanner(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setNotice(null);

    const qs = new URLSearchParams({
      boardCode: value.boardCode,
      academicYear: value.academicYear,
      classLevel: String(value.classLevel),
      ...(value.streamName ? { streamName: value.streamName } : {}),
      ...(includeDrafts ? { includeDrafts: "true" } : {}),
    });

    Promise.all([
      api<string[]>(`/api/curriculum/streams?boardCode=${encodeURIComponent(value.boardCode)}&academicYear=${encodeURIComponent(value.academicYear)}&classLevel=${value.classLevel}`),
      api<{ configured: boolean; message?: string; subjects: any[]; demoBanner?: string | null }>(`/api/curriculum/subjects?${qs.toString()}`),
    ])
      .then(([stList, subjRes]) => {
        if (!active) return;
        setStreams(stList.filter(Boolean));
        if (!subjRes.configured) {
          setSubjects([]);
          setNotice(subjRes.message || "Curriculum not configured. Please contact the authorized curriculum administrator.");
          setDemoBanner(null);
        } else {
          setSubjects(subjRes.subjects || []);
          setDemoBanner(subjRes.demoBanner || null);
        }
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));

    return () => { active = false; };
  }, [value.boardCode, value.academicYear, value.classLevel, value.streamName, includeDrafts]);

  // Fetch chapters when subject changes
  useEffect(() => {
    if (!showChapterTopic || !value.subjectId) {
      setChapters([]);
      return;
    }
    let active = true;
    api<{ chapters: any[] }>(`/api/curriculum/subjects/${value.subjectId}/chapters`)
      .then((res) => active && setChapters(res.chapters || []))
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [value.subjectId, showChapterTopic]);

  // Fetch topics when chapter changes
  useEffect(() => {
    if (!showChapterTopic || !value.chapterId) {
      setTopics([]);
      return;
    }
    let active = true;
    api<any[]>(`/api/curriculum/chapters/${value.chapterId}/topics`)
      .then((res) => active && setTopics(res || []))
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [value.chapterId, showChapterTopic]);

  // Cascading reset handlers: changing any parent resets all invalid child selections!
  function setBoard(boardCode: string) {
    onChange({
      ...EMPTY_CURRICULUM_SELECTION,
      boardCode,
      academicYear: value.academicYear,
    });
  }
  function setYear(academicYear: string) {
    onChange({
      ...EMPTY_CURRICULUM_SELECTION,
      boardCode: value.boardCode,
      academicYear,
    });
  }
  function setClass(classStr: string) {
    onChange({
      ...EMPTY_CURRICULUM_SELECTION,
      boardCode: value.boardCode,
      academicYear: value.academicYear,
      classLevel: classStr ? Number(classStr) : "",
    });
  }
  function setStream(streamName: string) {
    onChange({
      ...value,
      streamName,
      subjectId: "",
      subjectName: "",
      chapterId: "",
      chapterTitle: "",
      topicId: "",
      topicTitle: "",
    });
  }
  function setSubject(subjStr: string) {
    const id = subjStr ? Number(subjStr) : "";
    const found = subjects.find((s) => s.id === id);
    onChange({
      ...value,
      subjectId: id,
      subjectName: found?.subject_name || "",
      isDemo: Boolean(found?.is_demo),
      chapterId: "",
      chapterTitle: "",
      topicId: "",
      topicTitle: "",
    });
  }
  function setChapter(chStr: string) {
    const id = chStr ? Number(chStr) : "";
    const found = chapters.find((c) => c.id === id);
    onChange({
      ...value,
      chapterId: id,
      chapterTitle: found?.chapter_title || "",
      topicId: "",
      topicTitle: "",
    });
  }
  function setTopic(tpStr: string) {
    const id = tpStr ? Number(tpStr) : "";
    const found = topics.find((t) => t.id === id);
    onChange({
      ...value,
      topicId: id,
      topicTitle: found?.topic_title || "",
    });
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="grid-4" style={{ gap: 10 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>1. Board / Council</label>
          <select value={value.boardCode} onChange={(e) => setBoard(e.target.value)}>
            <option value="">Select Board...</option>
            {boards.map((b) => (
              <option key={b.code} value={b.code}>{b.name}</option>
            ))}
          </select>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label>2. Academic Year</label>
          <select value={value.academicYear} onChange={(e) => setYear(e.target.value)} disabled={!value.boardCode}>
            <option value="">Select Year...</option>
            {years.map((y) => (
              <option key={y.code} value={y.code}>{y.label}{y.is_current ? " (Current)" : ""}</option>
            ))}
          </select>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label>3. Class</label>
          <select value={value.classLevel} onChange={(e) => setClass(e.target.value)} disabled={!value.boardCode || !value.academicYear}>
            <option value="">Select Class...</option>
            {allowedClasses.map((cl) => (
              <option key={cl} value={cl}>Class {cl}</option>
            ))}
          </select>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label>4. Stream / Group</label>
          <select value={value.streamName} onChange={(e) => setStream(e.target.value)} disabled={!value.classLevel || streams.length === 0}>
            <option value="">{streams.length ? "All / Select Stream..." : "Not applicable"}</option>
            {streams.map((st) => <option key={st} value={st}>{st}</option>)}
          </select>
        </div>
      </div>

      <div className={showChapterTopic ? "grid-3" : "grid-2"} style={{ gap: 10 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>5. Subject {loading ? "(loading…)" : ""}</label>
          <select value={value.subjectId} onChange={(e) => setSubject(e.target.value)} disabled={subjects.length === 0}>
            <option value="">{subjects.length ? "Select Subject..." : "No subjects loaded"}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.subject_name} ({s.subject_code})</option>
            ))}
          </select>
        </div>

        {showChapterTopic && (
          <>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>6. Chapter</label>
              <select value={value.chapterId} onChange={(e) => setChapter(e.target.value)} disabled={chapters.length === 0}>
                <option value="">{chapters.length ? "Select Chapter..." : "Select subject first"}</option>
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>Ch {ch.chapter_number}: {ch.chapter_title}</option>
                ))}
              </select>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label>7. Topic</label>
              <select value={value.topicId} onChange={(e) => setTopic(e.target.value)} disabled={topics.length === 0}>
                <option value="">{topics.length ? "Select Topic..." : "Select chapter first"}</option>
                {topics.map((tp) => (
                  <option key={tp.id} value={tp.id}>{tp.topic_number}. {tp.topic_title}</option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>

      {demoBanner && (
        <div className="alert" style={{ background: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e", display: "flex", gap: 8, alignItems: "center", padding: "10px 14px", borderRadius: 10, fontSize: 13 }}>
          <AlertTriangle size={16} />
          <strong>{demoBanner}</strong> — Sample development syllabus only. Import verified official syllabus data before production release.
        </div>
      )}

      {notice && (
        <div className="alert" style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", color: "#334155", display: "flex", gap: 8, alignItems: "center", padding: "10px 14px", borderRadius: 10, fontSize: 13 }}>
          <Info size={16} />
          <span>{notice}</span>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}
    </div>
  );
}
