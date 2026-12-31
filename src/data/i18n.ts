import { Language } from '../types/lms';

const dict: Record<string, { en: string; ta: string }> = {
  dashboard: { en: 'Dashboard', ta: 'முகப்பு பலகை' },
  subjects: { en: 'Subjects & Chapters', ta: 'பாடங்கள் & அத்தியாயங்கள்' },
  aiTutor: { en: 'AI Tutor', ta: 'AI ஆசிரியர்' },
  assessments: { en: 'Assessments & Exams', ta: 'மதிப்பீடுகள் & தேர்வுகள்' },
  assignments: { en: 'Assignments & Projects', ta: 'பணிகள் & திட்டங்கள்' },
  liveClass: { en: 'Live Classes', ta: 'நேரலை வகுப்புகள்' },
  timetable: { en: 'Timetable', ta: 'நேர அட்டவணை' },
  attendance: { en: 'Attendance', ta: 'வருகைப்பதிவு' },
  planner: { en: 'Study Planner', ta: 'படிப்பு திட்டம்' },
  flashcards: { en: 'Flashcards', ta: 'நினைவு அட்டைகள்' },
  mistakes: { en: 'Mistake Notebook', ta: 'தவறு குறிப்பேடு' },
  revision: { en: 'Revision Schedule', ta: 'திருப்புதல் அட்டவணை' },
  analytics: { en: 'Analytics & Reports', ta: 'பகுப்பாய்வு & அறிக்கைகள்' },
  library: { en: 'Content & Media Library', ta: 'உள்ளடக்க நூலகம்' },
  notifications: { en: 'Notifications', ta: 'அறிவிப்புகள்' },
  settings: { en: 'Account & Settings', ta: 'கணக்கு & அமைப்புகள்' },
  billing: { en: 'Subscription & Payments', ta: 'சந்தா & கட்டணம்' },
  videoStudio: { en: 'AI Video Studio', ta: 'AI வீடியோ ஸ்டுடியோ' },
  overrides: { en: 'Faculty Overrides', ta: 'ஆசிரியர் விலக்கு ஒப்புதல்' },
  continueLearning: { en: 'Continue Learning', ta: 'கற்றலைத் தொடரவும்' },
  lowBandwidth: { en: 'Low Bandwidth', ta: 'குறைந்த இணைய வேகம்' },
  searchPlaceholder: { en: 'Search chapters, topics, assessments, resources...', ta: 'அத்தியாயங்கள், தலைப்புகள், தேர்வுகளைத் தேடவும்...' },
  signOut: { en: 'Sign Out', ta: 'வெளியேறு' },
  quickActions: { en: 'Quick Actions', ta: 'விரைவு செயல்கள்' },
  progressionRule: { en: 'Chapter Progression Rule: Strictly > 70% unlocks the next chapter', ta: 'அத்தியாய முன்னேற்ற விதி: 70%-க்கு மேல் பெற்றால் மட்டுமே அடுத்த அத்தியாயம் திறக்கும்' },
  locked: { en: 'Locked', ta: 'பூட்டப்பட்டது' },
  unlocked: { en: 'Unlocked', ta: 'திறக்கப்பட்டது' },
  completed: { en: 'Completed', ta: 'முடிந்தது' },
  inProgress: { en: 'In Progress', ta: 'நடைபெறுகிறது' },
  mySubjects: { en: 'My Subjects', ta: 'என் பாடங்கள்' },
  askAiTutor: { en: 'Ask AI Tutor', ta: 'AI ஆசிரியரிடம் கேள்' },
  practice: { en: 'Practice', ta: 'பயிற்சி' },
  takeAssessment: { en: 'Take Assessment', ta: 'தேர்வு எழுதுக' },
  joinLiveClass: { en: 'Join Live Class', ta: 'நேரலை வகுப்பில் சேர்க' },
  notes: { en: 'Notes', ta: 'குறிப்புகள்' },
  progressReport: { en: 'Progress Report', ta: 'முன்னேற்ற அறிக்கை' },
  academicMastery: { en: 'Academic Mastery', ta: 'கல்வித் திறன்' },
  videoCompletion: { en: 'Video Completion', ta: 'வீடியோ நிறைவு' },
  overview: { en: 'Overview', ta: 'கண்ணோட்டம்' },
  startTopic: { en: 'Start Topic', ta: 'தலைப்பைத் தொடங்கு' },
  resume: { en: 'Resume', ta: 'தொடர்க' },
  bookmark: { en: 'Bookmark', ta: 'புத்தகக்குறி' },
  addToRevision: { en: 'Add to Revision', ta: 'திருப்புதலில் சேர்' },
};

export function t(key: string, lang: Language, fallback?: string): string {
  const entry = dict[key];
  if (!entry) return fallback ?? key;
  return entry[lang] || entry.en;
}
