export type UserRole =
  | 'student'
  | 'teacher'
  | 'parent'
  | 'coordinator'
  | 'school_admin'
  | 'reviewer'
  | 'super_admin'
  | 'support';

export type BoardId = 'TN_STATE' | 'CBSE' | 'ICSE' | 'ISC';
export type ClassLevel = 9 | 10 | 11 | 12;
export type Language = 'en' | 'ta';

export type ChapterStatus = 'completed' | 'in_progress' | 'unlocked' | 'locked';

export type OverrideStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'info_requested';

export type ContentLifecycle = 'Draft' | 'Review' | 'Approved' | 'Scheduled' | 'Published' | 'Archived';

export interface RoleDefinition {
  id: UserRole;
  label: string;
  labelTa: string;
  shortLabel: string;
  defaultUser: {
    id: string;
    name: string;
    email: string;
    phone: string;
    avatarInitials: string;
    school: string;
    board: BoardId;
    classLevel: ClassLevel;
    academicYear: string;
    title: string;
  };
  allowedModules: string[];
}

export interface BoardInfo {
  id: BoardId;
  name: string;
  shortName: string;
  nameTa: string;
  classes: ClassLevel[];
  assessmentStructure: string;
  gradingScale: string;
  subjectsByClass: Record<ClassLevel, string[]>;
}

export interface TopicItem {
  id: string;
  title: string;
  titleTa: string;
  durationMin: number;
  completed: boolean;
  videoProgressPct: number;
  masteryPct: number;
  bookmarked: boolean;
  inRevision: boolean;
  summary: string;
  summaryTa: string;
  keyPoints: string[];
  keyFormula?: string;
}

export interface ProgressionHistoryEntry {
  id: string;
  timestamp: string;
  event: string;
  score?: number;
  actor: string;
  note: string;
  status: 'unlocked' | 'locked' | 'pending' | 'approved' | 'rejected' | 'info_requested';
}

export interface ChapterItem {
  id: string;
  number: number;
  subjectId: string;
  title: string;
  titleTa: string;
  status: ChapterStatus;
  prerequisiteChapterId?: string;
  lockReason?: string;
  assessmentScore: number | null; // original score — NEVER modified by override
  threshold: number; // strictly > 70%
  overrideStatus: OverrideStatus;
  overrideId?: string;
  unlockedViaOverride?: boolean;
  overrideExplanation?: string;
  videoCompletionPct: number; // kept strictly separate from academic mastery!
  masteryPct: number;
  attempts: { id: string; date: string; score: number; durationMin: number }[];
  topics: TopicItem[];
  progressionHistory: ProgressionHistoryEntry[];
}

export interface SubjectItem {
  id: string;
  board: BoardId;
  classLevel: ClassLevel;
  code: string;
  name: string;
  nameTa: string;
  teacher: string;
  teacherEmail: string;
  syllabusCoveragePct: number;
  masteryPct: number;
  videoCompletionPct: number;
  totalChapters: number;
  completedChapters: number;
  nextClass: string;
  chapters: ChapterItem[];
}

export interface OverrideRequest {
  id: string;
  studentId: string;
  studentName: string;
  studentClass: string;
  board: BoardId;
  subjectId: string;
  subjectName: string;
  chapterId: string;
  chapterTitle: string;
  targetChapterId: string;
  targetChapterTitle: string;
  originalScore: number; // Read-only, never mutated!
  requiredThreshold: number;
  previousAttempts: { date: string; score: number }[];
  topicMasteryPct: number;
  assignmentScorePct: number;
  attendancePct: number;
  overallPerformancePct: number;
  requestedBy: string;
  requestedRole: 'student' | 'teacher';
  requestedAt: string;
  reason: string;
  supportingEvidence: string;
  status: Exclude<OverrideStatus, 'none'>;
  decisionBy?: string;
  decisionAt?: string;
  decisionReason?: string;
  auditHistory: { timestamp: string; actor: string; action: string; detail: string }[];
}

export type QuestionType =
  | 'mcq'
  | 'multi_select'
  | 'fill_blank'
  | 'matching'
  | 'numerical'
  | 'short_answer'
  | 'long_answer';

export interface QuestionItem {
  id: string;
  type: QuestionType;
  prompt: string;
  marks: number;
  options?: string[];
  matchingPairs?: { left: string; right: string }[];
  correctAnswer: string | string[] | Record<string, string>;
  unit?: string;
  explanation: string;
  topicTag: string;
}

export interface AssessmentItem {
  id: string;
  title: string;
  subjectId: string;
  subjectName: string;
  chapterId: string;
  chapterTitle: string;
  board: BoardId;
  classLevel: ClassLevel;
  type: 'Chapter Gate' | 'Unit Test' | 'Term Exam' | 'Practice Quiz';
  durationMin: number;
  totalMarks: number;
  thresholdPct: number;
  dueDate: string;
  graded: boolean;
  aiRestricted: boolean;
  status: 'Not Started' | 'In Progress' | 'Completed';
  scorePct?: number;
  questions: QuestionItem[];
}

export interface AssignmentItem {
  id: string;
  title: string;
  subject: string;
  chapter: string;
  type: 'Assignment' | 'Group Project' | 'Practical Record';
  dueDate: string;
  maxMarks: number;
  obtainedMarks?: number;
  status: 'Not Started' | 'Draft' | 'Submitted' | 'Graded';
  instructions: string;
  references: string[];
  feedback?: string;
  submittedFile?: string;
}

export interface NotificationItem {
  id: string;
  category:
    | 'Upcoming Classes'
    | 'Assignment Deadlines'
    | 'Examination Reminders'
    | 'Published Results'
    | 'Chapter Unlocks'
    | 'Override Approvals'
    | 'Teacher Feedback'
    | 'Attendance Alerts'
    | 'Announcements';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  severity: 'info' | 'success' | 'warning' | 'error';
  route?: string;
}

export interface MediaAsset {
  id: string;
  title: string;
  contentType:
    | 'Notes'
    | 'PDF'
    | 'Presentation'
    | 'Document'
    | 'Image'
    | 'Audio'
    | 'Video'
    | 'Worksheet'
    | 'Lab Manual'
    | 'Interactive Resource';
  board: BoardId;
  classLevel: ClassLevel;
  subject: string;
  chapter: string;
  topic: string;
  language: 'English' | 'Tamil' | 'Bilingual';
  version: string;
  sizeLabel: string;
  uploadedBy: string;
  updatedAt: string;
  downloadPermitted: boolean;
  archived: boolean;
  tags: string[];
  lifecycle: ContentLifecycle;
  aiGenerated?: boolean;
  sourceVerified?: boolean;
}

export interface SupportTicket {
  id: string;
  subject: string;
  requesterName: string;
  maskedEmail: string;
  maskedPhone: string;
  school: string;
  role: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Open' | 'In Progress' | 'Awaiting Approval' | 'Resolved';
  accessApproval: 'Not Requested' | 'Pending' | 'Approved' | 'Expired';
  assignedTo: string;
  createdAt: string;
  category: string;
  description: string;
  resolutionNotes?: string;
}

export interface NavItem {
  id: string;
  label: string;
  labelTa?: string;
  icon: string;
  group?: string;
  badge?: string | number;
}
