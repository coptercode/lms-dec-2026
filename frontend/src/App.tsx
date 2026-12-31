import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { ActivateAccountPage } from './pages/ActivateAccountPage';
import { UnauthorizedPage } from './pages/UnauthorizedPage';
import { RoleOverviewPage } from './pages/dashboards/RoleOverviewPage';
import { SubjectCatalogPage } from './pages/subject-catalog/SubjectCatalogPage';
import { SchoolSubjectsPage } from './pages/subject-catalog/SchoolSubjectsPage';
import { SchoolsPage } from './pages/super-admin/SchoolsPage';
import { BoardsPage } from './pages/super-admin/BoardsPage';
import { PlatformSettingsPage } from './pages/super-admin/PlatformSettingsPage';
import { UsersPage } from './pages/super-admin/UsersPage';
import { SubscriptionsPage } from './pages/super-admin/SubscriptionsPage';
import { PaymentsPage } from './pages/super-admin/PaymentsPage';
import { AiUsagePage } from './pages/super-admin/AiUsagePage';
import { StoragePage } from './pages/super-admin/StoragePage';
import { AuditLogsPage } from './pages/super-admin/AuditLogsPage';
import { ReportsPage } from './pages/super-admin/ReportsPage';
import { InvitationsPage } from './pages/admin/InvitationsPage';
import { ImportsPage } from './pages/admin/ImportsPage';
import { ParentLinksPage } from './pages/admin/ParentLinksPage';
import { AcademicsPage } from './pages/admin/AcademicsPage';
import { CurriculumPage } from './pages/admin/CurriculumPage';
import { ContentPage } from './pages/admin/ContentPage';
import { LiveClassesPage } from './pages/admin/LiveClassesPage';
import { AssessmentsAdminPage } from './pages/admin/AssessmentsAdminPage';
import { AttendanceAdminPage } from './pages/admin/AttendanceAdminPage';
import { AnnouncementsPage } from './pages/admin/AnnouncementsPage';
import { StudentLayout } from './layouts/StudentLayout';
import { TeacherLayout } from './layouts/TeacherLayout';
import { ParentLayout } from './layouts/ParentLayout';
import { SuperAdminLayout } from './layouts/SuperAdminLayout';

export default function App() {
  return (
    <Routes>
      {/* Public Landing / Sign-In */}
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/activate" element={<ActivateAccountPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />

      {/* Student Portal */}
      <Route element={<ProtectedRoute allowedRoles={['student']} />}>
        <Route path="/student" element={<StudentLayout />}>
          <Route index element={<RoleOverviewPage role="student" />} />
        </Route>
      </Route>

      {/* Teacher Portal */}
      <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
        <Route path="/teacher" element={<TeacherLayout />}>
          <Route index element={<RoleOverviewPage role="teacher" />} />
        </Route>
      </Route>

      {/* Parent Portal */}
      <Route element={<ProtectedRoute allowedRoles={['parent']} />}>
        <Route path="/parent" element={<ParentLayout />}>
          <Route index element={<RoleOverviewPage role="parent" />} />
        </Route>
      </Route>

      {/* Admin Portal */}
      <Route element={<ProtectedRoute allowedRoles={['super_admin']} />}>
        <Route path="/super-admin" element={<SuperAdminLayout />}>
          <Route index element={<RoleOverviewPage role="super_admin" />} />
          <Route path="schools" element={<SchoolsPage />} />
          <Route path="boards" element={<BoardsPage />} />
          <Route path="academics" element={<AcademicsPage />} />
          <Route path="curriculum" element={<CurriculumPage />} />
          <Route path="subject-catalog" element={<SubjectCatalogPage />} />
          <Route path="school-subjects" element={<SchoolSubjectsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="invitations" element={<InvitationsPage />} />
          <Route path="imports" element={<ImportsPage />} />
          <Route path="parent-links" element={<ParentLinksPage />} />
          <Route path="content" element={<ContentPage />} />
          <Route path="live-classes" element={<LiveClassesPage />} />
          <Route path="assessments" element={<AssessmentsAdminPage />} />
          <Route path="attendance" element={<AttendanceAdminPage />} />
          <Route path="announcements" element={<AnnouncementsPage />} />
          <Route path="subscriptions" element={<SubscriptionsPage />} />
          <Route path="payments" element={<PaymentsPage />} />
          <Route path="ai-usage" element={<AiUsagePage />} />
          <Route path="storage" element={<StoragePage />} />
          <Route path="audit-logs" element={<AuditLogsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings" element={<PlatformSettingsPage />} />
        </Route>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
