import { api } from './api';
import type { ApiResponse, Role, UserProfile } from '../types/auth';
import type { PaginatedResult } from './dashboardService';

export interface RegisterUserPayload {
  email: string;
  password: string;
  fullName: string;
  role: Role;
  schoolId?: string | null;
  phone?: string | null;
  admissionNo?: string;
  rollNumber?: string;
  guardianContact?: string;
  employeeCode?: string;
  qualification?: string;
}

export interface UpdateUserPayload {
  fullName?: string;
  phone?: string | null;
  isActive?: boolean;
  rollNumber?: string | null;
  guardianContact?: string | null;
  qualification?: string | null;
}

export interface IssueActivationResult {
  expiresAt?: string;
  deliveryStatus: string;
  message?: string;
}

export interface SubscriptionPlanRecord {
  id: string;
  name: string;
  maxStudents: number;
  maxTeachers: number;
  storageLimitMb: number;
  aiTokenLimit: number;
  priceMonthly: number;
  features: Record<string, unknown> | null;
  createdAt: string;
}

export interface CreatePlanPayload {
  name: string;
  maxStudents: number;
  maxTeachers: number;
  storageLimitMb: number;
  aiTokenLimit: number;
  priceMonthly: number;
  features?: Record<string, unknown> | null;
}

export interface SchoolSubscriptionRecord {
  id: string;
  schoolId: string;
  planId: string;
  status: 'active' | 'past_due' | 'cancelled';
  startDate: string;
  endDate: string;
  createdAt: string;
  school?: { id: string; name: string; code: string };
  plan?: SubscriptionPlanRecord;
}

export interface CreateSubscriptionPayload {
  schoolId: string;
  planId: string;
  status: 'active' | 'past_due' | 'cancelled';
  startDate: string;
  endDate: string;
  syncSchoolLimits: boolean;
}

export interface PaymentRecordItem {
  id: string;
  schoolId: string;
  subscriptionId: string | null;
  amount: number;
  currency: string;
  status: 'paid' | 'pending' | 'failed';
  referenceNo: string;
  paidAt: string | null;
  createdAt: string;
  school?: { id: string; name: string; code: string };
}

export interface CreatePaymentPayload {
  schoolId: string;
  subscriptionId?: string | null;
  amount: number;
  currency: string;
  status: 'paid' | 'pending' | 'failed';
  referenceNo: string;
  paidAt?: string | null;
}

export const sa3Service = {
  // Users
  async listUsers(params?: {
    page?: number;
    limit?: number;
    schoolId?: string;
    role?: Role;
    isActive?: 'true' | 'false';
    search?: string;
  }): Promise<PaginatedResult<UserProfile>> {
    const res = await api.get<ApiResponse<PaginatedResult<UserProfile>>>('/users', { params });
    return res.data.data;
  },

  async registerUser(payload: RegisterUserPayload): Promise<UserProfile> {
    const res = await api.post<ApiResponse<UserProfile>>('/auth/register', payload);
    return res.data.data;
  },

  async updateUser(id: string, payload: UpdateUserPayload, schoolId?: string | null): Promise<UserProfile> {
    const res = await api.patch<ApiResponse<UserProfile>>(`/users/${id}`, payload, {
      params: schoolId ? { schoolId } : undefined,
    });
    return res.data.data;
  },

  async issueActivation(id: string, schoolId?: string | null): Promise<IssueActivationResult> {
    const res = await api.post<ApiResponse<IssueActivationResult>>(`/users/${id}/issue-activation`, {}, {
      params: schoolId ? { schoolId } : undefined,
    });
    return res.data.data;
  },

  // Plans
  async listPlans(): Promise<SubscriptionPlanRecord[]> {
    const res = await api.get<ApiResponse<SubscriptionPlanRecord[]>>('/billing/plans');
    return res.data.data;
  },

  async createPlan(payload: CreatePlanPayload): Promise<SubscriptionPlanRecord> {
    const res = await api.post<ApiResponse<SubscriptionPlanRecord>>('/billing/plans', payload);
    return res.data.data;
  },

  async updatePlan(id: string, payload: Partial<CreatePlanPayload>): Promise<SubscriptionPlanRecord> {
    const res = await api.patch<ApiResponse<SubscriptionPlanRecord>>(`/billing/plans/${id}`, payload);
    return res.data.data;
  },

  // Subscriptions
  async listSubscriptions(params?: {
    page?: number;
    limit?: number;
    schoolId?: string;
    status?: 'active' | 'past_due' | 'cancelled';
  }): Promise<PaginatedResult<SchoolSubscriptionRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<SchoolSubscriptionRecord>>>('/billing/subscriptions', {
      params,
    });
    return res.data.data;
  },

  async createSubscription(payload: CreateSubscriptionPayload): Promise<SchoolSubscriptionRecord> {
    const res = await api.post<ApiResponse<SchoolSubscriptionRecord>>('/billing/subscriptions', payload);
    return res.data.data;
  },

  // Payments (manual ledger)
  async listPayments(params?: {
    page?: number;
    limit?: number;
    schoolId?: string;
    status?: 'paid' | 'pending' | 'failed';
  }): Promise<PaginatedResult<PaymentRecordItem>> {
    const res = await api.get<ApiResponse<PaginatedResult<PaymentRecordItem>>>('/billing/payments', {
      params,
    });
    return res.data.data;
  },

  async createPayment(payload: CreatePaymentPayload): Promise<PaymentRecordItem> {
    const res = await api.post<ApiResponse<PaymentRecordItem>>('/billing/payments', payload);
    return res.data.data;
  },
};
