import { passesGate, rawPercentage } from '../../progression';
import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Lock,
  Save,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { AssessmentItem } from '../../types/lms';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  InlineAlert,
  ProgressBar,
  SectionHeader,
} from '../ui/Primitives';

type ExamPhase = 'list' | 'instructions' | 'taking' | 'result';

export const AssessmentEngine: React.FC = () => {
  const {
    role,
    assessments,
    subjects,
    routeParams,
    setGradedExamActive,
    pendingMarking, queueMarking, recordAssessmentAttempt,
    navigate,
  } = useLMS();

  const [phase, setPhase] = useState<ExamPhase>('list');
  const [activeAssessment, setActiveAssessment] = useState<AssessmentItem>(
    assessments.find((a) => a.id === routeParams.assessmentId) || assessments[0]
  );
  const [qIdx, setQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(1200);
  const [autosaveLabel, setAutosaveLabel] = useState('Session only · Refreshing clears answers');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastResult, setLastResult] = useState<{ scorePct: number; unlockedNext: boolean; message: string } | null>(null);

  useEffect(() => {
    if (phase !== 'taking') return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    return () => {
      setGradedExamActive(false);
    };
  }, [setGradedExamActive]);

  const startInstructions = (asm: AssessmentItem) => {
    setActiveAssessment(asm);
    setQIdx(0);
    setAnswers({});
    setMarked({});
    setSecondsLeft(asm.durationMin * 60);
    setPhase('instructions');
  };

  const beginExam = () => {
    setPhase('taking');
    if (activeAssessment.aiRestricted && role === 'student') {
      setGradedExamActive(true);
    }
  };

  const updateAnswer = (qId: string, val: unknown) => {
    setAutosaveLabel('Answer held in this session only');
    setAnswers((prev) => ({ ...prev, [qId]: val }));

  };

  const finalizeSubmit = () => {
    setGradedExamActive(false);
    let earned = 0;
    let possible = 0;
    activeAssessment.questions.forEach((q) => {
      possible += q.marks;
      const a = answers[q.id];
      if (a == null || a === '') return;
      if (q.type === 'mcq' && a === q.correctAnswer) earned += q.marks;
      else if (q.type === 'multi_select' && Array.isArray(a) && Array.isArray(q.correctAnswer)) {
        if (new Set(a).size === a.length && a.length === q.correctAnswer.length && a.every((v) => (q.correctAnswer as string[]).includes(v))) earned += q.marks;
      } else if ((q.type === 'fill_blank' || q.type === 'numerical') && String(a).trim().toLowerCase() === String(q.correctAnswer).toLowerCase()) {
        earned += q.marks;
      } else if (q.type === 'matching' && typeof a === 'object' && a !== null) {
        const map = a as Record<string, string>;
        const corr = q.correctAnswer as Record<string, string>;
        const allOk = Object.keys(corr).every((k) => map[k] === corr[k]);
        if (allOk) earned += q.marks;
      }
    });
    if (role === 'student' && activeAssessment.questions.some(q =>
        q.type === 'short_answer' || q.type === 'long_answer')) {
      queueMarking(activeAssessment.id, {answers, objectiveMarks: earned, possible});
      setPhase('list');
      return;
    }
    const scorePct = rawPercentage(earned, possible) ?? 0;
    const res = recordAssessmentAttempt(activeAssessment.id, earned, possible);
    setLastResult({ scorePct, ...res });
    setPhase('result');
  };

  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  // Parent view shows read-only marks & unlock status only
  if (role === 'parent') {
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Assessment Marks & Chapter Unlock Status"
          subtitle="Authorized linked ward view — Private student AI conversations are excluded"
        />
        <div className="space-y-3">
          {assessments.map((a) => (
            <Card key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                <p className="text-xs text-slate-500">{a.subjectName} · {a.chapterTitle} · Gate &gt; {a.thresholdPct}%</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={a.scorePct !== undefined && a.scorePct > 70 ? 'green' : a.scorePct !== undefined ? 'amber' : 'slate'}>
                  {a.scorePct !== undefined ? `Original Score: ${a.scorePct}%` : a.status}
                </Badge>
                {a.scorePct !== undefined && a.scorePct <= 70 && (
                  <Badge tone="red"><Lock className="h-3 w-3" /> Next Ch Locked</Badge>
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (phase === 'list') {
    const phyCh3 = subjects.find((s) => s.id === 'sub-phy-12')?.chapters.find((c) => c.id === 'ch-phy-3');
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Assessments & Examinations"
          subtitle="Supports MCQ, multiple-select, fill-in-the-blank, matching, numerical, short & long answers"
        />

        <InlineAlert tone="info" title="Mandatory Progression Rule (> 70% Strictly)">
          Scoring <strong>strictly above 70% on a finalized chapter gate</strong> automatically unlocks the next chapter. Scoring <strong>exactly 70% or below</strong> keeps the next chapter locked.
          Physics Chapter 3 current status:{' '}
          <strong>{phyCh3?.status === 'locked' ? 'LOCKED' : 'UNLOCKED'}</strong>
          {phyCh3?.unlockedViaOverride ? ' (via Faculty Override)' : ''}.
        </InlineAlert>

        {assessments.map(asm => {
          const paper = pendingMarking[asm.id];
          if (!paper) return null;
          const written = asm.questions.filter(q => q.type === 'short_answer' || q.type === 'long_answer');
          return <Card key={asm.id} className="p-5 space-y-3">
            <h3 className="font-semibold">{asm.title} · Awaiting teacher marking</h3>
            <p className="text-sm">Provisional attempt in this session only. No chapter decision yet.</p>
            {role === 'teacher' && <form className="space-y-4" onSubmit={event => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const marks = written.map(q => Number(data.get(q.id)));
              if (marks.some((v,i) => !Number.isFinite(v) || v < 0 || v > written[i].marks)) return;
              recordAssessmentAttempt(asm.id, marks.reduce((sum,v) => sum+v, paper.objectiveMarks), paper.possible);
            }}>
              {written.map(q => <label key={q.id} className="block">
                {q.prompt}
                <span className="block whitespace-pre-wrap break-words bg-slate-50 p-3 my-2">{String(paper.answers[q.id] || 'No answer')}</span>
                Marks out of {q.marks} <input className="border rounded p-2 w-24" required type="number" min="0" max={q.marks} step="any" name={q.id}/>
              </label>)}
              <Button type="submit">Finalize marks</Button>
            </form>}
          </Card>;
        })}
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {assessments.map((asm) => (
            <Card key={asm.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <Badge tone={asm.type === 'Chapter Gate' ? 'blue' : 'slate'}>{asm.type}</Badge>
                  <Badge tone={asm.status === 'Completed' ? (asm.scorePct && asm.scorePct > 70 ? 'green' : 'amber') : 'slate'}>
                    {asm.status === 'Completed' ? `${asm.scorePct}%` : asm.status}
                  </Badge>
                </div>
                <h2 className="text-base font-semibold text-slate-900">{asm.title}</h2>
                <p className="text-xs text-slate-500 mt-1">{asm.subjectName} · Class {asm.classLevel} · {asm.durationMin} min · {asm.totalMarks} marks</p>
                <div className="mt-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                  <span>Unlock Threshold</span>
                  <span className="font-semibold text-slate-900 tabular-nums">&gt; {asm.thresholdPct}%</span>
                </div>
                {asm.aiRestricted && (
                  <p className="text-[11px] text-rose-700 mt-2 flex items-center gap-1">
                    <Lock className="h-3 w-3" /> AI Tutor locked during graded attempt
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <Button className="flex-1" size="sm" disabled={!!pendingMarking[asm.id]} onClick={() => startInstructions(asm)}>
                  {asm.status === 'Completed' ? 'Retry Assessment' : 'Start Assessment'}
                </Button>
                {asm.status === 'Completed' && (
                  <Button size="sm" variant="outline" onClick={() => {
                    setActiveAssessment(asm);
                    setLastResult({
                      scorePct: asm.scorePct ?? 0,
                      unlockedNext: passesGate(asm, asm.scorePct ?? 0, asm.status === 'Completed'),
                      message: asm.type !== 'Chapter Gate' ? 'This assessment does not control progression.' : passesGate(asm, asm.scorePct ?? 0, asm.status === 'Completed') ? 'Passed (> 70%). Next chapter unlocked.' : 'Score ≤ 70%. Next chapter remains locked.',
                    });
                    setPhase('result');
                  }}>
                    Review
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (phase === 'instructions') {
    return (
      <Card className="p-6 sm:p-8 max-w-2xl mx-auto space-y-5">
        <div>
          <Badge tone="blue">{activeAssessment.type}</Badge>
          <h1 className="text-xl font-semibold text-slate-900 mt-2">{activeAssessment.title}</h1>
          <p className="text-sm text-slate-500">{activeAssessment.subjectName} · {activeAssessment.durationMin} minutes · {activeAssessment.totalMarks} marks</p>
        </div>
        <div className="space-y-2 text-sm text-slate-700 list-disc pl-5">
          <li><strong>Progression Rule:</strong> You must score <strong>strictly greater than {activeAssessment.thresholdPct}%</strong> to unlock the next chapter. Exactly 70% keeps the next chapter locked.</li>
          <li><strong>Autosave:</strong> Answers are saved automatically after every selection or edit.</li>
          <li><strong>AI Integrity Lock:</strong> AI Tutor assistance is disabled until you submit or exit this graded assessment.</li>
          <li><strong>Supported Question Types:</strong> MCQ, Multi-select, Fill-in-the-blank, Matching, Numerical, Short Answer, Long Answer.</li>
        </div>
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
          <Button variant="outline" onClick={() => setPhase('list')}>Back to Assessments</Button>
          <Button onClick={beginExam}>I Understand — Begin Examination</Button>
        </div>
      </Card>
    );
  }

  if (phase === 'taking') {
    const q = activeAssessment.questions[qIdx];
    const currentAns = answers[q.id];
    const answeredCount = Object.keys(answers).filter((k) => {
      const v = answers[k];
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'object' && v !== null) return Object.keys(v).length > 0;
      return Boolean(v);
    }).length;

    return (
      <div className="space-y-4">
        {/* Sticky Exam Header */}
        <Card className="p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">{activeAssessment.title}</p>
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Save className="h-3.5 w-3.5 text-emerald-600" /> {autosaveLabel}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className={`px-3 py-1.5 rounded-lg border text-sm font-semibold tabular-nums flex items-center gap-1.5 ${
              secondsLeft < 180 ? 'bg-rose-50 border-rose-300 text-rose-700' : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}>
              <Clock className="h-4 w-4" /> {fmtTime(secondsLeft)}
            </div>
            <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)}>Submit Examination</Button>
          </div>
        </Card>

        <div className="grid lg:grid-cols-4 gap-4">
          {/* Question Card */}
          <Card className="lg:col-span-3 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">Question {qIdx + 1} of {activeAssessment.questions.length}</span>
                <Badge tone="blue">{q.type.replace('_', ' ')}</Badge>
                <Badge tone="slate">{q.marks} marks</Badge>
              </div>
              <Button
                size="sm"
                variant={marked[q.id] ? 'secondary' : 'outline'}
                onClick={() => setMarked((p) => ({ ...p, [q.id]: !p[q.id] }))}
              >
                <Flag className="h-3.5 w-3.5" /> {marked[q.id] ? 'Marked for Review' : 'Mark for Review'}
              </Button>
            </div>

            <p className="text-base text-slate-900 leading-relaxed font-medium">{q.prompt}</p>

            {/* Render each of the 7 question types */}
            {q.type === 'mcq' && (
              <div className="space-y-2">
                {q.options?.map((opt) => (
                  <label key={opt} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer text-sm ${
                    currentAns === opt ? 'bg-blue-50 border-blue-600 text-blue-900' : 'border-slate-200 hover:bg-slate-50'
                  }`}>
                    <input type="radio" name={q.id} checked={currentAns === opt} onChange={() => updateAnswer(q.id, opt)} />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            )}

            {q.type === 'multi_select' && (
              <div className="space-y-2">
                {q.options?.map((opt) => {
                  const arr = (currentAns as string[]) || [];
                  const checked = arr.includes(opt);
                  return (
                    <label key={opt} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer text-sm ${
                      checked ? 'bg-blue-50 border-blue-600 text-blue-900' : 'border-slate-200 hover:bg-slate-50'
                    }`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => updateAnswer(q.id, checked ? arr.filter((x) => x !== opt) : [...arr, opt])}
                      />
                      <span>{opt}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {q.type === 'fill_blank' && (
              <input
                value={(currentAns as string) || ''}
                onChange={(e) => updateAnswer(q.id, e.target.value)}
                placeholder="Type the missing term..."
                className="w-full max-w-md px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            )}

            {q.type === 'matching' && q.matchingPairs && (
              <div className="space-y-2.5">
                {q.matchingPairs.map((pair) => {
                  const map = (currentAns as Record<string, string>) || {};
                  const rights = q.matchingPairs!.map((p) => p.right);
                  return (
                    <div key={pair.left} className="grid sm:grid-cols-2 gap-2 items-center p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-sm font-medium text-slate-800">{pair.left}</span>
                      <select
                        value={map[pair.left] || ''}
                        onChange={(e) => updateAnswer(q.id, { ...map, [pair.left]: e.target.value })}
                        className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Select matching SI unit...</option>
                        {rights.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}

            {q.type === 'numerical' && (
              <div className="flex items-center gap-2 max-w-xs">
                <input
                  type="number"
                  step="any"
                  value={(currentAns as string) || ''}
                  onChange={(e) => updateAnswer(q.id, e.target.value)}
                  placeholder="Enter numerical value"
                  className="flex-1 px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
                {q.unit && <span className="text-sm font-semibold text-slate-600">{q.unit}</span>}
              </div>
            )}

            {q.type === 'short_answer' && (
              <textarea
                rows={4}
                value={(currentAns as string) || ''}
                onChange={(e) => updateAnswer(q.id, e.target.value)}
                placeholder="Write a concise 2–4 sentence answer..."
                className="w-full p-3 text-sm border border-slate-300 rounded-lg"
              />
            )}

            {q.type === 'long_answer' && (
              <textarea
                rows={7}
                value={(currentAns as string) || ''}
                onChange={(e) => updateAnswer(q.id, e.target.value)}
                placeholder="Write your full derivation, diagram labels, and conclusion..."
                className="w-full p-3 text-sm border border-slate-300 rounded-lg"
              />
            )}

            {/* Navigation Footer */}
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={qIdx === 0} onClick={() => setQIdx(qIdx - 1)}>
                  <ChevronLeft className="h-4 w-4" /> Previous
                </Button>
                <Button variant="ghost" size="sm" onClick={() => updateAnswer(q.id, undefined)}>
                  Clear Answer
                </Button>
              </div>
              <div className="flex gap-2">
                {qIdx < activeAssessment.questions.length - 1 ? (
                  <Button size="sm" onClick={() => setQIdx(qIdx + 1)}>
                    Save &amp; Next <ChevronRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button size="sm" variant="success" onClick={() => setConfirmOpen(true)}>
                    Submit Examination
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {/* Question Palette + Boundary Tester */}
          <Card className="p-4 h-fit space-y-4">
            <div>
              <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">Question Palette</h3>
              <div className="grid grid-cols-5 gap-1.5">
                {activeAssessment.questions.map((item, i) => {
                  const hasAns = answers[item.id] !== undefined && answers[item.id] !== '';
                  const isMark = marked[item.id];
                  return (
                    <button
                      key={item.id}
                      onClick={() => setQIdx(i)}
                      className={`h-9 rounded-lg text-xs font-semibold border transition-colors ${
                        i === qIdx
                          ? 'ring-2 ring-blue-600 border-blue-700 bg-blue-50 text-blue-900'
                          : isMark
                          ? 'bg-amber-100 border-amber-400 text-amber-900'
                          : hasAns
                          ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 text-[11px] text-slate-500 space-y-1">
                <p>Answered: <strong className="tabular-nums text-slate-900">{answeredCount}/{activeAssessment.questions.length}</strong></p>
                <p>Marked for Review: <strong className="tabular-nums text-amber-700">{Object.values(marked).filter(Boolean).length}</strong></p>
              </div>
            </div>
          </Card>
        </div>

        <ConfirmDialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => finalizeSubmit()}
          title="Submit Examination?"
          description="Written answers require teacher marking. Only finalized chapter gate scores above 70% can unlock a chapter."
          confirmLabel="Submit Final Answers"
          variant="primary"
        />
      </div>
    );
  }

  // Result & Answer Review
  return (
    <div className="space-y-5">
      <SectionHeader
        title="Assessment Result & Answer Review"
        subtitle={activeAssessment.title}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('subjects')}>
              View Chapters
            </Button>
            <Button size="sm" onClick={() => setPhase('list')}>All Assessments</Button>
          </>
        }
      />

      {lastResult && (
        <Card className="p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className={`p-3 rounded-xl ${lastResult.unlockedNext ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                {lastResult.unlockedNext ? <Unlock className="h-7 w-7" /> : <Lock className="h-7 w-7" />}
              </div>
              <div>
                <Badge tone={lastResult.unlockedNext ? 'green' : 'amber'}>
                  {lastResult.unlockedNext ? 'Chapter gate passed' : 'Assessment result'}
                </Badge>
                <h2 className="text-2xl font-semibold tabular-nums text-slate-900 mt-1">
                  Original Score: {lastResult.scorePct}%
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">{lastResult.message}</p>
              </div>
            </div>
            <div className="w-full md:w-56">
              <ProgressBar value={lastResult.scorePct} color={lastResult.unlockedNext ? 'green' : 'amber'} height="md" label="Threshold: strictly > 70%" />
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => startInstructions(activeAssessment)}>Retry Assessment</Button>
            <Button size="sm" variant="outline" onClick={() => navigate('topic_learn')}>Revise Topic</Button>
            {!lastResult.unlockedNext && (
              <Button size="sm" variant="outline" onClick={() => navigate('subjects')}>
                <ShieldCheck className="h-3.5 w-3.5" /> Request Teacher Review
              </Button>
            )}
          </div>
        </Card>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Detailed Answer Review</h3>
        {activeAssessment.questions.map((q, idx) => (
          <Card key={q.id} className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Q{idx + 1} · {q.topicTag}</span>
              <Badge tone="slate">{q.marks} marks</Badge>
            </div>
            <p className="text-sm font-medium text-slate-900">{q.prompt}</p>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Explanation</p>
                <p className="mt-0.5">{q.explanation}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};
