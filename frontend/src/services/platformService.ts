import { api } from './api';
import type { ApiResponse } from '../types/auth';
import type { PaginatedResult } from './dashboardService';
import type { BoardWithGrades, GradeLevelItem } from '../types/subjectCatalog';

export interface SchoolRecord {
  id: string;
  name: string;
  code: string;
  boardId: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  storageLimitMb: number;
  aiTokenLimit: number;
  createdAt: string;
  updatedAt: string;
  board?: {
    id: string;
    name: string;
    code: string;
  };
  _count?: {
    users: number;
    studentProfiles: number;
    teacherProfiles: number;
  };
}

export interface CreateSchoolPayload {
  name: string;
  code: string;
  boardId: string;
  address?: string | null;
  phone?: string | null;
  storageLimitMb?: number;
  aiTokenLimit?: number;
}

export interface UpdateSchoolPayload {
  name?: string;
  boardId?: string;
  address?: string | null;
  phone?: string | null;
  storageLimitMb?: number;
  aiTokenLimit?: number;
}

export interface CreateBoardPayload {
  name: string;
  code: string;
  description?: string;
  isActive?: boolean;
}

export interface UpdateBoardPayload {
  name?: string;
  code?: string;
  description?: string;
  isActive?: boolean;
}

export interface PlatformSettingRecord {
  id: string;
  key: string;
  value: unknown;
  updatedBy: string | null;
  updatedAt: string;
}

export const platformService = {
  // Schools
  async listSchools(params?: {
    page?: number;
    limit?: number;
    search?: string;
    boardId?: string;
    isActive?: 'true' | 'false';
  }): Promise<PaginatedResult<SchoolRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<SchoolRecord>>>('/schools', { params });
    return res.data.data;
  },

  async getSchool(id: string): Promise<SchoolRecord> {
    const res = await api.get<ApiResponse<SchoolRecord>>(`/schools/${id}`);
    return res.data.data;
  },

  async createSchool(payload: CreateSchoolPayload): Promise<SchoolRecord> {
    const res = await api.post<ApiResponse<SchoolRecord>>('/schools', payload);
    return res.data.data;
  },

  async updateSchool(id: string, payload: UpdateSchoolPayload): Promise<SchoolRecord> {
    const res = await api.patch<ApiResponse<SchoolRecord>>(`/schools/${id}`, payload);
    return res.data.data;
  },

  async updateSchoolStatus(id: string, isActive: boolean): Promise<SchoolRecord> {
    const res = await api.patch<ApiResponse<SchoolRecord>>(`/schools/${id}/status`, { isActive });
    return res.data.data;
  },

  // Boards & Grades
  async listBoards(): Promise<BoardWithGrades[]> {
    const res = await api.get<ApiResponse<BoardWithGrades[]>>('/boards', {
      params: { includeGrades: 'true' },
    });
    return res.data.data;
  },

  async createBoard(payload: CreateBoardPayload): Promise<BoardWithGrades> {
    const res = await api.post<ApiResponse<BoardWithGrades>>('/boards', payload);
    return res.data.data;
  },

  async updateBoard(id: string, payload: UpdateBoardPayload): Promise<BoardWithGrades> {
    const res = await api.patch<ApiResponse<BoardWithGrades>>(`/boards/${id}`, payload);
    return res.data.data;
  },

  async createGrade(boardId: string, payload: { gradeNumber: number; name: string }): Promise<GradeLevelItem> {
    const res = await api.post<ApiResponse<GradeLevelItem>>(`/boards/${boardId}/grades`, payload);
    return res.data.data;
  },

  // Platform Settings
  async listPlatformSettings(): Promise<PlatformSettingRecord[]> {
    const res = await api.get<ApiResponse<PlatformSettingRecord[]>>('/platform-settings');
    return res.data.data;
  },

  async upsertPlatformSetting(key: string, value: unknown): Promise<PlatformSettingRecord> {
    const res = await api.put<ApiResponse<PlatformSettingRecord>>(
      `/platform-settings/${encodeURIComponent(key)}`,
      { value }
    );
    return res.data.data;
  },
};
