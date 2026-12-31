import React from 'react';
import { Award, Compass, LayoutDashboard, Trophy } from 'lucide-react';
import { AdventureSubject } from '../../types/treasureHunt';
import { Button, Modal } from '../ui/Primitives';
import { GemstoneKey } from './GemstoneKey';

interface TreasureRewardModalProps {
  open: boolean;
  subject: AdventureSubject;
  totalUnits: number;
  keysCollected: number;
  avgScore: number;
  onClose: () => void;
  onExploreOthers: () => void;
  onReturnDashboard: () => void;
}

const CONFETTI_PIECES = [
  { left: '8%', bg: 'bg-[#FBBF24]', delay: '0s' },
  { left: '18%', bg: 'bg-[#EC4899]', delay: '0.25s' },
  { left: '30%', bg: 'bg-[#06B6D4]', delay: '0.5s' },
  { left: '44%', bg: 'bg-[#10B981]', delay: '0.15s' },
  { left: '58%', bg: 'bg-[#7C3AED]', delay: '0.4s' },
  { left: '72%', bg: 'bg-[#F97316]', delay: '0.6s' },
  { left: '84%', bg: 'bg-[#EF4444]', delay: '0.3s' },
  { left: '92%', bg: 'bg-[#3B82F6]', delay: '0.75s' },
];

export const TreasureRewardModal: React.FC<TreasureRewardModalProps> = ({
  open,
  subject,
  totalUnits,
  keysCollected,
  avgScore,
  onClose,
  onExploreOthers,
  onReturnDashboard,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${subject.name} Treasure Unlocked!`}
      size="md"
      footer={
        <div className="flex flex-wrap justify-end gap-2 w-full">
          <Button variant="outline" size="sm" onClick={onClose}>
            View Achievement
          </Button>
          <Button variant="outline" size="sm" onClick={onExploreOthers}>
            <Compass className="h-3.5 w-3.5" /> Explore Other Subjects
          </Button>
          <Button
            size="sm"
            className="text-white border-0"
            style={{ background: `linear-gradient(90deg, ${subject.primaryHex}, ${subject.secondaryHex})` }}
            onClick={onReturnDashboard}
          >
            <LayoutDashboard className="h-3.5 w-3.5" /> Return to Dashboard
          </Button>
        </div>
      }
    >
      <div className="relative overflow-hidden py-3 text-center space-y-5 rounded-2xl">
        {/* Vibrant Confetti */}
        <div className="absolute inset-x-0 top-0 h-36 pointer-events-none" aria-hidden="true">
          {CONFETTI_PIECES.map((c, idx) => (
            <span
              key={idx}
              style={{ left: c.left, animationDelay: c.delay }}
              className={`absolute top-0 h-3 w-2 rounded-sm opacity-90 anim-confetti ${c.bg}`}
            />
          ))}
        </div>

        {/* Golden Light Trophy Stage */}
        <div
          className="relative mx-auto rounded-2xl p-6 text-white flex flex-col items-center gap-3"
          style={{ background: subject.bannerGradient }}
        >
          <div className="h-22 w-22 rounded-3xl bg-amber-300/25 border-2 border-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.55)] flex items-center justify-center anim-key-pop">
            <Trophy className="h-11 w-11 text-amber-300" />
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-400 text-amber-950 shadow-sm">
            <Award className="h-3.5 w-3.5" /> {subject.badgeText}
          </span>
          <div className="flex items-center -space-x-1 pt-1">
            {subject.units.slice(0, 5).map((u) => (
              <GemstoneKey key={u.id} gemId={u.gemId} size={30} sparkle />
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <h2 className="text-xl font-bold text-slate-900">
            Congratulations! {subject.trophyTitle} Claimed
          </h2>
          <p className="text-sm text-slate-600">
            You completed the {subject.name} — {subject.themeName} adventure.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="p-3 rounded-xl bg-purple-50 border border-purple-200">
            <p className="text-[11px] font-medium text-purple-700">Chapters</p>
            <p className="text-lg font-bold tabular-nums text-slate-900">{totalUnits}/{totalUnits}</p>
          </div>
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
            <p className="text-[11px] font-medium text-amber-800">Keys Earned</p>
            <p className="text-lg font-bold tabular-nums text-amber-700">{keysCollected}/{totalUnits}</p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <p className="text-[11px] font-medium text-emerald-800">Avg Score</p>
            <p className="text-lg font-bold tabular-nums text-emerald-700">{avgScore}%</p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
