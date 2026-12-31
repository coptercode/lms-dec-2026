const { z } = require('zod');

const overrideProgressionSchema = z.object({
  studentId: z.string().uuid(),
  chapterId: z.string().uuid(),
  status: z.enum(['unlocked', 'completed']),
  overrideReason: z.string().trim().min(3).max(500),
});

const createProgressionPolicySchema = z.object({
  thresholdPercent: z.number().min(0).max(100),
  operator: z.enum(['GT', 'GTE']).optional().default('GT'),
  attemptPolicy: z.enum(['latest', 'highest']).optional().default('latest'),
  keepUnlockOnLowerRetake: z.boolean().optional().default(true),
});

const createRegradeRequestSchema = z.object({
  attemptId: z.string().uuid(),
  reason: z.string().trim().min(5).max(1500),
});

const reviewRegradeRequestSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  resolutionNote: z.string().max(1500).optional().nullable(),
});

const createFacultyOverrideSchema = z.object({
  studentId: z.string().uuid(),
  chapterId: z.string().uuid(),
  assessmentId: z.string().uuid().optional().nullable(),
  attemptId: z.string().uuid().optional().nullable(),
  reasonCode: z.string().trim().min(2).max(80),
  writtenEvidence: z.string().trim().min(5).max(2000),
});

const reviewFacultyOverrideSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  decisionNote: z.string().max(1500).optional().nullable(),
});

module.exports = {
  overrideProgressionSchema,
  createProgressionPolicySchema,
  createRegradeRequestSchema,
  reviewRegradeRequestSchema,
  createFacultyOverrideSchema,
  reviewFacultyOverrideSchema,
};
