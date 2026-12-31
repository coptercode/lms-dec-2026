import express, { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { VideoLectureStatus } from '../../generated/prisma/client.js';
import { createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError } from '../../shared/errors/app-error.js';
import type { StorageAdapter } from '../../shared/storage/storage.js';
import { VideoLearningService, type RequestMeta } from './video-learning.service.js';

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : null,
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

const markerSchema = z.object({
  timestampSeconds: z.number().int().min(0),
  label: z.string().min(1).max(120),
  type: z.enum(['CHAPTER', 'TOPIC', 'CONCEPT']).optional(),
});

const resourceSchema = z.object({
  title: z.string().min(1).max(160),
  type: z.enum(['PDF', 'ANIMATION', 'DIAGRAM', 'WORKSHEET', 'LINK']),
  url: z.string().min(1).max(2000),
});

const createLectureSchema = z.object({
  schoolId: z.string().uuid().optional(),
  courseId: z.string().uuid().optional(),
  subjectId: z.string().uuid().optional(),
  unitTitle: z.string().max(160).optional(),
  chapterOrder: z.number().int().min(1).optional(),
  chapterTitle: z.string().max(200).optional(),
  topicTitle: z.string().max(200).optional(),
  title: z.string().min(2).max(200),
  description: z.string().max(4000).optional(),
  thumbnailUrl: z.string().max(2000).optional(),
  videoUrl: z.string().max(2000).optional(),
  subtitleUrl: z.string().max(2000).optional(),
  durationSeconds: z.number().int().min(0).optional(),
  completionThresholdPercent: z.number().int().min(10).max(100).optional(),
  displayOrder: z.number().int().min(1).optional(),
  status: z.nativeEnum(VideoLectureStatus).optional(),
  scheduledAt: z.string().optional(),
  keyConcepts: z.array(z.string().max(240)).optional(),
  formulas: z.array(z.string().max(240)).optional(),
  summary: z.string().max(4000).optional(),
  markers: z.array(markerSchema).optional(),
  resources: z.array(resourceSchema).optional(),
  sectionIds: z.array(z.string().uuid()).optional(),
});

const updateLectureSchema = createLectureSchema.partial();

const progressSchema = z.object({
  lastPositionSeconds: z.number().min(0),
  watchedSeconds: z.number().min(0),
  totalDurationSeconds: z.number().min(0),
  completedReplay: z.boolean().optional(),
});

const questionSchema = z.object({
  timestampSeconds: z.number().int().min(0),
  questionText: z.string().min(3).max(1000),
  options: z.array(z.string().min(1).max(300)).min(2).max(6),
  correctOptionIndex: z.number().int().min(0),
  explanation: z.string().max(1000).optional(),
  points: z.number().int().min(1).max(20).optional(),
});

export function createVideoLearningRouter(
  prisma: PrismaClient,
  env: Env,
  storage: StorageAdapter,
): Router {
  const router = Router();
  const service = new VideoLearningService(prisma, storage);
  const requireAuth = createRequireAuth(prisma, env);

  router.use(requireAuth);

  router.get('/dashboard', async (req, res) => {
    res.status(200).json(await service.getStudentDashboard(req.auth!));
  });

  router.get('/admin/overview', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    res.status(200).json(await service.getAdminOverview(req.auth!, schoolId));
  });

  router.get('/parent/:studentUserId/summary', async (req, res) => {
    const studentUserId = req.params['studentUserId'];
    if (!studentUserId) throw new BadRequestError('studentUserId is required');
    res.status(200).json(await service.getParentChildSummary(req.auth!, studentUserId));
  });

  router.get('/lectures', async (req, res) => {
    const statusRaw = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
    const status =
      statusRaw && Object.values(VideoLectureStatus).includes(statusRaw as VideoLectureStatus)
        ? (statusRaw as VideoLectureStatus)
        : undefined;
    res.status(200).json(
      await service.listLectures(req.auth!, {
        schoolId: typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined,
        courseId: typeof req.query['courseId'] === 'string' ? req.query['courseId'] : undefined,
        subjectId: typeof req.query['subjectId'] === 'string' ? req.query['subjectId'] : undefined,
        search: typeof req.query['search'] === 'string' ? req.query['search'] : undefined,
        status,
      }),
    );
  });

  router.post('/lectures', async (req, res) => {
    const parsed = createLectureSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid lecture payload', { issues: parsed.error.issues });
    }
    res.status(201).json(await service.createLecture(req.auth!, parsed.data, getMeta(req)));
  });

  router.post('/lectures/reorder', async (req, res) => {
    const parsed = z.object({ orderedIds: z.array(z.string().uuid()).min(1) }).safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('orderedIds array is required');
    res.status(200).json(await service.reorderLectures(req.auth!, parsed.data.orderedIds));
  });

  router.get('/lectures/:id', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('lecture id is required');
    res.status(200).json(await service.getLectureDetail(req.auth!, id));
  });

  router.patch('/lectures/:id', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('lecture id is required');
    const parsed = updateLectureSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid lecture update payload', { issues: parsed.error.issues });
    }
    res.status(200).json(await service.updateLecture(req.auth!, id, parsed.data, getMeta(req)));
  });

  router.post(
    '/lectures/:id/upload',
    express.raw({ type: ['video/mp4', 'application/octet-stream'], limit: Math.max(env.MAX_UPLOAD_BYTES, 100 * 1024 * 1024) }),
    async (req, res) => {
      const id = req.params['id'];
      if (!id) throw new BadRequestError('lecture id is required');
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const mimeType = req.header('content-type')?.split(';')[0]?.trim() || 'video/mp4';
      res.status(200).json(await service.uploadVideoFile(req.auth!, id, mimeType === 'application/octet-stream' ? 'video/mp4' : mimeType, body));
    },
  );

  // HTTP Range-capable secure video stream
  router.get('/stream/:id', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('lecture id is required');
    const { data, mimeType } = await service.getStreamBuffer(req.auth!, id);
    const total = data.length;
    const range = req.headers.range;
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0] ?? '0', 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      const chunkStart = Math.max(0, Math.min(start, total - 1));
      const chunkEnd = Math.max(chunkStart, Math.min(end, total - 1));
      const chunk = data.subarray(chunkStart, chunkEnd + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${chunkStart}-${chunkEnd}/${total}`);
      res.setHeader('Content-Length', chunk.length);
      res.send(chunk);
      return;
    }
    res.setHeader('Content-Length', total);
    res.status(200).send(data);
  });

  router.put('/lectures/:id/progress', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('lecture id is required');
    const parsed = progressSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid progress payload');
    res.status(200).json(await service.saveProgress(req.auth!, id, parsed.data));
  });

  router.post('/lectures/:id/questions', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('lecture id is required');
    const parsed = questionSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid question payload', { issues: parsed.error.issues });
    res.status(201).json(await service.addQuestion(req.auth!, id, parsed.data));
  });

  router.post('/lectures/:id/questions/:questionId/answer', async (req, res) => {
    const id = req.params['id'];
    const questionId = req.params['questionId'];
    if (!id || !questionId) throw new BadRequestError('lecture id and questionId are required');
    const parsed = z.object({ selectedIndex: z.number().int().min(0) }).safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('selectedIndex is required');
    res.status(200).json(await service.answerQuestion(req.auth!, id, questionId, parsed.data.selectedIndex));
  });

  router.delete('/questions/:questionId', async (req, res) => {
    const questionId = req.params['questionId'];
    if (!questionId) throw new BadRequestError('questionId is required');
    res.status(200).json(await service.deleteQuestion(req.auth!, questionId));
  });

  router.post('/lectures/:id/bookmarks', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('lecture id is required');
    const parsed = z.object({ timestampSeconds: z.number().min(0), label: z.string().min(1).max(160) }).safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid bookmark payload');
    res.status(201).json(await service.addBookmark(req.auth!, id, parsed.data.timestampSeconds, parsed.data.label));
  });

  router.delete('/bookmarks/:bookmarkId', async (req, res) => {
    const bookmarkId = req.params['bookmarkId'];
    if (!bookmarkId) throw new BadRequestError('bookmarkId is required');
    res.status(200).json(await service.deleteBookmark(req.auth!, bookmarkId));
  });

  router.post('/lectures/:id/notes', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('lecture id is required');
    const parsed = z.object({ timestampSeconds: z.number().min(0).default(0), content: z.string().min(1).max(2000) }).safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid note payload');
    res.status(201).json(await service.addNote(req.auth!, id, parsed.data.timestampSeconds, parsed.data.content));
  });

  router.delete('/notes/:noteId', async (req, res) => {
    const noteId = req.params['noteId'];
    if (!noteId) throw new BadRequestError('noteId is required');
    res.status(200).json(await service.deleteNote(req.auth!, noteId));
  });

  router.post('/lectures/:id/doubts', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('lecture id is required');
    const parsed = z.object({ timestampSeconds: z.number().min(0).default(0), question: z.string().min(3).max(1500) }).safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid doubt payload');
    res.status(201).json(await service.askDoubt(req.auth!, id, parsed.data.timestampSeconds, parsed.data.question));
  });

  router.post('/doubts/:doubtId/answer', async (req, res) => {
    const doubtId = req.params['doubtId'];
    if (!doubtId) throw new BadRequestError('doubtId is required');
    const parsed = z.object({ answer: z.string().min(1).max(2000) }).safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('answer is required');
    res.status(200).json(await service.answerDoubt(req.auth!, doubtId, parsed.data.answer));
  });

  return router;
}
