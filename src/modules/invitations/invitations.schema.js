const { z } = require('zod');

const facultyAssignmentSchema = z.object({
  sectionId: z.string().uuid(),
  subjectId: z.string().uuid(),
  academicYearId: z.string().uuid(),
});

const createInvitationSchema = z.object({
  email: z.string().email().max(180),
  fullName: z.string().min(2).max(120),
  role: z.enum(['student', 'teacher', 'parent', 'super_admin']),
  schoolId: z.string().uuid().optional().nullable(),
  phone: z.string().min(6).max(20).optional().nullable(),
  sectionId: z.string().uuid().optional().nullable(),
  academicYearId: z.string().uuid().optional().nullable(),
  admissionNo: z.string().min(2).max(50).optional().nullable(),
  rollNumber: z.string().max(30).optional().nullable(),
  guardianContact: z.string().max(50).optional().nullable(),
  employeeCode: z.string().min(2).max(50).optional().nullable(),
  qualification: z.string().max(120).optional().nullable(),
  facultyAssignments: z.array(facultyAssignmentSchema).max(50).optional().nullable(),
  linkedStudentIds: z.array(z.string().uuid()).max(20).optional().nullable(),
  ttlHours: z.number().int().min(1).max(168).optional().default(72),
});

const bulkInvitationSchema = z.object({
  schoolId: z.string().uuid().optional().nullable(),
  previewOnly: z.boolean().optional().default(false),
  ttlHours: z.number().int().min(1).max(168).optional().default(72),
  invitations: z.array(createInvitationSchema).min(1).max(200),
});

const resendInvitationSchema = z.object({
  ttlHours: z.number().int().min(1).max(168).optional().default(72),
});

const acceptInvitationSchema = z.object({
  token: z.string().min(16).max(256),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(6).max(20).optional().nullable(),
});

module.exports = {
  createInvitationSchema,
  bulkInvitationSchema,
  resendInvitationSchema,
  acceptInvitationSchema,
};
