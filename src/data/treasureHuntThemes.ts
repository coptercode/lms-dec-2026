import {
  AdventureClass,
  AdventureSubjectId,
  BoardKey,
  KeyGemId,
  SubjectThemeConfig,
} from '../types/treasureHunt';

export const QUIZ_COLORS = {
  purple: '#7C3AED',
  blue: '#3B82F6',
  cyan: '#06B6D4',
  emerald: '#10B981',
  gold: '#FBBF24',
  orange: '#F97316',
  pink: '#EC4899',
  ruby: '#EF4444',
} as const;

export const GEM_KEYS: Record<
  KeyGemId,
  {
    id: KeyGemId;
    name: string;
    gemHex: string;
    gemLight: string;
    gemDark: string;
    glowRgba: string;
    pillClass: string;
  }
> = {
  ruby: {
    id: 'ruby',
    name: 'Ruby Key',
    gemHex: '#EF4444',
    gemLight: '#FCA5A5',
    gemDark: '#991B1B',
    glowRgba: 'rgba(239, 68, 68, 0.45)',
    pillClass: 'bg-red-500/15 text-red-700 border-red-300',
  },
  sapphire: {
    id: 'sapphire',
    name: 'Sapphire Key',
    gemHex: '#3B82F6',
    gemLight: '#93C5FD',
    gemDark: '#1E40AF',
    glowRgba: 'rgba(59, 130, 246, 0.45)',
    pillClass: 'bg-blue-500/15 text-blue-700 border-blue-300',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Key',
    gemHex: '#10B981',
    gemLight: '#6EE7B7',
    gemDark: '#065F46',
    glowRgba: 'rgba(16, 185, 129, 0.45)',
    pillClass: 'bg-emerald-500/15 text-emerald-700 border-emerald-300',
  },
  amethyst: {
    id: 'amethyst',
    name: 'Amethyst Key',
    gemHex: '#7C3AED',
    gemLight: '#C4B5FD',
    gemDark: '#4C1D95',
    glowRgba: 'rgba(124, 58, 237, 0.45)',
    pillClass: 'bg-purple-500/15 text-purple-700 border-purple-300',
  },
  topaz: {
    id: 'topaz',
    name: 'Topaz Key',
    gemHex: '#F97316',
    gemLight: '#FDE68A',
    gemDark: '#B45309',
    glowRgba: 'rgba(251, 191, 36, 0.5)',
    pillClass: 'bg-amber-500/15 text-amber-800 border-amber-300',
  },
};

export const GEM_SEQUENCE: KeyGemId[] = [
  'ruby',
  'sapphire',
  'emerald',
  'amethyst',
  'topaz',
];

export const SUBJECT_THEMES: Record<AdventureSubjectId, SubjectThemeConfig> = {
  chemistry: {
    id: 'chemistry',
    name: 'Chemistry',
    themeName: 'Magical Laboratory',
    tagline: 'Mix reactions across glowing potion vaults and crystal benches.',
    iconKey: 'flask',
    primaryHex: '#7C3AED',
    secondaryHex: '#EC4899',
    glowRgba: 'rgba(124, 58, 237, 0.35)',
    cardGradient: 'linear-gradient(135deg, #2e1065 0%, #7C3AED 55%, #EC4899 100%)',
    bannerGradient: 'linear-gradient(135deg, #3b0764 0%, #6d28d9 52%, #db2777 100%)',
    mapGradient: 'linear-gradient(160deg, #1e1038 0%, #3b1768 48%, #581c5f 100%)',
    pathBase: 'rgba(255,255,255,0.26)',
    pathGlow: '#FBBF24',
    badgeText: 'Grand Alchemist Badge',
    trophyTitle: 'Crystal Crucible Trophy',
    accentPillClass: 'bg-purple-500/15 text-purple-700 border-purple-300',
  },
  physics: {
    id: 'physics',
    name: 'Physics',
    themeName: 'Space Exploration',
    tagline: 'Pilot through planetary orbits, nebulae and magnetic starfields.',
    iconKey: 'rocket',
    primaryHex: '#3B82F6',
    secondaryHex: '#06B6D4',
    glowRgba: 'rgba(6, 182, 212, 0.38)',
    cardGradient: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 55%, #06B6D4 100%)',
    bannerGradient: 'linear-gradient(135deg, #0c1445 0%, #1e40af 50%, #0891b2 100%)',
    mapGradient: 'linear-gradient(160deg, #090e26 0%, #172554 52%, #0e3a5c 100%)',
    pathBase: 'rgba(186,230,253,0.28)',
    pathGlow: '#06B6D4',
    badgeText: 'Starlight Navigator Badge',
    trophyTitle: 'Orbital Beacon Trophy',
    accentPillClass: 'bg-cyan-500/15 text-cyan-700 border-cyan-300',
  },
  mathematics: {
    id: 'mathematics',
    name: 'Mathematics',
    themeName: 'Puzzle Island',
    tagline: 'Cross geometric bridges and floating polyhedra to solve the island.',
    iconKey: 'compass',
    primaryHex: '#F97316',
    secondaryHex: '#FBBF24',
    glowRgba: 'rgba(249, 115, 22, 0.36)',
    cardGradient: 'linear-gradient(135deg, #0c4a6e 0%, #06B6D4 48%, #F97316 100%)',
    bannerGradient: 'linear-gradient(135deg, #075985 0%, #0284c7 45%, #ea580c 100%)',
    mapGradient: 'linear-gradient(160deg, #0b3c5d 0%, #0e7490 52%, #b45309 100%)',
    pathBase: 'rgba(254,243,199,0.32)',
    pathGlow: '#FBBF24',
    badgeText: 'Master Strategist Badge',
    trophyTitle: 'Golden Prism Trophy',
    accentPillClass: 'bg-orange-500/15 text-orange-700 border-orange-300',
  },
  biology: {
    id: 'biology',
    name: 'Biology',
    themeName: 'Forest Adventure',
    tagline: 'Explore glowing waterfalls, fern canopies and living ecosystems.',
    iconKey: 'leaf',
    primaryHex: '#10B981',
    secondaryHex: '#06B6D4',
    glowRgba: 'rgba(16, 185, 129, 0.36)',
    cardGradient: 'linear-gradient(135deg, #064e3b 0%, #10B981 58%, #06B6D4 100%)',
    bannerGradient: 'linear-gradient(135deg, #022c22 0%, #047857 52%, #0891b2 100%)',
    mapGradient: 'linear-gradient(160deg, #06372a 0%, #065f46 50%, #155e75 100%)',
    pathBase: 'rgba(209,250,229,0.3)',
    pathGlow: '#FBBF24',
    badgeText: 'Biotic Explorer Badge',
    trophyTitle: 'Emerald Canopy Trophy',
    accentPillClass: 'bg-emerald-500/15 text-emerald-700 border-emerald-300',
  },
  computer_science: {
    id: 'computer_science',
    name: 'Computer Science',
    themeName: 'Futuristic Digital World',
    tagline: 'Decrypt neon circuit portals and power up the core vault.',
    iconKey: 'cpu',
    primaryHex: '#7C3AED',
    secondaryHex: '#06B6D4',
    glowRgba: 'rgba(6, 182, 212, 0.42)',
    cardGradient: 'linear-gradient(135deg, #1e1b4b 0%, #7C3AED 50%, #06B6D4 100%)',
    bannerGradient: 'linear-gradient(135deg, #111827 0%, #4c1d95 50%, #0891b2 100%)',
    mapGradient: 'linear-gradient(160deg, #0f172a 0%, #2e1065 50%, #0e4a5e 100%)',
    pathBase: 'rgba(103,232,249,0.28)',
    pathGlow: '#EC4899',
    badgeText: 'Cyber Architect Badge',
    trophyTitle: 'Quantum Portal Trophy',
    accentPillClass: 'bg-purple-500/15 text-purple-700 border-purple-300',
  },
  history: {
    id: 'history',
    name: 'History',
    themeName: 'Ancient Civilization',
    tagline: 'Uncover temple inscriptions, monuments and royal archives.',
    iconKey: 'landmark',
    primaryHex: '#F97316',
    secondaryHex: '#EF4444',
    glowRgba: 'rgba(251, 191, 36, 0.4)',
    cardGradient: 'linear-gradient(135deg, #451a03 0%, #c2410c 52%, #FBBF24 100%)',
    bannerGradient: 'linear-gradient(135deg, #431407 0%, #b45309 50%, #dc2626 100%)',
    mapGradient: 'linear-gradient(160deg, #3b1706 0%, #78350f 52%, #991b1b 100%)',
    pathBase: 'rgba(254,240,138,0.32)',
    pathGlow: '#FBBF24',
    badgeText: 'Chronicle Keeper Badge',
    trophyTitle: 'Royal Temple Relic',
    accentPillClass: 'bg-amber-500/15 text-amber-800 border-amber-300',
  },
  geography: {
    id: 'geography',
    name: 'Geography',
    themeName: 'World Exploration',
    tagline: 'Chart alpine peaks, coral oceans and global landforms.',
    iconKey: 'mountain',
    primaryHex: '#3B82F6',
    secondaryHex: '#10B981',
    glowRgba: 'rgba(59, 130, 246, 0.36)',
    cardGradient: 'linear-gradient(135deg, #1e3a8a 0%, #3B82F6 48%, #10B981 100%)',
    bannerGradient: 'linear-gradient(135deg, #172554 0%, #2563eb 50%, #059669 100%)',
    mapGradient: 'linear-gradient(160deg, #0c2c52 0%, #1d4ed8 48%, #047857 100%)',
    pathBase: 'rgba(209,250,229,0.3)',
    pathGlow: '#FBBF24',
    badgeText: 'Atlas Voyager Badge',
    trophyTitle: 'Meridian Globe Trophy',
    accentPillClass: 'bg-blue-500/15 text-blue-700 border-blue-300',
  },
};

export const BOARD_OPTIONS: Array<{
  id: BoardKey;
  label: string;
  shortLabel: string;
  classes: AdventureClass[];
  supportsTamil: boolean;
}> = [
  { id: 'TN_STATE', label: 'Tamil Nadu State Board (Samacheer)', shortLabel: 'TN State Board', classes: [9, 10, 11, 12], supportsTamil: true },
  { id: 'CBSE', label: 'CBSE (NCERT)', shortLabel: 'CBSE', classes: [9, 10, 11, 12], supportsTamil: true },
  { id: 'ICSE', label: 'ICSE (CISCE Classes 9–10)', shortLabel: 'ICSE', classes: [9, 10], supportsTamil: false },
  { id: 'ISC', label: 'ISC (CISCE Classes 11–12)', shortLabel: 'ISC', classes: [11, 12], supportsTamil: false },
];

export const STREAM_OPTIONS_SENIOR = [
  'Science (Bio-Maths)',
  'Science (CS-Maths)',
  'Humanities & Social Sciences',
];
