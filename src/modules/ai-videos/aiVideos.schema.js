const { z } = require('zod');

const AI_VIDEO_STATUSES = ['draft', 'approved', 'published', 'rejected'];
const AI_VIDEO_JOB_STATUSES = ['idle', 'queued', 'generating', 'completed', 'failed'];

const sceneSchema = z.object({
  sceneNumber: z.number().int().positive(),
  narration: z.string().trim().max(2000),
  visualDirection: z.string().trim().max(2000),
  durationSeconds: z.number().int().positive().max(600),
});

const storyboardSchema = z.object({
  scenes: z.array(sceneSchema).max(50),
  estimatedDurationSeconds: z.number().int().nonnegative().optional(),
});

const createAiVideoSchema = z.object({
  topicId: z.string().uuid(),
  boardId: z.string().uuid().optional(),
  gradeLevelId: z.string().uuid().optional(),
  subjectId: z.string().uuid().optional(),
  chapterId: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(180),
  videoUrl: z.string().url().max(1000).optional().nullable(),
  storedFileId: z.string().uuid().optional().nullable(),
  script: z.string().trim().max(20000).optional().nullable(),
  storyboard: storyboardSchema.optional().nullable(),
  durationSeconds: z.number().int().positive().max(7200).optional().nullable(),
  format: z.string().trim().min(1).max(32).optional().nullable(),
  thumbnailUrl: z.string().url().max(1000).optional().nullable(),
  streamingManifestUrl: z.string().url().max(1000).optional().nullable(),
  tokensUsed: z.number().int().nonnegative().optional().default(0),
});

const updateAiVideoSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  videoUrl: z.string().url().max(1000).optional().nullable(),
  storedFileId: z.string().uuid().optional().nullable(),
  script: z.string().trim().max(20000).optional().nullable(),
  storyboard: storyboardSchema.optional().nullable(),
  durationSeconds: z.number().int().positive().max(7200).optional().nullable(),
  format: z.string().trim().min(1).max(32).optional().nullable(),
  thumbnailUrl: z.string().url().max(1000).optional().nullable(),
  streamingManifestUrl: z.string().url().max(1000).optional().nullable(),
  reviewNotes: z.string().trim().max(1000).optional().nullable(),
});

const generateScriptSchema = z.object({
  targetDurationSeconds: z.number().int().min(30).max(900).optional().default(120),
  instructions: z.string().trim().max(1000).optional().default(''),
});

const rejectAiVideoSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
});

const publishAiVideoSchema = z.object({
  publishAsStudyMaterial: z.boolean().optional().default(false),
});

module.exports = {
  AI_VIDEO_STATUSES,
  AI_VIDEO_JOB_STATUSES,
  createAiVideoSchema,
  updateAiVideoSchema,
  generateScriptSchema,
  rejectAiVideoSchema,
  publishAiVideoSchema,
};
