export type Role =
  | "student"
  | "parent"
  | "teacher"
  | "coordinator"
  | "school_admin"
  | "content_admin"
  | "super_admin"
  | "support_agent"
  | "admin";

export interface User {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  roleLabel?: string;
  permissions?: string[];
  gradeLevel: string;
  avatarColor: string;
  status: string;
  mfaEnabled: boolean;
  mustChangePassword?: boolean;
  xp: number;
  streakDays: number;
  tenantId?: number;
  schoolId?: number;
  boardCode?: string;
  academicYear?: string;
  classLevel?: number | null;
  streamName?: string;
  sectionName?: string;
  createdAt?: string;
}

export interface Board {
  id: number;
  code: string;
  name: string;
  short_name: string;
  supportedClasses: number[];
  official_website?: string;
  description?: string;
}

export interface AcademicYear {
  id: number;
  code: string;
  label: string;
  start_date: string;
  end_date: string;
  is_current: number;
}

export interface CurriculumSelection {
  boardCode: string;
  academicYear: string;
  classLevel: number | "";
  streamName: string;
  subjectId: number | "";
  subjectName: string;
  chapterId: number | "";
  chapterTitle: string;
  topicId: number | "";
  topicTitle: string;
  isDemo?: boolean;
}

export interface LevelInfo {
  level: number;
  title: string;
  xp: number;
  progressPct: number;
  nextLevelXp: number;
}

export interface Badge {
  badge_code: string;
  badge_name: string;
  badge_desc: string;
  earned_at: string;
}

export interface Course {
  id: number;
  code: string;
  join_code: string;
  title: string;
  subtitle: string;
  description: string;
  subject: string;
  grade_band: string;
  cover_image: string;
  accent_color: string;
  teacher_id?: number;
  teacher_name?: string;
  total_lessons?: number;
  completed_lessons?: number;
  student_count?: number;
  is_enrolled?: number;
}

export interface Lesson {
  id: number;
  module_id: number;
  course_id: number;
  title: string;
  content: string;
  fun_fact: string;
  keyTakeaways: string[];
  est_minutes: number;
  isCompleted: boolean;
}

export interface CourseModule {
  id: number;
  course_id: number;
  title: string;
  summary: string;
  position: number;
  lessons: Lesson[];
}

export interface PodcastTurn {
  speaker: string;
  text: string;
}

export interface PodcastScript {
  provider: string;
  title: string;
  summary: string;
  turns: PodcastTurn[];
}

export interface VideoScene {
  title: string;
  caption: string;
  narration: string;
  objects?: { icon: string; label: string }[];
  diagramType?: string;
  labels?: string[];
  equation?: string;
  visualDescription?: string;
  animationInstructions?: string;
}

export interface StudyPack {
  provider: string;
  summary: string;
  whyItMatters: string;
  keyTerms: { term: string; definition: string }[];
  flashcards: { front: string; back: string }[];
  quiz: { question: string; options: string[]; correctIndex: number; explanation: string }[];
  curiosityPrompts: string[];
  generatedAt?: string;
}

export interface DocItem {
  id: number;
  title: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  sha256_hash: string;
  content?: string;
  course_id: number | null;
  course_title?: string;
  owner_id: number;
  owner_name?: string;
  visibility: "course" | "private";
  scan_status: "clean" | "flagged";
  scan_notes: string;
  audio_url: string | null;
  video_url: string | null;
  audioScript?: PodcastScript | null;
  videoScenes?: VideoScene[] | null;
  studyPack?: StudyPack | null;
  media_provider?: string | null;
  created_at: string;
  isMine: boolean;
  hasAudio?: boolean;
  hasVideo?: boolean;
  hasStudyPack?: boolean;
}
