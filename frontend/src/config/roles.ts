import type { Role } from '../types/auth';

export interface NavItem {
  label: string;
  to: string;
  icon?:
    | 'dashboard'
    | 'schools'
    | 'boards'
    | 'academics'
    | 'curriculum'
    | 'catalog'
    | 'school-subjects'
    | 'users'
    | 'invitations'
    | 'imports'
    | 'parent-links'
    | 'content'
    | 'live-classes'
    | 'assessments'
    | 'attendance'
    | 'announcements'
    | 'subscriptions'
    | 'payments'
    | 'ai-usage'
    | 'storage'
    | 'audit-logs'
    | 'reports'
    | 'settings';
  apiEndpoint?: string;
}

export interface RoleConfig {
  role: Role;
  label: string;
  portalTitle: string;
  basePath: string;
  badgeClass: string;
  accentClass: string;
  description: string;
  navItems: NavItem[];
  plannedModules: Array<{ name: string; endpoint: string }>;
}

/**
 * Navigation & endpoint references strictly mapped to existing mounted Express routes.
 */
export const ROLE_CONFIG: Record<Role, RoleConfig> = {
  student: {
    role: 'student',
    label: 'Student',
    portalTitle: 'Student Portal',
    basePath: '/student',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    accentClass: 'bg-blue-600',
    description: 'Access your subjects, study materials, assessments, chapter progression, assignments, and attendance.',
    navItems: [
      { label: 'Overview', to: '/student' },
    ],
    plannedModules: [
      { name: 'My Subjects & Topics', endpoint: 'GET /api/v1/curriculum/subjects' },
      { name: 'Study Materials', endpoint: 'GET /api/v1/study-materials' },
      { name: 'Assessments & Attempts', endpoint: 'GET /api/v1/assessments' },
      { name: 'Chapter Progression', endpoint: 'GET /api/v1/progression' },
      { name: 'Assignments', endpoint: 'GET /api/v1/assignments' },
      { name: 'Timetable & Attendance', endpoint: 'GET /api/v1/scheduling/timetable' },
      { name: 'AI Tutor Sessions', endpoint: 'GET /api/v1/ai-tutor/sessions' },
      { name: 'Progress Analytics', endpoint: 'GET /api/v1/analytics/student-progress' },
    ],
  },
  teacher: {
    role: 'teacher',
    label: 'Faculty',
    portalTitle: 'Faculty Portal',
    basePath: '/teacher',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    accentClass: 'bg-emerald-600',
    description: 'Manage lesson plans, study materials, assessments, grading, assignments, attendance, and class analytics.',
    navItems: [
      { label: 'Overview', to: '/teacher' },
    ],
    plannedModules: [
      { name: 'Faculty Dashboard', endpoint: 'GET /api/v1/analytics/teacher-overview' },
      { name: 'Lesson Plans', endpoint: 'GET /api/v1/lesson-plans' },
      { name: 'Study Materials', endpoint: 'GET /api/v1/study-materials' },
      { name: 'Assessments & Grading', endpoint: 'GET /api/v1/assessments' },
      { name: 'Assignments & Submissions', endpoint: 'GET /api/v1/assignments' },
      { name: 'Student Attendance', endpoint: 'POST /api/v1/attendance/students/bulk' },
      { name: 'Timetable & Live Classes', endpoint: 'GET /api/v1/communication/live-classes' },
      { name: 'Messages & Announcements', endpoint: 'GET /api/v1/communication/messages/sent' },
    ],
  },
  parent: {
    role: 'parent',
    label: 'Parent',
    portalTitle: 'Parent Portal',
    basePath: '/parent',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    accentClass: 'bg-amber-600',
    description: 'Track linked children’s academic progress, assessments, attendance, announcements, and teacher messages.',
    navItems: [
      { label: 'Overview', to: '/parent' },
    ],
    plannedModules: [
      { name: 'Linked Children', endpoint: 'GET /api/v1/users/my-children' },
      { name: 'Child Progress', endpoint: 'GET /api/v1/analytics/student-progress' },
      { name: 'Assessments', endpoint: 'GET /api/v1/assessments' },
      { name: 'Attendance Summary', endpoint: 'GET /api/v1/attendance/students/summary' },
      { name: 'Announcements', endpoint: 'GET /api/v1/communication/announcements' },
      { name: 'Messages Inbox', endpoint: 'GET /api/v1/communication/messages/inbox' },
      { name: 'Notifications & Preferences', endpoint: 'GET /api/v1/notifications/preferences' },
    ],
  },
  super_admin: {
    role: 'super_admin',
    label: 'Admin',
    portalTitle: 'Admin Portal',
    basePath: '/super-admin',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    accentClass: 'bg-rose-600',
    description: 'Manage multi-board curriculum standards, schools, subscriptions, platform settings, and global analytics.',
    navItems: [
      { label: 'Overview', to: '/super-admin', icon: 'dashboard' },
      { label: 'Schools', to: '/super-admin/schools', icon: 'schools' },
      { label: 'Boards & Grades', to: '/super-admin/boards', icon: 'boards' },
      { label: 'Academics & Assignments', to: '/super-admin/academics', icon: 'academics' },
      { label: 'Chapters & Topics', to: '/super-admin/curriculum', icon: 'curriculum' },
      { label: 'Subject Catalog', to: '/super-admin/subject-catalog', icon: 'catalog' },
      { label: 'School Subjects', to: '/super-admin/school-subjects', icon: 'school-subjects' },
      { label: 'Users', to: '/super-admin/users', icon: 'users' },
      { label: 'Invitations', to: '/super-admin/invitations', icon: 'invitations' },
      { label: 'Bulk Imports', to: '/super-admin/imports', icon: 'imports' },
      { label: 'Parent–Child Links', to: '/super-admin/parent-links', icon: 'parent-links' },
      { label: 'Videos & Materials', to: '/super-admin/content', icon: 'content' },
      { label: 'Live Classes', to: '/super-admin/live-classes', icon: 'live-classes' },
      { label: 'Assessments & Exams', to: '/super-admin/assessments', icon: 'assessments' },
      { label: 'Attendance & Schedule', to: '/super-admin/attendance', icon: 'attendance' },
      { label: 'Announcements', to: '/super-admin/announcements', icon: 'announcements' },
      { label: 'Subscriptions', to: '/super-admin/subscriptions', icon: 'subscriptions' },
      { label: 'Payments', to: '/super-admin/payments', icon: 'payments' },
      { label: 'AI Usage', to: '/super-admin/ai-usage', icon: 'ai-usage' },
      { label: 'Storage', to: '/super-admin/storage', icon: 'storage' },
      { label: 'Audit Logs', to: '/super-admin/audit-logs', icon: 'audit-logs' },
      { label: 'Reports', to: '/super-admin/reports', icon: 'reports' },
      { label: 'Platform Settings', to: '/super-admin/settings', icon: 'settings' },
    ],
    plannedModules: [
      { name: 'Platform Overview', endpoint: 'GET /api/v1/analytics/platform-overview' },
      { name: 'Schools Management', endpoint: 'GET /api/v1/schools' },
      { name: 'Boards & Grades', endpoint: 'GET /api/v1/boards?includeGrades=true' },
      { name: 'Platform Settings', endpoint: 'GET /api/v1/platform-settings' },
      { name: 'Plans & Subscriptions', endpoint: 'GET /api/v1/billing/plans' },
      { name: 'Payment Records', endpoint: 'GET /api/v1/billing/payments' },
      { name: 'Audit Logs', endpoint: 'GET /api/v1/audit-logs' },
    ],
  },
};

export function getHomePathForRole(role: Role): string {
  return ROLE_CONFIG[role].basePath;
}
