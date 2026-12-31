const { z } = require('zod');

const importRequestSchema = z
  .object({
    format: z.enum(['csv', 'xlsx', 'json']),
    fileName: z.string().trim().min(1).max(200).optional(),
    contentBase64: z.string().min(1).optional(),
    rows: z.array(z.record(z.string(), z.any())).max(5000).optional(),
    schoolId: z.string().uuid().optional().nullable(),
    isGlobal: z.boolean().optional().default(false),
    curriculumVersion: z.string().trim().min(1).max(40).optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.format === 'csv' || data.format === 'xlsx') && !data.contentBase64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contentBase64'],
        message: `contentBase64 is required for ${data.format} imports`,
      });
    }
    if (data.format === 'json' && (!data.rows || data.rows.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rows'],
        message: 'rows array is required for json imports',
      });
    }
  });

module.exports = {
  importRequestSchema,
};
