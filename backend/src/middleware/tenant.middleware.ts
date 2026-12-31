import type {
  Request,
  Response,
  NextFunction,
} from "express";

export const requireTenant = (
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

  if (!req.auth.tenantId) {
    res.status(403).json({
      success: false,
      message: "Tenant account required",
    });
    return;
  }

  next();
};

export function assertTenantOwnership(
  actorTenantId: string | null,
  resourceTenantId: string | null
): boolean {

  return actorTenantId !== null &&
    resourceTenantId !== null &&
    actorTenantId === resourceTenantId;
}
