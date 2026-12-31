const { z } = require('zod');

const MATERIAL_TYPES = [
  'pdf',
  'link',
  'notes',
  'slides',
  'worksheet',
  'video',
  'presentation',
  'diagram',
  'example',
  'practice_question',
  'resource',
];

const MATERIAL_STATUSES = ['draft', 'published', 'archived'];

const createStudyMaterialSchema = z
  .object({
    topicId: z.string().uuid(),
    title: z.string().min(2).max(180),
    type: z.enum(MATERIAL_TYPES),
    url: z.string().url().max(1000).optional().nullable(),
    storedFileId: z.string().uuid().optional().nullable(),
    description: z.string().max(1000).optional().nullable(),
    status: z.enum(MATERIAL_STATUSES).optional().default('published'),
  })
  .refine((d) => Boolean(d.url || d.storedFileId), {
    message: 'Either url or storedFileId is required',
  });

const updateStudyMaterialSchema = z.object({
  title: z.string().min(2).max(180).optional(),
  type: z.enum(MATERIAL_TYPES).optional(),
  url: z.string().url().max(1000).optional().nullable(),
  storedFileId: z.string().uuid().optional().nullable(),
  description: z.string().max(1000).optional().nullable(),
  status: z.enum(MATERIAL_STATUSES).optional(),
});

module.exports = {
  MATERIAL_TYPES,
  MATERIAL_STATUSES,
  createStudyMaterialSchema,
  updateStudyMaterialSchema,
};
