const { z } = require('zod');

const TUTOR_MODES = ['doubt', 'explain', 'example', 'summary', 'revision', 'practice'];

const createSessionSchema = z.object({
  topicId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(180),
});

const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  mode: z.enum(TUTOR_MODES).optional().default('doubt'),
});

const updateAiLimitsSchema = z
  .object({
    aiTokenLimit: z.number().int().positive().max(100000000).optional(),
    aiDailyMessageLimit: z.number().int().positive().max(10000).optional().nullable(),
  })
  .refine((d) => d.aiTokenLimit !== undefined || d.aiDailyMessageLimit !== undefined, {
    message: 'Provide at least one limit field to update',
  });

module.exports = {
  TUTOR_MODES,
  createSessionSchema,
  sendMessageSchema,
  updateAiLimitsSchema,
};
