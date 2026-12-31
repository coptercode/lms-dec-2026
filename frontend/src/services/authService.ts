import { api } from './api';
import type { ApiResponse, HealthResponse, LoginPayload, LoginResult, UserProfile } from '../types/auth';

export const authService = {
  async checkHealth(): Promise<HealthResponse> {
    const res = await api.get<HealthResponse>('/health');
    return res.data;
  },

  async login(payload: LoginPayload): Promise<LoginResult> {
    const res = await api.post<ApiResponse<LoginResult>>('/auth/login', payload);
    return res.data.data;
  },

  async getMe(): Promise<UserProfile> {
    const res = await api.get<ApiResponse<UserProfile>>('/auth/me');
    return res.data.data;
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<{ message?: string }> {
    const res = await api.post<ApiResponse<never>>('/auth/change-password', {
      currentPassword,
      newPassword,
    });
    return { message: res.data.message };
  },
};
