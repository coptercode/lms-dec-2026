import React from 'react';
import { AdventureSubjectId } from '../../types/treasureHunt';

interface SubjectSceneSvgProps {
  subjectId: AdventureSubjectId;
  variant?: 'card' | 'map';
}

export const SubjectSceneSvg: React.FC<SubjectSceneSvgProps> = ({
  subjectId,
  variant = 'card',
}) => {
  const isMap = variant === 'map';
  const cls = isMap
    ? 'absolute inset-0 w-full h-full pointer-events-none select-none opacity-45'
    : 'w-full h-full';

  if (subjectId === 'chemistry') {
    return (
      <svg viewBox="0 0 360 140" className={cls} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="chem-glow" cx="72%" cy="42%" r="50%">
            <stop offset="0%" stopColor="#EC4899" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="360" height="140" fill="url(#chem-glow)" />
        {/* Floating crystals */}
        <polygon points="48,26 62,48 48,74 34,48" fill="#06B6D4" opacity="0.7" />
        <polygon points="48,26 62,48 48,48" fill="#A5F3FC" opacity="0.6" />
        <polygon points="315,28 331,52 315,82 299,52" fill="#FBBF24" opacity="0.65" />
        {/* Glowing flask */}
        <g transform="translate(215 26)">
          <rect x="24" y="0" width="18" height="28" rx="3" fill="rgba(255,255,255,0.22)" stroke="#E9D5FF" strokeWidth="2" />
          <path d="M24 28 L6 72 C2 82 8 92 18 92 L48 92 C58 92 64 82 60 72 L42 28 Z" fill="rgba(255,255,255,0.16)" stroke="#E9D5FF" strokeWidth="2" />
          <path d="M13 62 L53 62 L58 76 C60 84 55 88 47 88 L19 88 C11 88 6 84 8 76 Z" fill="#EC4899" opacity="0.88" />
          <circle cx="26" cy="74" r="4" fill="#FDE68A" />
          <circle cx="38" cy="52" r="3" fill="#67E8F9" />
          <circle cx="30" cy="40" r="2.2" fill="#FFFFFF" opacity="0.85" />
        </g>
        {/* Test tube */}
        <g transform="translate(155 48) rotate(-12)">
          <rect x="0" y="0" width="16" height="58" rx="8" fill="rgba(255,255,255,0.18)" stroke="#A5F3FC" strokeWidth="2" />
          <rect x="2" y="28" width="12" height="28" rx="6" fill="#06B6D4" opacity="0.9" />
        </g>
        {/* Hex molecular rings */}
        <g stroke="#FDE68A" fill="none" strokeWidth="1.5" opacity="0.45">
          <polygon points="95,62 112,72 112,92 95,102 78,92 78,72" />
          <polygon points="112,92 129,102 129,122 112,132 95,122 95,102" />
        </g>
      </svg>
    );
  }

  if (subjectId === 'physics') {
    return (
      <svg viewBox="0 0 360 140" className={cls} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="phy-nebula" cx="30%" cy="35%" r="55%">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="360" height="140" fill="url(#phy-nebula)" />
        {/* Starfield */}
        {[[34,26],[82,18],[132,42],[190,22],[288,18],[325,44],[60,108],[172,118],[254,108],[336,112]].map(([x,y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2.4 : 1.5} fill="#FEF9C3" opacity={0.85} />
        ))}
        {/* Ringed planet */}
        <g transform="translate(245 72)">
          <ellipse cx="0" cy="0" rx="56" ry="14" fill="none" stroke="#FBBF24" strokeWidth="3.5" opacity="0.7" transform="rotate(-14)" />
          <circle cx="0" cy="0" r="28" fill="#3B82F6" stroke="#93C5FD" strokeWidth="1.5" />
          <path d="M-24 -8 Q0 8 24 -6" fill="none" stroke="#06B6D4" strokeWidth="5" opacity="0.7" />
          <path d="M-20 12 Q0 22 20 10" fill="none" stroke="#7C3AED" strokeWidth="4" opacity="0.6" />
        </g>
        {/* Rocket */}
        <g transform="translate(92 66) rotate(-32)">
          <path d="M0 -24 C10 -12 10 10 10 18 L-10 18 C-10 10 -10 -12 0 -24 Z" fill="#F8FAFC" />
          <circle cx="0" cy="-4" r="4.5" fill="#06B6D4" />
          <polygon points="-10,12 -18,22 -10,20" fill="#EC4899" />
          <polygon points="10,12 18,22 10,20" fill="#EC4899" />
          <polygon points="-6,18 0,32 6,18" fill="#FBBF24" />
        </g>
        {/* Orbit arc */}
        <ellipse cx="140" cy="80" rx="125" ry="38" fill="none" stroke="#BAE6FD" strokeWidth="1.2" strokeDasharray="4 6" opacity="0.45" />
      </svg>
    );
  }

  if (subjectId === 'mathematics') {
    return (
      <svg viewBox="0 0 360 140" className={cls} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {/* Ocean & sky glow */}
        <path d="M0 108 Q90 96 180 108 T360 108 L360 140 L0 140 Z" fill="#0284C7" opacity="0.55" />
        {/* Floating geometric islands */}
        <polygon points="48,96 98,38 148,96" fill="#F97316" opacity="0.82" />
        <polygon points="98,38 148,96 98,96" fill="#FBBF24" opacity="0.72" />
        <polygon points="210,104 265,28 318,104" fill="#7C3AED" opacity="0.72" />
        <polygon points="265,28 318,104 265,104" fill="#EC4899" opacity="0.62" />
        {/* Curved bridge */}
        <path d="M126 88 Q175 56 226 88" fill="none" stroke="#FEF08A" strokeWidth="5" strokeLinecap="round" />
        {/* Polyhedron & compass */}
        <circle cx="178" cy="36" r="18" fill="none" stroke="#FEF08A" strokeWidth="2" strokeDasharray="3 4" />
        <polygon points="178,20 192,42 164,42" fill="#10B981" opacity="0.8" />
        <text x="26" y="34" fill="#FEF08A" fontSize="18" fontWeight="700" opacity="0.7">π</text>
        <text x="322" y="38" fill="#BAE6FD" fontSize="18" fontWeight="700" opacity="0.7">Σ</text>
      </svg>
    );
  }

  if (subjectId === 'biology') {
    return (
      <svg viewBox="0 0 360 140" className={cls} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {/* Waterfall */}
        <rect x="206" y="12" width="46" height="128" fill="#06B6D4" opacity="0.72" />
        <path d="M216 20 L216 128 M230 14 L230 132 M242 26 L242 128" stroke="#E0F2FE" strokeWidth="3" strokeDasharray="10 8" opacity="0.75" />
        {/* Forest canopy hills */}
        <ellipse cx="70" cy="128" rx="95" ry="52" fill="#047857" opacity="0.85" />
        <ellipse cx="308" cy="126" rx="88" ry="48" fill="#065F46" opacity="0.85" />
        {/* Lush botanical leaves */}
        <path d="M52 100 C40 52, 86 24, 114 58 C88 86, 68 96, 52 100 Z" fill="#10B981" opacity="0.9" />
        <path d="M108 110 C120 72, 162 56, 178 86 C152 104, 128 110, 108 110 Z" fill="#34D399" opacity="0.85" />
        <path d="M276 92 C278 46, 326 24, 344 58 C318 82, 296 90, 276 92 Z" fill="#10B981" opacity="0.88" />
        {/* Butterfly */}
        <g transform="translate(170 40)">
          <ellipse cx="-6" cy="0" rx="7" ry="4.5" fill="#FBBF24" transform="rotate(-22)" />
          <ellipse cx="6" cy="0" rx="7" ry="4.5" fill="#EC4899" transform="rotate(22)" />
        </g>
        {/* Firefly dots */}
        <circle cx="136" cy="36" r="3" fill="#FEF08A" />
        <circle cx="268" cy="40" r="2.5" fill="#FEF08A" />
      </svg>
    );
  }

  if (subjectId === 'computer_science') {
    return (
      <svg viewBox="0 0 360 140" className={cls} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {/* Neon circuits */}
        <g stroke="#06B6D4" strokeWidth="2" fill="none" opacity="0.7">
          <path d="M0 32 L78 32 L98 52 L160 52" />
          <path d="M0 98 L62 98 L82 78 L152 78" />
          <path d="M240 42 L292 42 L316 66 L360 66" />
          <path d="M248 96 L310 96 L328 114 L360 114" />
        </g>
        {[[78,32],[160,52],[152,78],[240,42],[248,96]].map(([x,y], i) => (
          <circle key={i} cx={x} cy={y} r="4.5" fill={i % 2 === 0 ? '#06B6D4' : '#EC4899'} />
        ))}
        {/* Digital portal */}
        <g transform="translate(200 70)">
          <circle cx="0" cy="0" r="44" fill="none" stroke="#7C3AED" strokeWidth="6" opacity="0.85" />
          <circle cx="0" cy="0" r="33" fill="none" stroke="#06B6D4" strokeWidth="3.5" strokeDasharray="10 6" />
          <circle cx="0" cy="0" r="22" fill="#EC4899" opacity="0.45" />
          <text x="-12" y="5" fill="#FFFFFF" fontSize="13" fontWeight="700">&lt;/&gt;</text>
        </g>
      </svg>
    );
  }

  if (subjectId === 'history') {
    return (
      <svg viewBox="0 0 360 140" className={cls} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {/* Sun halo */}
        <circle cx="268" cy="48" r="30" fill="#FBBF24" opacity="0.65" />
        {/* Ancient pyramids / temple towers */}
        <polygon points="40,122 104,42 168,122" fill="#F97316" opacity="0.82" />
        <polygon points="104,42 168,122 104,122" fill="#B45309" opacity="0.85" />
        {/* Gopuram / classical monument */}
        <g transform="translate(198 44)">
          <polygon points="34,0 64,78 4,78" fill="#EF4444" opacity="0.72" />
          <rect x="8" y="34" width="52" height="8" rx="1.5" fill="#FBBF24" />
          <rect x="2" y="54" width="64" height="8" rx="1.5" fill="#FBBF24" />
          <rect x="22" y="60" width="24" height="18" fill="#451A03" />
        </g>
        {/* Horizon sand dune */}
        <path d="M0 116 Q180 100 360 120 L360 140 L0 140 Z" fill="#78350F" opacity="0.8" />
      </svg>
    );
  }

  // Geography
  return (
    <svg viewBox="0 0 360 140" className={cls} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {/* Ocean waves */}
      <path d="M0 102 Q60 92 120 102 T240 102 T360 102 L360 140 L0 140 Z" fill="#06B6D4" opacity="0.72" />
      <path d="M0 116 Q60 108 120 116 T240 116 T360 116 L360 140 L0 140 Z" fill="#1D4ED8" opacity="0.65" />
      {/* Mountains */}
      <polygon points="28,108 92,30 156,108" fill="#10B981" opacity="0.9" />
      <polygon points="75,51 92,30 109,51 99,48 92,55 85,48" fill="#F8FAFC" />
      <polygon points="122,108 198,18 274,108" fill="#059669" opacity="0.88" />
      <polygon points="175,46 198,18 221,46 210,43 198,52 186,43" fill="#FFFFFF" />
      {/* Compass rose */}
      <g transform="translate(306 46)">
        <circle cx="0" cy="0" r="20" fill="rgba(255,255,255,0.16)" stroke="#FBBF24" strokeWidth="2" />
        <polygon points="0,-16 4,0 0,16 -4,0" fill="#FBBF24" />
        <polygon points="-16,0 0,-4 16,0 0,4" fill="#EF4444" />
      </g>
    </svg>
  );
};
