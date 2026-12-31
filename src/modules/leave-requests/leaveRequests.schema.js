const { z } = require('zod');

const createLeaveRequestSchema = z
  .object({
    studentId: z.string().uuid().optional(),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    reason: z.string().trim().min(3).max(1000),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });

const reviewLeaveRequestSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  reviewNotes: z.string().max(1000).optional().nullable(),
});

module.exports = {
  createLeaveRequestSchema,
  reviewLeaveRequestSchema,
};
