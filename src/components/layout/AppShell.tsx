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
  quiz_games: <Gamepad2 className="h-4 w-4" />,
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
      { id: 'resolution_history', label: 'Resolution History', icon: 'resolution_history', group: 'Helpdesk' },
      { id: 'notifications', label: 'Notifications', icon: 'notifications', group: 'Account', badge: unreadCount || undefined },
      { id: 'settings', label: 'Account & Settings', icon: 'settings', group: 'Account' },
    ],
  };
  return navs[role];
}

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    role,
    user,
    activeRoute,
    navigate,
    switchRole,
    signOut,
    language,
    setLanguage,
    lowBandwidth,
    setLowBandwidth,
    offlineMode,
    setOfflineMode,
    globalSearch,
    setGlobalSearch,
    notifications,
    overrides,
    gradedExamActive,
    toasts,
    dismissToast,
  } = useLMS();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const toggleGroup = (grp: string) =>
    setExpandedGroups((prev) => ({ ...prev, [grp]: prev[grp] === false }));

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pendingOverrides = overrides.filter((o) => o.status === 'pending').length;
  const navItems = getNavForRole(role, unreadCount, pendingOverrides);

  const groups = Array.from(new Set(navItems.map((i) => i.group || 'General')));
  const activeNavLabel =
    activeRoute === 'topic_learn'
      ? 'Topic Learning'
      : navItems.find((n) => n.id === activeRoute)?.label || activeRoute.replace('_', ' ');

  const renderSidebarContent = (onItemClick?: () => void, collapsed = false) => (
    <div className="flex flex-col h-full w-full overflow-hidden bg-white text-[#14213D] border-r border-[#EAE3E3]">
      {/* Brand */}
      <div className="h-14 px-3.5 flex items-center justify-between border-b border-[#EAE3E3] shrink-0">
        <button
          onClick={() => {
            navigate('dashboard');
            onItemClick?.();
          }}
          className={`flex items-center gap-2.5 text-left ${collapsed ? 'mx-auto' : ''}`}
          title="LMS"
        >
          <div className="h-8 w-8 rounded-xl bg-[#14213D] flex items-center justify-center shrink-0">
            <GraduationCap className="h-4.5 w-4.5 text-[var(--lms-accent)]" />
          </div>
          {!collapsed && (
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight text-[#14213D]">LMS</p>
              <p className="text-[10px] text-[#64748B]">{ROLES[role].shortLabel} Portal</p>
            </div>
          )}
        </button>
        {onItemClick && (
          <button onClick={onItemClick} className="p-1 rounded-lg hover:bg-[#F4EDED] lg:hidden" aria-label="Close navigation">
            <X className="h-4 w-4 text-[#14213D]" />
          </button>
        )}
      </div>

      {/* Compact User Profile Context */}
      {!collapsed && (
        <div className="px-3 py-2.5 border-b border-[#EAE3E3] bg-[#FAF7F7] shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="h-8 w-8 rounded-full bg-[#14213D] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {user.avatarInitials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#14213D] truncate">{user.name}</p>
              <p className="text-[10px] text-[#64748B] truncate">{user.school}</p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-[#FFF0E5] text-[#C2410C]">
              {BOARDS[user.board].shortName}
            </span>
            {(role === 'student' || role === 'teacher' || role === 'parent') && (
              <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-[#E9EFFF] text-[#1D4ED8]">
                Class {user.classLevel}
              </span>
            )}
            <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-[#F4EDED] text-[#64748B]">
              {user.academicYear}
            </span>
          </div>
        </div>
      )}

      {/* Nav links */}
      <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 py-3 space-y-2.5" aria-label="Role Navigation">
        {groups.map((grp) => {
          const isExpanded = collapsed || expandedGroups[grp] !== false;
          const groupItems = navItems.filter((i) => (i.group || 'General') === grp);
          return (
            <div key={grp}>
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(grp)}
                  className="w-full px-2 mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#64748B] hover:text-[#14213D] transition-colors"
                >
                  <span>{grp}</span>
                  {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                </button>
              )}
              {isExpanded && (
                <div className="space-y-0.5">
                  {groupItems.map((item) => {
                    const isActive =
                      activeRoute === item.id ||
                      (item.id === 'subjects' && activeRoute === 'topic_learn');
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          navigate(item.id);
                          onItemClick?.();
                        }}
                        title={collapsed ? (language === 'ta' && item.labelTa ? item.labelTa : item.label) : undefined}
                        className={`relative w-full flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-2.5'} gap-2 py-2 rounded-xl text-[13px] font-medium transition-colors text-left ${
                          isActive
                            ? 'bg-[#14213D] text-white shadow-xs'
                            : 'text-[#14213D]/80 hover:bg-[#F4EDED] hover:text-[#14213D]'
                        }`}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className={isActive ? 'text-white' : 'text-[#64748B]'}>
                            {ICON_MAP[item.icon] || <LayoutDashboard className="h-4 w-4" />}
                          </span>
                          {!collapsed && (
                            <span className="truncate">
                              {language === 'ta' && item.labelTa ? item.labelTa : item.label}
                            </span>
                          )}
                        </span>
                        {!collapsed && item.badge !== undefined && (
                          <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums ${
                            isActive ? 'bg-[var(--lms-accent)] text-[#14213D]' : 'bg-[#FFF0E5] text-[#C2410C]'
                          }`}>
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom collapse & sign out */}
      <div className="p-2.5 border-t border-[#EAE3E3] shrink-0 space-y-1 bg-white">
        {!onItemClick && (
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className={`hidden lg:flex w-full items-center ${collapsed ? 'justify-center' : 'gap-2.5 px-2.5'} py-2 rounded-xl text-xs font-medium text-[#14213D]/75 hover:text-[#14213D] hover:bg-[#F4EDED] transition-colors`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            {!collapsed && <span>Collapse Sidebar</span>}
          </button>
        )}
        <button
          onClick={signOut}
          title={collapsed ? t('signOut', language) : undefined}
          className={`w-full flex items-center ${collapsed ? 'justify-center' : 'gap-2.5 px-2.5'} py-2 rounded-xl text-xs font-medium text-[#DC2626] hover:bg-[#FFF0E5] transition-colors`}
        >
          <LogOut className="h-4 w-4" />
          {!collapsed && <span>{t('signOut', language)}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--lms-secondary)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col fixed inset-y-0 left-0 z-30 bg-white transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(undefined, sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-xl">
            {renderSidebarContent(() => setMobileMenuOpen(false))}
          </div>
          <div className="flex-1 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        {offlineMode && <OfflineBanner onRetry={() => setOfflineMode(false)} />}
        {gradedExamActive && (
          <div className="bg-rose-700 text-white px-4 py-1.5 text-xs font-medium flex items-center justify-between gap-2">
            <span>Graded Assessment Active — Prohibited AI Tutor assistance is restricted during this examination.</span>
            <Badge tone="red" className="bg-rose-800 text-white border-rose-600">Exam Lock</Badge>
          </div>
        )}

        {/* Topbar (Clean White) */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#EAE3E3] text-[#14213D] px-3 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#14213D] hover:bg-[#F4EDED]"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-[#64748B] hover:text-[#14213D] hover:bg-[#F4EDED] transition-colors"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#64748B] min-w-0">
              <button onClick={() => navigate('dashboard')} className="hover:text-[#14213D] truncate">
                {ROLES[role].shortLabel}
              </button>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#FF6B5B]" />
              <span className="font-semibold text-[#14213D] truncate">{activeNavLabel}</span>
            </div>
            <span className="sm:hidden text-sm font-semibold text-[#14213D] truncate">
              {activeNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Search */}
            <div className="hidden md:flex relative w-56 xl:w-72">
              <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t('searchPlaceholder', language)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F7F3F3] border border-[#EAE3E3] text-[#14213D] placeholder:text-[#64748B] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--lms-accent)]/40 focus:border-[var(--lms-accent)]"
              />
            </div>

            {/* Language toggle EN / தமிழ் */}
            <button
              onClick={() => setLanguage(language === 'en' ? 'ta' : 'en')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-xl border border-[#EAE3E3] bg-white hover:bg-[#F4EDED] text-[#14213D]"
              title="Toggle English / Tamil"
              aria-label="Switch language"
            >
              {language === 'en' ? 'தமிழ்' : 'EN'}
            </button>

            {/* Low-bandwidth toggle */}
            <button
              onClick={() => setLowBandwidth(!lowBandwidth)}
              className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors ${
                lowBandwidth
                  ? 'bg-[#FFF0E5] border-[var(--lms-accent)] text-[#C2410C] font-semibold'
                  : 'bg-white border-[#EAE3E3] text-[#64748B] hover:bg-[#F4EDED] hover:text-[#14213D]'
              }`}
              title="Toggle low-bandwidth learning mode"
            >
              {lowBandwidth ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
              <span className="hidden xl:inline">{lowBandwidth ? 'Lite On' : 'Lite'}</span>
            </button>

            {/* Quick Role Switcher */}
            <div className="relative">
              <button
                onClick={() => {
                  setRoleMenuOpen(!roleMenuOpen);
                  setProfileOpen(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-[#14213D] bg-[#14213D] text-white hover:bg-[#1f3159]"
                title="Switch Portal Role"
              >
                <span className="hidden sm:inline">{ROLES[role].shortLabel}</span>
                <span className="sm:hidden">Role</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {roleMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setRoleMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-56 bg-white border border-[var(--lms-border)] rounded-xl shadow-lg z-20 py-1.5 text-[#14213D]">
                    <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Switch Role Portal
                    </p>
                    {ROLE_ORDER.map((rId) => (
                      <button
                        key={rId}
                        onClick={() => {
                          switchRole(rId);
                          setRoleMenuOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-[var(--lms-secondary)] ${
                          role === rId ? 'text-[var(--lms-primary)] font-semibold bg-[var(--lms-secondary)]' : 'text-[#64748B]'
                        }`}
                      >
                        <span>{ROLES[rId].label}</span>
                        {role === rId && <span className="h-2 w-2 rounded-full bg-[var(--lms-accent)]" />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Notifications Bell */}
            <button
              onClick={() => navigate('notifications')}
              className="relative p-2 rounded-xl text-[#14213D] hover:bg-[#F4EDED]"
              aria-label={`Notifications (${unreadCount} unread)`}
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--lms-accent)] ring-2 ring-white" />
              )}
            </button>

            {/* Settings */}
            <button
              onClick={() => navigate('settings')}
              className="hidden sm:inline-flex p-2 rounded-xl text-[#14213D] hover:bg-[#F4EDED]"
              aria-label="Settings"
              title="Settings"
            >
              <Settings className="h-4 w-4" />
            </button>

            {/* Profile menu */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setRoleMenuOpen(false);
                }}
                className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl hover:bg-[#F4EDED]"
              >
                <span className="h-7 w-7 rounded-full bg-[#14213D] text-white text-[11px] font-bold flex items-center justify-center">
                  {user.avatarInitials}
                </span>
                <span className="hidden xl:block text-left leading-tight">
                  <span className="block text-xs font-semibold text-[#14213D]">
                    {user.name.replace(/^(Dr\.|Prof\.|Mr\.|Mrs\.|Ms\.)\s+/i, '').split(' ')[0]}
                  </span>
                </span>
              </button>
              {profileOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setProfileOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-60 bg-white border border-[var(--lms-border)] rounded-xl shadow-lg z-20 p-2 text-[#14213D]">
                    <div className="px-2 py-2 border-b border-[var(--lms-border)] mb-1">
                      <p className="text-xs font-semibold text-[#14213D]">{user.name}</p>
                      <p className="text-[11px] text-[#64748B] truncate">{user.email}</p>
                      <p className="text-[10px] text-[#DC2626] font-medium mt-0.5">{user.title}</p>
                    </div>
                    <button
                      onClick={() => { navigate('settings'); setProfileOpen(false); }}
                      className="w-full px-2 py-1.5 text-xs text-left rounded-lg hover:bg-[var(--lms-secondary)] text-[#14213D]"
                    >
                      Account &amp; Security Settings
                    </button>
                    <button
                      onClick={() => { setOfflineMode(!offlineMode); setProfileOpen(false); }}
                      className="w-full px-2 py-1.5 text-xs text-left rounded-lg hover:bg-[var(--lms-secondary)] text-[#14213D]"
                    >
                      {offlineMode ? 'Go Online' : 'Offline Mode'}
                    </button>
                    <button
                      onClick={() => { signOut(); setProfileOpen(false); }}
                      className="w-full px-2 py-1.5 text-xs text-left rounded-lg hover:bg-[#DC2626]/10 text-[#DC2626] font-medium mt-1 border-t border-[var(--lms-border)] pt-2"
                    >
                      Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Institutional Footer */}
        <footer className="hidden lg:flex items-center justify-between px-6 py-3 bg-white border-t border-[#EAE3E3] text-[11px] text-[#64748B]">
          <span>LMS · Tamil Nadu State Board, CBSE, ICSE &amp; ISC (Classes 9–12)</span>
          <span>Academic Year {user.academicYear} · {ROLES[role].label}</span>
        </footer>

        {/* Mobile Bottom Quick Nav for Student */}
        {role === 'student' && (
          <nav
            className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 flex items-center justify-around px-1 py-1.5"
            aria-label="Mobile Quick Navigation"
          >
            {[
              { id: 'dashboard', label: 'Home', icon: <LayoutDashboard className="h-4 w-4" /> },
              { id: 'subjects', label: 'Subjects', icon: <BookOpen className="h-4 w-4" /> },
              { id: 'ai_tutor', label: 'AI Tutor', icon: <Sparkles className="h-4 w-4" /> },
              { id: 'assessments', label: 'Exams', icon: <FileCheck2 className="h-4 w-4" /> },
              { id: 'live_class', label: 'Live', icon: <Video className="h-4 w-4" /> },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-lg text-[10px] font-medium ${
                  activeRoute === item.id ? 'text-blue-700 bg-blue-50' : 'text-slate-600'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
        )}
      </div>

      {/* Toast stack */}
      <div className="fixed bottom-16 lg:bottom-5 right-4 z-50 flex flex-col gap-2 w-80 max-w-[90vw]" aria-live="polite">
        {toasts.map((toast) => {
          const colors = {
            success: 'bg-emerald-900 text-white border-emerald-700',
            info: 'bg-slate-900 text-white border-slate-700',
            warning: 'bg-amber-900 text-white border-amber-700',
            error: 'bg-rose-900 text-white border-rose-700',
          };
          return (
            <div key={toast.id} className={`p-3 rounded-xl border shadow-lg text-xs flex items-start justify-between gap-2 ${colors[toast.type]}`}>
              <div>
                <p className="font-semibold">{toast.title}</p>
                {toast.description && <p className="text-white/80 mt-0.5">{toast.description}</p>}
              </div>
              <button onClick={() => dismissToast(toast.id)} className="text-white/70 hover:text-white" aria-label="Dismiss notification">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
