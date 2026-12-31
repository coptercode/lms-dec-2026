export type AdventureSubjectId =
  | 'chemistry'
  | 'physics'
  | 'mathematics'
  | 'biology'
  | 'computer_science'
  | 'history'
  | 'geography';

export type BoardKey = 'TN_STATE' | 'CBSE' | 'ICSE' | 'ISC';
export type AdventureClass = 9 | 10 | 11 | 12;
export type KeyGemId = 'ruby' | 'sapphire' | 'emerald' | 'amethyst' | 'topaz';

export type CheckpointStatus =
  | 'locked'
  | 'available'
  | 'in_progress'
  | 'failed'
  | 'completed';

export type TreasureChestStatus = 'locked' | 'ready' | 'opened';

export interface QuizQuestionData {
  id: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  topicTag: string;
}

export interface AdventureUnit {
  id: string;
  unitNumber: number;
  chapterCode: string;
  title: string;
  shortTitle: string;
  description: string;
  durationMin: number;
  gemId: KeyGemId;
  keyLabel: string;
  learningRouteParams?: {
    subjectId: string;
    chapterId: string;
    topicId?: string;
  };
  questions: QuizQuestionData[];
}

export interface SubjectThemeConfig {
  id: AdventureSubjectId;
  name: string;
  themeName: string;
  tagline: string;
  iconKey: 'flask' | 'rocket' | 'compass' | 'leaf' | 'cpu' | 'landmark' | 'mountain';
  primaryHex: string;
  secondaryHex: string;
  glowRgba: string;
  cardGradient: string;
  bannerGradient: string;
  mapGradient: string;
  pathBase: string;
  pathGlow: string;
  badgeText: string;
  trophyTitle: string;
  accentPillClass: string;
}

export interface AdventureSubject extends SubjectThemeConfig {
  supportedClasses: AdventureClass[];
  streams: string[];
  /** Representative sample chapter titles keyed by board for Classes 9–12 visual demo */
  boardSampleChapters: Record<BoardKey, Partial<Record<AdventureClass, string[]>>>;
  units: AdventureUnit[];
}

export interface UnitProgress {
  status: CheckpointStatus;
  learningCompleted: boolean;
  bestScore: number | null;
  lastScore: number | null;
  attempts: number;
  keyCollected: boolean;
  inProgressAnswers: Record<string, number>;
  inProgressMarked: string[];
  inProgressIndex: number;
  lastAnswers: Record<string, number>;
}

export interface SubjectAdventureProgress {
  units: Record<string, UnitProgress>;
  treasureOpened: boolean;
  started: boolean;
  openedAt?: string;
}

export type AllTreasureProgress = Record<AdventureSubjectId, SubjectAdventureProgress>;

export interface QuizAttemptResult {
  subjectId: AdventureSubjectId;
  unitId: string;
  unitNumber: number;
  unitTitle: string;
  gemId: KeyGemId;
  keyLabel: string;
  scorePct: number;
  correctCount: number;
  incorrectCount: number;
  totalQuestions: number;
  passed: boolean;
  isFirstKey: boolean;
  answers: Record<string, number>;
  questions: QuizQuestionData[];
}
