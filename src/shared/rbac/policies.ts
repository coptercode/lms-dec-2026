import { RoleCode } from '../../generated/prisma/client.js';
import type { AuthContext } from '../auth/middleware.js';

export const PLATFORM_ONLY_ROLES: ReadonlySet<RoleCode> = new Set([
  RoleCode.SUPER_ADMIN,
  RoleCode.SUPPORT,
  RoleCode.CONTENT_REVIEWER,
]);

export function isPlatformRole(role: RoleCode): boolean {
  return PLATFORM_ONLY_ROLES.has(role);
}

export function hasRole(auth: AuthContext, role: RoleCode): boolean {
  return auth.roles.some((grant) => grant.code === role);
}

export function isSuperAdmin(auth: AuthContext): boolean {
  return hasRole(auth, RoleCode.SUPER_ADMIN);
}

export function isContentReviewer(auth: AuthContext): boolean {
  return hasRole(auth, RoleCode.CONTENT_REVIEWER) && auth.schoolId === null;
}

export function isSchoolAdminFor(auth: AuthContext, schoolId: string): boolean {
  return auth.roles.some(
    (grant) => grant.code === RoleCode.SCHOOL_ADMIN && grant.schoolId === schoolId,
  );
}

export function isCoordinatorFor(auth: AuthContext, schoolId: string): boolean {
  return auth.roles.some(
    (grant) => grant.code === RoleCode.COORDINATOR && grant.schoolId === schoolId,
  );
}

export function primaryRoleCode(auth: AuthContext): string | null {
  return auth.roles[0]?.code ?? null;
}
