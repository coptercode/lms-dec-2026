const { z } = require('zod');

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'video/mp4',
  'video/webm',
  'video/quicktime',
];

const FILE_PURPOSES = [
  'study_material',
  'assignment_submission',
  'video',
  'thumbnail',
  'assignment_attachment',
];

const uploadFileSchema = z.object({
  filename: z.string().min(1).max(200),
  mimeType: z.enum(ALLOWED_MIME_TYPES),
  purpose: z.enum(FILE_PURPOSES),
  contentBase64: z.string().min(1),
});

const updateScanStatusSchema = z.object({
  scanStatus: z.enum(['clean', 'infected', 'scan_failed', 'pending_scan']),
  scanReport: z.string().max(2000).optional().nullable(),
});

module.exports = {
  ALLOWED_MIME_TYPES,
  FILE_PURPOSES,
  uploadFileSchema,
  updateScanStatusSchema,
};
