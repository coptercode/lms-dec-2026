import type {
  Request,
  Response,
  NextFunction,
} from "express";

import {
  LMS_ROLES,
  ROLE_SCOPES,
  type LMSRole,
} from "../modules/identity/constants/roles.constants.js";

export const requireRoles = (
  ...allowedRoles: LMSRole[]
) => {
  return (
    req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.auth) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });

      return;
    }

    const hasAllowedRole = req.auth.roles.some(
      (role) =>
        allowedRoles.some(
          (allowedRole) =>
            role.role_name === allowedRole
        )
    );

    if (!hasAllowedRole) {
      res.status(403).json({
        success: false,
        message: "Access denied: insufficient role privileges",
      });

      return;
    }

    next();
  };
};

export const requireGlobalSuperAdmin = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!req.auth) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });

    return;
  }

  const isGlobalSuperAdmin = req.auth.roles.some(
    (role) =>
      role.role_name === LMS_ROLES.SUPER_ADMIN &&
      role.scope_type === ROLE_SCOPES.GLOBAL &&
      role.scope_id === null
  );

  if (!isGlobalSuperAdmin) {
    res.status(403).json({
      success: false,
      message: "Access denied: global administrator required",
    });

    return;
  }

  next();
};