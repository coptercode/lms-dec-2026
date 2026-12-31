import { Router } from "express";

import {
  authenticate,
} from "../../../middleware/auth.middleware.js";

import {
  requireTenantPermissions,
  requirePermissions,
} from "../../../middleware/permission.middleware.js";

import {
  requireTenant,
} from "../../../middleware/tenant.middleware.js";

import {
  PERMISSIONS,
} from "../constants/permissions.constants.js";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

const tests = [
  ["content-view", PERMISSIONS.CONTENT_VIEW],
  ["content-create", PERMISSIONS.CONTENT_CREATE],
  ["assessment-attempt", PERMISSIONS.ASSESSMENT_ATTEMPT],
  ["assessment-create", PERMISSIONS.ASSESSMENT_CREATE],
  ["result-view", PERMISSIONS.RESULT_VIEW],
  ["progression-override", PERMISSIONS.PROGRESSION_OVERRIDE],
  ["user-manage", PERMISSIONS.USER_MANAGE],
  ["billing-manage", PERMISSIONS.BILLING_MANAGE],
  ["ai-tutor", PERMISSIONS.AI_TUTOR_ACCESS],
] as const;

for (const [path, permission] of tests) {
  router.get(
    `/${path}`,
    requireTenantPermissions(permission),
    (_req, res) => {
      res.json({
        success: true,
        message: "Permission granted",
        permission,
      });
    }
  );
}

router.get(
  "/multiple-allowed",
  requireTenantPermissions(
    PERMISSIONS.CONTENT_VIEW,
    PERMISSIONS.ASSESSMENT_ATTEMPT
  ),
  (_req, res) => {
    res.json({ success: true });
  }
);

router.get(
  "/multiple-denied",
  requireTenantPermissions(
    PERMISSIONS.CONTENT_VIEW,
    PERMISSIONS.USER_MANAGE
  ),
  (_req, res) => {
    res.json({ success: true });
  }
);

router.get(
  "/cross-tenant/:tenantId",
  requirePermissions(
    (req) => ({
      tenantId: String(req.params.tenantId),
      scopeType: "TENANT",
      scopeId: String(req.params.tenantId),
    }),
    PERMISSIONS.CONTENT_VIEW
  ),
  (_req, res) => {
    res.json({ success: true });
  }
);

export default router;
