export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthUser {
  user_id: string;
  tenant_id: string | null;
  first_name: string;
  last_name: string | null;
  email: string;
  account_status: string | null;
  email_verified: boolean | null;
}

export interface UserCredentials extends AuthUser {
  password_hash: string;
}

export interface UserRole {
  role_id: string;
  role_name: string;
  scope_type: string | null;
  scope_id: string | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
}

export interface AuthenticatedUser {
  userId: string;
  tenantId: string | null;
  sessionId: string;
  roles: UserRole[];
}

export interface LoginResponse extends TokenPair {
  user: AuthUser;
  roles: UserRole[];
}