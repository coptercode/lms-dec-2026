import React, { useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  FileCheck2,
  HelpCircle,
  History,
  Lock,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { ChapterItem } from '../../types/lms';
import { t } from '../../data/i18n';
import { BOARDS } from '../../data/boards';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  InlineAlert,
  Modal,
  ProgressBar,
  SectionHeader,
} from '../ui/Primitives';

export const SubjectsChapters: React.FC = () => {
  const {
    user,
    subjects,
    routeParams,
    navigate,
    language,
    toggleBookmark,
    toggleRevision,
    submitOverrideRequest,
  } = useLMS();

  const [selectedSubjectId, setSelectedSubjectId] = useState(
    routeParams.subjectId || subjects[0]?.id || 'sub-phy-12'
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'in_progress' | 'unlocked' | 'locked'>('all');

  // Modals for Progression rules
  const [whyLockedChapter, setWhyLockedChapter] = useState<ChapterItem | null>(null);
  const [historyChapter, setHistoryChapter] = useState<ChapterItem | null>(null);
  const [reviewModalChapter, setReviewModalChapter] = useState<ChapterItem | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [reviewEvidence, setReviewEvidence] = useState('');

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId) || subjects[0];

  const filteredChapters = activeSubject.chapters.filter((ch) => {
    const matchesStatus = statusFilter === 'all' || ch.status === statusFilter;
    const q = search.toLowerCase();
    const matchesQuery =
      !q ||
      ch.title.toLowerCase().includes(q) ||
      ch.topics.some((tp) => tp.title.toLowerCase().includes(q));
    return matchesStatus && matchesQuery;
  });

  const handleRequestReview = () => {
    if (!reviewModalChapter) return;
    const prevIdx = activeSubject.chapters.findIndex((c) => c.id === reviewModalChapter.id);
    const sourceCh =
      reviewModalChapter.status === 'locked' && prevIdx > 0
        ? activeSubject.chapters[prevIdx - 1]
        : reviewModalChapter;
    const targetCh =
      reviewModalChapter.status === 'locked'
        ? reviewModalChapter
        : activeSubject.chapters[prevIdx + 1] || reviewModalChapter;

    submitOverrideRequest({
      studentId: user.id,
      studentName: user.name,
      studentClass: `Class ${user.classLevel} · Section A`,
      board: user.board,
      subjectId: activeSubject.id,
      subjectName: activeSubject.name,
      chapterId: sourceCh.id,
      chapterTitle: `Chapter ${sourceCh.number}: ${sourceCh.title}`,
      targetChapterId: targetCh.id,
      targetChapterTitle: `Chapter ${targetCh.number}: ${targetCh.title}`,
      originalScore: sourceCh.assessmentScore ?? 70,
      requiredThreshold: 70,
      previousAttempts: sourceCh.attempts.map((a) => ({ date: a.date, score: a.score })),
      topicMasteryPct: sourceCh.masteryPct,
      assignmentScorePct: 88,
      attendancePct: 96,
      overallPerformancePct: 80,
      requestedBy: user.name,
      requestedRole: 'student',
      reason: reviewReason || 'Completed remedial practice and ready for teacher review of conceptual mastery.',
      supportingEvidence: reviewEvidence || 'Mistake Notebook resolved + Practice worksheet uploaded.',
    });
    setReviewModalChapter(null);
    setReviewReason('');
    setReviewEvidence('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('subjects', language)}
        subtitle={`${BOARDS[user.board].name} · Class ${user.classLevel} · Separate curriculum structure`}
      />

      <InlineAlert tone="info" title={t('progressionRule', language)}>
        A finalized chapter gate score <strong>strictly above 70%</strong> unlocks the next chapter automatically. Scoring <strong>exactly 70% or below</strong> keeps the next chapter locked. An approved faculty override unlocks access <strong>without modifying the original assessment score</strong>.
      </InlineAlert>

      {/* Subject Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {subjects.map((sub) => {
          const isSelected = sub.id === activeSubject.id;
          return (
            <Card
              key={sub.id}
              onClick={() => setSelectedSubjectId(sub.id)}
              className={`p-4 transition-all ${
                isSelected ? 'border-blue-700 ring-1 ring-blue-700 bg-blue-50/30' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">{sub.code}</p>
                  <h2 className="text-sm font-semibold text-slate-900">
                    {language === 'ta' ? sub.nameTa : sub.name}
                  </h2>
                </div>
                <Badge tone={isSelected ? 'blue' : 'slate'}>{sub.chapters.length} ch</Badge>
              </div>
              <p className="text-xs text-slate-500 mt-1 truncate">{sub.teacher}</p>
              <div className="mt-3 space-y-2">
                <ProgressBar value={sub.syllabusCoveragePct} color="blue" label="Syllabus Coverage" />
                <ProgressBar value={sub.masteryPct} color={sub.masteryPct > 70 ? 'green' : 'amber'} label="Academic Mastery" />
              </div>
              <p className="text-[11px] text-slate-500 mt-2">Next class: {sub.nextClass}</p>
            </Card>
          );
        })}
      </div>

      {/* Filters */}
      <Card className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter chapters or topics..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'completed', 'in_progress', 'unlocked', 'locked'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border capitalize ${
                statusFilter === st
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </Card>

      {/* Chapter Tree */}
      {filteredChapters.length === 0 ? (
        <EmptyState
          title="No chapters match your filters"
          description="Try clearing the search query or switching the chapter status filter."
          action={<Button variant="outline" onClick={() => { setSearch(''); setStatusFilter('all'); }}>Reset Filters</Button>}
        />
      ) : (
        <div className="space-y-4">
          {filteredChapters.map((ch, idx) => {
            const statusTone =
              ch.status === 'completed'
                ? 'green'
                : ch.status === 'in_progress'
                ? 'blue'
                : ch.status === 'unlocked'
                ? 'slate'
                : 'red';

            const nextChapter = activeSubject.chapters[activeSubject.chapters.findIndex((c) => c.id === ch.id) + 1];
            const isBoundaryLocked = ch.assessmentScore !== null && ch.assessmentScore <= ch.threshold && !ch.unlockedViaOverride;

            return (
              <Card key={ch.id} className={`overflow-hidden ${ch.status === 'locked' ? 'border-slate-300 bg-slate-50/60' : ''}`}>
                <div className="p-4 sm:p-5 border-b border-slate-100">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-500 uppercase">Chapter {ch.number}</span>
                        <Badge tone={statusTone}>
                          {ch.status === 'locked' && <Lock className="h-3 w-3" />}
                          {ch.status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                          {ch.status === 'unlocked' && <Unlock className="h-3 w-3" />}
                          {ch.status === 'in_progress' && <Clock className="h-3 w-3" />}
                          {ch.status.replace('_', ' ')}
                        </Badge>
                        {ch.unlockedViaOverride && (
                          <Badge tone="violet">
                            <ShieldCheck className="h-3 w-3" /> Unlocked via Override
                          </Badge>
                        )}
                        {ch.overrideStatus === 'pending' && (
                          <Badge tone="amber">Faculty Override Pending</Badge>
                        )}
                        {ch.overrideStatus === 'rejected' && (
                          <Badge tone="red">Override Rejected</Badge>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {language === 'ta' ? ch.titleTa : ch.title}
                      </h3>
                      {ch.lockReason && (
                        <p className="text-xs text-rose-700 font-medium">{ch.lockReason}</p>
                      )}
                      {ch.overrideExplanation && ch.overrideStatus === 'rejected' && (
                        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg">
                          <strong>Permitted Explanation:</strong> {ch.overrideExplanation}
                        </p>
                      )}
                      {ch.overrideExplanation && ch.overrideStatus === 'approved' && (
                        <p className="text-xs text-violet-800 bg-violet-50 border border-violet-200 px-2.5 py-1.5 rounded-lg">
                          <strong>Override Note:</strong> {ch.overrideExplanation}
                        </p>
                      )}
                    </div>

                    {/* Score & Metric Separation Box */}
                    <div className="flex flex-wrap sm:flex-nowrap gap-3 shrink-0">
                      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 min-w-[130px]">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Original Score</p>
                        <p className="text-base font-semibold tabular-nums text-slate-900">
                          {ch.assessmentScore !== null ? `${ch.assessmentScore}%` : '—'}
                        </p>
                        <p className="text-[10px] text-slate-500">Required: &gt; {ch.threshold}%</p>
                      </div>
                      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 min-w-[130px]">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Video vs Mastery</p>
                        <p className="text-xs font-medium text-slate-700 tabular-nums mt-0.5">
                          Video: <strong>{ch.videoCompletionPct}%</strong>
                        </p>
                        <p className="text-xs font-medium text-slate-700 tabular-nums">
                          Mastery: <strong>{ch.masteryPct}%</strong>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* All 8 Required Progression Action Buttons */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {ch.status === 'locked' && (
                      <Button size="sm" variant="outline" onClick={() => setWhyLockedChapter(ch)}>
                        <HelpCircle className="h-3.5 w-3.5" /> Why Locked
                      </Button>
                    )}
                    {ch.assessmentScore !== null && (
                      <Button size="sm" variant="outline" onClick={() => navigate('assessments', { assessmentId: 'asm-phy-ch2' })}>
                        <Eye className="h-3.5 w-3.5" /> Review Answers
                      </Button>
                    )}
                    {ch.status !== 'locked' && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => navigate('topic_learn', { subjectId: activeSubject.id, chapterId: ch.id, topicId: ch.topics[0]?.id })}>
                          <BookOpen className="h-3.5 w-3.5" /> Revise Topic
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => navigate('topic_learn', { subjectId: activeSubject.id, chapterId: ch.id, topicId: ch.topics[0]?.id })}>
                          <RotateCcw className="h-3.5 w-3.5" /> Practice
                        </Button>
                      </>
                    )}
                    {(isBoundaryLocked || ch.status === 'in_progress') && (
                      <Button size="sm" variant="primary" onClick={() => navigate('assessments', { assessmentId: 'asm-phy-ch2' })}>
                        <FileCheck2 className="h-3.5 w-3.5" /> Retry Assessment
                      </Button>
                    )}
                    {(isBoundaryLocked || ch.status === 'locked') && ch.overrideStatus !== 'pending' && (
                      <Button size="sm" variant="outline" onClick={() => setReviewModalChapter(ch)}>
                        <ShieldCheck className="h-3.5 w-3.5" /> Request Teacher Review
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setHistoryChapter(ch)}>
                      <History className="h-3.5 w-3.5" /> View Override Status
                    </Button>
                    {nextChapter && nextChapter.status !== 'locked' && (
                      <Button size="sm" variant="success" onClick={() => navigate('topic_learn', { subjectId: activeSubject.id, chapterId: nextChapter.id, topicId: nextChapter.topics[0]?.id })}>
                        Continue to Next Chapter <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Topics inside Chapter */}
                <div className="divide-y divide-slate-100">
                  {ch.topics.map((tp) => (
                    <div key={tp.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${
                          ch.status === 'locked' ? 'bg-slate-100 text-slate-400' : tp.completed ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'
                        }`}>
                          {ch.status === 'locked' ? <Lock className="h-3.5 w-3.5" /> : tp.completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">
                            {language === 'ta' ? tp.titleTa : tp.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {tp.durationMin} min · Video {tp.videoProgressPct}% · Mastery {tp.masteryPct}%
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant={tp.bookmarked ? 'secondary' : 'ghost'}
                          onClick={() => toggleBookmark(activeSubject.id, ch.id, tp.id)}
                          aria-label={t('bookmark', language)}
                        >
                          <Bookmark className="h-3.5 w-3.5" /> {tp.bookmarked ? 'Bookmarked' : 'Bookmark'}
                        </Button>
                        <Button
                          size="sm"
                          variant={tp.inRevision ? 'secondary' : 'ghost'}
                          onClick={() => toggleRevision(activeSubject.id, ch.id, tp.id)}
                        >
                          {tp.inRevision ? 'In Revision' : 'Add to Revision'}
                        </Button>
                        <Button
                          size="sm"
                          disabled={ch.status === 'locked'}
                          onClick={() => navigate('topic_learn', { subjectId: activeSubject.id, chapterId: ch.id, topicId: tp.id })}
                        >
                          {tp.videoProgressPct > 0 && !tp.completed ? t('resume', language) : t('startTopic', language)}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Why Locked Dialog */}
      <Modal
        open={!!whyLockedChapter}
        onClose={() => setWhyLockedChapter(null)}
        title="Why Is This Chapter Locked?"
        subtitle={whyLockedChapter?.title}
        footer={
          <>
            <Button variant="outline" onClick={() => setWhyLockedChapter(null)}>Close</Button>
            {whyLockedChapter && (
              <Button onClick={() => { setReviewModalChapter(whyLockedChapter); setWhyLockedChapter(null); }}>
                Request Teacher Review
              </Button>
            )}
          </>
        }
      >
        {whyLockedChapter && (
          <div className="space-y-3 text-sm text-slate-700">
            <InlineAlert tone="warning" title="Strict Progression Threshold: > 70%">
              {whyLockedChapter.lockReason || 'Prerequisite chapter score must strictly exceed 70%.'}
            </InlineAlert>
            <p className="text-xs leading-relaxed">
              Under institutional policy, a score of <strong>exactly 70%</strong> keeps the subsequent chapter locked so students reinforce core derivations before advancing. You may retry the prerequisite assessment or submit a teacher review request with supporting work.
            </p>
            {whyLockedChapter.overrideExplanation && (
              <InlineAlert tone="error" title="Coordinator Explanation">
                {whyLockedChapter.overrideExplanation}
              </InlineAlert>
            )}
          </div>
        )}
      </Modal>

      {/* Override Status & Progression History Modal */}
      <Modal
        open={!!historyChapter}
        onClose={() => setHistoryChapter(null)}
        title="Progression & Override History"
        subtitle={historyChapter ? `Chapter ${historyChapter.number}: ${historyChapter.title}` : ''}
        size="lg"
        footer={<Button variant="outline" onClick={() => setHistoryChapter(null)}>Close</Button>}
      >
        {historyChapter && (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Original Score (Immutable)</p>
                <p className="text-lg font-semibold tabular-nums">{historyChapter.assessmentScore ?? '—'}{historyChapter.assessmentScore !== null ? '%' : ''}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Required Threshold</p>
                <p className="text-lg font-semibold tabular-nums">&gt; {historyChapter.threshold}%</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Override Status</p>
                <p className="text-sm font-semibold capitalize mt-1">{historyChapter.overrideStatus.replace('_', ' ')}</p>
              </div>
            </div>
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase text-slate-500">Audit Timeline</h4>
              {historyChapter.progressionHistory.length === 0 ? (
                <p className="text-xs text-slate-500 italic">No progression events recorded yet.</p>
              ) : (
                historyChapter.progressionHistory.map((ev) => (
                  <div key={ev.id} className="p-3 rounded-lg border border-slate-200 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{ev.event}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{ev.note}</p>
                      <p className="text-[11px] text-slate-400 mt-1">{ev.actor} · {ev.timestamp}</p>
                    </div>
                    <Badge tone={ev.status === 'approved' || ev.status === 'unlocked' ? 'green' : ev.status === 'pending' ? 'amber' : 'red'}>
                      {ev.status}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Request Teacher Review Modal */}
      <Modal
        open={!!reviewModalChapter}
        onClose={() => setReviewModalChapter(null)}
        title="Request Teacher Progression Review"
        subtitle="Original assessment marks will NOT be altered by an override."
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewModalChapter(null)}>Cancel</Button>
            <Button onClick={handleRequestReview}>Submit Review Request</Button>
          </>
        }
      >
        <div className="space-y-3">
          <InlineAlert tone="info">
            Submitting this request notifies your subject teacher and Academic Coordinator. You can track approval status in real time.
          </InlineAlert>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason for Review Request</label>
            <textarea
              rows={3}
              value={reviewReason}
              onChange={(e) => setReviewReason(e.target.value)}
              placeholder="Explain remedial work completed or concepts mastered since the assessment..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Supporting Evidence</label>
            <input
              value={reviewEvidence}
              onChange={(e) => setReviewEvidence(e.target.value)}
              placeholder="e.g., Lab Practical Record #4, Revised Worksheet"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
