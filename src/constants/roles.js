/**
 * Central Active-Role Policy for the 4-Role Multi-Curriculum LMS.
 *
 * Database enum values are preserved for historical audit/relationship integrity:
 * - 'super_admin'          => Active role: Admin (platform-wide administrator)
 * - 'teacher'              => Active role: Faculty
 * - 'student'              => Active role: Student
 * - 'parent'               => Active role: Parent
 * - 'school_admin'         => RETIRED (blocked from login, JWT auth, registration, RBAC)
 * - 'academic_coordinator' => RETIRED (blocked from login, JWT auth, registration, RBAC)
 */

const ACTIVE_ROLES = Object.freeze(['super_admin', 'teacher', 'student', 'parent']);
const RETIRED_ROLES = Object.freeze(['school_admin', 'academic_coordinator']);

const ADMIN_ROLES = Object.freeze(['super_admin']);
const FACULTY_ROLES = Object.freeze(['teacher']);
const STAFF_ROLES = Object.freeze(['super_admin', 'teacher']);

const ROLE_LABELS = Object.freeze({
  super_admin: 'Admin',
  teacher: 'Faculty',
  student: 'Student',
  parent: 'Parent',
});

function isActiveRole(role) {
  return ACTIVE_ROLES.includes(role);
}

function isRetiredRole(role) {
  return RETIRED_ROLES.includes(role);
}

function isAdminRole(role) {
  return role === 'super_admin';
}

function isStaffRole(role) {
  return STAFF_ROLES.includes(role);
}

module.exports = {
  ACTIVE_ROLES,
  RETIRED_ROLES,
  ADMIN_ROLES,
  FACULTY_ROLES,
  STAFF_ROLES,
  ROLE_LABELS,
  isActiveRole,
  isRetiredRole,
  isAdminRole,
  isStaffRole,
};
