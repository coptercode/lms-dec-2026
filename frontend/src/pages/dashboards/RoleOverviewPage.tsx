import type { Role } from '../../types/auth';
import { SuperAdminDashboard } from './SuperAdminDashboard';
import { TeacherDashboard } from './TeacherDashboard';
import { StudentDashboard } from './StudentDashboard';
import { ParentDashboard } from './ParentDashboard';

interface RoleOverviewPageProps {
  role: Role;
}

export function RoleOverviewPage({ role }: RoleOverviewPageProps) {
  switch (role) {
    case 'super_admin':
      return <SuperAdminDashboard />;
    case 'teacher':
      return <TeacherDashboard />;
    case 'student':
      return <StudentDashboard />;
    case 'parent':
      return <ParentDashboard />;
  }
}
