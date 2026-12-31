import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Lock,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  AdventureClass,
  AdventureSubject,
  AdventureSubjectId,
  AdventureUnit,
  AllTreasureProgress,
  BoardKey,
  KeyGemId,
  QuizAttemptResult,
} from '../../types/treasureHunt';
import { BOARD_OPTIONS, GEM_KEYS } from '../../data/treasureHuntThemes';
import { PASS_THRESHOLD, getSubjectStats } from '../../hooks/useTreasureHunt';
import { useLMS } from '../../context/LMSContext';
import { Button, Card, InlineAlert, Modal } from '../ui/Primitives';
import { SubjectIcon } from './SubjectAdventureCard';
import { AdventureProgress } from './AdventureProgress';
import { TreasureMap } from './TreasureMap';
import { KeyInventory } from './KeyInventory';
import { GameQuiz } from './GameQuiz';
import { QuizResult } from './QuizResult';
import { KeyRewardModal } from './KeyRewardModal';
import { TreasureRewardModal } from './TreasureRewardModal';
import { GemstoneKey } from './GemstoneKey';

interface TreasureHuntPageProps {
  board: BoardKey;
  classLevel: AdventureClass;
  academicYear: string;
  language: string;
  subjects: AdventureSubject[];
  activeSubject: AdventureSubject;
  allProgress: AllTreasureProgress;
  onSwitchBoard: (board: BoardKey) => void;
  onSwitchClass: (cls: AdventureClass) => void;
  onSelectSubject: (id: AdventureSubjectId) => void;
  onBackToSubjects: () => void;
  onSaveInProgress: (
    subjectId: AdventureSubjectId,
    unitId: string,
    answers: Record<string, number>,
    marked: string[],
    index: number
  ) => void;
  onSubmitQuiz: (
    subjectId: AdventureSubjectId,
    unitId: string,
    answers: Record<string, number>
  ) => QuizAttemptResult;
  onOpenTreasure: (subjectId: AdventureSubjectId) => void;
  onUnlockAllCheckpoints: (subjectId: AdventureSubjectId) => void;
  onCollectAllKeys: (subjectId: AdventureSubjectId) => void;
  onResetAdventure: (subjectId: AdventureSubjectId) => void;
}

type ViewMode = 'map' | 'quiz' | 'result';

export const TreasureHuntPage: React.FC<TreasureHuntPageProps> = ({
  board,
  classLevel,
  academicYear,
  language,
  subjects,
  activeSubject,
  allProgress,
  onSwitchBoard,
  onSwitchClass,
  onSelectSubject,
  onBackToSubjects,
  onSaveInProgress,
  onSubmitQuiz,
  onOpenTreasure,
  onCollectAllKeys,
  onResetAdventure,
}) => {
  const { navigate, pushToast } = useLMS();
  const [viewMode, setViewMode] = useState<ViewMode>('map');
  const [selectedUnit, setSelectedUnit] = useState<AdventureUnit | null>(null);
  const [activeQuizUnit, setActiveQuizUnit] = useState<AdventureUnit | null>(null);
  const [lastResult, setLastResult] = useState<QuizAttemptResult | null>(null);
  const [keyReward, setKeyReward] = useState<{ gemId: KeyGemId; chapterTitle: string } | null>(null);
  const [showTreasureModal, setShowTreasureModal] = useState(false);

  const subProgress = allProgress[activeSubject.id];
  const stats = getSubjectStats(activeSubject.id, allProgress);
  const boardShort = BOARD_OPTIONS.find((b) => b.id === board)?.shortLabel ?? board;

  // Representative board + class chapter titles!
  const chapterTitles = activeSubject.units.map((u, idx) => {
    const sampleList = activeSubject.boardSampleChapters[board]?.[classLevel];
    return sampleList?.[idx] || u.title;
  });

  const getChapterTitle = (unit: AdventureUnit) => {
    const idx = activeSubject.units.findIndex((u) => u.id === unit.id);
    return idx >= 0 ? chapterTitles[idx] || unit.title : unit.title;
  };

  const goToLearning = (unit: AdventureUnit) => {
    setSelectedUnit(null);
    if (unit.learningRouteParams) {
      navigate('topic_learn', unit.learningRouteParams);
    } else {
      navigate('subjects');
    }
  };

  const startQuizFor = (unit: AdventureUnit) => {
    setSelectedUnit(null);
    setActiveQuizUnit(unit);
    setViewMode('quiz');
  };

  const handleQuizSubmit = (unit: AdventureUnit, answers: Record<string, number>) => {
    setActiveQuizUnit(unit);
    const res = onSubmitQuiz(activeSubject.id, unit.id, answers);
    const chTitle = getChapterTitle(unit);
    setLastResult({ ...res, unitTitle: chTitle });
    setViewMode('result');
    if (res.isFirstKey) {
      setKeyReward({ gemId: res.gemId, chapterTitle: chTitle });
    }
  };

  const handleReviewAnswers = (unit: AdventureUnit) => {
    const uProg = subProgress.units[unit.id];
    const answers = uProg.lastAnswers || {};
    const correctCount = unit.questions.filter((q) => answers[q.id] === q.correctIndex).length;
    const chTitle = getChapterTitle(unit);
    setSelectedUnit(null);
    setActiveQuizUnit(unit);
    setLastResult({
      subjectId: activeSubject.id,
      unitId: unit.id,
      unitNumber: unit.unitNumber,
      unitTitle: chTitle,
      gemId: unit.gemId,
      keyLabel: unit.keyLabel,
      scorePct: uProg.lastScore ?? uProg.bestScore ?? 0,
      correctCount,
      incorrectCount: Math.max(0, unit.questions.length - correctCount),
      totalQuestions: unit.questions.length,
      passed: (uProg.lastScore ?? uProg.bestScore ?? 0) > PASS_THRESHOLD,
      isFirstKey: false,
      answers,
      questions: unit.questions,
    });
    setViewMode('result');
  };

  const handleUnlockTreasure = () => {
    onOpenTreasure(activeSubject.id);
    setShowTreasureModal(true);
    pushToast(`${activeSubject.name} Treasure Opened!`, 'success', activeSubject.badgeText);
  };

  const findTargetUnit = (preferLocked = false): AdventureUnit => {
    if (preferLocked) {
      return activeSubject.units.find((u) => subProgress.units[u.id].status === 'locked') || activeSubject.units[activeSubject.units.length - 1];
    }
    return (
      activeSubject.units.find((u) => {
        const st = subProgress.units[u.id].status;
        return st === 'available' || st === 'in_progress' || st === 'failed';
      }) || activeSubject.units[0]
    );
  };

  return (
    <div className="space-y-5">
      {viewMode === 'quiz' && activeQuizUnit && (
        <GameQuiz
          subject={activeSubject}
          board={board}
          classLevel={classLevel}
          unit={activeQuizUnit}
          chapterTitle={getChapterTitle(activeQuizUnit)}
          initialProgress={subProgress.units[activeQuizUnit.id]}
          onSaveProgress={(ans, mkd, idx) =>
            onSaveInProgress(activeSubject.id, activeQuizUnit.id, ans, mkd, idx)
          }
          onSubmit={(ans) => handleQuizSubmit(activeQuizUnit, ans)}
          onExit={() => setViewMode('map')}
        />
      )}

      {viewMode === 'result' && lastResult && activeQuizUnit && (
        <QuizResult
          subject={activeSubject}
          result={lastResult}
          onRetry={() => startQuizFor(activeQuizUnit)}
          onRevise={() => goToLearning(activeQuizUnit)}
          onBackToMap={() => setViewMode('map')}
        />
      )}

      {viewMode === 'map' && (
        <>
          {/* Scoped Colorful Subject Adventure Banner */}
          <div
            className="rounded-2xl p-5 text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4"
            style={{ background: activeSubject.bannerGradient }}
          >
            <div className="flex items-start gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center shrink-0">
                <SubjectIcon iconKey={activeSubject.iconKey} className="h-6 w-6 text-white" />
              </div>
              <div>
                <button
                  onClick={onBackToSubjects}
                  className="inline-flex items-center gap-1 text-xs font-medium text-white/85 hover:text-white mb-0.5"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> All Subject Adventures
                </button>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                  {activeSubject.name} — {activeSubject.themeName}
                </h1>
                <p className="text-xs text-white/85 mt-0.5">
                  {boardShort} · Class {classLevel} · {academicYear} · {language}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start md:self-center">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-400 text-amber-950 shadow-sm">
                Pass Gate: &gt; {PASS_THRESHOLD}%
              </span>
            </div>
          </div>

          <AdventureProgress
            completedUnits={stats.completedUnits}
            totalUnits={stats.totalUnits}
            keysCollected={stats.keysCollected}
            progressPct={stats.progressPct}
            avgScore={stats.avgScore}
            treasureStatus={stats.treasureStatus}
          />

          {/* Main Wide Map + Right Key Inventory */}
          <div className="grid lg:grid-cols-3 xl:grid-cols-4 gap-5 items-start">
            <div className="lg:col-span-2 xl:col-span-3">
              <TreasureMap
                subject={activeSubject}
                chapterTitles={chapterTitles}
                progress={subProgress}
                keysCollected={stats.keysCollected}
                remainingKeys={stats.remainingKeys}
                treasureStatus={stats.treasureStatus}
                onSelectCheckpoint={(u) => setSelectedUnit(u)}
                onUnlockTreasure={handleUnlockTreasure}
                onViewAchievement={() => setShowTreasureModal(true)}
              />
            </div>

            <div className="lg:col-span-1">
              <KeyInventory
                subject={activeSubject}
                chapterTitles={chapterTitles}
                progress={subProgress}
                keysCollected={stats.keysCollected}
                remainingKeys={stats.remainingKeys}
                treasureStatus={stats.treasureStatus}
              />
            </div>
          </div>
        </>
      )}

      {/* Checkpoint Detail Modal */}
      <Modal
        open={!!selectedUnit}
        onClose={() => setSelectedUnit(null)}
        title={selectedUnit ? `${selectedUnit.chapterCode}: ${getChapterTitle(selectedUnit)}` : ''}
        subtitle={selectedUnit ? `${boardShort} · Class ${classLevel} · ${activeSubject.name}` : ''}
        size="sm"
        footer={
          selectedUnit && (() => {
            const st = subProgress.units[selectedUnit.id].status;
            return (
              <div className="flex flex-wrap justify-end gap-2 w-full">
                <Button variant="outline" size="sm" onClick={() => setSelectedUnit(null)}>Close</Button>
                {st === 'locked' && (
                  <Button size="sm" onClick={() => goToLearning(selectedUnit)}>
                    <BookOpen className="h-3.5 w-3.5" /> Go to Learning
                  </Button>
                )}
                {st === 'available' && (
                  <Button
                    size="sm"
                    className="text-white border-0"
                    style={{ background: `linear-gradient(90deg, ${activeSubject.primaryHex}, ${activeSubject.secondaryHex})` }}
                    onClick={() => startQuizFor(selectedUnit)}
                  >
                    <Play className="h-3.5 w-3.5" /> Start Quiz
                  </Button>
                )}
                {st === 'in_progress' && (
                  <Button size="sm" onClick={() => startQuizFor(selectedUnit)}>
                    <Play className="h-3.5 w-3.5" /> Resume Quiz
                  </Button>
                )}
                {st === 'failed' && (
                  <>
                    <Button variant="outline" size="sm" onClick={() => goToLearning(selectedUnit)}>
                      <BookOpen className="h-3.5 w-3.5" /> Revise Chapter
                    </Button>
                    <Button size="sm" onClick={() => startQuizFor(selectedUnit)}>
                      <RotateCcw className="h-3.5 w-3.5" /> Retry Quiz
                    </Button>
                  </>
                )}
                {st === 'completed' && (
                  <>
                    <Button variant="outline" size="sm" onClick={() => startQuizFor(selectedUnit)}>Retake</Button>
                    <Button size="sm" onClick={() => handleReviewAnswers(selectedUnit)}>Review Answers</Button>
                  </>
                )}
              </div>
            );
          })()
        }
      >
        {selectedUnit && (() => {
          const uProg = subProgress.units[selectedUnit.id];
          const gem = GEM_KEYS[selectedUnit.gemId];
          return (
            <div className="space-y-3 text-xs text-slate-700">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <GemstoneKey gemId={selectedUnit.gemId} size={42} locked={uProg.status === 'locked'} sparkle={uProg.keyCollected} />
                <div>
                  <p className="font-bold text-slate-900">{gem.name} Reward</p>
                  <p className="text-[11px] text-slate-500">{selectedUnit.questions.length} questions · ~{selectedUnit.durationMin} min</p>
                </div>
              </div>

              <p className="leading-relaxed">{selectedUnit.description}</p>

              {uProg.status === 'locked' && (
                <InlineAlert tone="warning" title="Checkpoint Locked">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" /> Complete the previous chapter quiz (score &gt; {PASS_THRESHOLD}%) to unlock.
                  </span>
                </InlineAlert>
              )}
              {uProg.status === 'failed' && (
                <InlineAlert tone="error" title={`Last Score: ${uProg.lastScore}%`}>
                  Score strictly &gt; {PASS_THRESHOLD}% to collect the {gem.name}. Revise and retry!
                </InlineAlert>
              )}
              {uProg.status === 'completed' && (
                <InlineAlert tone="success" title={`Completed · Best Score: ${uProg.bestScore}%`}>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" /> {gem.name} safely stored in your inventory.
                  </span>
                </InlineAlert>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Gemstone Key Reward Modal */}
      {keyReward && (
        <KeyRewardModal
          open={!!keyReward}
          subject={activeSubject}
          gemId={keyReward.gemId}
          chapterTitle={keyReward.chapterTitle}
          keysCollected={stats.keysCollected}
          totalUnits={stats.totalUnits}
          onContinue={() => {
            setKeyReward(null);
            setViewMode('map');
          }}
        />
      )}

      {/* Treasure Opening / Achievement Modal */}
      <TreasureRewardModal
        open={showTreasureModal}
        subject={activeSubject}
        totalUnits={stats.totalUnits}
        keysCollected={stats.keysCollected}
        avgScore={stats.avgScore || 88}
        onClose={() => setShowTreasureModal(false)}
        onExploreOthers={() => {
          setShowTreasureModal(false);
          onBackToSubjects();
        }}
        onReturnDashboard={() => {
          setShowTreasureModal(false);
          navigate('dashboard');
        }}
      />
    </div>
  );
};
