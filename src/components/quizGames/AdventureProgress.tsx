import React from 'react';
import { KeyRound, Trophy, CheckCircle2 } from 'lucide-react';
import { ProgressBar } from '../ui/Primitives';

interface AdventureProgressProps {
  completedUnits: number;
  totalUnits: number;
  keysCollected: number;
  progressPct: number;
  avgScore: number;
  treasureStatus: 'locked' | 'ready' | 'opened';
}

export const AdventureProgress: React.FC<AdventureProgressProps> = ({
  completedUnits,
  totalUnits,
  keysCollected,
  progressPct,
  avgScore,
  treasureStatus,
}) => {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div className="bg-white border border-slate-200 rounded-xl p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Units Completed</span>
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
        </div>
        <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
          {completedUnits}/{totalUnits}
        </p>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Keys Collected</span>
          <KeyRound className="h-3.5 w-3.5 text-amber-600" />
        </div>
        <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
          {keysCollected}/{totalUnits}
        </p>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Adventure Progress</span>
          <span className="font-semibold text-slate-800 tabular-nums">{progressPct}%</span>
        </div>
        <div className="mt-2.5">
          <ProgressBar value={progressPct} color={progressPct === 100 ? 'green' : 'amber'} height="md" />
        </div>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Treasure Status</span>
          <Trophy className={`h-3.5 w-3.5 ${treasureStatus === 'opened' ? 'text-emerald-600' : treasureStatus === 'ready' ? 'text-amber-600' : 'text-slate-400'}`} />
        </div>
        <p className="mt-1 text-sm font-semibold text-slate-900 capitalize">
          {treasureStatus === 'opened'
            ? 'Unlocked & Claimed'
            : treasureStatus === 'ready'
            ? 'Ready to Unlock'
            : `Locked (${totalUnits - keysCollected} left)`}
        </p>
        {avgScore > 0 && (
          <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">Avg score: {avgScore}%</p>
        )}
      </div>
    </div>
  );
};
