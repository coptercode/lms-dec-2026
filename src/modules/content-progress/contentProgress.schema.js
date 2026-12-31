const { z } = require('zod');

const upsertContentProgressSchema = z
  .object({
    contentKind: z.enum(['study_material', 'ai_video']),
    studyMaterialId: z.string().uuid().optional().nullable(),
    aiVideoId: z.string().uuid().optional().nullable(),
    watchedSeconds: z.number().int().nonnegative().max(864000).optional(),
    durationSeconds: z.number().int().positive().max(864000).optional().nullable(),
    lastPositionSeconds: z.number().int().nonnegative().max(864000).optional(),
    markCompleted: z.boolean().optional().default(false),
  })
  .superRefine((d, ctx) => {
    if (d.contentKind === 'study_material') {
      if (!d.studyMaterialId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['studyMaterialId'], message: 'studyMaterialId is required for study_material' });
      }
      if (d.aiVideoId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['aiVideoId'], message: 'aiVideoId must be omitted for study_material' });
      }
    } else {
      if (!d.aiVideoId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['aiVideoId'], message: 'aiVideoId is required for ai_video' });
      }
      if (d.studyMaterialId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['studyMaterialId'], message: 'studyMaterialId must be omitted for ai_video' });
      }
    }
  });

module.exports = {
  upsertContentProgressSchema,
};
