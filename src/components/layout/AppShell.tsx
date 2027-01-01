import React, { useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FileText,
  Flag,
  FolderOpen,
  Gamepad2,
  GraduationCap,
  Headphones,
  HelpCircle,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { ROLE_ORDER, ROLES } from '../../data/roles';
import { BOARDS } from '../../data/boards';
import { NavItem, UserRole } from '../../types/lms';
import { Badge, OfflineBanner } from '../ui/Primitives';
import { t } from '../../data/i18n';

const ICON_MAP: Record<string, React.ReactNode> = {
  dashboard: <LayoutDashboard className="h-4 w-4" />,
  subjects: <BookOpen className="h-4 w-4" />,
  ai_tutor: <Sparkles className="h-4 w-4" />,
  assessments: <FileCheck2 className="h-4 w-4" />,
  assignments: <ClipboardList className="h-4 w-4" />,
  live_class: <Video className="h-4 w-4" />,
  timetable: <Calendar className="h-4 w-4" />,
  attendance: <CheckSquare className="h-4 w-4" />,
  planner: <CalendarClock className="h-4 w-4" />,
  flashcards: <Layers className="h-4 w-4" />,
  mistakes: <RotateCcw className="h-4 w-4" />,
  revision: <BookMarked className="h-4 w-4" />,
  analytics: <BarChart3 className="h-4 w-4" />,
  library: <FolderOpen className="h-4 w-4" />,
  notifications: <Bell className="h-4 w-4" />,
  settings: <Settings className="h-4 w-4" />,
  video_studio: <Video className="h-4 w-4" />,
  overrides: <ShieldCheck className="h-4 w-4" />,
  classes: <Users className="h-4 w-4" />,
  students: <GraduationCap className="h-4 w-4" />,
  curriculum: <BookOpen className="h-4 w-4" />,
  lesson_planner: <CalendarClock className="h-4 w-4" />,
  question_bank: <FileText className="h-4 w-4" />,
  grading: <ClipboardCheck className="h-4 w-4" />,
  remediation: <RotateCcw className="h-4 w-4" />,
  teacher_contact: <MessageSquare className="h-4 w-4" />,
  teacher_allocation: <Users className="h-4 w-4" />,
  audit_logs: <History className="h-4 w-4" />,
  campus: <Building2 className="h-4 w-4" />,
  users_mgmt: <Users className="h-4 w-4" />,
  boards_config: <Layers className="h-4 w-4" />,
  policies: <ShieldCheck className="h-4 w-4" />,
  billing: <CreditCard className="h-4 w-4" />,
  review_queue: <ClipboardCheck className="h-4 w-4" />,
  video_review: <Video className="h-4 w-4" />,
  tenants: <Building2 className="h-4 w-4" />,
  ai_monitoring: <Sparkles className="h-4 w-4" />,
  service_health: <Activity className="h-4 w-4" />,
  feature_flags: <Flag className="h-4 w-4" />,
  tickets: <Headphones className="h-4 w-4" />,
  support_access: <ShieldCheck className="h-4 w-4" />,
  resolution_history: <History className="h-4 w-4" />,
  achievements: <Award className="h-4 w-4" />,
  practice: <CheckSquare className="h-4 w-4" />,
  doubts: <MessageSquare className="h-4 w-4" />,
  announcements: <Bell className="h-4 w-4" />,
  knowledge_base: <HelpCircle className="h-4 w-4" />,
  quiz_games: <Gamepad2 className="h-4 w-4" />,
};

export function getNavForRole(role: UserRole, unreadCount: number, pendingOverrides: number): NavItem[] {
  const navs: Record<UserRole, NavItem[]> = {
    student: [
      { id: 'dashboard', label: 'Dashboard', labelTa: 'முகப்பு பலகை', icon: 'dashboard', group: 'Learning' },
      { id: 'subjects', label: 'Subjects & Chapters', labelTa: 'பாடங்கள் & அத்தியாயங்கள்', icon: 'subjects', group: 'Learning' },
      { id: 'ai_tutor', label: 'AI Tutor', labelTa: 'AI ஆசிரியர்', icon: 'ai_tutor', group: 'Learning' },
      { id: 'assessments', label: 'Assessments & Exams', labelTa: 'மதிப்பீடுகள்', icon: 'assessments', group: 'Learning' },
      { id: 'quiz_games', label: 'Quiz Games', labelTa: 'வினாடி வினா விளையாட்டுகள்', icon: 'quiz_games', group: 'Learning' },
      { id: 'practice', label: 'Practice Questions', labelTa: 'பயிற்சி வினாக்கள்', icon: 'practice', group: 'Learning' },
      { id: 'assignments', label: 'Assignments & Projects', labelTa: 'பணிகள் & திட்டங்கள்', icon: 'assignments', group: 'Learning' },
      { id: 'live_class', label: 'Live Classes', labelTa: 'நேரலை வகுப்புகள்', icon: 'live_class', group: 'Schedule' },
      { id: 'timetable', label: 'Timetable', labelTa: 'நேர அட்டவணை', icon: 'timetable', group: 'Schedule' },
      { id: 'attendance', label: 'Attendance', labelTa: 'வருகைப்பதிவு', icon: 'attendance', group: 'Schedule' },
      { id: 'planner', label: 'Study Planner', labelTa: 'படிப்பு திட்டம்', icon: 'planner', group: 'Revision' },
      { id: 'flashcards', label: 'Flashcards', labelTa: 'நினைவு அட்டைகள்', icon: 'flashcards', group: 'Revision' },
      { id: 'mistakes', label: 'Mistake Notebook', labelTa: 'தவறு குறிப்பேடு', icon: 'mistakes', group: 'Revision' },
      { id: 'revision', label: 'Revision Schedule', labelTa: 'திருப்புதல்', icon: 'revision', group: 'Revision' },
      { id: 'analytics', label: 'Progress Reports', labelTa: 'முன்னேற்ற அறிக்கை', icon: 'analytics', group: 'Resources' },
      { id: 'achievements', label: 'Achievements & Certs', labelTa: 'சாதனைகள் & சான்றிதழ்கள்', icon: 'achievements', group: 'Resources' },
      { id: 'library', label: 'Content Library', labelTa: 'உள்ளடக்க நூலகம்', icon: 'library', group: 'Resources' },
      { id: 'notifications', label: 'Notifications', labelTa: 'அறிவிப்புகள்', icon: 'notifications', group: 'Account', badge: unreadCount || undefined },
      { id: 'settings', label: 'Profile & Settings', labelTa: 'அமைப்புகள்', icon: 'settings', group: 'Account' },
    ],
    teacher: [
      { id: 'dashboard', label: 'Faculty Dashboard', icon: 'dashboard', group: 'Teaching' },
      { id: 'classes', label: 'Classes & Students', icon: 'classes', group: 'Teaching' },
      { id: 'curriculum', label: 'Curriculum & Lessons', icon: 'curriculum', group: 'Teaching' },
      { id: 'video_studio', label: 'AI Video Studio', icon: 'video_studio', group: 'Teaching' },
      { id: 'question_bank', label: 'Question Bank & Exams', icon: 'question_bank', group: 'Evaluation' },
      { id: 'grading', label: 'Grading & Assignments', icon: 'grading', group: 'Evaluation' },
      { id: 'overrides', label: 'Faculty Overrides', icon: 'overrides', group: 'Evaluation', badge: pendingOverrides || undefined },
      { id: 'remediation', label: 'Remediation Plan', icon: 'remediation', group: 'Evaluation' },
      { id: 'doubts', label: 'Student Doubts', icon: 'doubts', group: 'Operations' },
      { id: 'announcements', label: 'Announcements', icon: 'announcements', group: 'Operations' },
      { id: 'attendance', label: 'Attendance Entry', icon: 'attendance', group: 'Operations' },
      { id: 'live_class', label: 'Live Class Studio', icon: 'live_class', group: 'Operations' },
      { id: 'library', label: 'Media Library', icon: 'library', group: 'Operations' },
      { id: 'analytics', label: 'Performance Analytics', icon: 'analytics', group: 'Operations' },
      { id: 'notifications', label: 'Notifications', icon: 'notifications', group: 'Account', badge: unreadCount || undefined },
      { id: 'settings', label: 'Account & Settings', icon: 'settings', group: 'Account' },
    ],
    parent: [
      { id: 'dashboard', label: 'Guardian Dashboard', icon: 'dashboard', group: 'Ward Overview' },
      { id: 'assessments', label: 'Marks & Unlock Status', icon: 'assessments', group: 'Ward Overview' },
      { id: 'assignments', label: 'Assignments', icon: 'assignments', group: 'Ward Overview' },
      { id: 'attendance', label: 'Attendance', icon: 'attendance', group: 'Ward Overview' },
      { id: 'analytics', label: 'Progress Reports', icon: 'analytics', group: 'Ward Overview' },
      { id: 'teacher_contact', label: 'Contact Teacher', icon: 'teacher_contact', group: 'Communication' },
      { id: 'notifications', label: 'Alerts & Notices', icon: 'notifications', group: 'Account', badge: unreadCount || undefined },
      { id: 'settings', label: 'Guardian Profile', icon: 'settings', group: 'Account' },
    ],
    coordinator: [
      { id: 'dashboard', label: 'Academic Dashboard', icon: 'dashboard', group: 'Oversight' },
      { id: 'overrides', label: 'Override Approvals', icon: 'overrides', group: 'Oversight', badge: pendingOverrides || undefined },
      { id: 'teacher_allocation', label: 'Teacher Allocation', icon: 'teacher_allocation', group: 'Oversight' },
      { id: 'curriculum', label: 'Curriculum & Syllabus', icon: 'curriculum', group: 'Oversight' },
      { id: 'assessments', label: 'Assessment Monitoring', icon: 'assessments', group: 'Oversight' },
      { id: 'remediation', label: 'Remediation Monitor', icon: 'remediation', group: 'Oversight' },
      { id: 'analytics', label: 'Academic Reports', icon: 'analytics', group: 'Governance' },
      { id: 'audit_logs', label: 'Approval Audit Log', icon: 'audit_logs', group: 'Governance' },
      { id: 'notifications', label: 'Notifications', icon: 'notifications', group: 'Account', badge: unreadCount || undefined },
      { id: 'settings', label: 'Account & Settings', icon: 'settings', group: 'Account' },
    ],
    school_admin: [
      { id: 'dashboard', label: 'School Dashboard', icon: 'dashboard', group: 'Institution' },
      { id: 'campus', label: 'Campus & Sections', icon: 'campus', group: 'Institution' },
      { id: 'users_mgmt', label: 'Students, Staff & Parents', icon: 'users_mgmt', group: 'Institution' },
      { id: 'boards_config', label: 'Boards & Curriculum', icon: 'boards_config', group: 'Academics' },
      { id: 'timetable', label: 'Timetable Builder', icon: 'timetable', group: 'Academics' },
      { id: 'policies', label: 'Grading & >70% Policies', icon: 'policies', group: 'Academics' },
      { id: 'overrides', label: 'Override Approvals', icon: 'overrides', group: 'Academics', badge: pendingOverrides || undefined },
      { id: 'library', label: 'Content Library', icon: 'library', group: 'Operations' },
      { id: 'billing', label: 'Subscription & Invoices', icon: 'billing', group: 'Operations' },
      { id: 'analytics', label: 'School Analytics', icon: 'analytics', group: 'Operations' },
      { id: 'audit_logs', label: 'Audit Logs', icon: 'audit_logs', group: 'Operations' },
      { id: 'settings', label: 'School Settings', icon: 'settings', group: 'Account' },
    ],
    reviewer: [
      { id: 'dashboard', label: 'Review Dashboard', icon: 'dashboard', group: 'Quality Assurance' },
      { id: 'review_queue', label: 'Content Review Queue', icon: 'review_queue', group: 'Quality Assurance' },
      { id: 'video_review', label: 'AI Video Review', icon: 'video_review', group: 'Quality Assurance' },
      { id: 'library', label: 'Media & Lifecycle', icon: 'library', group: 'Library' },
      { id: 'curriculum', label: 'Curriculum Mapping', icon: 'curriculum', group: 'Library' },
      { id: 'notifications', label: 'Notifications', icon: 'notifications', group: 'Account', badge: unreadCount || undefined },
      { id: 'settings', label: 'Account & Settings', icon: 'settings', group: 'Account' },
    ],
    super_admin: [
      { id: 'dashboard', label: 'Platform Dashboard', icon: 'dashboard', group: 'Platform' },
      { id: 'tenants', label: 'Schools & Tenants', icon: 'tenants', group: 'Platform' },
      { id: 'boards_config', label: 'Global Board Config', icon: 'boards_config', group: 'Platform' },
      { id: 'users_mgmt', label: 'Users & RBAC', icon: 'users_mgmt', group: 'Platform' },
      { id: 'billing', label: 'Plans, Invoices & Refunds', icon: 'billing', group: 'Revenue' },
      { id: 'ai_monitoring', label: 'AI & Video Monitoring', icon: 'ai_monitoring', group: 'Infrastructure' },
      { id: 'service_health', label: 'Health & Security', icon: 'service_health', group: 'Infrastructure' },
      { id: 'feature_flags', label: 'Feature Flags', icon: 'feature_flags', group: 'Infrastructure' },
      { id: 'audit_logs', label: 'Global Audit Logs', icon: 'audit_logs', group: 'Governance' },
      { id: 'settings', label: 'Platform Settings', icon: 'settings', group: 'Account' },
    ],
    support: [
      { id: 'dashboard', label: 'Support Dashboard', icon: 'dashboard', group: 'Helpdesk' },
      { id: 'tickets', label: 'Assigned Tickets', icon: 'tickets', group: 'Helpdesk' },
      { id: 'support_access', label: 'Authorized Access', icon: 'support_access', group: 'Helpdesk' },
      { id: 'knowledge_base', label: 'Knowledge Base', icon: 'knowledge_base', group: 'Helpdesk' },
      { id: 'notifications', label: 'Notifications', icon: 'notifications', group: 'Account', badge: unreadCount || undefined },
      { id: 'settings', label: 'Account & Settings', icon: 'settings', group: 'Account' },
    ],
  };

  return navs[role] || [];
}

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, user, activeRoute, navigate, switchRole, signOut, language, setLanguage, lowBandwidth, setLowBandwidth, offlineMode, setOfflineMode, globalSearch, setGlobalSearch, notifications, overrides, gradedExamActive, toasts, dismissToast } = useLMS();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const unreadCount = notifications.filter((item) => !item.read).length;
  const pendingOverrides = overrides.filter((item) => item.status === 'pending').length;
  const navItems = getNavForRole(role, unreadCount, pendingOverrides);
  const groups = Array.from(new Set(navItems.map((item) => item.group || 'General')));
  const activeLabel = activeRoute === 'topic_learn' ? 'Topic Learning' : navItems.find((item) => item.id === activeRoute)?.label || activeRoute.replace('_', ' ');

  const sidebar = (mobile = false) => (
    <div className="flex h-full w-full flex-col overflow-hidden border-r border-[var(--lms-border)] bg-[var(--lms-primary)] text-white">
      <div className="flex h-16 shrink-0 items-center justify-between px-4">
        <button onClick={() => { navigate('dashboard'); setMobileOpen(false); }} className="flex items-center gap-3" title="LMS Dashboard">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--lms-accent)] text-white shadow-lg"><GraduationCap className="h-5 w-5" /></span>
          {(!collapsed || mobile) && <span className="text-left"><strong className="block text-sm">Academic LMS</strong><small className="text-white/60">{ROLES[role].shortLabel} portal</small></span>}
        </button>
        {mobile && <button onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-white/10" aria-label="Close navigation"><X className="h-5 w-5" /></button>}
      </div>
      {(!collapsed || mobile) && <div className="mx-3 mb-3 rounded-xl border border-white/10 bg-white/5 p-3"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--lms-accent)] text-xs font-bold">{user.avatarInitials}</span><div className="min-w-0"><p className="truncate text-xs font-semibold">{user.name}</p><p className="truncate text-[10px] text-white/60">{user.school}</p></div></div></div>}
      <nav className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-3" aria-label="Role Navigation">
        {groups.map((group) => <div key={group}>{(!collapsed || mobile) && <p className="mb-1 px-2 text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">{group}</p>}<div className="space-y-1">{navItems.filter((item) => (item.group || 'General') === group).map((item) => { const active = activeRoute === item.id || (item.id === 'subjects' && activeRoute === 'topic_learn'); return <button key={item.id} onClick={() => { navigate(item.id); setMobileOpen(false); }} title={collapsed ? item.label : undefined} className={`flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-xs font-medium transition-all ${collapsed && !mobile ? 'justify-center' : 'justify-between'} ${active ? 'bg-white text-[var(--lms-primary)] shadow-md' : 'text-white/75 hover:bg-white/10 hover:text-white'}`} aria-current={active ? 'page' : undefined}><span className="flex min-w-0 items-center gap-3"><span className={active ? 'text-[var(--lms-accent)]' : 'text-white/65'}>{ICON_MAP[item.icon] || <LayoutDashboard className="h-4 w-4" />}</span>{(!collapsed || mobile) && <span className="truncate">{language === 'ta' && item.labelTa ? item.labelTa : item.label}</span>}</span>{(!collapsed || mobile) && item.badge !== undefined && <span className="rounded-full bg-[var(--lms-accent)] px-1.5 py-0.5 text-[9px] font-bold text-white">{item.badge}</span>}</button>; })}</div></div>)}
      </nav>
      <div className="shrink-0 space-y-1 border-t border-white/10 p-3"><button onClick={() => setCollapsed(!collapsed)} className="hidden min-h-10 w-full items-center justify-center rounded-xl text-xs text-white/70 hover:bg-white/10 lg:flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="mr-2 h-4 w-4" />Collapse sidebar</>}</button><button onClick={signOut} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-medium text-red-200 hover:bg-red-400/10"><LogOut className="h-4 w-4" />{(!collapsed || mobile) && 'Sign out'}</button></div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--lms-bg)]">
      <aside aria-label="Portal" className={`fixed inset-y-0 left-0 z-40 hidden transition-all duration-300 lg:flex ${collapsed ? 'w-[72px]' : 'w-64'}`}>{sidebar(false)}</aside>
      {mobileOpen && <dialog open aria-label="Navigation" onCancel={() => setMobileOpen(false)} className="fixed inset-y-0 left-0 z-50 m-0 h-dvh w-72 max-w-[85vw] p-0 backdrop:bg-slate-950/50">{sidebar(true)}</dialog>}
      <div className={`flex min-h-screen min-w-0 flex-1 flex-col transition-all duration-300 ${collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'}`}>
        {offlineMode && <OfflineBanner onRetry={() => setOfflineMode(false)} />}
        {gradedExamActive && <div className="flex items-center justify-between gap-2 bg-rose-700 px-4 py-2 text-xs font-medium text-white"><span>Graded assessment active — restricted mode enabled</span><Badge tone="red" className="border-rose-500 bg-rose-800 text-white">Exam lock</Badge></div>}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--lms-border)] bg-white/95 px-3 backdrop-blur sm:px-5">
          <div className="flex min-w-0 items-center gap-2"><button onClick={() => setMobileOpen(true)} className="rounded-xl p-2 hover:bg-[var(--lms-secondary)] lg:hidden" aria-label="Open navigation"><Menu className="h-5 w-5" /></button><div className="hidden min-w-0 items-center gap-2 text-xs text-[var(--lms-muted)] sm:flex"><span>{ROLES[role].shortLabel}</span><ChevronRight className="h-3 w-3" /><strong className="truncate text-[var(--lms-primary)]">{activeLabel}</strong></div><span className="truncate text-sm font-semibold text-[var(--lms-primary)] sm:hidden">{activeLabel}</span></div>
          <div className="flex items-center gap-1.5"><div className="relative hidden md:block"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lms-muted)]" /><input value={globalSearch} onChange={(event) => setGlobalSearch(event.target.value)} placeholder="Search learning resources" className="w-56 rounded-xl border border-[var(--lms-border)] bg-[var(--lms-bg)] py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--lms-accent)] xl:w-72" /></div><button onClick={() => setLanguage(language === 'en' ? 'ta' : 'en')} className="rounded-xl border border-[var(--lms-border)] px-3 py-2 text-xs font-semibold hover:bg-[var(--lms-secondary)]" aria-label="Switch language">{language === 'en' ? 'தமிழ்' : 'EN'}</button><button onClick={() => setLowBandwidth(!lowBandwidth)} className={`hidden items-center gap-2 rounded-xl border px-3 py-2 text-xs sm:flex ${lowBandwidth ? 'border-[var(--lms-accent)] bg-violet-50 text-violet-700' : 'border-[var(--lms-border)]'}`} title="Toggle low-bandwidth mode">{lowBandwidth ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}<span className="hidden xl:inline">Lite</span></button>
            <div className="relative"><button onClick={() => setRoleMenuOpen(!roleMenuOpen)} className="flex items-center gap-2 rounded-xl border border-[var(--lms-border)] px-2 py-1.5 text-xs font-semibold hover:bg-[var(--lms-secondary)]"><ShieldCheck className="h-4 w-4 text-[var(--lms-accent)]" /><span className="hidden lg:inline">{ROLES[role].shortLabel}</span><ChevronDown className="h-3 w-3" /></button>{roleMenuOpen && <div className="absolute right-0 top-12 w-56 rounded-xl border border-[var(--lms-border)] bg-white p-2 shadow-xl"><p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--lms-muted)]">Switch portal</p>{ROLE_ORDER.map((item) => <button key={item} onClick={() => { switchRole(item); setRoleMenuOpen(false); }} className={`flex w-full items-center justify-between rounded-lg px-2 py-2 text-xs ${item === role ? 'bg-[var(--lms-secondary)] font-semibold' : 'hover:bg-[var(--lms-bg)]'}`}><span>{ROLES[item].label}</span>{item === role && <CheckSquare className="h-3.5 w-3.5 text-[var(--lms-accent)]" />}</button>)}</div>}</div>
            <div className="relative"><button onClick={() => setProfileOpen(!profileOpen)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--lms-primary)] text-xs font-bold text-white" aria-label="Open profile menu">{user.avatarInitials}</button>{profileOpen && <div className="absolute right-0 top-12 w-64 rounded-xl border border-[var(--lms-border)] bg-white p-3 shadow-xl"><p className="text-sm font-bold text-[var(--lms-primary)]">{user.name}</p><p className="mt-0.5 text-xs text-[var(--lms-muted)]">{user.email}</p><button onClick={() => { navigate('settings'); setProfileOpen(false); }} className="mt-3 w-full rounded-lg border border-[var(--lms-border)] px-3 py-2 text-xs font-semibold hover:bg-[var(--lms-bg)]">Manage profile</button></div>}</div>
          </div>
        </header>
        <main className="portal-view min-w-0 flex-1 p-3 sm:p-5 lg:p-6">{children}</main>
        <div className="fixed bottom-4 right-4 z-[70] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">{toasts.map((toast) => <div key={toast.id} className="rounded-xl border border-[var(--lms-border)] bg-white p-3 shadow-xl"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold text-[var(--lms-primary)]">{toast.title}</p>{toast.description && <p className="mt-1 text-[11px] text-[var(--lms-muted)]">{toast.description}</p>}</div><button onClick={() => dismissToast(toast.id)} className="rounded p-1 hover:bg-[var(--lms-bg)]" aria-label="Dismiss notification"><X className="h-3.5 w-3.5" /></button></div></div>)}</div>
      </div>
    </div>
  );
};
