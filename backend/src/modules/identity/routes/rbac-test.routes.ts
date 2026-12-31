import { Router } from "express";

import {
  authenticate,
} from "../../../middleware/auth.middleware.js";

import {
  requireRoles,
  requireGlobalSuperAdmin,
} from "../../../middleware/role.middleware.js";

import {
  LMS_ROLES,
} from "../constants/roles.constants.js";

const router = Router();

router.use(authenticate);

// STUDENT
router.get(
  "/student",
  requireRoles(LMS_ROLES.STUDENT),
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Student access granted",
    });
  }
);

// PARENT
router.get(
  "/parent",
  requireRoles(LMS_ROLES.PARENT),
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Parent access granted",
    });
  }
);

// TEACHER
router.get(
  "/teacher",
  requireRoles(LMS_ROLES.TEACHER),
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Teacher access granted",
    });
  }
);

// ACADEMIC COORDINATOR
router.get(
  "/academic-coordinator",
  requireRoles(LMS_ROLES.ACADEMIC_COORDINATOR),
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Academic coordinator access granted",
    });
  }
);

// SCHOOL ADMIN
router.get(
  "/school-admin",
  requireRoles(LMS_ROLES.SCHOOL_ADMIN),
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "School administrator access granted",
    });
  }
);

// CONTENT REVIEWER
router.get(
  "/content-reviewer",
  requireRoles(LMS_ROLES.CONTENT_REVIEWER),
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Content reviewer access granted",
    });
  }
);

// SUPPORT AGENT
router.get(
  "/support-agent",
  requireRoles(LMS_ROLES.SUPPORT_AGENT),
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Support agent access granted",
    });
  }
);

// GLOBAL SUPER ADMIN
router.get(
  "/super-admin",
  requireGlobalSuperAdmin,
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Global administrator access granted",
    });
  }
);

// MULTIPLE ALLOWED ROLES
router.get(
  "/academic-staff",
  requireRoles(
    LMS_ROLES.TEACHER,
    LMS_ROLES.ACADEMIC_COORDINATOR,
    LMS_ROLES.SCHOOL_ADMIN
  ),
  (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Academic staff access granted",
    });
  }
);

export default router;