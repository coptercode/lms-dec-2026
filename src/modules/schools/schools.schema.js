const { z } = require('zod');

const createSchoolSchema = z.object({
  name: z.string().min(2).max(160),
  code: z.string().min(2).max(40),
  boardId: z.string().uuid(),
  address: z.string().max(300).optional().nullable(),
  phone: z.string().min(6).max(20).optional().nullable(),
  storageLimitMb: z.number().int().positive().optional(),
  aiTokenLimit: z.number().int().positive().optional(),
});

const updateSchoolSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  address: z.string().max(300).optional().nullable(),
  phone: z.string().min(6).max(20).optional().nullable(),
  boardId: z.string().uuid().optional(),
  storageLimitMb: z.number().int().positive().optional(),
  aiTokenLimit: z.number().int().positive().optional(),
});

const updateSchoolStatusSchema = z.object({
  isActive: z.boolean(),
});

const upsertPlatformSettingSchema = z.object({
  value: z.any(),
});

module.exports = {
  createSchoolSchema,
  updateSchoolSchema,
  updateSchoolStatusSchema,
  upsertPlatformSettingSchema,
};
