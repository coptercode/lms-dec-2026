const { z } = require('zod');

const updateUserSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(6).max(20).optional().nullable(),
  isActive: z.boolean().optional(),
  sectionId: z.string().uuid().optional().nullable(),
  academicYearId: z.string().uuid().optional().nullable(),
  rollNumber: z.string().max(30).optional().nullable(),
  guardianContact: z.string().max(50).optional().nullable(),
  qualification: z.string().max(120).optional().nullable(),
});

const createParentLinkSchema = z.object({
  parentId: z.string().uuid(),
  studentId: z.string().uuid(),
  relationship: z.string().min(2).max(40).default('parent'),
  status: z.enum(['pending', 'approved']).optional().default('approved'),
});

const updateParentLinkStatusSchema = z.object({
  status: z.enum(['approved', 'revoked']),
});

module.exports = {
  updateUserSchema,
  createParentLinkSchema,
  updateParentLinkStatusSchema,
};
