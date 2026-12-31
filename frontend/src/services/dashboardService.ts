import { api } from './api';
import type { ApiResponse, HealthResponse } from '../types/auth';

export interface NotificationItem {
  id: string;
  schoolId: string | null;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PlatformOverview {
  totalSchools: number;
  activeSchools: number;
  totalUsers: number;
  totalRevenue: number;
  monthlyAiTokensUsed: number;
}

export interface AiTutorStatus {
  configured: boolean;
  provider: string | null;
  model?: string | null;
  message?: string;
}

export interface SchoolSummaryRow {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  storageLimitMb: number;
  aiTokenLimit: number;
  createdAt: string;
  board?: { id: string; name: string; code: string };
}

export interface AuditLogRow {
  id: string;
  schoolId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  user?: { id: string; fullName: string; email: string; role: string } | null;
}

export interface SchoolOverviewData {
  schoolId: string;
  studentsCount: number;
  teachersCount: number;
  sectionsCount: number;
  publishedAssessmentsCount: number;
  aiUsage: {
    tokensUsed?: number;
    tokenLimit?: number;
    limit?: number;
    remainingTokens?: number;
    requestsCount?: number;
  };
}

export interface TeacherOverviewData {
  teacherId: string;
  totalAssignedSections: number;
  totalAssignedSubjects: number;
  totalStudents: number;
  assignedSections: Array<{
    sectionId: string;
    sectionName: string;
    className?: string;
    classRoomName?: string;
    studentCount: number;
    subjects?: Array<{ id: string; name: string; code: string }>;
  }>;
  assessments: {
    count: number;
    publishedCount: number;
    gradedAttemptsCount: number;
    averagePercentage: number;
  };
  assignments: {
    count: number;
    expectedSubmissionsCount: number;
    submittedCount: number;
    gradedCount: number;
    completionRatePercentage: number;
  };
  attendance: {
    totalRecords: number;
    counts: { present: number; absent: number; late: number; excused: number };
    averageAttendancePercentage: number;
  };
}

export interface StudentDashboardData {
  student: {
    fullName: string;
    email: string;
    admissionNo: string;
    rollNumber?: string | null;
  };
  academics: {
    board?: { name: string; code: string } | null;
    academicYear?: { name: string } | null;
    gradeLevel?: { gradeNumber: number; name: string } | null;
    classRoom?: { name: string } | null;
    section?: { name: string; classTeacher?: { fullName: string } | null } | null;
  };
  subjects: Array<{ id: string; name: string; code: string }>;
  progress: {
    overall: {
      totalChapters: number;
      completedChapters: number;
      unlockedChapters: number;
      lockedChapters: number;
      completionPercentage: number;
    };
    bySubject: Array<{
      subjectId: string;
      subjectName: string;
      totalChapters: number;
      completedChapters: number;
      completionPercentage: number;
    }>;
  };
  upcomingExams: {
    assessments: Array<{ id: string; title: string; scheduledAt?: string | null; totalMarks: number }>;
    calendarEvents: Array<{ id: string; title: string; startDate: string }>;
  };
  assignments: {
    summary: { totalCount: number; pendingCount: number; overdueCount: number; submittedCount: number; gradedCount: number };
    pending: Array<{ id: string; title: string; dueDate: string; isOverdue?: boolean; maxMarks: number }>;
  };
  attendance: {
    summary: { totalDays: number; attendancePercentage: number };
  };
  assessmentResults: {
    summary: { gradedCount: number; averagePercentage: number; bestPercentage: number; passedCount: number; failedCount: number };
  };
  recommendations: Array<{ type: string; title?: string; reason: string }>;
  announcements: Array<{ id: string; title: string; body: string; publishedAt: string }>;
}

export interface ParentChildDashboard {
  student: {
    id: string;
    fullName: string;
    admissionNo: string;
    section?: { name: string; classRoom?: { name: string } | null } | null;
  };
  attendance: { summary: { totalDays: number; attendancePercentage: number } };
  assessmentResults: { summary: { gradedCount: number; averagePercentage: number } };
  assignments: { summary: { pendingCount: number; overdueCount: number; totalCount: number } };
  progress: { overall: { totalChapters: number; completedChapters: number; completionPercentage: number } };
  alerts: Array<{ type: string; severity?: string; message: string }>;
  teacherFeedback: Array<{ source: string; comment?: string; marks?: number; maxMarks?: number; createdAt?: string }>;
}

export interface ParentDashboardData {
  summary: {
    totalChildren: number;
    totalAlerts: number;
    totalPendingAssignments: number;
    totalOverdueAssignments: number;
  };
  children: ParentChildDashboard[];
  announcements: Array<{ id: string; title: string; body: string; publishedAt: string }>;
}

export const dashboardService = {
  async getHealth(): Promise<HealthResponse> {
    const res = await api.get<HealthResponse>('/health');
    return res.data;
  },
  async getAiTutorStatus(): Promise<AiTutorStatus> {
    const res = await api.get<ApiResponse<AiTutorStatus>>('/ai-tutor/status');
    return res.data.data;
  },
  async getPlatformOverview(): Promise<PlatformOverview> {
    const res = await api.get<ApiResponse<PlatformOverview>>('/analytics/platform-overview');
    return res.data.data;
  },
  async listRecentSchools(limit = 5): Promise<PaginatedResult<SchoolSummaryRow>> {
    const res = await api.get<ApiResponse<PaginatedResult<SchoolSummaryRow>>>('/schools', { params: { page: 1, limit } });
    return res.data.data;
  },
  async listRecentAuditLogs(limit = 8): Promise<PaginatedResult<AuditLogRow>> {
    const res = await api.get<ApiResponse<PaginatedResult<AuditLogRow>>>('/audit-logs', { params: { page: 1, limit } });
    return res.data.data;
  },
  async getSchoolOverview(): Promise<SchoolOverviewData> {
    const res = await api.get<ApiResponse<SchoolOverviewData>>('/analytics/school-overview');
    return res.data.data;
  },
  async getTeacherOverview(): Promise<TeacherOverviewData> {
    const res = await api.get<ApiResponse<TeacherOverviewData>>('/analytics/teacher-overview');
    return res.data.data;
  },
  async getStudentDashboard(): Promise<StudentDashboardData> {
    const res = await api.get<ApiResponse<StudentDashboardData>>('/analytics/student-dashboard');
    return res.data.data;
  },
  async getParentDashboard(): Promise<ParentDashboardData> {
    const res = await api.get<ApiResponse<ParentDashboardData>>('/analytics/parent-dashboard');
    return res.data.data;
  },
  async listNotifications(params?: { page?: number; limit?: number; isRead?: boolean }): Promise<PaginatedResult<NotificationItem>> {
    const res = await api.get<ApiResponse<PaginatedResult<NotificationItem>>>('/notifications', {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 10,
        ...(params?.isRead !== undefined ? { isRead: String(params.isRead) } : {}),
      },
    });
    return res.data.data;
  },
  async markNotificationRead(id: string): Promise<void> {
    await api.patch(`/notifications/${id}/read`);
  },
  async markAllNotificationsRead(): Promise<number> {
    const res = await api.post<ApiResponse<{ updatedCount: number }>>('/notifications/read-all');
    return res.data.data.updatedCount;
  },
};
