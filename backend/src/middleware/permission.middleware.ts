import type {
  Request,
  Response,
  NextFunction,
} from "express";

import {
  authRepository,
} from "../modules/identity/repositories/auth.repository.js";

import type {
  PermissionCode,
} from "../modules/identity/constants/permissions.constants.js";

export interface ScopedPermission {
  permission_code: string;
  role_name: string;
  scope_type: string | null;
  scope_id: string | null;
}

export interface PermissionTarget {
  tenantId: string | null;
  scopeType: "GLOBAL" | "TENANT" | "SCHOOL" |
    "CAMPUS" | "CLASS" | "SUBJECT";
  scopeId: string | null;
}

export function permissionMatches(
  permission: ScopedPermission,
  actorTenantId: string | null,
  target: PermissionTarget
): boolean {

  if (permission.scope_type === "GLOBAL") {
    return permission.role_name === "SUPER_ADMIN" &&
      permission.scope_id === null &&
      actorTenantId === null;
  }

  if (
    !actorTenantId ||
    !target.tenantId ||
    actorTenantId !== target.tenantId
  ) {
    return false;
  }

  if (target.scopeType === "GLOBAL") {
    return false;
  }

  if (permission.scope_type === "TENANT") {
    return permission.scope_id === target.tenantId;
  }

  return permission.scope_type === target.scopeType &&
    permission.scope_id !== null &&
    permission.scope_id === target.scopeId;
}

type TargetResolver = (
  req: Request
) => PermissionTarget | Promise<PermissionTarget>;

export const requirePermissions = (
  resolveTarget: TargetResolver,
  ...requiredPermissions: PermissionCode[]
) => {

  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {

    if (!req.auth) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    if (requiredPermissions.length === 0) {
      res.status(403).json({
        success: false,
        message: "Permission policy missing",
      });
      return;
    }

    try {
      const target = await resolveTarget(req);

      const permissions: ScopedPermission[] =
        await authRepository.getUserPermissions(
          req.auth.userId
        );

      const allowed = requiredPermissions.every(
        (code) => permissions.some(
          (permission) =>
            permission.permission_code === code &&
            permissionMatches(
              permission,
              req.auth!.tenantId,
              target
            )
        )
      );

      if (!allowed) {
        res.status(403).json({
          success: false,
          message: "Access denied: insufficient permissions",
        });
        return;
      }

      next();

    } catch (error) {
      next(error);
    }
  };
};

export const requireTenantPermissions = (
  ...permissions: PermissionCode[]
) => requirePermissions(
  (req) => ({
    tenantId: req.auth!.tenantId,
    scopeType: "TENANT",
    scopeId: req.auth!.tenantId,
  }),
  ...permissions
);
