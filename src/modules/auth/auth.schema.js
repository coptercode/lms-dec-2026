const { z } = require('zod');

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2).max(120),
  role: z.enum([
    'student',
    'teacher',
    'parent',
    'super_admin',
  ]),
  schoolId: z.string().uuid().optional().nullable(),
  phone: z.string().min(6).max(20).optional().nullable(),
  admissionNo: z.string().min(2).max(50).optional(),
  rollNumber: z.string().max(30).optional(),
  sectionId: z.string().uuid().optional(),
  academicYearId: z.string().uuid().optional(),
  guardianContact: z.string().max(50).optional(),
  employeeCode: z.string().min(2).max(50).optional(),
  qualification: z.string().max(120).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(8),
});

const requestPasswordResetSchema = z.object({
  email: z.string().email(),
});

const confirmPasswordResetSchema = z.object({
  token: z.string().min(16).max(256),
  newPassword: z.string().min(8),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(32).max(512),
});

const logoutSchema = z.object({
  refreshToken: z.string().min(32).max(512).optional(),
});

const mfaCodeSchema = z.object({
  code: z.string().trim().min(6).max(32),
});

const mfaVerifySchema = z.object({
  challengeToken: z.string().min(32).max(256),
  code: z.string().trim().min(6).max(32),
});

const mfaDisableSchema = z.object({
  currentPassword: z.string().min(6),
});

module.exports = {
  loginSchema,
  registerSchema,
  changePasswordSchema,
  requestPasswordResetSchema,
  confirmPasswordResetSchema,
  refreshTokenSchema,
  logoutSchema,
  mfaCodeSchema,
  mfaVerifySchema,
  mfaDisableSchema,
};
