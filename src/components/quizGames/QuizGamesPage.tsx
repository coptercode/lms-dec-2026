import React, { useState } from 'react';
import { SlidersHorizontal, Trophy } from 'lucide-react';
import { ADVENTURE_SUBJECTS } from '../../data/treasureHuntData';
import {
  BOARD_OPTIONS,
  STREAM_OPTIONS_SENIOR,
} from '../../data/treasureHuntThemes';
import {
  AdventureClass,
  AdventureSubjectId,
  BoardKey,
} from '../../types/treasureHunt';
import { getSubjectStats, useTreasureHunt } from '../../hooks/useTreasureHunt';
import { useLMS } from '../../context/LMSContext';
import { Badge, Card } from '../ui/Primitives';
import { SubjectAdventureCard } from './SubjectAdventureCard';
import { TreasureHuntPage } from './TreasureHuntPage';
import { GemstoneKey } from './GemstoneKey';

const ACADEMIC_YEARS = ['2026–2027', '2025–2026', '2027–2028'];

export const QuizGamesPage: React.FC = () => {
  const { pushToast, user } = useLMS();
  const {
    progress,
    markStarted,
    saveInProgressQuiz,
    submitQuizAttempt,
    openTreasure,
    unlockAllCheckpoints,
    collectAllKeys,
    resetAdventure,
  } = useTreasureHunt(user.id);

  const [board, setBoard] = useState<BoardKey>('TN_STATE');
  const [classLevel, setClassLevel] = useState<AdventureClass>(12);
  const [academicYear, setAcademicYear] = useState(ACADEMIC_YEARS[0]);
  const [stream, setStream] = useState('All Streams');
  const [subjectFilter, setSubjectFilter] = useState<'ALL' | AdventureSubjectId>('ALL');
  const [language, setLanguage] = useState<'English' | 'Tamil'>('English');
  const [activeSubjectId, setActiveSubjectId] = useState<AdventureSubjectId | null>(null);

  const boardMeta = BOARD_OPTIONS.find((b) => b.id === board)!;
  const isSenior = classLevel === 11 || classLevel === 12;

  const handleBoardChange = (nextBoard: BoardKey) => {
    setBoard(nextBoard);
    const meta = BOARD_OPTIONS.find((b) => b.id === nextBoard)!;
    if (!meta.classes.includes(classLevel)) {
      setClassLevel(meta.classes[meta.classes.length - 1]);
    }
    if (!meta.supportsTamil) setLanguage('English');
  };

  const filteredSubjects = ADVENTURE_SUBJECTS.filter((sub) => {
    if (subjectFilter !== 'ALL' && sub.id !== subjectFilter) return false;
    if (isSenior && stream !== 'All Streams' && !sub.streams.includes(stream)) return false;
    return true;
  });

  const totalKeysEarned = ADVENTURE_SUBJECTS.reduce(
    (sum, s) => sum + getSubjectStats(s.id, progress).keysCollected,
    0
  );
  const totalKeysAvailable = ADVENTURE_SUBJECTS.reduce((sum, s) => sum + s.units.length, 0);
  const treasuresOpened = ADVENTURE_SUBJECTS.filter(
    (s) => getSubjectStats(s.id, progress).treasureStatus === 'opened'
  ).length;

  if (activeSubjectId) {
    const activeSubject = ADVENTURE_SUBJECTS.find((s) => s.id === activeSubjectId)!;
    return (
      <TreasureHuntPage
        board={board}
        classLevel={classLevel}
        academicYear={academicYear}
        language={language}
        subjects={ADVENTURE_SUBJECTS}
        activeSubject={activeSubject}
        allProgress={progress}
        onSwitchBoard={handleBoardChange}
        onSwitchClass={(cl) => setClassLevel(cl)}
        onSelectSubject={(id) => {
          markStarted(id);
          setActiveSubjectId(id);
        }}
        onBackToSubjects={() => setActiveSubjectId(null)}
        onSaveInProgress={saveInProgressQuiz}
        onSubmitQuiz={submitQuizAttempt}
        onOpenTreasure={openTreasure}
        onUnlockAllCheckpoints={unlockAllCheckpoints}
        onCollectAllKeys={collectAllKeys}
        onResetAdventure={resetAdventure}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Scoped Vibrant Hero Header — exclusively inside Quiz Games content area */}
      <div
        className="rounded-2xl p-5 sm:p-6 text-white shadow-md relative overflow-hidden"
        style={{
          background: 'linear-gradient(135deg, #2e1065 0%, #7C3AED 38%, #3B82F6 74%, #06B6D4 100%)',
        }}
      >
        <div
          className="absolute -right-12 -top-12 h-48 w-48 rounded-full blur-3xl opacity-40 pointer-events-none"
          style={{ background: '#EC4899' }}
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Treasure Hunt Quiz Games
            </h1>
            <p className="text-sm text-white/90 mt-1 max-w-2xl">
              Explore exciting subject worlds, master chapter quizzes, collect gemstone keys, and unlock hidden treasures.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2 bg-white/15 backdrop-blur-sm border border-white/25 rounded-xl px-3.5 py-2">
              <GemstoneKey gemId="topaz" size={28} sparkle />
              <div className="leading-tight">
                <p className="text-[10px] uppercase tracking-wider text-white/75">Keys</p>
                <p className="text-sm font-bold tabular-nums">{totalKeysEarned}/{totalKeysAvailable}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-white/15 backdrop-blur-sm border border-white/25 rounded-xl px-3.5 py-2">
              <Trophy className="h-6 w-6 text-amber-300" />
              <div className="leading-tight">
                <p className="text-[10px] uppercase tracking-wider text-white/75">Treasures</p>
                <p className="text-sm font-bold tabular-nums">{treasuresOpened}/{ADVENTURE_SUBJECTS.length}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Academic Selection Interface */}
      <Card className="p-4 sm:p-5 space-y-3 border-purple-200/70">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
            <SlidersHorizontal className="h-4 w-4 text-purple-600" />
            Academic Selection
          </div>
          <Badge tone="violet">Board-Aligned Curriculum</Badge>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <label htmlFor="qg-board" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Education Board
            </label>
            <select
              id="qg-board"
              value={board}
              onChange={(e) => handleBoardChange(e.target.value as BoardKey)}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium"
            >
              {BOARD_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>{b.shortLabel}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="qg-class" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Class
            </label>
            <select
              id="qg-class"
              value={classLevel}
              onChange={(e) => {
                const next = Number(e.target.value) as AdventureClass;
                setClassLevel(next);
                if (next < 11) setStream('All Streams');
              }}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium"
            >
              {boardMeta.classes.map((cl) => (
                <option key={cl} value={cl}>Class {cl}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="qg-year" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Academic Year
            </label>
            <select
              id="qg-year"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium"
            >
              {ACADEMIC_YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="qg-stream" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Stream / Group
            </label>
            <select
              id="qg-stream"
              value={isSenior ? stream : 'N/A'}
              disabled={!isSenior}
              onChange={(e) => setStream(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium disabled:bg-slate-100 disabled:text-slate-400"
            >
              {isSenior ? (
                <>
                  <option value="All Streams">All Streams</option>
                  {STREAM_OPTIONS_SENIOR.map((st) => <option key={st} value={st}>{st}</option>)}
                </>
              ) : (
                <option value="N/A">Common (9–10)</option>
              )}
            </select>
          </div>

          <div>
            <label htmlFor="qg-subject" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Subject
            </label>
            <select
              id="qg-subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value as 'ALL' | AdventureSubjectId)}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium"
            >
              <option value="ALL">All 7 Subjects</option>
              {ADVENTURE_SUBJECTS.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="qg-lang" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Language
            </label>
            <select
              id="qg-lang"
              value={language}
              disabled={!boardMeta.supportsTamil}
              onChange={(e) => setLanguage(e.target.value as 'English' | 'Tamil')}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="English">English</option>
              {boardMeta.supportsTamil && <option value="Tamil">Tamil (தமிழ்)</option>}
            </select>
          </div>
        </div>
      </Card>

      {/* Collectible Gemstone Key Legend */}
      <div className="flex flex-wrap items-center gap-2.5 px-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
          Collectible Keys:
        </span>
        {(['ruby', 'sapphire', 'emerald', 'amethyst', 'topaz'] as const).map((g) => (
          <div key={g} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-medium text-slate-700 shadow-xs">
            <GemstoneKey gemId={g} size={20} sparkle />
            <span className="capitalize">{g} Key</span>
          </div>
        ))}
      </div>

      {/* Colorful 7-Subject Adventure Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredSubjects.map((subject) => {
          const stats = getSubjectStats(subject.id, progress);
          return (
            <SubjectAdventureCard
              key={subject.id}
              subject={subject}
              board={board}
              classLevel={classLevel}
              totalUnits={stats.totalUnits}
              completedUnits={stats.completedUnits}
              keysCollected={stats.keysCollected}
              progressPct={stats.progressPct}
              treasureStatus={stats.treasureStatus}
              started={stats.started}
              onOpen={() => {
                markStarted(subject.id);
                setActiveSubjectId(subject.id);
                pushToast(`Entering ${subject.name} — ${subject.themeName}`, 'info');
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
