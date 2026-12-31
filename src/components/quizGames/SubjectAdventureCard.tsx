import React from 'react';
import {
  ArrowRight,
  Compass,
  Cpu,
  FlaskConical,
  Landmark,
  Leaf,
  Lock,
  Mountain,
  Play,
  Rocket,
  Trophy,
} from 'lucide-react';
import { AdventureClass, AdventureSubject, BoardKey } from '../../types/treasureHunt';
import { BOARD_OPTIONS } from '../../data/treasureHuntThemes';
import { Button } from '../ui/Primitives';
import { SubjectSceneSvg } from './SubjectSceneSvg';
import { GemstoneKey } from './GemstoneKey';

interface SubjectAdventureCardProps {
  subject: AdventureSubject;
  board: BoardKey;
  classLevel: AdventureClass;
  totalUnits: number;
  completedUnits: number;
  keysCollected: number;
  progressPct: number;
  treasureStatus: 'locked' | 'ready' | 'opened';
  started: boolean;
  onOpen: () => void;
}

export const SubjectIcon: React.FC<{ iconKey: AdventureSubject['iconKey']; className?: string }> = ({
  iconKey,
  className = 'h-5 w-5',
}) => {
  switch (iconKey) {
    case 'flask': return <FlaskConical className={className} />;
    case 'rocket': return <Rocket className={className} />;
    case 'compass': return <Compass className={className} />;
    case 'leaf': return <Leaf className={className} />;
    case 'cpu': return <Cpu className={className} />;
    case 'landmark': return <Landmark className={className} />;
    case 'mountain': return <Mountain className={className} />;
  }
};

export const SubjectAdventureCard: React.FC<SubjectAdventureCardProps> = ({
  subject,
  board,
  classLevel,
  totalUnits,
  completedUnits,
  keysCollected,
  progressPct,
  treasureStatus,
  started,
  onOpen,
}) => {
  const boardShort = BOARD_OPTIONS.find((b) => b.id === board)?.shortLabel ?? board;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col">
      {/* Illustrated Colorful Banner */}
      <div
        className="relative h-32 w-full overflow-hidden"
        style={{ background: subject.cardGradient }}
      >
        <SubjectSceneSvg subjectId={subject.id} variant="card" />

        {/* Top badges */}
        <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
          <div className="h-9 w-9 rounded-xl bg-white/20 backdrop-blur-sm border border-white/30 text-white flex items-center justify-center shadow-sm">
            <SubjectIcon iconKey={subject.iconKey} className="h-4.5 w-4.5" />
          </div>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold backdrop-blur-sm border ${
              treasureStatus === 'opened'
                ? 'bg-emerald-500/90 text-white border-emerald-200'
                : treasureStatus === 'ready'
                ? 'bg-amber-400 text-amber-950 border-amber-200'
                : 'bg-slate-900/55 text-white border-white/25'
            }`}
          >
            {treasureStatus === 'opened' && <Trophy className="h-3 w-3" />}
            {treasureStatus === 'ready' && <GemstoneKey gemId="topaz" size={14} />}
            {treasureStatus === 'locked' && <Lock className="h-3 w-3" />}
            {treasureStatus === 'opened'
              ? 'Treasure Opened'
              : treasureStatus === 'ready'
              ? 'Ready to Unlock'
              : 'Locked Treasure'}
          </span>
        </div>

        {/* Bottom Subject Title over Banner */}
        <div className="absolute bottom-2.5 left-3 right-3 text-white">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-white/85">
            {boardShort} · Class {classLevel}
          </p>
          <h2 className="text-lg font-bold leading-tight drop-shadow-sm">
            {subject.name}
          </h2>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${subject.accentPillClass}`}>
              {subject.themeName}
            </span>
            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
              {totalUnits} Chapters
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">{subject.tagline}</p>

          {/* Compact Gemstone Key Strip */}
          <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
            <div className="flex items-center -space-x-1.5">
              {subject.units.slice(0, 5).map((u, i) => (
                <GemstoneKey
                  key={u.id}
                  gemId={u.gemId}
                  size={24}
                  locked={i >= keysCollected}
                  sparkle={i < keysCollected}
                />
              ))}
              {subject.units.length > 5 && (
                <span className="pl-2.5 text-[10px] font-bold text-slate-500">+{subject.units.length - 5}</span>
              )}
            </div>
            <div className="text-right leading-tight">
              <p className="text-xs font-bold tabular-nums text-slate-900">
                {keysCollected}/{totalUnits} Keys
              </p>
              <p className="text-[10px] text-slate-500 tabular-nums">
                {completedUnits} done
              </p>
            </div>
          </div>

          {/* Colorful Progress Bar */}
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-medium text-slate-600">Adventure Progress</span>
              <span className="font-bold tabular-nums text-slate-900">{progressPct}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${progressPct}%`,
                  background: `linear-gradient(90deg, ${subject.primaryHex}, ${subject.secondaryHex}, #FBBF24)`,
                }}
              />
            </div>
          </div>
        </div>

        <Button
          onClick={onOpen}
          className="w-full text-white border-0 shadow-sm hover:opacity-95"
          style={{
            background: started
              ? `linear-gradient(90deg, ${subject.primaryHex}, ${subject.secondaryHex})`
              : '#0f172a',
          }}
        >
          {started ? (
            <>
              <Play className="h-3.5 w-3.5" />
              {treasureStatus === 'opened' ? 'View Treasure Map' : 'Continue Adventure'}
            </>
          ) : (
            <>
              Start Adventure <ArrowRight className="h-3.5 w-3.5" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
};
