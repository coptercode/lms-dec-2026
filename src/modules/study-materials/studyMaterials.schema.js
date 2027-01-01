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
const PROCESSING_STATUSES = ['not_applicable', 'uploading', 'processing', 'ready', 'failed'];

const createStudyMaterialSchema = z
  .object({
    topicId: z.string().uuid(),
    title: z.string().min(2).max(180),
    type: z.enum(MATERIAL_TYPES),
    url: z.string().url().max(1000).optional().nullable(),
    storedFileId: z.string().uuid().optional().nullable(),
    description: z.string().max(1000).optional().nullable(),
    status: z.enum(MATERIAL_STATUSES).optional().default('published'),
    durationSeconds: z.number().int().nonnegative().max(86400).optional().nullable(),
    format: z.string().max(32).optional().nullable(),
    thumbnailUrl: z.string().url().max(1000).optional().nullable(),
    thumbnailFileId: z.string().uuid().optional().nullable(),
    processingStatus: z.enum(PROCESSING_STATUSES).optional(),
    processingError: z.string().max(1000).optional().nullable(),
    uploadProgressPercent: z.number().int().min(0).max(100).optional().nullable(),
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
  durationSeconds: z.number().int().nonnegative().max(86400).optional().nullable(),
  format: z.string().max(32).optional().nullable(),
  thumbnailUrl: z.string().url().max(1000).optional().nullable(),
  thumbnailFileId: z.string().uuid().optional().nullable(),
  processingStatus: z.enum(PROCESSING_STATUSES).optional(),
  processingError: z.string().max(1000).optional().nullable(),
  uploadProgressPercent: z.number().int().min(0).max(100).optional().nullable(),
});

module.exports = {
  MATERIAL_TYPES,
  MATERIAL_STATUSES,
  PROCESSING_STATUSES,
  createStudyMaterialSchema,
  updateStudyMaterialSchema,
};
