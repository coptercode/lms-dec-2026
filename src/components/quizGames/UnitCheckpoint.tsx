import React from 'react';
import {
  CheckCircle2,
  Lock,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { AdventureUnit, UnitProgress } from '../../types/treasureHunt';
import { GEM_KEYS } from '../../data/treasureHuntThemes';
import { GemstoneKey } from './GemstoneKey';

interface UnitCheckpointProps {
  unit: AdventureUnit;
  displayTitle: string;
  progress: UnitProgress;
  isCurrent: boolean;
  onSelect: () => void;
}

export const UnitCheckpoint: React.FC<UnitCheckpointProps> = ({
  unit,
  displayTitle,
  progress,
  isCurrent,
  onSelect,
}) => {
  const { status, bestScore, lastScore, keyCollected } = progress;
  const gem = GEM_KEYS[unit.gemId];

  const surfaceStyles = {
    locked: 'bg-slate-900/55 border-white/25 text-slate-300 backdrop-blur-sm',
    available: 'bg-white border-amber-300 text-slate-900 shadow-lg qg-pulse-ring',
    in_progress: 'bg-amber-50 border-amber-400 text-amber-900 shadow-lg ring-4 ring-amber-300/40',
    failed: 'bg-rose-50 border-rose-400 text-rose-700 shadow-lg ring-4 ring-rose-400/35',
    completed: 'bg-emerald-50 border-emerald-400 text-emerald-700 shadow-lg',
  };

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group flex flex-col items-center text-center rounded-2xl p-1.5 transition-all duration-200 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-amber-300 ${
        isCurrent ? 'scale-[1.06]' : ''
      }`}
      aria-label={`${displayTitle} — ${status.replace('_', ' ')}`}
    >
      <div className="relative">
        <div
          className={`h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-2xl border-2 flex flex-col items-center justify-center transition-all duration-200 group-hover:shadow-xl ${surfaceStyles[status]}`}
          style={
            status === 'completed'
              ? { boxShadow: `0 0 18px ${gem.glowRgba}` }
              : undefined
          }
        >
          {status === 'locked' && <Lock className="h-5 w-5 text-slate-300" />}
          {status === 'available' && <Sparkles className="h-6 w-6 text-purple-600" />}
          {status === 'in_progress' && <Play className="h-6 w-6 text-amber-600" />}
          {status === 'failed' && <RotateCcw className="h-5 w-5 text-rose-600" />}
          {status === 'completed' && (
            <GemstoneKey gemId={unit.gemId} size={40} sparkle />
          )}
        </div>

        {/* Unit number badge */}
        <span className="absolute -top-2 -left-2 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-slate-900 text-amber-300 border border-amber-300/60 tabular-nums shadow-sm">
          {unit.chapterCode}
        </span>

        {/* Completed check or score */}
        {status === 'completed' && (
          <span className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-emerald-500 text-white border-2 border-white flex items-center justify-center shadow-sm">
            <CheckCircle2 className="h-3.5 w-3.5" />
          </span>
        )}
        {keyCollected && status === 'completed' && (
          <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 text-[9px] font-bold border border-white tabular-nums shadow-sm whitespace-nowrap">
            {bestScore}%
          </span>
        )}
        {status === 'failed' && lastScore !== null && (
          <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-bold border border-white tabular-nums shadow-sm whitespace-nowrap">
            {lastScore}%
          </span>
        )}
      </div>

      {/* Chapter Title Pill */}
      <div className="mt-3 max-w-[144px] bg-slate-950/65 backdrop-blur-sm border border-white/20 rounded-xl px-2.5 py-1.5 shadow-sm">
        <p className={`text-[11px] font-semibold leading-tight line-clamp-2 ${status === 'locked' ? 'text-slate-300' : 'text-white'}`}>
          {displayTitle}
        </p>
        <p className={`text-[9px] font-bold uppercase tracking-wider mt-0.5 ${
          status === 'completed'
            ? 'text-emerald-300'
            : status === 'available'
            ? 'text-amber-300'
            : status === 'in_progress'
            ? 'text-cyan-300'
            : status === 'failed'
            ? 'text-rose-300'
            : 'text-slate-400'
        }`}>
          {status === 'locked' && 'Locked'}
          {status === 'available' && 'Start Quiz'}
          {status === 'in_progress' && 'Resume'}
          {status === 'failed' && 'Retry Quiz'}
          {status === 'completed' && gem.name}
        </p>
      </div>
    </button>
  );
};
