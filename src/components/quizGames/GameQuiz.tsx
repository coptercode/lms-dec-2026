import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Flag,
  Send,
} from 'lucide-react';
import {
  AdventureClass,
  AdventureSubject,
  AdventureUnit,
  BoardKey,
  UnitProgress,
} from '../../types/treasureHunt';
import { BOARD_OPTIONS, GEM_KEYS } from '../../data/treasureHuntThemes';
import { PASS_THRESHOLD } from '../../hooks/useTreasureHunt';
import { Button, Card, ConfirmDialog } from '../ui/Primitives';
import { QuizQuestion } from './QuizQuestion';
import { GemstoneKey } from './GemstoneKey';

interface GameQuizProps {
  subject: AdventureSubject;
  board: BoardKey;
  classLevel: AdventureClass;
  unit: AdventureUnit;
  chapterTitle: string;
  initialProgress: UnitProgress;
  onSaveProgress: (answers: Record<string, number>, marked: string[], index: number) => void;
  onSubmit: (answers: Record<string, number>) => void;
  onExit: () => void;
}

export const GameQuiz: React.FC<GameQuizProps> = ({
  subject,
  board,
  classLevel,
  unit,
  chapterTitle,
  initialProgress,
  onSaveProgress,
  onSubmit,
  onExit,
}) => {
  const [currentIdx, setCurrentIdx] = useState(
    Math.min(initialProgress.inProgressIndex || 0, Math.max(0, unit.questions.length - 1))
  );
  const [answers, setAnswers] = useState<Record<string, number>>(
    initialProgress.inProgressAnswers || {}
  );
  const [marked, setMarked] = useState<string[]>(initialProgress.inProgressMarked || []);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const questions = unit.questions;
  const activeQ = questions[currentIdx];
  const answeredCount = Object.keys(answers).length;
  const progressPct = Math.round(((currentIdx + 1) / questions.length) * 100);
  const isMarked = marked.includes(activeQ.id);
  const gem = GEM_KEYS[unit.gemId];
  const boardShort = BOARD_OPTIONS.find((b) => b.id === board)?.shortLabel ?? board;

  const handleSelect = (optIdx: number) => {
    const nextAnswers = { ...answers, [activeQ.id]: optIdx };
    setAnswers(nextAnswers);
    onSaveProgress(nextAnswers, marked, currentIdx);
  };

  const toggleMark = () => {
    const nextMarked = isMarked
      ? marked.filter((id) => id !== activeQ.id)
      : [...marked, activeQ.id];
    setMarked(nextMarked);
    onSaveProgress(answers, nextMarked, currentIdx);
  };

  const goTo = (idx: number) => {
    setCurrentIdx(idx);
    onSaveProgress(answers, marked, idx);
  };

  return (
    <div className="space-y-4">
      {/* Colorful Scoped Banner Header */}
      <div
        className="rounded-2xl p-4 sm:p-5 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{ background: subject.bannerGradient }}
      >
        <div>
          <button
            onClick={onExit}
            className="inline-flex items-center gap-1 text-xs font-medium text-white/85 hover:text-white mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to {subject.name} Map
          </button>
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
            {boardShort} · Class {classLevel} · {subject.name}
          </p>
          <h1 className="text-lg sm:text-xl font-bold">
            {unit.chapterCode}: {chapterTitle}
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0 bg-slate-950/35 border border-white/25 rounded-xl px-3 py-2">
          <GemstoneKey gemId={unit.gemId} size={34} sparkle />
          <div className="text-left leading-tight">
            <p className="text-[10px] uppercase tracking-wider text-white/75">Reward Key</p>
            <p className="text-xs font-bold text-amber-300">{gem.name}</p>
            <p className="text-[10px] text-white/80">Pass &gt; {PASS_THRESHOLD}%</p>
          </div>
        </div>
      </div>

      {/* Colorful Progress Bar */}
      <Card className="p-3.5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="font-semibold text-slate-700">
            Question {currentIdx + 1} of {questions.length} · {answeredCount} answered
          </span>
          <span className="font-bold tabular-nums text-slate-900">{progressPct}%</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${progressPct}%`,
              background: `linear-gradient(90deg, ${subject.primaryHex}, ${subject.secondaryHex}, #FBBF24)`,
            }}
          />
        </div>
      </Card>

      <div className="grid lg:grid-cols-4 gap-4">
        <Card className="lg:col-span-3 p-5 sm:p-6 flex flex-col justify-between gap-6 border-purple-200/70">
          <QuizQuestion
            question={activeQ}
            questionNumber={currentIdx + 1}
            totalQuestions={questions.length}
            selectedOption={answers[activeQ.id]}
            accentHex={subject.primaryHex}
            onSelect={handleSelect}
          />

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={currentIdx === 0} onClick={() => goTo(currentIdx - 1)}>
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <Button variant={isMarked ? 'secondary' : 'outline'} size="sm" onClick={toggleMark}>
                <Flag className="h-3.5 w-3.5" /> {isMarked ? 'Marked' : 'Mark for Review'}
              </Button>
            </div>

            {currentIdx < questions.length - 1 ? (
              <Button
                size="sm"
                className="text-white border-0"
                style={{ background: `linear-gradient(90deg, ${subject.primaryHex}, ${subject.secondaryHex})` }}
                onClick={() => goTo(currentIdx + 1)}
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white"
                onClick={() => setConfirmOpen(true)}
              >
                <Send className="h-3.5 w-3.5" /> Submit Quiz
              </Button>
            )}
          </div>
        </Card>

        <Card className="p-4 h-fit space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Questions
          </h3>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const isAns = answers[q.id] !== undefined;
              const isRev = marked.includes(q.id);
              const isCur = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => goTo(idx)}
                  className={`h-9 rounded-lg text-xs font-bold border tabular-nums transition-colors ${
                    isCur
                      ? 'text-white border-transparent shadow-sm'
                      : isRev
                      ? 'bg-amber-100 text-amber-900 border-amber-400'
                      : isAns
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                  style={isCur ? { backgroundColor: subject.primaryHex } : undefined}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <Button size="sm" variant="outline" className="w-full" onClick={() => setConfirmOpen(true)}>
            <Send className="h-3.5 w-3.5" /> Submit Quiz
          </Button>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => onSubmit(answers)}
        title="Submit Quiz?"
        description={`Answered ${answeredCount} of ${questions.length} questions. Score strictly above ${PASS_THRESHOLD}% to collect the ${gem.name}.`}
        confirmLabel="Submit Quiz"
        variant="primary"
      />
    </div>
  );
};
