import { api } from './api';
import type { ApiResponse } from '../types/auth';
import type { AiTutorStatus, PaginatedResult } from './dashboardService';

export interface AiVideoCapabilities {
  scriptGenerator?: { configured?: boolean; provider?: string | null; model?: string | null };
  videoRenderer?: { configured?: boolean; provider?: string | null };
  configured?: boolean;
  provider?: string | null;
  [key: string]: unknown;
}

export interface SchoolMonthlyAiUsage {
  aiTokenLimit: number;
  tokensUsedThisMonth: number;
  remainingTokens: number;
}

export interface StoredFileItem {
  id: string;
  schoolId: string;
  uploadedById: string;
  purpose: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  downloadPath: string;
  createdAt: string;
}

export interface DetailedAuditLogItem {
  id: string;
  schoolId: string | null;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  user?: {
    id: string;
    fullName: string;
    email: string;
    role: string;
  } | null;
}

export interface SchoolReportSummary {
  school: {
    id: string;
    name: string;
    code: string;
    isActive: boolean;
    board?: { id: string; name: string; code: string; isActive: boolean };
  };
  users: {
    studentsTotal: number;
    studentsActive: number;
    teachersTotal: number;
    teachersActive: number;
    parentsTotal: number;
  };
  academics: {
    academicYearsCount: number;
    classRoomsCount: number;
    sectionsCount: number;
    subjectsCount: number;
    publishedAssessmentsCount: number;
    assignmentsCount: number;
  };
  attendance: {
    totalRecords: number;
    counts: { present: number; absent: number; late: number; excused: number };
    attendancePercentage: number;
  };
  storage: {
    usedBytes: number;
    limitMb: number;
  };
}

export type SchoolReportType =
  | 'students'
  | 'teachers'
  | 'enrollments'
  | 'teacher-assignments'
  | 'curriculum';

export const sa4Service = {
  // AI Usage & Status
  async getAiTutorStatus(): Promise<AiTutorStatus> {
    const res = await api.get<ApiResponse<AiTutorStatus>>('/ai-tutor/status');
    return res.data.data;
  },

  async getAiVideoCapabilities(): Promise<AiVideoCapabilities> {
    const res = await api.get<ApiResponse<AiVideoCapabilities>>('/ai-videos/capabilities');
    return res.data.data;
  },

  async getSchoolAiUsage(schoolId: string): Promise<SchoolMonthlyAiUsage> {
    const res = await api.get<ApiResponse<SchoolMonthlyAiUsage>>('/ai-tutor/usage', {
      params: { schoolId },
    });
    return res.data.data;
  },

  // Storage & Files
  async listFiles(params: {
    schoolId: string;
    purpose?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<StoredFileItem>> {
    const res = await api.get<ApiResponse<PaginatedResult<StoredFileItem>>>('/files', { params });
    return res.data.data;
  },

  async downloadFile(fileId: string, originalName: string, schoolId: string): Promise<void> {
    const res = await api.get(`/files/${fileId}/download`, {
      params: { schoolId },
      responseType: 'blob',
    });
    const url = URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.download = originalName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  async deleteFile(fileId: string, schoolId: string): Promise<void> {
    await api.delete(`/files/${fileId}`, { params: { schoolId } });
  },

  // Audit Logs
  async listAuditLogs(params?: {
    schoolId?: string;
    action?: string;
    entityType?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<DetailedAuditLogItem>> {
    const res = await api.get<ApiResponse<PaginatedResult<DetailedAuditLogItem>>>('/audit-logs', {
      params,
    });
    return res.data.data;
  },

  // School Reports
  async getSchoolReportSummary(schoolId: string): Promise<SchoolReportSummary> {
    const res = await api.get<ApiResponse<SchoolReportSummary>>(
      `/schools/${schoolId}/reports/summary`
    );
    return res.data.data;
  },

  async exportSchoolReport(
    schoolId: string,
    schoolCode: string,
    type: SchoolReportType,
    format: 'csv' | 'xlsx'
  ): Promise<void> {
    const res = await api.get(`/schools/${schoolId}/reports/export`, {
      params: { type, format },
      responseType: 'blob',
    });
    const url = URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${schoolCode}_${type}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
