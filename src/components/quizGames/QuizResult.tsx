import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { AdventureSubject, QuizAttemptResult } from '../../types/treasureHunt';
import { GEM_KEYS } from '../../data/treasureHuntThemes';
import { PASS_THRESHOLD } from '../../hooks/useTreasureHunt';
import { Badge, Button, Card } from '../ui/Primitives';
import { GemstoneKey } from './GemstoneKey';

interface QuizResultProps {
  subject: AdventureSubject;
  result: QuizAttemptResult;
  onRetry: () => void;
  onRevise: () => void;
  onBackToMap: () => void;
}

export const QuizResult: React.FC<QuizResultProps> = ({
  subject,
  result,
  onRetry,
  onRevise,
  onBackToMap,
}) => {
  const { passed, scorePct, correctCount, incorrectCount, totalQuestions, isFirstKey, unitNumber, unitTitle, gemId, questions, answers } = result;
  const gem = GEM_KEYS[gemId];

  return (
    <div className="space-y-5">
      {/* Separate Vibrant Result Hero */}
      <div
        className="rounded-2xl p-6 text-white shadow-lg relative overflow-hidden"
        style={{
          background: passed
            ? 'linear-gradient(135deg, #065f46 0%, #10B981 50%, #06B6D4 100%)'
            : 'linear-gradient(135deg, #7f1d1d 0%, #EF4444 48%, #F97316 100%)',
        }}
      >
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="h-18 w-18 rounded-2xl bg-white/20 backdrop-blur-sm border-2 border-white/40 flex items-center justify-center shrink-0">
              {passed ? (
                <GemstoneKey gemId={gemId} size={52} sparkle className={isFirstKey ? 'anim-key-pop' : ''} />
              ) : (
                <RotateCcw className="h-8 w-8 text-white" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 border border-white/30">
                  {passed ? 'Quiz Passed' : 'Quiz Failed — Retry'}
                </span>
                {passed && isFirstKey && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-400 text-amber-950">
                    <Sparkles className="h-3 w-3 inline mr-1" />{gem.name} Earned!
                  </span>
                )}
                {passed && !isFirstKey && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-950/40 border border-white/25">
                    Chapter Completed
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold">
                {passed
                  ? isFirstKey
                    ? `Amazing! You earned the ${gem.name}!`
                    : `Chapter Completed — Great Mastery!`
                  : `So close! Give Chapter ${unitNumber} another shot`}
              </h1>
              <p className="text-sm text-white/90 mt-1">
                {subject.name} · {unitTitle}
              </p>
            </div>
          </div>

          {/* Colorful Score Circle */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="h-22 w-22 rounded-full bg-white/20 backdrop-blur-sm border-4 border-amber-300 flex flex-col items-center justify-center shadow-lg">
              <span className="text-2xl font-extrabold tabular-nums leading-none">{scorePct}%</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-white/85 mt-0.5">Score</span>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 py-2.5 px-2">
            <p className="text-[10px] uppercase tracking-wider text-white/80">Correct</p>
            <p className="text-lg font-bold tabular-nums">{correctCount}/{totalQuestions}</p>
          </div>
          <div className="rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 py-2.5 px-2">
            <p className="text-[10px] uppercase tracking-wider text-white/80">Incorrect</p>
            <p className="text-lg font-bold tabular-nums">{incorrectCount}</p>
          </div>
          <div className="rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 py-2.5 px-2">
            <p className="text-[10px] uppercase tracking-wider text-white/80">Pass Gate</p>
            <p className="text-lg font-bold tabular-nums">&gt; {PASS_THRESHOLD}%</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="bg-white !text-slate-900 hover:bg-slate-100 border-white font-semibold shadow-sm"
            onClick={onBackToMap}
          >
            <ArrowLeft className="h-4 w-4" /> Continue Adventure
          </Button>
          <Button
            variant="outline"
            className="bg-white/15 text-white border-white/40 hover:bg-white/25"
            onClick={onRetry}
          >
            <RotateCcw className="h-4 w-4" /> Retry Quiz
          </Button>
          <Button
            variant="outline"
            className="bg-white/15 text-white border-white/40 hover:bg-white/25"
            onClick={onRevise}
          >
            <BookOpen className="h-4 w-4" /> Revise Chapter
          </Button>
        </div>
      </div>

      {/* Answer Review */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Answer Review</h2>
        {questions.map((q, idx) => {
          const picked = answers[q.id];
          const isRight = picked === q.correctIndex;
          return (
            <Card key={q.id} className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500">Q{idx + 1} · {q.topicTag}</p>
                <Badge tone={isRight ? 'green' : 'red'}>
                  {isRight ? <><CheckCircle2 className="h-3 w-3" /> Correct</> : <><XCircle className="h-3 w-3" /> Incorrect</>}
                </Badge>
              </div>
              <p className="text-sm font-medium text-slate-900">{q.question}</p>
              <div className="grid sm:grid-cols-2 gap-2 text-xs">
                <div className={`p-2.5 rounded-lg border ${isRight ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                  <strong>Your answer:</strong> {picked !== undefined ? q.options[picked] : 'Not answered'}
                </div>
                {!isRight && (
                  <div className="p-2.5 rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-900">
                    <strong>Correct:</strong> {q.options[q.correctIndex]}
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-600">{q.explanation}</p>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
