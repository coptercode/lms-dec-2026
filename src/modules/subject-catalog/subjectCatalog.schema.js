const { z } = require('zod');

const catalogCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .transform((v) => v.toUpperCase())
  .refine((v) => /^[A-Z0-9][A-Z0-9_-]*$/.test(v), {
    message: 'code must contain only uppercase letters, digits, underscores, or hyphens',
  });

const createCatalogSchema = z.object({
  code: catalogCodeSchema,
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).optional().nullable(),
  isActive: z.boolean().optional().default(true),
  isShared: z.boolean().optional().default(true),
});

const updateCatalogSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
  isShared: z.boolean().optional(),
});

const mapOfferingsSchema = z.object({
  mappings: z
    .array(
      z.object({
        gradeLevelId: z.string().uuid().optional(),
        boardCode: z.string().trim().min(2).max(30).optional(),
        gradeNumber: z.number().int().min(9).max(12).optional(),
        schoolId: z.string().uuid().optional().nullable(),
        codeOverride: z.string().trim().min(2).max(40).optional(),
        nameOverride: z.string().trim().min(2).max(120).optional(),
        description: z.string().max(500).optional().nullable(),
        curriculumVersion: z.string().trim().min(1).max(40).optional(),
        isActive: z.boolean().optional().default(true),
      }).refine(
        (m) => Boolean(m.gradeLevelId || (m.boardCode && m.gradeNumber)),
        { message: 'Each mapping requires either gradeLevelId or both boardCode and gradeNumber' }
      )
    )
    .min(1)
    .max(200),
});

const bulkImportSchema = z
  .object({
    format: z.enum(['json', 'csv', 'xlsx']),
    previewOnly: z.boolean().optional().default(false),
    rows: z.array(z.record(z.any())).optional(),
    contentBase64: z.string().optional(),
  })
  .refine(
    (d) => (d.format === 'json' ? Array.isArray(d.rows) && d.rows.length > 0 : Boolean(d.contentBase64)),
    { message: 'Provide rows for json format or contentBase64 for csv/xlsx format' }
  );

const applyPresetSchema = z.object({
  boardCodes: z.array(z.string().trim().min(2).max(30)).min(1).max(10).optional(),
  gradeNumbers: z.array(z.number().int().min(9).max(12)).min(1).max(4).optional(),
  previewOnly: z.boolean().optional().default(false),
});

const configureSchoolSubjectSchema = z.object({
  isActive: z.boolean(),
});

const bulkConfigureSchoolSubjectsSchema = z.object({
  configs: z
    .array(
      z.object({
        subjectId: z.string().uuid(),
        isActive: z.boolean(),
      })
    )
    .min(1)
    .max(200)
    .refine(
      (list) => new Set(list.map((c) => c.subjectId)).size === list.length,
      { message: 'Duplicate subjectId entries are not allowed' }
    ),
});

module.exports = {
  createCatalogSchema,
  updateCatalogSchema,
  mapOfferingsSchema,
  bulkImportSchema,
  applyPresetSchema,
  configureSchoolSubjectSchema,
  bulkConfigureSchoolSubjectsSchema,
};
