import React from 'react';
import { Lock, Sparkles, Trophy } from 'lucide-react';
import { Badge, Button } from '../ui/Primitives';

interface TreasureChestProps {
  status: 'locked' | 'ready' | 'opened';
  remainingKeys: number;
  subjectName: string;
  onUnlock: () => void;
  onViewAchievement: () => void;
}

export const TreasureChest: React.FC<TreasureChestProps> = ({
  status,
  remainingKeys,
  subjectName,
  onUnlock,
  onViewAchievement,
}) => {
  const isOpened = status === 'opened';
  const isReady = status === 'ready';

  return (
    <div className="flex flex-col items-center text-center max-w-[210px] mx-auto">
      <div
        className={`relative p-2.5 rounded-2xl border-2 transition-all duration-300 ${
          isOpened
            ? 'bg-amber-400/20 border-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.55)]'
            : isReady
            ? 'bg-amber-500/20 border-amber-300 anim-chest-glow qg-float'
            : 'bg-white/10 border-white/25 backdrop-blur-[2px]'
        }`}
      >
        {/* Floating golden particles for ready & opened */}
        {(isReady || isOpened) && (
          <div className="absolute -inset-3 pointer-events-none" aria-hidden="true">
            <span className="absolute top-2 left-3 h-2 w-2 rounded-full bg-amber-300 qg-particle" />
            <span className="absolute top-4 right-2 h-1.5 w-1.5 rounded-full bg-pink-300 qg-particle" style={{ animationDelay: '0.6s' }} />
            <span className="absolute bottom-3 left-1 h-1.5 w-1.5 rounded-full bg-cyan-300 qg-particle" style={{ animationDelay: '1.1s' }} />
            <span className="absolute top-0 left-1/2 h-2 w-2 rounded-full bg-yellow-200 qg-particle" style={{ animationDelay: '1.5s' }} />
          </div>
        )}

        {/* Rich custom SVG Treasure Chest */}
        <svg viewBox="0 0 140 112" className="w-28 h-22 sm:w-32 sm:h-25" aria-hidden="true">
          <defs>
            <linearGradient id="tc-wood" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={status === 'locked' ? '#64748b' : '#92400E'} />
              <stop offset="50%" stopColor={status === 'locked' ? '#475569' : '#78350F'} />
              <stop offset="100%" stopColor={status === 'locked' ? '#334155' : '#451A03'} />
            </linearGradient>
            <linearGradient id="tc-gold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={status === 'locked' ? '#cbd5e1' : '#FEF08A'} />
              <stop offset="45%" stopColor={status === 'locked' ? '#94a3b8' : '#FBBF24'} />
              <stop offset="100%" stopColor={status === 'locked' ? '#64748b' : '#B45309'} />
            </linearGradient>
            <radialGradient id="tc-light" cx="50%" cy="60%" r="55%">
              <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#FBBF24" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Golden light rays when opened */}
          {isOpened && (
            <g>
              <ellipse cx="70" cy="52" rx="52" ry="34" fill="url(#tc-light)" />
              <polygon points="70,54 22,2 48,0" fill="#FEF08A" opacity="0.35" />
              <polygon points="70,54 92,0 118,2" fill="#FEF08A" opacity="0.35" />
              <polygon points="70,54 60,0 80,0" fill="#FFFFFF" opacity="0.32" />
            </g>
          )}

          {/* Animated Lid */}
          <g
            style={{
              transformOrigin: '70px 48px',
              transform: isOpened ? 'translateY(-16px) rotate(-18deg)' : 'rotate(0deg)',
              transition: 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <path
              d="M18 50 C18 20, 122 20, 122 50 Z"
              fill="url(#tc-wood)"
              stroke="url(#tc-gold)"
              strokeWidth="4.5"
            />
            {/* Decorative golden bands */}
            <rect x="38" y="24" width="9" height="26" fill="url(#tc-gold)" rx="2" />
            <rect x="93" y="24" width="9" height="26" fill="url(#tc-gold)" rx="2" />
            {/* Gems embedded in lid */}
            {status !== 'locked' && (
              <>
                <circle cx="56" cy="36" r="4" fill="#EC4899" stroke="#FEF08A" strokeWidth="1.2" />
                <circle cx="70" cy="31" r="4.5" fill="#06B6D4" stroke="#FEF08A" strokeWidth="1.2" />
                <circle cx="84" cy="36" r="4" fill="#10B981" stroke="#FEF08A" strokeWidth="1.2" />
              </>
            )}
          </g>

          {/* Spilling gemstones when opened */}
          {isOpened && (
            <g>
              <polygon points="48,46 56,36 64,46 56,52" fill="#EF4444" stroke="#FEF08A" strokeWidth="1" />
              <polygon points="62,48 70,34 78,48 70,54" fill="#06B6D4" stroke="#FFFFFF" strokeWidth="1" />
              <polygon points="76,46 84,36 92,46 84,52" fill="#7C3AED" stroke="#FEF08A" strokeWidth="1" />
              <circle cx="42" cy="48" r="4" fill="#FBBF24" />
              <circle cx="96" cy="48" r="4" fill="#10B981" />
            </g>
          )}

          {/* Chest Base */}
          <rect
            x="16"
            y="49"
            width="108"
            height="50"
            rx="8"
            fill="url(#tc-wood)"
            stroke="url(#tc-gold)"
            strokeWidth="4.5"
          />
          {/* Corner brackets & vertical gold straps */}
          <rect x="38" y="49" width="9" height="50" fill="url(#tc-gold)" />
          <rect x="93" y="49" width="9" height="50" fill="url(#tc-gold)" />
          <rect x="16" y="72" width="108" height="4" fill="url(#tc-gold)" opacity="0.65" />

          {/* Golden Padlock / Clasp */}
          <g transform="translate(56 54)">
            <rect
              x="0"
              y="0"
              width="28"
              height="26"
              rx="6"
              fill="url(#tc-gold)"
              stroke={status === 'locked' ? '#334155' : '#92400E'}
              strokeWidth="2"
            />
            {status === 'locked' ? (
              <>
                <circle cx="14" cy="11" r="3.5" fill="#1e293b" />
                <rect x="12.5" y="13" width="3" height="6" rx="1" fill="#1e293b" />
              </>
            ) : (
              <polygon points="14,6 20,13 14,20 8,13" fill={isOpened ? '#10B981' : '#EC4899'} />
            )}
          </g>
        </svg>
      </div>

      <div className="mt-2.5 space-y-1.5">
        <p className="text-xs font-bold text-white drop-shadow-sm">{subjectName} Treasure</p>
        {status === 'locked' && (
          <>
            <Badge tone="slate" className="bg-slate-900/70 text-slate-100 border-white/25">
              <Lock className="h-3 w-3" /> {remainingKeys} {remainingKeys === 1 ? 'key' : 'keys'} left
            </Badge>
            <div>
              <Button size="sm" variant="outline" disabled className="mt-1 bg-white/15 text-white/70 border-white/25">
                Unlock Treasure
              </Button>
            </div>
          </>
        )}
        {status === 'ready' && (
          <>
            <Badge tone="amber" className="bg-amber-400 text-amber-950 border-amber-200 font-semibold">
              <Sparkles className="h-3 w-3" /> Ready to Unlock!
            </Badge>
            <div>
              <Button
                size="sm"
                variant="outline"
                className="mt-1 bg-amber-400 hover:bg-amber-300 !text-amber-950 border-amber-300 font-semibold shadow-md"
                onClick={onUnlock}
              >
                Unlock Treasure
              </Button>
            </div>
          </>
        )}
        {status === 'opened' && (
          <>
            <Badge tone="green" className="bg-emerald-500 text-white border-emerald-300 font-semibold">
              <Trophy className="h-3 w-3" /> Opened!
            </Badge>
            <div>
              <Button
                size="sm"
                className="mt-1 bg-emerald-500 hover:bg-emerald-400 text-white border-emerald-300 font-semibold"
                onClick={onViewAchievement}
              >
                View Achievement
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
