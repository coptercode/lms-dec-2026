import React from 'react';
import type { TeacherProfile } from '@lms/shared';

export const BrandMark: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
    <rect width="40" height="40" rx="12" fill="#55B3A7" />
    <path
      d="M11 14.5C11 13.6716 11.6716 13 12.5 13H17.5C18.8807 13 20 14.1193 20 15.5V27.5C20 26.6716 19.3284 26 18.5 26H12.5C11.6716 26 11 25.3284 11 24.5V14.5Z"
      fill="#FFFFFF"
    />
    <path
      d="M29 14.5C29 13.6716 28.3284 13 27.5 13H22.5C21.1193 13 20 14.1193 20 15.5V27.5C20 26.6716 20.6716 26 21.5 26H27.5C28.3284 26 29 25.3284 29 24.5V14.5Z"
      fill="#F5BD08"
    />
    <circle cx="20" cy="10" r="2.2" fill="#FF7163" />
  </svg>
);

export const TutorMascotIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="22" fill="#EBF6F4" />
    <path d="M14 17L19 11L22 16H26L29 11L34 17V30C34 35.5228 29.5228 40 24 40C18.4772 40 14 35.5228 14 30V17Z" fill="#55B3A7" />
    <path d="M18 30C18 26.6863 20.6863 24 24 24C27.3137 24 30 26.6863 30 30C30 33.866 27.3137 37 24 37C20.6863 37 18 33.866 18 30Z" fill="#FFFFFF" />
    <circle cx="19" cy="21" r="4.5" fill="#FFFFFF" />
    <circle cx="29" cy="21" r="4.5" fill="#FFFFFF" />
    <circle cx="19.5" cy="21" r="2" fill="#19162F" />
    <circle cx="28.5" cy="21" r="2" fill="#19162F" />
    <circle cx="20.2" cy="20.3" r="0.7" fill="#FFFFFF" />
    <circle cx="29.2" cy="20.3" r="0.7" fill="#FFFFFF" />
    <path d="M22 24.5L24 27.5L26 24.5H22Z" fill="#F5BD08" />
    <path d="M15 9.5L24 6L33 9.5L24 13L15 9.5Z" fill="#19162F" />
    <path d="M31.5 10.5V15" stroke="#FF7163" strokeWidth="2" strokeLinecap="round" />
    <circle cx="31.5" cy="15.8" r="1.4" fill="#FF7163" />
  </svg>
);

export const ComputerScienceArt: React.FC<{ className?: string }> = ({ className = 'w-full h-full' }) => (
  <svg viewBox="0 0 320 220" fill="none" className={className} aria-hidden="true">
    <rect width="320" height="220" fill="#EBF6F4" />
    <circle cx="268" cy="48" r="24" fill="#F5BD08" fillOpacity="0.28" />
    <circle cx="56" cy="176" r="18" fill="#F5B5BE" fillOpacity="0.55" />
    <rect x="64" y="42" width="192" height="122" rx="14" fill="#19162F" />
    <rect x="76" y="54" width="168" height="98" rx="8" fill="#FFFFFF" />
    <rect x="88" y="68" width="52" height="8" rx="4" fill="#55B3A7" />
    <rect x="148" y="68" width="34" height="8" rx="4" fill="#F5BD08" />
    <rect x="102" y="86" width="84" height="8" rx="4" fill="#FF7163" />
    <rect x="102" y="104" width="60" height="8" rx="4" fill="#F5B5BE" />
    <rect x="170" y="104" width="48" height="8" rx="4" fill="#55B3A7" fillOpacity="0.55" />
    <rect x="88" y="122" width="112" height="8" rx="4" fill="#19162F" fillOpacity="0.16" />
    <path d="M46 168H274L262 184C260.4 186.2 257.8 187.5 255 187.5H65C62.2 187.5 59.6 186.2 58 184L46 168Z" fill="#55B3A7" />
    <rect x="136" y="168" width="48" height="6" rx="3" fill="#FFFFFF" fillOpacity="0.7" />
    <rect x="218" y="34" width="56" height="44" rx="10" fill="#FF7163" />
    <path d="M236 49L229 56L236 63" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M256 49L263 56L256 63" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M249 46L243 66" stroke="#F5BD08" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

export const StudioArtSvg: React.FC<{ className?: string }> = ({ className = 'w-full h-full' }) => (
  <svg viewBox="0 0 320 220" fill="none" className={className} aria-hidden="true">
    <rect width="320" height="220" fill="#FDF0F2" />
    <circle cx="72" cy="54" r="22" fill="#F5BD08" fillOpacity="0.3" />
    <circle cx="256" cy="170" r="26" fill="#55B3A7" fillOpacity="0.22" />
    <rect x="64" y="46" width="110" height="132" rx="14" fill="#FFFFFF" />
    <circle cx="119" cy="100" r="30" fill="#FF7163" />
    <path d="M84 150L116 112L144 138L162 122V156H84V150Z" fill="#55B3A7" />
    <path d="M222 162C190 162 168 140 168 112C168 84 192 64 222 64C250 64 272 80 272 104C272 119 258 124 248 124C240 124 236 128 236 135C236 141 244 146 242 154C240 160 232 162 222 162Z" fill="#F5BD08" />
    <circle cx="195" cy="96" r="10" fill="#FF7163" />
    <circle cx="222" cy="84" r="10" fill="#55B3A7" />
    <circle cx="246" cy="98" r="9" fill="#F5B5BE" />
    <circle cx="198" cy="126" r="9" fill="#19162F" />
    <rect x="206" y="138" width="10" height="58" rx="5" transform="rotate(-32 206 138)" fill="#19162F" />
    <path d="M199 130L210 124L214 140L202 146L199 130Z" fill="#FF7163" />
  </svg>
);

const AVATAR_CONFIG: Record<
  TeacherProfile['avatarKey'] | 'maya' | 'admin',
  { bg: string; skin: string; hair: string; shirt: string; accent?: string; initials: string }
> = {
  maya: { bg: '#EBF6F4', skin: '#E9B490', hair: '#19162F', shirt: '#FF7163', initials: 'ML' },
  rivera: { bg: '#FFF8E1', skin: '#D99E76', hair: '#2B1F2E', shirt: '#55B3A7', initials: 'ER' },
  okonkwo: { bg: '#EBF6F4', skin: '#8D5B3C', hair: '#19162F', shirt: '#F5BD08', initials: 'DO' },
  patel: { bg: '#FDF0F2', skin: '#C98C63', hair: '#19162F', shirt: '#55B3A7', initials: 'AP' },
  chen: { bg: '#FFF1EF', skin: '#ECC09B', hair: '#19162F', shirt: '#FF7163', initials: 'LC' },
  brooks: { bg: '#EBF6F4', skin: '#F0C7A8', hair: '#7D4E32', shirt: '#F5B5BE', initials: 'HB' },
  santos: { bg: '#FDF0F2', skin: '#D89F79', hair: '#19162F', shirt: '#F5BD08', initials: 'SS' },
  admin: { bg: '#FFF1EF', skin: '#ECC1A2', hair: '#4A4358', shirt: '#19162F', initials: 'CB' },
};

export const FlatAvatar: React.FC<{
  avatarKey: TeacherProfile['avatarKey'] | 'maya' | 'admin';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ avatarKey, size = 'md', className = '' }) => {
  const cfg = AVATAR_CONFIG[avatarKey] || AVATAR_CONFIG.maya;
  const dim = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11';
  return (
    <div
      className={`${dim} rounded-full overflow-hidden shrink-0 border border-[#19162F]/[0.06] ${className}`}
      style={{ backgroundColor: cfg.bg }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
        <circle cx="32" cy="32" r="32" fill={cfg.bg} />
        <path d="M12 64C12 50 21 43 32 43C43 43 52 50 52 64H12Z" fill={cfg.shirt} />
        <rect x="27" y="36" width="10" height="10" rx="5" fill={cfg.skin} />
        <circle cx="32" cy="27" r="12" fill={cfg.skin} />
        <path
          d="M20 26C20 17.5 25.5 13 32 13C38.5 13 44 17.5 44 26C41.5 21 37.5 19.5 32 19.5C26.5 19.5 22.5 21 20 26Z"
          fill={cfg.hair}
        />
        <circle cx="28" cy="28" r="1.4" fill="#19162F" />
        <circle cx="36" cy="28" r="1.4" fill="#19162F" />
        <path d="M28.5 32.5C29.8 34 34.2 34 35.5 32.5" stroke="#19162F" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </div>
  );
};
