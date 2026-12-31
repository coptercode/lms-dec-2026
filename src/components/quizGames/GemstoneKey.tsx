import React from 'react';
import { KeyGemId } from '../../types/treasureHunt';
import { GEM_KEYS } from '../../data/treasureHuntThemes';

interface GemstoneKeyProps {
  gemId: KeyGemId;
  size?: number;
  locked?: boolean;
  sparkle?: boolean;
  className?: string;
}

export const GemstoneKey: React.FC<GemstoneKeyProps> = ({
  gemId,
  size = 44,
  locked = false,
  sparkle = false,
  className = '',
}) => {
  const gem = GEM_KEYS[gemId];
  const gradId = `gold-shaft-${gemId}-${locked ? 'l' : 'u'}`;
  const gemGradId = `gem-fill-${gemId}-${locked ? 'l' : 'u'}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 ${locked ? 'grayscale opacity-50' : ''} ${className}`}
      style={
        !locked && sparkle
          ? { filter: `drop-shadow(0 0 6px ${gem.glowRgba})` }
          : undefined
      }
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={locked ? '#cbd5e1' : '#FEF08A'} />
          <stop offset="45%" stopColor={locked ? '#94a3b8' : '#FBBF24'} />
          <stop offset="100%" stopColor={locked ? '#64748b' : '#B45309'} />
        </linearGradient>
        <linearGradient id={gemGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={locked ? '#cbd5e1' : gem.gemLight} />
          <stop offset="55%" stopColor={locked ? '#94a3b8' : gem.gemHex} />
          <stop offset="100%" stopColor={locked ? '#475569' : gem.gemDark} />
        </linearGradient>
      </defs>

      <g transform="rotate(-38 32 32)">
        {/* Golden bow (ornate circular head) */}
        <circle
          cx="20"
          cy="32"
          r="12"
          fill={`url(#${gradId})`}
          stroke={locked ? '#475569' : '#92400E'}
          strokeWidth="2"
        />
        <circle
          cx="20"
          cy="32"
          r="8"
          fill={locked ? '#64748b' : '#451A03'}
          opacity="0.28"
        />

        {/* Faceted gemstone inset */}
        <polygon
          points="20,24.5 26.5,32 20,39.5 13.5,32"
          fill={`url(#${gemGradId})`}
          stroke={locked ? '#e2e8f0' : '#FEF9C3'}
          strokeWidth="1.2"
        />
        <polygon
          points="20,26 23.5,32 20,32"
          fill="rgba(255,255,255,0.55)"
        />

        {/* Metallic collar */}
        <rect
          x="30"
          y="27.5"
          width="4"
          height="9"
          rx="1.5"
          fill={`url(#${gradId})`}
          stroke={locked ? '#475569' : '#92400E'}
          strokeWidth="1.4"
        />

        {/* Shaft */}
        <rect
          x="33"
          y="29.5"
          width="22"
          height="5"
          rx="2"
          fill={`url(#${gradId})`}
          stroke={locked ? '#475569' : '#92400E'}
          strokeWidth="1.4"
        />

        {/* Key teeth */}
        <rect
          x="44"
          y="34"
          width="4"
          height="7"
          rx="1"
          fill={`url(#${gradId})`}
          stroke={locked ? '#475569' : '#92400E'}
          strokeWidth="1.2"
        />
        <rect
          x="50"
          y="34"
          width="4"
          height="9"
          rx="1"
          fill={`url(#${gradId})`}
          stroke={locked ? '#475569' : '#92400E'}
          strokeWidth="1.2"
        />
      </g>

      {/* Sparkle glints when unlocked */}
      {!locked && sparkle && (
        <>
          <g className="qg-sparkle" transform="translate(47 13)">
            <path d="M0 -6 L1.5 -1.5 L6 0 L1.5 1.5 L0 6 L-1.5 1.5 L-6 0 L-1.5 -1.5 Z" fill="#FEF08A" />
          </g>
          <g className="qg-sparkle" style={{ animationDelay: '0.8s' }} transform="translate(14 14)">
            <path d="M0 -4 L1 -1 L4 0 L1 1 L0 4 L-1 1 L-4 0 L-1 -1 Z" fill="#FFFFFF" />
          </g>
        </>
      )}
    </svg>
  );
};
