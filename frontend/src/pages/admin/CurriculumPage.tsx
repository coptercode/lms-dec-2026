import { useCallback, useEffect, useState } from 'react';
import { Archive, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import {
  adminService,
  type ChapterItem,
  type CurriculumVersionItem,
  type SubjectItem,
  type TopicItem,
} from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { BoardWithGrades } from '../../types/subjectCatalog';

export function CurriculumPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [boards, setBoards] = useState<BoardWithGrades[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [versions, setVersions] = useState<CurriculumVersionItem[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<SubjectItem | null>(null);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [selectedChapter, setSelectedChapter] = useState<ChapterItem | null>(null);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Forms
  const [subGradeId, setSubGradeId] = useState('');
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subVer, setSubVer] = useState('');

  const [chTitle, setChTitle] = useState('');
  const [chOrder, setChOrder] = useState(1);

  const [tpTitle, setTpTitle] = useState('');
  const [tpOrder, setTpOrder] = useState(1);
  const [tpObjectives, setTpObjectives] = useState('');

  const [verGradeId, setVerGradeId] = useState('');
  const [verLabel, setVerLabel] = useState('');

  useEffect(() => {
    void Promise.all([
      platformService.listSchools({ page: 1, limit: 100 }),
      platformService.listBoards(),
    ]).then(([s, b]) => {
      setSchools(s.items);
      setBoards(b);
      if (s.items.length > 0 && !schoolId) setSchoolId(s.items[0].id);
    });
  }, [schoolId]);

  const loadSubjectsAndVersions = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [subs, vers] = await Promise.all([
        adminService.listSubjects({ schoolId, includeArchived: true, includeInactive: true }),
        adminService.listCurriculumVersions(schoolId),
      ]);
      setSubjects(subs);
      setVersions(vers);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load curriculum.'));
    } finally {
      setLoading(false);
    }
  }, [schoolId, showToast]);

  useEffect(() => {
    setSelectedSubject(null);
    setSelectedChapter(null);
    setChapters([]);
    setTopics([]);
    void loadSubjectsAndVersions();
  }, [loadSubjectsAndVersions]);

  const loadChapters = async (sub: SubjectItem) => {
    setSelectedSubject(sub);
    setSelectedChapter(null);
    setTopics([]);
    try {
      const list = await adminService.listChapters(sub.id, schoolId, true);
      setChapters(list);
      setChOrder(list.length + 1);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load chapters.'));
    }
  };

  const loadTopics = async (ch: ChapterItem) => {
    setSelectedChapter(ch);
    try {
      const list = await adminService.listTopics(ch.id, schoolId, true);
      setTopics(list);
      setTpOrder(list.length + 1);
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to load topics.'));
    }
  };

  const selectedSchool = schools.find((s) => s.id === schoolId);
  const schoolGrades = boards.find((b) => b.id === selectedSchool?.boardId)?.grades || [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Chapters, Topics & Versions</h2>
          <p className="mt-1 text-sm text-slate-600">
            Organize board-aligned subjects, chapters, topics, learning objectives, and curriculum versions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Select school"
            value={schoolId}
            onChange={(e) => setSchoolId(e.target.value)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">Select school...</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadSubjectsAndVersions()}
            className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {!schoolId ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Select a school to manage its chapters, topics, and curriculum versions.
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Subjects column */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">1. Subjects</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await adminService.createSubject({
                      schoolId,
                      gradeLevelId: subGradeId,
                      name: subName.trim(),
                      code: subCode.trim(),
                      ...(subVer.trim() ? { curriculumVersion: subVer.trim() } : {}),
                    });
                    setSubName('');
                    setSubCode('');
                    showToast('success', 'Subject created.');
                    await loadSubjectsAndVersions();
                  } catch (err) {
                    showToast('error', extractApiError(err, 'Failed to create subject.'));
                  }
                }}
                className="space-y-2 rounded-lg bg-slate-50 p-3"
              >
                <select required value={subGradeId} onChange={(e) => setSubGradeId(e.target.value)} className="min-h-9 w-full rounded border border-slate-300 bg-white px-2 text-xs">
                  <option value="">Class / grade...</option>
                  {schoolGrades.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
                <input type="text" required placeholder="Subject name" value={subName} onChange={(e) => setSubName(e.target.value)} className="min-h-9 w-full rounded border border-slate-300 bg-white px-2 text-xs" />
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" required placeholder="Code (e.g. PHY-10)" value={subCode} onChange={(e) => setSubCode(e.target.value)} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs" />
                  <input type="text" placeholder="Version (opt)" value={subVer} onChange={(e) => setSubVer(e.target.value)} className="min-h-9 rounded border border-slate-300 bg-white px-2 text-xs" />
                </div>
                <button type="submit" className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded bg-blue-600 text-xs font-semibold text-white">
                  <Plus className="h-3.5 w-3.5" /> Add Subject
                </button>
              </form>

              <ul className="max-h-96 space-y-1.5 overflow-y-auto">
                {subjects.map((s) => (
                  <li
                    key={s.id}
                    className={`flex items-center justify-between rounded-lg border p-2.5 text-xs ${
                      selectedSubject?.id === s.id ? 'border-blue-400 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <button type="button" onClick={() => void loadChapters(s)} className="min-w-0 flex-1 text-left">
                      <p className="truncate font-semibold text-slate-900">{s.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {s.code} · {s.gradeLevel?.name} {s.isArchived ? '(Archived)' : ''}
                      </p>
                    </button>
                    {s.schoolId === schoolId && (
                      <button
                        type="button"
                        aria-label={s.isArchived ? 'Restore subject' : 'Archive subject'}
                        onClick={async () => {
                          if (s.isArchived) await adminService.restoreSubject(s.id, schoolId);
                          else await adminService.archiveSubject(s.id, schoolId);
                          await loadSubjectsAndVersions();
                        }}
                        className="ml-2 rounded p-1 text-slate-500 hover:bg-slate-200"
                      >
                        {s.isArchived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </li>
                ))}
                {subjects.length === 0 && <li className="py-6 text-center text-xs text-slate-500">No subjects yet.</li>}
              </ul>
            </div>

            {/* Chapters column */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                2. Chapters {selectedSubject ? `— ${selectedSubject.name}` : ''}
              </h3>
              {!selectedSubject ? (
                <p className="py-10 text-center text-xs text-slate-500">Select a subject to manage chapters.</p>
              ) : (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        await adminService.createChapter({
                          schoolId,
                          subjectId: selectedSubject.id,
                          title: chTitle.trim(),
                          orderIndex: chOrder,
                        });
                        setChTitle('');
                        showToast('success', 'Chapter created.');
                        await loadChapters(selectedSubject);
                      } catch (err) {
                        showToast('error', extractApiError(err, 'Failed to create chapter.'));
                      }
                    }}
                    className="space-y-2 rounded-lg bg-slate-50 p-3"
                  >
                    <input type="text" required placeholder="Chapter title" value={chTitle} onChange={(e) => setChTitle(e.target.value)} className="min-h-9 w-full rounded border border-slate-300 bg-white px-2 text-xs" />
                    <div className="flex gap-2">
                      <input type="number" min={1} value={chOrder} onChange={(e) => setChOrder(Number(e.target.value) || 1)} className="min-h-9 w-20 rounded border border-slate-300 bg-white px-2 text-xs" />
                      <button type="submit" className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded bg-blue-600 text-xs font-semibold text-white">
                        <Plus className="h-3.5 w-3.5" /> Add Chapter
                      </button>
                    </div>
                  </form>
                  <ul className="max-h-96 space-y-1.5 overflow-y-auto">
                    {chapters.map((ch) => (
                      <li
                        key={ch.id}
                        className={`flex items-center justify-between rounded-lg border p-2.5 text-xs ${
                          selectedChapter?.id === ch.id ? 'border-blue-400 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <button type="button" onClick={() => void loadTopics(ch)} className="min-w-0 flex-1 text-left">
                          <p className="truncate font-semibold text-slate-900">
                            {ch.orderIndex}. {ch.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {ch._count?.topics ?? 0} topic(s) {ch.isArchived ? '· Archived' : ''}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label={ch.isArchived ? 'Restore chapter' : 'Archive chapter'}
                          onClick={async () => {
                            if (ch.isArchived) await adminService.restoreChapter(ch.id, schoolId);
                            else await adminService.archiveChapter(ch.id, schoolId);
                            await loadChapters(selectedSubject);
                          }}
                          className="ml-2 rounded p-1 text-slate-500 hover:bg-slate-200"
                        >
                          {ch.isArchived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                        </button>
                      </li>
                    ))}
                    {chapters.length === 0 && <li className="py-6 text-center text-xs text-slate-500">No chapters yet.</li>}
                  </ul>
                </>
              )}
            </div>

            {/* Topics column */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                3. Topics {selectedChapter ? `— ${selectedChapter.title}` : ''}
              </h3>
              {!selectedChapter ? (
                <p className="py-10 text-center text-xs text-slate-500">Select a chapter to manage topics.</p>
              ) : (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const learningObjectives = tpObjectives
                          .split('\n')
                          .map((l) => l.trim())
                          .filter(Boolean);
                        await adminService.createTopic({
                          schoolId,
                          chapterId: selectedChapter.id,
                          title: tpTitle.trim(),
                          orderIndex: tpOrder,
                          learningObjectives,
                        });
                        setTpTitle('');
                        setTpObjectives('');
                        showToast('success', 'Topic created.');
                        await loadTopics(selectedChapter);
                      } catch (err) {
                        showToast('error', extractApiError(err, 'Failed to create topic.'));
                      }
                    }}
                    className="space-y-2 rounded-lg bg-slate-50 p-3"
                  >
                    <input type="text" required placeholder="Topic title" value={tpTitle} onChange={(e) => setTpTitle(e.target.value)} className="min-h-9 w-full rounded border border-slate-300 bg-white px-2 text-xs" />
                    <textarea rows={2} placeholder="Learning objectives (one per line)" value={tpObjectives} onChange={(e) => setTpObjectives(e.target.value)} className="w-full rounded border border-slate-300 bg-white p-2 text-xs" />
                    <div className="flex gap-2">
                      <input type="number" min={1} value={tpOrder} onChange={(e) => setTpOrder(Number(e.target.value) || 1)} className="min-h-9 w-20 rounded border border-slate-300 bg-white px-2 text-xs" />
                      <button type="submit" className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded bg-blue-600 text-xs font-semibold text-white">
                        <Plus className="h-3.5 w-3.5" /> Add Topic
                      </button>
                    </div>
                  </form>
                  <ul className="max-h-96 space-y-1.5 overflow-y-auto">
                    {topics.map((tp) => (
                      <li key={tp.id} className="flex items-start justify-between rounded-lg border border-slate-200 p-2.5 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">
                            {tp.orderIndex}. {tp.title}
                          </p>
                          {tp.learningObjectives && tp.learningObjectives.length > 0 && (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {tp.learningObjectives.length} objective(s)
                            </p>
                          )}
                          {tp.isArchived && <StatusBadge label="Archived" variant="warning" />}
                        </div>
                        <button
                          type="button"
                          aria-label={tp.isArchived ? 'Restore topic' : 'Archive topic'}
                          onClick={async () => {
                            if (tp.isArchived) await adminService.restoreTopic(tp.id, schoolId);
                            else await adminService.archiveTopic(tp.id, schoolId);
                            await loadTopics(selectedChapter);
                          }}
                          className="ml-2 rounded p-1 text-slate-500 hover:bg-slate-200"
                        >
                          {tp.isArchived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                        </button>
                      </li>
                    ))}
                    {topics.length === 0 && <li className="py-6 text-center text-xs text-slate-500">No topics yet.</li>}
                  </ul>
                </>
              )}
            </div>
          </div>

          {/* Curriculum Versions */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Curriculum Versions</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!selectedSchool) return;
                try {
                  await adminService.createCurriculumVersion({
                    schoolId,
                    boardId: selectedSchool.boardId,
                    gradeLevelId: verGradeId,
                    versionLabel: verLabel.trim(),
                    publish: true,
                  });
                  setVerLabel('');
                  showToast('success', 'Curriculum version created.');
                  await loadSubjectsAndVersions();
                } catch (err) {
                  showToast('error', extractApiError(err, 'Failed to create version.'));
                }
              }}
              className="flex flex-wrap gap-2"
            >
              <select required value={verGradeId} onChange={(e) => setVerGradeId(e.target.value)} className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs">
                <option value="">Grade level...</option>
                {schoolGrades.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <input type="text" required placeholder="e.g. 2026-Rev1" value={verLabel} onChange={(e) => setVerLabel(e.target.value)} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs" />
              <button type="submit" className="min-h-9 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white">Create Version</button>
            </form>
            <div className="flex flex-wrap gap-2">
              {versions.map((v) => (
                <span key={v.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs">
                  <strong>{v.versionLabel}</strong> · {v.gradeLevel?.name}
                </span>
              ))}
              {versions.length === 0 && <span className="text-xs text-slate-500">No curriculum versions yet.</span>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
