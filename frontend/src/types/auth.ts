export type Role =
  | 'student'
  | 'teacher'
  | 'parent'
  | 'super_admin';

export interface SchoolSummary {
  id: string;
  name: string;
  code: string;
  boardId: string;
}

export interface StudentProfileSummary {
  id: string;
  sectionId: string | null;
  academicYearId: string | null;
  admissionNo: string;
  rollNumber?: string | null;
}

export interface TeacherProfileSummary {
  id: string;
  employeeCode: string;
  qualification?: string | null;
}

export interface UserProfile {
  id: string;
  schoolId: string | null;
  email: string;
  fullName: string;
  role: Role;
  phone: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  studentProfile: StudentProfileSummary | null;
  teacherProfile: TeacherProfileSummary | null;
  school?: SchoolSummary | null;
  createdAt?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  error?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResult {
  token: string;
  user: UserProfile;
}

export interface HealthResponse {
  success: boolean;
  status: string;
  database: string;
}
