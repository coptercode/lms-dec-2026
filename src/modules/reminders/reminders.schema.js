const { z } = require('zod');

const createReminderSchema = z
  .object({
    userId: z.string().uuid().optional(),
    title: z.string().trim().min(2).max(180),
    message: z.string().max(1000).optional().nullable(),
    remindAt: z.coerce.date(),
    entityType: z.enum(['live_class', 'assignment', 'assessment', 'calendar_event', 'custom']).optional().default('custom'),
    entityId: z.string().uuid().optional().nullable(),
  })
  .superRefine((d, ctx) => {
    if (d.entityType !== 'custom' && !d.entityId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['entityId'],
        message: 'entityId is required when entityType is not custom',
      });
    }
    if (d.entityType === 'custom' && d.entityId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['entityId'],
        message: 'entityId must be omitted for custom reminders',
      });
    }
  });

const updateReminderSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  message: z.string().max(1000).optional().nullable(),
  remindAt: z.coerce.date().optional(),
  isDismissed: z.boolean().optional(),
});

module.exports = {
  createReminderSchema,
  updateReminderSchema,
};
