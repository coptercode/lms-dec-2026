// Role-Based Access Control (RBAC) & Content Governance Matrix for CurioVault LMS.
// Every permission is enforced server-side. Frontend hiding is purely UX convenience.

export const ROLES = [
  "student",
  "parent",
  "teacher",
  "coordinator",
  "school_admin",
  "content_admin",
  "super_admin",
  "support_agent",
  // Legacy alias preserved for backward compatibility with existing seed accounts
  "admin",
];

export const ROLE_LABELS = {
  student: "Student",
  parent: "Parent / Guardian",
  teacher: "Teacher / Faculty",
  coordinator: "Academic Coordinator",
  school_admin: "School Administrator",
  content_admin: "Content Administrator",
  super_admin: "Platform Super Admin",
  support_agent: "Support Agent",
  admin: "Platform Super Admin",
};

// Normalize legacy 'admin' role to 'super_admin' for permission lookups
export function effectiveRole(role) {
  if (role === "admin") return "super_admin";
  return role || "student";
}

export const PERMISSIONS = {
  // Official curriculum governance
  CURRICULUM_VIEW: "curriculum:view",
  CURRICULUM_MANAGE: "curriculum:manage",
  CURRICULUM_APPROVE: "curriculum:approve",

  // CRITICAL: Official educational video & content governance
  // Teachers/students/parents/coordinators/support MUST NEVER have these!
  OFFICIAL_VIDEO_UPLOAD: "official_video:upload",
  OFFICIAL_VIDEO_EDIT: "official_video:edit",
  OFFICIAL_VIDEO_GENERATE: "official_video:generate",
  OFFICIAL_VIDEO_REVIEW: "official_video:review",
  OFFICIAL_VIDEO_PUBLISH: "official_video:publish",
  OFFICIAL_VIDEO_ARCHIVE: "official_video:archive",
  OFFICIAL_VIDEO_DELETE: "official_video:delete",
  OFFICIAL_CONTENT_MANAGE: "official_content:manage",
  OFFICIAL_CONTENT_PUBLISH: "official_content:publish",
  YOUTUBE_REF_MANAGE: "youtube_ref:manage",

  // Content requests (teachers can request corrections/new resources)
  CONTENT_REQUEST_CREATE: "content_request:create",
  CONTENT_REQUEST_REVIEW: "content_request:review",

  // Teaching operations
  ASSESSMENT_MANAGE: "assessment:manage",
  ASSIGNMENT_MANAGE: "assignment:manage",
  ATTENDANCE_MARK: "attendance:mark",
  ATTENDANCE_CORRECT: "attendance:correct",
  LIVE_CLASS_MANAGE: "live_class:manage",

  // Progression overrides
  OVERRIDE_REQUEST: "override:request",
  OVERRIDE_APPROVE: "override:approve",

  // School & tenant administration
  SCHOOL_MANAGE: "school:manage",
  USER_MANAGE_SCHOOL: "user:manage_school",
  TIMETABLE_MANAGE: "timetable:manage",
  GUARDIAN_LINK_MANAGE: "guardian:manage",
  BULK_IMPORT: "bulk:import",

  // Platform administration
  TENANT_MANAGE: "tenant:manage",
  PLATFORM_ADMIN: "platform:admin",
  SUBSCRIPTION_MANAGE: "subscription:manage",
  AUDIT_VIEW: "audit:view",
  SUPPORT_VIEW: "support:view",

  // Analytics & reporting
  ANALYTICS_SCHOOL: "analytics:school",
  ANALYTICS_CLASS: "analytics:class",
  ANALYTICS_PLATFORM: "analytics:platform",
};

const ROLE_PERMISSION_MAP = {
  student: new Set([
    PERMISSIONS.CURRICULUM_VIEW,
  ]),
  parent: new Set([
    PERMISSIONS.CURRICULUM_VIEW,
  ]),
  teacher: new Set([
    PERMISSIONS.CURRICULUM_VIEW,
    // Teachers can request changes or new videos, NEVER upload/edit/publish official content!
    PERMISSIONS.CONTENT_REQUEST_CREATE,
    PERMISSIONS.ASSESSMENT_MANAGE,
    PERMISSIONS.ASSIGNMENT_MANAGE,
    PERMISSIONS.ATTENDANCE_MARK,
    PERMISSIONS.LIVE_CLASS_MANAGE,
    PERMISSIONS.OVERRIDE_REQUEST,
    PERMISSIONS.ANALYTICS_CLASS,
  ]),
  coordinator: new Set([
    PERMISSIONS.CURRICULUM_VIEW,
    PERMISSIONS.CONTENT_REQUEST_CREATE,
    PERMISSIONS.OVERRIDE_APPROVE,
    PERMISSIONS.ANALYTICS_SCHOOL,
    PERMISSIONS.ANALYTICS_CLASS,
  ]),
  content_admin: new Set([
    PERMISSIONS.CURRICULUM_VIEW,
    PERMISSIONS.CURRICULUM_MANAGE,
    PERMISSIONS.CURRICULUM_APPROVE,
    PERMISSIONS.OFFICIAL_VIDEO_UPLOAD,
    PERMISSIONS.OFFICIAL_VIDEO_EDIT,
    PERMISSIONS.OFFICIAL_VIDEO_GENERATE,
    PERMISSIONS.OFFICIAL_VIDEO_REVIEW,
    PERMISSIONS.OFFICIAL_VIDEO_PUBLISH,
    PERMISSIONS.OFFICIAL_VIDEO_ARCHIVE,
    PERMISSIONS.OFFICIAL_VIDEO_DELETE,
    PERMISSIONS.OFFICIAL_CONTENT_MANAGE,
    PERMISSIONS.OFFICIAL_CONTENT_PUBLISH,
    PERMISSIONS.YOUTUBE_REF_MANAGE,
    PERMISSIONS.CONTENT_REQUEST_REVIEW,
    PERMISSIONS.ANALYTICS_SCHOOL,
  ]),
  school_admin: new Set([
    PERMISSIONS.CURRICULUM_VIEW,
    PERMISSIONS.OFFICIAL_VIDEO_UPLOAD,
    PERMISSIONS.OFFICIAL_VIDEO_EDIT,
    PERMISSIONS.OFFICIAL_VIDEO_GENERATE,
    PERMISSIONS.OFFICIAL_VIDEO_REVIEW,
    PERMISSIONS.OFFICIAL_VIDEO_PUBLISH,
    PERMISSIONS.OFFICIAL_VIDEO_ARCHIVE,
    PERMISSIONS.OFFICIAL_CONTENT_MANAGE,
    PERMISSIONS.OFFICIAL_CONTENT_PUBLISH,
    PERMISSIONS.YOUTUBE_REF_MANAGE,
    PERMISSIONS.CONTENT_REQUEST_REVIEW,
    PERMISSIONS.ASSESSMENT_MANAGE,
    PERMISSIONS.ASSIGNMENT_MANAGE,
    PERMISSIONS.ATTENDANCE_MARK,
    PERMISSIONS.ATTENDANCE_CORRECT,
    PERMISSIONS.LIVE_CLASS_MANAGE,
    PERMISSIONS.OVERRIDE_REQUEST,
    PERMISSIONS.OVERRIDE_APPROVE,
    PERMISSIONS.SCHOOL_MANAGE,
    PERMISSIONS.USER_MANAGE_SCHOOL,
    PERMISSIONS.TIMETABLE_MANAGE,
    PERMISSIONS.GUARDIAN_LINK_MANAGE,
    PERMISSIONS.BULK_IMPORT,
    PERMISSIONS.AUDIT_VIEW,
    PERMISSIONS.ANALYTICS_SCHOOL,
    PERMISSIONS.ANALYTICS_CLASS,
  ]),
  support_agent: new Set([
    PERMISSIONS.CURRICULUM_VIEW,
    PERMISSIONS.SUPPORT_VIEW,
  ]),
  super_admin: new Set(Object.values(PERMISSIONS)),
};

export function hasPermission(user, permission) {
  if (!user) return false;
  const role = effectiveRole(user.role);
  const perms = ROLE_PERMISSION_MAP[role];
  return perms ? perms.has(permission) : false;
}

export function listPermissions(role) {
  const perms = ROLE_PERMISSION_MAP[effectiveRole(role)];
  return perms ? Array.from(perms) : [];
}

export function isStaffRole(role) {
  return ["teacher", "coordinator", "school_admin", "content_admin", "super_admin", "support_agent"].includes(
    effectiveRole(role)
  );
}

export function isContentManager(user) {
  return (
    hasPermission(user, PERMISSIONS.OFFICIAL_VIDEO_PUBLISH) ||
    hasPermission(user, PERMISSIONS.OFFICIAL_CONTENT_MANAGE)
  );
}

export function isPlatformAdmin(user) {
  return effectiveRole(user?.role) === "super_admin";
}

export function isSchoolAdminOrHigher(user) {
  const r = effectiveRole(user?.role);
  return r === "school_admin" || r === "super_admin";
}

export function assertSameTenant(user, resourceTenantId) {
  if (isPlatformAdmin(user)) return true;
  if (!resourceTenantId) return true;
  return Number(user?.tenant_id || 1) === Number(resourceTenantId);
}

export function isValidRole(role) {
  return ROLES.includes(role);
}
