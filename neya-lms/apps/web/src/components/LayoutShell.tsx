import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  Mail,
  Menu,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
  Building2,
  Award,
} from 'lucide-react';
import type {
  AssignmentItem,
  NotificationItem,
  PortalRole,
  StudentRosterEntry,
  SubjectCourse,
  TeacherProfile,
} from '@lms/shared';
import { SIDEBAR_STUDY_IMAGE } from '../data/seedData';
import { BrandMark, FlatAvatar } from './Illustrations';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badgeCount?: number;
}

interface LayoutShellProps {
  portal: PortalRole;
  onPortalChange: (role: PortalRole) => void;
  activeView: string;
  onViewChange: (view: string) => void;
  navItems: NavItem[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  notifications: NotificationItem[];
  onMarkAllNotificationsRead: () => void;
  unreadMessageCount: number;
  onOpenMessages: () => void;
  subjects: SubjectCourse[];
  assignments: AssignmentItem[];
  teachers: TeacherProfile[];
  roster: StudentRosterEntry[];
  onSelectSearchResult: (type: 'subject' | 'assignment' | 'teacher' | 'student', id: string) => void;
  children: React.ReactNode;
}

const PORTAL_USERS: Record<
  PortalRole,
  { name: string; roleLabel: string; avatarKey: 'maya' | 'rivera' | 'admin' }
> = {
  student: { name: 'Maya Lin', roleLabel: 'Grade 9 Student', avatarKey: 'maya' },
  teacher: { name: 'Ms. Elena Rivera', roleLabel: 'Lead Math Teacher', avatarKey: 'rivera' },
  admin: { name: 'Claire Bennett', roleLabel: 'Super Admin', avatarKey: 'admin' },
};

export const LayoutShell: React.FC<LayoutShellProps> = ({
  portal,
  onPortalChange,
  activeView,
  onViewChange,
  navItems,
  searchQuery,
  onSearchChange,
  notifications,
  onMarkAllNotificationsRead,
  unreadMessageCount,
  onOpenMessages,
  subjects,
  assignments,
  teachers,
  roster,
  onSelectSearchResult,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const user = PORTAL_USERS[portal];

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      id: string;
      type: 'subject' | 'assignment' | 'teacher' | 'student';
      title: string;
      subtitle: string;
    }> = [];

    subjects.forEach((s) => {
      if (s.title.toLowerCase().includes(q) || s.shortTitle.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)) {
        results.push({ id: s.id, type: 'subject', title: s.title, subtitle: `${s.shortTitle} · ${s.chapters.length} chapters` });
      }
    });

    assignments.forEach((a) => {
      if (a.title.toLowerCase().includes(q) || a.type.toLowerCase().includes(q)) {
        results.push({ id: a.id, type: 'assignment', title: a.title, subtitle: `${a.type} · Due ${a.dueDate}` });
      }
    });

    teachers.forEach((t) => {
      if (t.name.toLowerCase().includes(q) || t.department.toLowerCase().includes(q)) {
        results.push({ id: t.id, type: 'teacher', title: t.name, subtitle: `${t.department} · ${t.room}` });
      }
    });

    if (portal !== 'student') {
      roster.forEach((st) => {
        if (st.name.toLowerCase().includes(q) || st.grade.toLowerCase().includes(q)) {
          results.push({ id: st.id, type: 'student', title: st.name, subtitle: `${st.grade} · Avg ${st.averageScore}%` });
        }
      });
    }

    return results.slice(0, 7);
  }, [searchQuery, subjects, assignments, teachers, roster, portal]);

  const portalLabelIcon = (role: PortalRole) => {
    if (role === 'student') return <GraduationCap className="w-4 h-4" />;
    if (role === 'teacher') return <BookOpen className="w-4 h-4" />;
    return <ShieldCheck className="w-4 h-4" />;
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-white">
      {/* Brand header */}
      <div className="px-6 pt-6 pb-5 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            onViewChange(navItems[0].id);
            if (isMobile) setMobileMenuOpen(false);
          }}
          className="flex items-center gap-3 bg-transparent border-0 p-0 cursor-pointer text-left"
        >
          <BrandMark className="w-9 h-9 shrink-0" />
          <span className="text-[19px] font-bold tracking-tight text-[#19162F] whitespace-nowrap">
            Meadowbrook
          </span>
        </button>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#5A5770] hover:bg-[#F8F9FA] cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Portal Switcher */}
      <div className="px-4 mb-5">
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#F4F6F8]"
          role="tablist"
          aria-label="Switch portal view"
        >
          {(['student', 'teacher', 'admin'] as PortalRole[]).map((role) => {
            const active = portal === role;
            const label = role === 'admin' ? 'Admin' : role === 'teacher' ? 'Teacher' : 'Student';
            return (
              <button
                key={role}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onPortalChange(role);
                  if (isMobile) setMobileMenuOpen(false);
                }}
                className={`py-2 px-1 rounded-xl text-[12px] font-medium whitespace-nowrap transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-white text-[#19162F] shadow-sm font-semibold'
                    : 'text-[#5A5770] hover:text-[#19162F]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-4 space-y-1 overflow-y-auto lms-scrollbar" aria-label="Primary navigation">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onViewChange(item.id);
                if (isMobile) setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl text-[14px] transition-all duration-150 cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#EBF6F4] text-[#1F6A61] font-semibold'
                  : 'text-[#5A5770] font-medium hover:bg-[#F8F9FA] hover:text-[#19162F]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className={isActive ? 'text-[#257369]' : 'text-[#5A5770]'}>{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span className="text-[11px] font-semibold tabular-nums text-[#C43B2E]">
                  {item.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Educational Illustration */}
      {portal === 'student' ? (
        <div className="px-5 pt-4 pb-6 mt-auto">
          <div className="rounded-2xl bg-[#FFFFFF] overflow-hidden text-center">
            <img
              src={SIDEBAR_STUDY_IMAGE}
              alt="Student reading beside stacked colorful textbooks and potted plant"
              referrerPolicy="no-referrer"
              className="w-full h-36 object-contain mx-auto"
            />
            <p className="text-[12px] font-medium text-[#5A5770] mt-2 leading-snug">
              Keep going, Maya — steady progress adds up every day.
            </p>
          </div>
        </div>
      ) : (
        <div className="px-5 pt-4 pb-6 mt-auto border-t border-[#19162F]/[0.06]">
          <div className="flex items-center gap-3 pt-2">
            <div className="w-10 h-10 rounded-xl bg-[#EBF6F4] text-[#257369] flex items-center justify-center shrink-0">
              {portalLabelIcon(portal)}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#19162F] truncate">
                {portal === 'teacher' ? 'Grade 9A Homeroom' : 'Campus Operations'}
              </p>
              <p className="text-[12px] text-[#5A5770] truncate">Spring Term 2026–27</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#19162F] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-[#19162F]/[0.06] z-30">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#19162F]/30"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full shadow-2xl z-10">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-[76px] bg-[#F8F9FA]/95 backdrop-blur-sm border-b border-[#19162F]/[0.05] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-xl min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-10 h-10 rounded-xl bg-white border border-[#19162F]/[0.08] flex items-center justify-center text-[#19162F] shrink-0 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Rounded Search Bar */}
            <div ref={searchRef} className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#5A5770] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                placeholder={
                  portal === 'student'
                    ? 'Search subjects, assignments, teachers...'
                    : 'Search courses, students, faculty...'
                }
                aria-label="Search Meadowbrook LMS"
                className="w-full h-11 pl-11 pr-4 rounded-full bg-white border border-[#19162F]/[0.07] text-[14px] text-[#19162F] placeholder:text-[#78758A] shadow-[0_2px_10px_-3px_rgba(25,22,47,0.06)] transition-all focus:border-[#55B3A7] focus:outline-none"
              />

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+8px)] bg-white rounded-2xl border border-[#19162F]/[0.08] shadow-xl py-2 z-40">
                  {searchResults.length === 0 ? (
                    <p className="px-4 py-3 text-[13px] text-[#5A5770]">
                      No matches found for &ldquo;{searchQuery}&rdquo;.
                    </p>
                  ) : (
                    searchResults.map((res) => (
                      <button
                        key={`${res.type}-${res.id}`}
                        type="button"
                        onClick={() => {
                          onSelectSearchResult(res.type, res.id);
                          setSearchFocused(false);
                        }}
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8F9FA] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium text-[#19162F] truncate">{res.title}</p>
                          <p className="text-[12px] text-[#5A5770] truncate">{res.subtitle}</p>
                        </div>
                        <span className="text-[11px] font-medium text-[#257369] capitalize shrink-0">
                          {res.type}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Messages */}
            <button
              type="button"
              onClick={onOpenMessages}
              className="relative w-10 h-10 rounded-full bg-white border border-[#19162F]/[0.07] flex items-center justify-center text-[#19162F] hover:border-[#55B3A7] transition-colors cursor-pointer"
              aria-label={`Messages (${unreadMessageCount} unread)`}
            >
              <Mail className="w-[18px] h-[18px]" />
              {unreadMessageCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#FF7163] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadMessageCount}
                </span>
              )}
            </button>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative w-10 h-10 rounded-full bg-white border border-[#19162F]/[0.07] flex items-center justify-center text-[#19162F] hover:border-[#55B3A7] transition-colors cursor-pointer"
                aria-label={`Notifications (${unreadNotifs} unread)`}
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#F5BD08] text-[#19162F] text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-[calc(100%+10px)] w-80 sm:w-96 bg-white rounded-2xl border border-[#19162F]/[0.08] shadow-xl p-4 z-40">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-[15px] font-semibold text-[#19162F]">Notifications</h3>
                    {unreadNotifs > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllNotificationsRead}
                        className="text-[12px] font-medium text-[#257369] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto lms-scrollbar">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-3 rounded-xl transition-colors ${
                          n.read ? 'bg-[#F8F9FA]' : 'bg-[#EBF6F4]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[13px] font-semibold text-[#19162F] leading-snug">
                            {n.title}
                          </p>
                          <span className="text-[11px] text-[#5A5770] whitespace-nowrap shrink-0">
                            {n.timestamp}
                          </span>
                        </div>
                        <p className="text-[12px] text-[#5A5770] mt-1 leading-relaxed">{n.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Profile */}
            <div ref={profileRef} className="relative pl-1">
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex items-center gap-2.5 pr-3 pl-1 py-1 rounded-full bg-white border border-[#19162F]/[0.07] hover:border-[#55B3A7] transition-colors cursor-pointer"
              >
                <FlatAvatar avatarKey={user.avatarKey} size="sm" />
                <div className="hidden sm:block text-left leading-tight">
                  <p className="text-[13px] font-semibold text-[#19162F] whitespace-nowrap">
                    {user.name}
                  </p>
                  <p className="text-[11px] text-[#5A5770] whitespace-nowrap">{user.roleLabel}</p>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-[calc(100%+10px)] w-60 bg-white rounded-2xl border border-[#19162F]/[0.08] shadow-xl p-2 z-40">
                  <p className="px-3 pt-2 pb-1.5 text-[11px] font-medium text-[#5A5770]">
                    Switch active workspace
                  </p>
                  {(
                    [
                      { id: 'student', name: 'Maya Lin', sub: 'Student Portal' },
                      { id: 'teacher', name: 'Ms. Elena Rivera', sub: 'Teacher Portal' },
                      { id: 'admin', name: 'Claire Bennett', sub: 'Super Admin Portal' },
                    ] as const
                  ).map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        onPortalChange(acc.id);
                        setProfileOpen(false);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between text-left cursor-pointer transition-colors ${
                        portal === acc.id ? 'bg-[#EBF6F4] text-[#1F6A61]' : 'hover:bg-[#F8F9FA] text-[#19162F]'
                      }`}
                    >
                      <div>
                        <p className="text-[13px] font-semibold">{acc.name}</p>
                        <p className="text-[11px] text-[#5A5770]">{acc.sub}</p>
                      </div>
                      {portal === acc.id && (
                        <span className="text-[11px] font-semibold text-[#257369]">Active</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1380px] w-full mx-auto pb-28">
          {children}
        </main>
      </div>
    </div>
  );
};

export function getNavItemsForPortal(
  portal: PortalRole,
  pendingAssignments: number,
  awaitingGrades: number,
  unreadMessages: number
): NavItem[] {
  if (portal === 'student') {
    return [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-[18px] h-[18px]" /> },
      { id: 'subjects', label: 'My Subjects', icon: <BookOpen className="w-[18px] h-[18px]" /> },
      {
        id: 'assignments',
        label: 'Assignments',
        icon: <CheckSquare className="w-[18px] h-[18px]" />,
        badgeCount: pendingAssignments,
      },
      { id: 'assessments', label: 'Assessments', icon: <Award className="w-[18px] h-[18px]" /> },
      { id: 'attendance', label: 'Schedule & Attendance', icon: <CalendarDays className="w-[18px] h-[18px]" /> },
      {
        id: 'messages',
        label: 'Messages',
        icon: <MessageSquare className="w-[18px] h-[18px]" />,
        badgeCount: unreadMessages,
      },
    ];
  }

  if (portal === 'teacher') {
    return [
      { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-[18px] h-[18px]" /> },
      {
        id: 'grading',
        label: 'Grading Queue',
        icon: <ClipboardCheck className="w-[18px] h-[18px]" />,
        badgeCount: awaitingGrades,
      },
      { id: 'attendance', label: 'Attendance', icon: <CalendarDays className="w-[18px] h-[18px]" /> },
      { id: 'assignments', label: 'Assignments', icon: <CheckSquare className="w-[18px] h-[18px]" /> },
      { id: 'students', label: 'Class Roster', icon: <Users className="w-[18px] h-[18px]" /> },
      {
        id: 'messages',
        label: 'Messages',
        icon: <MessageSquare className="w-[18px] h-[18px]" />,
        badgeCount: unreadMessages,
      },
    ];
  }

  return [
    { id: 'overview', label: 'Campus Overview', icon: <LayoutDashboard className="w-[18px] h-[18px]" /> },
    { id: 'curriculum', label: 'Departments', icon: <Building2 className="w-[18px] h-[18px]" /> },
    { id: 'faculty', label: 'Faculty Directory', icon: <Users className="w-[18px] h-[18px]" /> },
    { id: 'assessments', label: 'Exam Schedule', icon: <CalendarDays className="w-[18px] h-[18px]" /> },
    { id: 'settings', label: 'Academic Term', icon: <Settings className="w-[18px] h-[18px]" /> },
  ];
}
