export type PortalRole = 'student' | 'teacher' | 'admin';

export type ChapterStatus = 'completed' | 'in-progress' | 'unlocked' | 'locked';

export type AssignmentStatus = 'pending' | 'submitted' | 'graded';

export type AttendanceStatus = 'present' | 'late' | 'excused' | 'absent';

export type AccentKey = 'teal' | 'coral' | 'yellow' | 'pink';

export interface TeacherProfile {
  id: string;
  name: string;
  roleTitle: string;
  department: string;
  email: string;
  officeHours: string;
  room: string;
  avatarKey: 'rivera' | 'okonkwo' | 'patel' | 'chen' | 'brooks' | 'santos';
  accent: AccentKey;
  bio: string;
}

export interface ChapterLesson {
  id: string;
  number: number;
  title: string;
  durationMinutes: number;
  status: ChapterStatus;
  summary: string;
  readingTime: string;
  keyConcepts: string[];
  sections: {
    heading: string;
    body: string;
  }[];
  sourceBook: string;
  pageRange: string;
  suggestedPrompts: string[];
}

export interface SubjectCourse {
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  gradeLevel: string;
  teacherId: string;
  accent: AccentKey;
  illustrationType: 'image' | 'svg';
  imageSrc?: string;
  svgKey?: 'cs' | 'art';
  nextClass: string;
  room: string;
  description: string;
  chapters: ChapterLesson[];
}

export interface AssignmentItem {
  id: string;
  subjectId: string;
  title: string;
  description: string;
  dueDate: string;
  points: number;
  status: AssignmentStatus;
  submittedNote?: string;
  submittedAt?: string;
  score?: number;
  feedback?: string;
  type: 'Worksheet' | 'Lab Report' | 'Essay' | 'Project' | 'Problem Set';
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AssessmentItem {
  id: string;
  subjectId: string;
  title: string;
  date: string;
  timeWindow: string;
  durationMinutes: number;
  format: 'Chapter Quiz' | 'Unit Test' | 'Lab Practical' | 'Midterm Review';
  status: 'upcoming' | 'completed';
  score?: number;
  totalPoints: number;
  questions: QuizQuestion[];
}

export interface AttendanceRecord {
  date: string;
  dayLabel: string;
  status: AttendanceStatus;
  note?: string;
}

export interface StudentRosterEntry {
  id: string;
  name: string;
  grade: string;
  homeroom: string;
  email: string;
  averageScore: number;
  attendanceRate: number;
  assignmentsCompleted: number;
  assignmentsTotal: number;
  todayAttendance: AttendanceStatus;
  accent: AccentKey;
  guardianEmail: string;
}

export interface MessageEntry {
  id: string;
  senderName: string;
  senderRole: string;
  text: string;
  timestamp: string;
  isSelf: boolean;
}

export interface MessageThread {
  id: string;
  participantName: string;
  participantRole: string;
  subjectTag: string;
  avatarKey: TeacherProfile['avatarKey'] | 'maya';
  unread: boolean;
  messages: MessageEntry[];
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  read: boolean;
  accent: AccentKey;
  targetPortal: PortalRole;
}

export interface TeacherSubmissionQueueItem {
  id: string;
  studentId: string;
  studentName: string;
  assignmentId: string;
  assignmentTitle: string;
  subjectId: string;
  submittedAt: string;
  workSummary: string;
  rubricScores: {
    accuracy: number;
    reasoning: number;
    clarity: number;
  };
  maxScore: number;
  status: 'awaiting-review' | 'graded';
  feedback: string;
}

export interface AdminActivityLog {
  id: string;
  title: string;
  detail: string;
  actor: string;
  timestamp: string;
}

export interface TutorCitation {
  title: string;
  section: string;
  pageRange: string;
}

export interface TutorMessage {
  id: string;
  role: 'student' | 'tutor';
  text: string;
  timestamp: string;
  citations?: TutorCitation[];
  followUpQuestions?: string[];
  error?: boolean;
}

export interface LmsState {
  activePortal: PortalRole;
  subjects: SubjectCourse[];
  assignments: AssignmentItem[];
  assessments: AssessmentItem[];
  teachers: TeacherProfile[];
  studentAttendance: AttendanceRecord[];
  roster: StudentRosterEntry[];
  gradingQueue: TeacherSubmissionQueueItem[];
  messages: MessageThread[];
  notifications: NotificationItem[];
  adminLogs: AdminActivityLog[];
  termName: string;
  academicYear: string;
  streakDays: number;
}
