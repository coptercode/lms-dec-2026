import axios from 'axios';
import { api } from './api';
import type { ApiResponse } from '../types/auth';
import type {
  BoardWithGrades,
  BulkImportResult,
  CreateCatalogPayload,
  MapOfferingsResult,
  OfferingMappingInput,
  SchoolOption,
  SchoolSubjectItem,
  SubjectCatalogDetail,
  SubjectCatalogEntry,
  UpdateCatalogPayload,
} from '../types/subjectCatalog';

export function extractApiError(err: unknown, fallback = 'Request failed. Please try again.'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string; message?: string; details?: Array<{ message?: string }> } | undefined;
    if (data?.details && Array.isArray(data.details) && data.details.length > 0 && data.details[0]?.message) {
      return data.details.map((d) => d.message).filter(Boolean).join('; ');
    }
    if (data?.error) return data.error;
    if (data?.message) return data.message;
    if (err.message) return err.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export const subjectCatalogService = {
  async listBoards(): Promise<BoardWithGrades[]> {
    const res = await api.get<ApiResponse<BoardWithGrades[]>>('/boards', {
      params: { includeGrades: 'true' },
    });
    return res.data.data;
  },

  async listSchools(): Promise<SchoolOption[]> {
    const res = await api.get<ApiResponse<{ items: SchoolOption[] } | SchoolOption[]>>('/schools', {
      params: { limit: 100 },
    });
    const payload = res.data.data;
    return Array.isArray(payload) ? payload : payload.items || [];
  },

  async listCatalog(params?: { isActive?: 'true' | 'false'; search?: string }): Promise<SubjectCatalogEntry[]> {
    const res = await api.get<ApiResponse<SubjectCatalogEntry[]>>('/subject-catalog', { params });
    return res.data.data;
  },

  async getCatalogById(id: string, schoolId?: string): Promise<SubjectCatalogDetail> {
    const res = await api.get<ApiResponse<SubjectCatalogDetail>>(`/subject-catalog/${id}`, {
      params: schoolId ? { schoolId } : undefined,
    });
    return res.data.data;
  },

  async createCatalog(payload: CreateCatalogPayload): Promise<SubjectCatalogEntry> {
    const res = await api.post<ApiResponse<SubjectCatalogEntry>>('/subject-catalog', payload);
    return res.data.data;
  },

  async updateCatalog(id: string, payload: UpdateCatalogPayload): Promise<SubjectCatalogEntry> {
    const res = await api.patch<ApiResponse<SubjectCatalogEntry>>(`/subject-catalog/${id}`, payload);
    return res.data.data;
  },

  async mapOfferings(catalogId: string, mappings: OfferingMappingInput[]): Promise<MapOfferingsResult> {
    const res = await api.post<ApiResponse<MapOfferingsResult>>(
      `/subject-catalog/${catalogId}/map-offerings`,
      { mappings }
    );
    return res.data.data;
  },

  async downloadTemplate(format: 'csv' | 'xlsx'): Promise<void> {
    const res = await api.get('/subject-catalog/templates/bulk', {
      params: { format },
      responseType: 'blob',
    });
    const blob = new Blob([res.data], {
      type: format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `subject_catalog_template.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  async bulkImport(payload: {
    format: 'json' | 'csv' | 'xlsx';
    previewOnly: boolean;
    rows?: Array<Record<string, unknown>>;
    contentBase64?: string;
  }): Promise<BulkImportResult> {
    const res = await api.post<ApiResponse<BulkImportResult>>('/subject-catalog/bulk-import', payload);
    return res.data.data;
  },

  async applyPreset(payload: {
    boardCodes: string[];
    gradeNumbers: number[];
    previewOnly: boolean;
  }): Promise<BulkImportResult> {
    const res = await api.post<ApiResponse<BulkImportResult>>('/subject-catalog/apply-preset', payload);
    return res.data.data;
  },

  async listSchoolSubjects(params?: {
    schoolId?: string;
    gradeLevelId?: string;
    includeInactive?: boolean;
  }): Promise<SchoolSubjectItem[]> {
    const res = await api.get<ApiResponse<SchoolSubjectItem[]>>('/subject-catalog/school-subjects', {
      params: {
        ...(params?.schoolId ? { schoolId: params.schoolId } : {}),
        ...(params?.gradeLevelId ? { gradeLevelId: params.gradeLevelId } : {}),
        ...(params?.includeInactive ? { includeInactive: 'true' } : {}),
      },
    });
    return res.data.data;
  },

  async configureSchoolSubject(subjectId: string, isActive: boolean, schoolId?: string): Promise<void> {
    await api.put(`/subject-catalog/school-subjects/${subjectId}`, {
      isActive,
      ...(schoolId ? { schoolId } : {}),
    });
  },

  async bulkConfigureSchoolSubjects(
    configs: Array<{ subjectId: string; isActive: boolean }>,
    schoolId?: string
  ): Promise<void> {
    await api.post('/subject-catalog/school-subjects/bulk', {
      configs,
      ...(schoolId ? { schoolId } : {}),
    });
  },
};
