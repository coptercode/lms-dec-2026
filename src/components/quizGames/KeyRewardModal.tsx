import React, { useEffect, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { AdventureSubject, KeyGemId } from '../../types/treasureHunt';
import { GEM_KEYS } from '../../data/treasureHuntThemes';
import { Button, Modal } from '../ui/Primitives';
import { GemstoneKey } from './GemstoneKey';

interface KeyRewardModalProps {
  open: boolean;
  subject: AdventureSubject;
  gemId: KeyGemId;
  chapterTitle: string;
  keysCollected: number;
  totalUnits: number;
  onContinue: () => void;
}

export const KeyRewardModal: React.FC<KeyRewardModalProps> = ({
  open,
  subject,
  gemId,
  chapterTitle,
  keysCollected,
  totalUnits,
  onContinue,
}) => {
  const [flying, setFlying] = useState(false);

  useEffect(() => {
    if (!open) {
      setFlying(false);
      return;
    }
    const timer = window.setTimeout(() => setFlying(true), 1650);
    return () => window.clearTimeout(timer);
  }, [open]);

  const gem = GEM_KEYS[gemId];
  const remaining = Math.max(0, totalUnits - keysCollected);
  const pct = Math.round((keysCollected / Math.max(1, totalUnits)) * 100);

  return (
    <Modal
      open={open}
      onClose={onContinue}
      title={`${gem.name} Earned!`}
      size="sm"
      footer={
        <Button
          onClick={onContinue}
          className="w-full text-white border-0"
          style={{ background: `linear-gradient(90deg, #7C3AED, #EC4899, #F97316)` }}
        >
          Continue Adventure <ArrowRight className="h-4 w-4" />
        </Button>
      }
    >
      <div className="text-center space-y-4 py-2 overflow-hidden">
        <div
          className="relative h-32 rounded-2xl flex items-center justify-center overflow-hidden"
          style={{ background: `radial-gradient(circle, ${gem.glowRgba} 0%, #0f172a 85%)` }}
        >
          <span className="absolute top-3 left-5 text-amber-300 qg-sparkle"><Sparkles className="h-4 w-4" /></span>
          <span className="absolute bottom-4 right-6 text-pink-300 qg-sparkle" style={{ animationDelay: '0.7s' }}><Sparkles className="h-4 w-4" /></span>
          <GemstoneKey
            gemId={gemId}
            size={84}
            sparkle
            className={flying ? 'anim-key-fly' : 'anim-key-pop'}
          />
          {flying && (
            <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold">
              Added to Inventory ✓
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${gem.pillClass}`}>
            {gem.name}
          </span>
          <p className="text-base font-bold text-slate-900">
            Congratulations! You discovered the {gem.name}.
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Unlocked from <strong>{chapterTitle}</strong>.{' '}
            {remaining > 0
              ? `Collect ${remaining} more ${remaining === 1 ? 'key' : 'keys'} to open your ${subject.name} Treasure.`
              : `Every gemstone key is now collected — unlock your ${subject.name} Treasure!`}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-left">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Key Inventory</span>
            <span className="font-bold tabular-nums text-purple-700">
              {keysCollected}/{totalUnits} Collected
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${pct}%`,
                background: 'linear-gradient(90deg, #7C3AED, #EC4899, #FBBF24)',
              }}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
};
