const { z } = require('zod');

const createContentAssignmentSchema = z
  .object({
    contentKind: z.enum(['study_material', 'ai_video']),
    studyMaterialId: z.string().uuid().optional().nullable(),
    aiVideoId: z.string().uuid().optional().nullable(),
    targetType: z.enum(['section', 'student']),
    sectionId: z.string().uuid().optional().nullable(),
    studentId: z.string().uuid().optional().nullable(),
    isRequired: z.boolean().optional().default(true),
    availableFrom: z.coerce.date().optional().nullable(),
    availableUntil: z.coerce.date().optional().nullable(),
    notes: z.string().max(1000).optional().nullable(),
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

    if (d.targetType === 'section') {
      if (!d.sectionId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sectionId'], message: 'sectionId is required for section targetType' });
      }
      if (d.studentId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['studentId'], message: 'studentId must be omitted for section targetType' });
      }
    } else {
      if (!d.studentId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['studentId'], message: 'studentId is required for student targetType' });
      }
      if (d.sectionId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sectionId'], message: 'sectionId must be omitted for student targetType' });
      }
    }

    if (d.availableFrom && d.availableUntil && d.availableUntil < d.availableFrom) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['availableUntil'], message: 'availableUntil must be on or after availableFrom' });
    }
  });

const updateContentAssignmentSchema = z.object({
  isRequired: z.boolean().optional(),
  availableFrom: z.coerce.date().optional().nullable(),
  availableUntil: z.coerce.date().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

module.exports = {
  createContentAssignmentSchema,
  updateContentAssignmentSchema,
};
