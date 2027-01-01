import React from 'react';
import { LMSProvider, useLMS } from './context/LMSContext';
import { ROLES } from './data/roles';
import { AuthScreens } from './components/auth/AuthScreens';
import { AppShell } from './components/layout/AppShell';
import { ForbiddenState } from './components/ui/Primitives';

// Teacher

// Shared Modules

const StudentDashboard = React.lazy(() => import('./components/student/StudentDashboard').then((m) => ({ default: m.StudentDashboard })));
const SubjectsChapters = React.lazy(() => import('./components/student/SubjectsChapters').then((m) => ({ default: m.SubjectsChapters })));
const TopicLearningPage = React.lazy(() => import('./components/student/TopicLearningPage').then((m) => ({ default: m.TopicLearningPage })));
const AITutorPage = React.lazy(() => import('./components/student/AITutorPage').then((m) => ({ default: m.AITutorPage })));
const AssessmentEngine = React.lazy(() => import('./components/student/AssessmentEngine').then((m) => ({ default: m.AssessmentEngine })));
const AssignmentsPage = React.lazy(() => import('./components/student/AssignmentsPage').then((m) => ({ default: m.AssignmentsPage })));
const AttendancePage = React.lazy(() => import('./components/student/StudentExtras').then((m) => ({ default: m.AttendancePage })));
const FlashcardsPage = React.lazy(() => import('./components/student/StudentExtras').then((m) => ({ default: m.FlashcardsPage })));
const MistakeNotebookPage = React.lazy(() => import('./components/student/StudentExtras').then((m) => ({ default: m.MistakeNotebookPage })));
const RevisionSchedulePage = React.lazy(() => import('./components/student/StudentExtras').then((m) => ({ default: m.RevisionSchedulePage })));
const StudyPlannerPage = React.lazy(() => import('./components/student/StudentExtras').then((m) => ({ default: m.StudyPlannerPage })));
const TimetablePage = React.lazy(() => import('./components/student/StudentExtras').then((m) => ({ default: m.TimetablePage })));
const RemediationPage = React.lazy(() => import('./components/teacher/TeacherDashboard').then((m) => ({ default: m.RemediationPage })));
const TeacherClassesPage = React.lazy(() => import('./components/teacher/TeacherDashboard').then((m) => ({ default: m.TeacherClassesPage })));
const TeacherCurriculumPage = React.lazy(() => import('./components/teacher/TeacherDashboard').then((m) => ({ default: m.TeacherCurriculumPage })));
const TeacherDashboard = React.lazy(() => import('./components/teacher/TeacherDashboard').then((m) => ({ default: m.TeacherDashboard })));
const TeacherQuestionBankPage = React.lazy(() => import('./components/teacher/TeacherDashboard').then((m) => ({ default: m.TeacherQuestionBankPage })));
const FacultyOverridePage = React.lazy(() => import('./components/teacher/FacultyOverridePage').then((m) => ({ default: m.FacultyOverridePage })));
const AIVideoStudio = React.lazy(() => import('./components/teacher/AIVideoStudio').then((m) => ({ default: m.AIVideoStudio })));
const ParentDashboard = React.lazy(() => import('./components/portals/ParentPortal').then((m) => ({ default: m.ParentDashboard })));
const TeacherContactPage = React.lazy(() => import('./components/portals/ParentPortal').then((m) => ({ default: m.TeacherContactPage })));
const AuditLogsPage = React.lazy(() => import('./components/portals/CoordinatorPortal').then((m) => ({ default: m.AuditLogsPage })));
const CoordinatorDashboard = React.lazy(() => import('./components/portals/CoordinatorPortal').then((m) => ({ default: m.CoordinatorDashboard })));
const TeacherAllocationPage = React.lazy(() => import('./components/portals/CoordinatorPortal').then((m) => ({ default: m.TeacherAllocationPage })));
const BoardsConfigPage = React.lazy(() => import('./components/portals/SchoolAdminPortal').then((m) => ({ default: m.BoardsConfigPage })));
const CampusManagementPage = React.lazy(() => import('./components/portals/SchoolAdminPortal').then((m) => ({ default: m.CampusManagementPage })));
const PoliciesPage = React.lazy(() => import('./components/portals/SchoolAdminPortal').then((m) => ({ default: m.PoliciesPage })));
const SchoolAdminDashboard = React.lazy(() => import('./components/portals/SchoolAdminPortal').then((m) => ({ default: m.SchoolAdminDashboard })));
const UsersManagementPage = React.lazy(() => import('./components/portals/SchoolAdminPortal').then((m) => ({ default: m.UsersManagementPage })));
const ReviewerDashboard = React.lazy(() => import('./components/portals/ReviewerPortal').then((m) => ({ default: m.ReviewerDashboard })));
const SuperAdminDashboard = React.lazy(() => import('./components/portals/SuperAdminSupport').then((m) => ({ default: m.SuperAdminDashboard })));
const SupportPortal = React.lazy(() => import('./components/portals/SuperAdminSupport').then((m) => ({ default: m.SupportPortal })));
const LiveClassPage = React.lazy(() => import('./components/shared/LiveClassPage').then((m) => ({ default: m.LiveClassPage })));
const MediaLibraryPage = React.lazy(() => import('./components/shared/MediaLibraryPage').then((m) => ({ default: m.MediaLibraryPage })));
const AnalyticsPage = React.lazy(() => import('./components/shared/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const BillingPage = React.lazy(() => import('./components/shared/BillingNotificationsSettings').then((m) => ({ default: m.BillingPage })));
const NotificationsPage = React.lazy(() => import('./components/shared/BillingNotificationsSettings').then((m) => ({ default: m.NotificationsPage })));
const SettingsPage = React.lazy(() => import('./components/shared/BillingNotificationsSettings').then((m) => ({ default: m.SettingsPage })));
const AchievementsCertificatesPage = React.lazy(() => import('./components/shared/PortalPages').then((m) => ({ default: m.AchievementsCertificatesPage })));
const AnnouncementsPage = React.lazy(() => import('./components/shared/PortalPages').then((m) => ({ default: m.AnnouncementsPage })));
const KnowledgeBasePage = React.lazy(() => import('./components/shared/PortalPages').then((m) => ({ default: m.KnowledgeBasePage })));
const PracticeQuestionsPage = React.lazy(() => import('./components/shared/PortalPages').then((m) => ({ default: m.PracticeQuestionsPage })));
const TeacherDoubtsPage = React.lazy(() => import('./components/shared/PortalPages').then((m) => ({ default: m.TeacherDoubtsPage })));
const QuizGamesPage = React.lazy(() => import('./components/quizGames/QuizGamesPage').then((m) => ({ default: m.QuizGamesPage })));

const PortalRouter: React.FC = () => {
  const { isAuthenticated, role, activeRoute } = useLMS();

  if (!isAuthenticated) {
    return <AuthScreens />;
  }

  const allowed = ROLES[role].allowedModules;

  const renderPage = () => {
    // Role-specific dashboards
    if (activeRoute === 'dashboard') {
      switch (role) {
        case 'student': return <StudentDashboard />;
        case 'teacher': return <TeacherDashboard />;
        case 'parent': return <ParentDashboard />;
        case 'coordinator': return <CoordinatorDashboard />;
        case 'school_admin': return <SchoolAdminDashboard />;
        case 'reviewer': return <ReviewerDashboard />;
        case 'super_admin': return <SuperAdminDashboard />;
        case 'support': return <SupportPortal />;
      }
    }

    // Strict RBAC guard
    const normalizedRoute = activeRoute === 'topic_learn' ? 'topic_learn' : activeRoute;
    if (!allowed.includes(normalizedRoute)) {
      return <ForbiddenState moduleName={activeRoute.replace('_', ' ')} roleName={ROLES[role].label} />;
    }

    switch (activeRoute) {
      // Student
      case 'subjects': return <SubjectsChapters />;
      case 'topic_learn': return <TopicLearningPage />;
      case 'ai_tutor': return <AITutorPage />;
      case 'assessments': return <AssessmentEngine />;
      case 'quiz_games': return <QuizGamesPage />;
      case 'assignments': return <AssignmentsPage />;
      case 'timetable': return <TimetablePage />;
      case 'attendance': return <AttendancePage />;
      case 'planner': return <StudyPlannerPage />;
      case 'flashcards': return <FlashcardsPage />;
      case 'mistakes': return <MistakeNotebookPage />;
      case 'revision': return <RevisionSchedulePage />;

      // Teacher
      case 'classes':
      case 'students': return <TeacherClassesPage />;
      case 'curriculum':
      case 'lesson_planner': return <TeacherCurriculumPage />;
      case 'question_bank': return <TeacherQuestionBankPage />;
      case 'grading': return <AssignmentsPage />;
      case 'video_studio': return <AIVideoStudio />;
      case 'overrides': return <FacultyOverridePage />;
      case 'remediation': return <RemediationPage />;
      case 'doubts': return <TeacherDoubtsPage />;
      case 'announcements': return <AnnouncementsPage />;

      // Parent
      case 'teacher_contact': return <TeacherContactPage />;

      // Coordinator
      case 'teacher_allocation': return <TeacherAllocationPage />;
      case 'audit_logs': return <AuditLogsPage />;

      // School Admin
      case 'campus': return <CampusManagementPage />;
      case 'users_mgmt': return <UsersManagementPage />;
      case 'boards_config': return <BoardsConfigPage />;
      case 'policies': return <PoliciesPage />;

      // Reviewer
      case 'review_queue':
      case 'video_review': return <ReviewerDashboard />;

      // Super Admin
      case 'tenants':
      case 'ai_monitoring':
      case 'service_health':
      case 'feature_flags': return <SuperAdminDashboard />;

      // Support
      case 'tickets':
      case 'support_access':
      case 'resolution_history': return <SupportPortal />;
      case 'knowledge_base': return <KnowledgeBasePage />;

      // Shared
      case 'live_class': return <LiveClassPage />;
      case 'library': return <MediaLibraryPage />;
      case 'analytics': return <AnalyticsPage />;
      case 'achievements': return <AchievementsCertificatesPage />;
      case 'billing': return <BillingPage />;
      case 'notifications': return <NotificationsPage />;
      case 'settings': return <SettingsPage />;

      default: return <StudentDashboard />;
    }
  };

  return (
    <AppShell>
      <React.Suspense fallback={<p role="status" className="p-6 text-sm text-[#64748B]">Loading page…</p>}>
        {renderPage()}
      </React.Suspense>
    </AppShell>
  );
};

export const App: React.FC = () => (
  <LMSProvider>
    <PortalRouter />
  </LMSProvider>
);

export default App;
