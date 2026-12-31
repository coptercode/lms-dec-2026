import React from 'react';
import { LMSProvider, useLMS } from './context/LMSContext';
import { ROLES } from './data/roles';
import { AuthScreens } from './components/auth/AuthScreens';
import { AppShell } from './components/layout/AppShell';
import { ForbiddenState } from './components/ui/Primitives';

// Student
import { StudentDashboard } from './components/student/StudentDashboard';
import { SubjectsChapters } from './components/student/SubjectsChapters';
import { TopicLearningPage } from './components/student/TopicLearningPage';
import { AITutorPage } from './components/student/AITutorPage';
import { AssessmentEngine } from './components/student/AssessmentEngine';
import { QuizGamesPage } from './components/quizGames/QuizGamesPage';
import { AssignmentsPage } from './components/student/AssignmentsPage';
import {
  AttendancePage,
  FlashcardsPage,
  MistakeNotebookPage,
  RevisionSchedulePage,
  StudyPlannerPage,
  TimetablePage,
} from './components/student/StudentExtras';

// Teacher
import {
  RemediationPage,
  TeacherClassesPage,
  TeacherCurriculumPage,
  TeacherDashboard,
  TeacherQuestionBankPage,
} from './components/teacher/TeacherDashboard';
import { FacultyOverridePage } from './components/teacher/FacultyOverridePage';
import { AIVideoStudio } from './components/teacher/AIVideoStudio';

// Specialized Portals
import { ParentDashboard, TeacherContactPage } from './components/portals/ParentPortal';
import {
  AuditLogsPage,
  CoordinatorDashboard,
  TeacherAllocationPage,
} from './components/portals/CoordinatorPortal';
import {
  BoardsConfigPage,
  CampusManagementPage,
  PoliciesPage,
  SchoolAdminDashboard,
  UsersManagementPage,
} from './components/portals/SchoolAdminPortal';
import { ReviewerDashboard } from './components/portals/ReviewerPortal';
import { SuperAdminDashboard, SupportPortal } from './components/portals/SuperAdminSupport';

// Shared Modules
import { LiveClassPage } from './components/shared/LiveClassPage';
import { MediaLibraryPage } from './components/shared/MediaLibraryPage';
import { AnalyticsPage } from './components/shared/AnalyticsPage';
import {
  BillingPage,
  NotificationsPage,
  SettingsPage,
} from './components/shared/BillingNotificationsSettings';
import {
  AchievementsCertificatesPage,
  AnnouncementsPage,
  KnowledgeBasePage,
  PracticeQuestionsPage,
  TeacherDoubtsPage,
} from './components/shared/PortalPages';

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
      case 'practice': return <PracticeQuestionsPage />;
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

  return <AppShell>{renderPage()}</AppShell>;
};

export const App: React.FC = () => (
  <LMSProvider>
    <PortalRouter />
  </LMSProvider>
);

export default App;
