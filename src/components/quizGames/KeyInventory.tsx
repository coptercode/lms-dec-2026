import React from 'react';
import { Trophy } from 'lucide-react';
import { AdventureSubject, SubjectAdventureProgress } from '../../types/treasureHunt';
import { GEM_KEYS } from '../../data/treasureHuntThemes';
import { Card } from '../ui/Primitives';
import { GemstoneKey } from './GemstoneKey';

interface KeyInventoryProps {
  subject: AdventureSubject;
  chapterTitles: string[];
  progress: SubjectAdventureProgress;
  keysCollected: number;
  remainingKeys: number;
  treasureStatus: 'locked' | 'ready' | 'opened';
}

export const KeyInventory: React.FC<KeyInventoryProps> = ({
  subject,
  chapterTitles,
  progress,
  keysCollected,
  remainingKeys,
  treasureStatus,
}) => {
  const total = subject.units.length;
  const pct = Math.round((keysCollected / Math.max(1, total)) * 100);

  return (
    <Card className="p-4 sm:p-5 space-y-4 lg:sticky lg:top-20 border-purple-200/70 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Key Inventory</h2>
          <p className="text-[11px] text-slate-500 mt-0.5">{subject.name} · {subject.themeName}</p>
        </div>
        <span
          className="px-2.5 py-1 rounded-full text-xs font-bold tabular-nums text-white shadow-sm"
          style={{ background: `linear-gradient(90deg, ${subject.primaryHex}, #FBBF24)` }}
        >
          {keysCollected}/{total}
        </span>
      </div>

      {/* Colorful Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700">
            Keys Collected: <strong className="tabular-nums text-slate-900">{keysCollected}/{total}</strong>
          </span>
          <span className="text-slate-500 tabular-nums text-[11px]">
            {remainingKeys === 0 ? 'All unlocked!' : `${remainingKeys} left`}
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${pct}%`,
              background: 'linear-gradient(90deg, #7C3AED, #EC4899, #FBBF24)',
            }}
          />
        </div>
      </div>

      {/* Gemstone Key Slots */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
        {subject.units.map((unit, idx) => {
          const uProg = progress.units[unit.id];
          const earned = uProg?.keyCollected;
          const gem = GEM_KEYS[unit.gemId];
          const chName = chapterTitles[idx] || unit.title;
          return (
            <div
              key={unit.id}
              className={`flex items-center gap-2.5 p-2 rounded-xl border transition-all ${
                earned
                  ? 'bg-gradient-to-r from-amber-50 to-white border-amber-300 shadow-xs'
                  : 'bg-slate-50 border-slate-200/80'
              }`}
            >
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  earned ? 'bg-white border-amber-200' : 'bg-slate-100 border-slate-200'
                }`}
              >
                <GemstoneKey gemId={unit.gemId} size={32} locked={!earned} sparkle={earned} />
              </div>
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-bold truncate ${earned ? 'text-slate-900' : 'text-slate-500'}`}>
                  {gem.name}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{chName}</p>
              </div>
              {earned && (
                <span className="text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 shrink-0">
                  {uProg.bestScore}%
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-600">
        <Trophy
          className={`h-4 w-4 shrink-0 ${
            treasureStatus === 'opened'
              ? 'text-emerald-600'
              : treasureStatus === 'ready'
              ? 'text-amber-500'
              : 'text-slate-400'
          }`}
        />
        <span className="leading-snug">
          {treasureStatus === 'opened'
            ? `${subject.badgeText} claimed!`
            : treasureStatus === 'ready'
            ? 'All gemstone keys collected! Open the treasure chest.'
            : 'Score strictly > 70% to earn each chapter’s gemstone key.'}
        </span>
      </div>
    </Card>
  );
};
