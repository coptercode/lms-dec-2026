import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  BookOpen,
  Building2,
  CalendarClock,
  ChevronDown,
  ClipboardCheck,
  Cpu,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  HardDrive,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Link2,
  LogOut,
  MailPlus,
  Megaphone,
  Menu,
  Settings,
  ShieldCheck,
  Upload,
  User as UserIcon,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_CONFIG } from '../config/roles';
import { NotificationBell } from './NotificationBell';
import type { Role } from '../types/auth';

interface PortalLayoutProps {
  role: Role;
}

export function PortalLayout({ role }: PortalLayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const config = ROLE_CONFIG[role];

  useEffect(() => {
    if (!profileOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [profileOpen]);

  const handleSignOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const initials = (user?.fullName || 'U')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="min-h-dvh bg-slate-50 lg:grid lg:grid-cols-[260px_1fr]">
      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="portal-sidebar"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">Multi-Board LMS</p>
            <p className="truncate text-[11px] text-slate-500">{config.portalTitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        id="portal-sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:sticky lg:top-0 lg:h-dvh lg:w-auto lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${config.accentClass}`}>
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">Multi-Board LMS</p>
            <p className="truncate text-xs text-slate-500">{config.portalTitle}</p>
          </div>
        </div>

        <nav aria-label="Portal navigation" className="flex-1 overflow-y-auto px-3 py-4">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>
          <ul className="space-y-1">
            {config.navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === config.basePath}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-10 items-center gap-3 rounded-lg border-l-4 px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'border-blue-600 bg-blue-50 font-semibold text-blue-900'
                        : 'border-transparent text-slate-700 hover:bg-slate-100'
                    }`
                  }
                >
                  {item.icon === 'schools' ? (
                    <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'boards' ? (
                    <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'academics' ? (
                    <GraduationCap className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'curriculum' ? (
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'catalog' ? (
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'school-subjects' ? (
                    <BookMarked className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'users' ? (
                    <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'invitations' ? (
                    <MailPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'imports' ? (
                    <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'parent-links' ? (
                    <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'content' ? (
                    <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'live-classes' ? (
                    <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'assessments' ? (
                    <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'attendance' ? (
                    <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'announcements' ? (
                    <Megaphone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'subscriptions' ? (
                    <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'payments' ? (
                    <IndianRupee className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'ai-usage' ? (
                    <Cpu className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'storage' ? (
                    <HardDrive className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'audit-logs' ? (
                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'reports' ? (
                    <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.icon === 'settings' ? (
                    <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="truncate text-xs font-semibold text-slate-900">{user?.fullName}</p>
            <p className="truncate text-[11px] text-slate-500">
              {user?.school ? `${user.school.name} (${user.school.code})` : 'Platform-wide access'}
            </p>
            <span className={`mt-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${config.badgeClass}`}>
              {config.label}
            </span>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-2.5 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 hidden items-center justify-between border-b border-slate-200 bg-white px-8 py-3.5 lg:flex">
          <div>
            <h1 className="text-base font-semibold text-slate-900">{config.portalTitle}</h1>
            <p className="text-xs text-slate-500">
              {user?.school ? `${user.school.name} (${user.school.code})` : 'Platform-wide administration'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                aria-expanded={profileOpen}
                className="inline-flex min-h-10 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:bg-slate-50"
              >
                <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white ${config.accentClass}`}>
                  {initials || <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                </span>
                <span className="hidden max-w-40 truncate text-sm font-medium text-slate-800 xl:inline">
                  {user?.fullName}
                </span>
                <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </button>

              {profileOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
                >
                  <div className="border-b border-slate-100 p-4">
                    <p className="truncate text-sm font-semibold text-slate-900">{user?.fullName}</p>
                    <p className="truncate text-xs text-slate-500">{user?.email}</p>
                    <span className={`mt-2 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${config.badgeClass}`}>
                      {config.label}
                    </span>
                  </div>
                  <div className="p-2">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
