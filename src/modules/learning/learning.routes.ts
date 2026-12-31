import express, { Router, type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import type { MalwareScanner } from '../../shared/scanning/malware-scanner.js';
import type { StorageAdapter } from '../../shared/storage/storage.js';
import type { RequestMeta } from '../identity/identity.service.js';
import {
  CreateBookmarkBodySchema,
  CreateLessonBodySchema,
  CreateNoteBodySchema,
  CreateResourceBodySchema,
  LessonIdParamSchema,
  NoteIdParamSchema,
  RequestUploadUrlBodySchema,
  ResourceIdParamSchema,
  SaveProgressBodySchema,
  TokenParamSchema,
  TopicKeyParamSchema,
  UpdateLessonBodySchema,
  UpdateNoteBodySchema,
} from './learning.schema.js';
import { LearningService } from './learning.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : (req.header('x-request-id') ?? null),
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

function getAuth(req: Request) {
  if (!req.auth) throw new UnauthorizedError('Authentication required');
  return req.auth;
}

export function createLearningRouter(
  prisma: PrismaClient,
  env: Env,
  storage: StorageAdapter,
  scanner: MalwareScanner,
): Router {
  const router = Router();
  const service = new LearningService(prisma, env, storage, scanner);
  const requireAuth = createRequireAuth(prisma, env);

  // Signed upload & download endpoints (token-authenticated)
  router.put(
    '/uploads/:token',
    express.raw({ type: '*/*', limit: env.MAX_UPLOAD_BYTES }),
    async (req, res, next) => {
      try {
        const params = TokenParamSchema.parse(req.params);
        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const result = await service.handleUpload(params.token, body, getRequestMeta(req));
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/downloads/:token', async (req, res, next) => {
    try {
      const params = TokenParamSchema.parse(req.params);
      const result = await service.streamDownload(params.token);
      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(result.data);
    } catch (err) {
      next(err);
    }
  });

  // All remaining routes require authenticated user loaded from DB
  router.use(requireAuth);

  // Lessons
  router.post('/lessons', async (req, res, next) => {
    try {
      const body = CreateLessonBodySchema.parse(req.body);
      const lesson = await service.createLesson(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ lesson });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/lessons/:lessonId', async (req, res, next) => {
    try {
      const params = LessonIdParamSchema.parse(req.params);
      const body = UpdateLessonBodySchema.parse(req.body);
      const lesson = await service.updateLesson(getAuth(req), params.lessonId, body);
      res.status(200).json({ lesson });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lessons/:lessonId/submit-review', async (req, res, next) => {
    try {
      const params = LessonIdParamSchema.parse(req.params);
      const lesson = await service.submitLessonForReview(
        getAuth(req),
        params.lessonId,
        getRequestMeta(req),
      );
      res.status(200).json({ lesson });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lessons/:lessonId/approve', async (req, res, next) => {
    try {
      const params = LessonIdParamSchema.parse(req.params);
      const lesson = await service.approveLesson(
        getAuth(req),
        params.lessonId,
        getRequestMeta(req),
      );
      res.status(200).json({ lesson });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lessons/:lessonId/publish', async (req, res, next) => {
    try {
      const params = LessonIdParamSchema.parse(req.params);
      const lesson = await service.publishLesson(
        getAuth(req),
        params.lessonId,
        getRequestMeta(req),
      );
      res.status(200).json({ lesson });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lessons/:lessonId/revise', async (req, res, next) => {
    try {
      const params = LessonIdParamSchema.parse(req.params);
      const lesson = await service.reviseLesson(
        getAuth(req),
        params.lessonId,
        getRequestMeta(req),
      );
      res.status(201).json({ lesson });
    } catch (err) {
      next(err);
    }
  });

  // Resources
  router.post('/resources', async (req, res, next) => {
    try {
      const body = CreateResourceBodySchema.parse(req.body);
      const resource = await service.createResource(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ resource });
    } catch (err) {
      next(err);
    }
  });

  router.post('/resources/:resourceId/upload-url', async (req, res, next) => {
    try {
      const params = ResourceIdParamSchema.parse(req.params);
      const body = RequestUploadUrlBodySchema.parse(req.body);
      const result = await service.requestUploadUrl(getAuth(req), params.resourceId, body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/resources/:resourceId/submit-review', async (req, res, next) => {
    try {
      const params = ResourceIdParamSchema.parse(req.params);
      const resource = await service.submitResourceForReview(
        getAuth(req),
        params.resourceId,
        getRequestMeta(req),
      );
      res.status(200).json({ resource });
    } catch (err) {
      next(err);
    }
  });

  router.post('/resources/:resourceId/approve', async (req, res, next) => {
    try {
      const params = ResourceIdParamSchema.parse(req.params);
      const resource = await service.approveResource(
        getAuth(req),
        params.resourceId,
        getRequestMeta(req),
      );
      res.status(200).json({ resource });
    } catch (err) {
      next(err);
    }
  });

  router.post('/resources/:resourceId/publish', async (req, res, next) => {
    try {
      const params = ResourceIdParamSchema.parse(req.params);
      const resource = await service.publishResource(
        getAuth(req),
        params.resourceId,
        getRequestMeta(req),
      );
      res.status(200).json({ resource });
    } catch (err) {
      next(err);
    }
  });

  router.post('/resources/:resourceId/revise', async (req, res, next) => {
    try {
      const params = ResourceIdParamSchema.parse(req.params);
      const resource = await service.reviseResource(
        getAuth(req),
        params.resourceId,
        getRequestMeta(req),
      );
      res.status(201).json({ resource });
    } catch (err) {
      next(err);
    }
  });

  router.get('/resources/:resourceId/download-url', async (req, res, next) => {
    try {
      const params = ResourceIdParamSchema.parse(req.params);
      res.status(200).json(await service.getDownloadUrl(getAuth(req), params.resourceId));
    } catch (err) {
      next(err);
    }
  });

  // Topic package, progress, bookmarks, notes
  router.get('/topics/:topicKey/package', async (req, res, next) => {
    try {
      const params = TopicKeyParamSchema.parse(req.params);
      res.status(200).json(await service.getTopicPackage(getAuth(req), params.topicKey));
    } catch (err) {
      next(err);
    }
  });

  router.put('/progress/:topicKey', async (req, res, next) => {
    try {
      const params = TopicKeyParamSchema.parse(req.params);
      const body = SaveProgressBodySchema.parse(req.body);
      const progress = await service.saveProgress(getAuth(req), params.topicKey, body);
      res.status(200).json({ progress });
    } catch (err) {
      next(err);
    }
  });

  router.post('/bookmarks', async (req, res, next) => {
    try {
      const body = CreateBookmarkBodySchema.parse(req.body);
      const bookmark = await service.createBookmark(getAuth(req), body);
      res.status(201).json({ bookmark });
    } catch (err) {
      next(err);
    }
  });

  router.post('/notes', async (req, res, next) => {
    try {
      const body = CreateNoteBodySchema.parse(req.body);
      const note = await service.createNote(getAuth(req), body);
      res.status(201).json({ note });
    } catch (err) {
      next(err);
    }
  });

  router.get('/notes/:noteId', async (req, res, next) => {
    try {
      const params = NoteIdParamSchema.parse(req.params);
      const note = await service.getNoteById(getAuth(req), params.noteId);
      res.status(200).json({ note });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/notes/:noteId', async (req, res, next) => {
    try {
      const params = NoteIdParamSchema.parse(req.params);
      const body = UpdateNoteBodySchema.parse(req.body);
      const note = await service.updateNote(getAuth(req), params.noteId, body.content);
      res.status(200).json({ note });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/notes/:noteId', async (req, res, next) => {
    try {
      const params = NoteIdParamSchema.parse(req.params);
      await service.deleteNote(getAuth(req), params.noteId);
      res.status(200).json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // Paginated list APIs for frontend v1 authoring & approval screens
  router.get('/lessons', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      const isAdmin = auth.roles.some((r) => r.code === 'SCHOOL_ADMIN' || r.code === 'COORDINATOR');
      const isTeacher = auth.roles.some((r) => r.code === 'TEACHER');
      const statusFilter =
        typeof req.query.status === 'string' && req.query.status.trim().length > 0
          ? req.query.status.trim()
          : undefined;
      const where = isSA
        ? { ...(statusFilter ? { status: statusFilter as never } : {}) }
        : isAdmin
          ? { schoolId: auth.schoolId ?? '', ...(statusFilter ? { status: statusFilter as never } : {}) }
          : isTeacher
            ? {
                schoolId: auth.schoolId ?? '',
                ...(statusFilter ? { status: statusFilter as never } : {}),
              }
            : {
                OR: [{ schoolId: auth.schoolId ?? '' }, { schoolId: null }],
                status: 'PUBLISHED' as const,
              };
      const [items, total] = await Promise.all([
        prisma.lesson.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.lesson.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  router.get('/resources', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      const isAdmin = auth.roles.some((r) => r.code === 'SCHOOL_ADMIN' || r.code === 'COORDINATOR');
      const isTeacher = auth.roles.some((r) => r.code === 'TEACHER');
      const statusFilter =
        typeof req.query.status === 'string' && req.query.status.trim().length > 0
          ? req.query.status.trim()
          : undefined;
      const where = isSA
        ? { ...(statusFilter ? { status: statusFilter as never } : {}) }
        : isAdmin || isTeacher
          ? { schoolId: auth.schoolId ?? '', ...(statusFilter ? { status: statusFilter as never } : {}) }
          : {
              OR: [{ schoolId: auth.schoolId ?? '' }, { schoolId: null }],
              status: 'PUBLISHED' as const,
            };
      const [items, total] = await Promise.all([
        prisma.resource.findMany({
          where,
          select: {
            id: true,
            schoolId: true,
            boardId: true,
            topicKey: true,
            title: true,
            resourceType: true,
            status: true,
            scanStatus: true,
            copyrightOwner: true,
            license: true,
            externalUrl: true,
            createdById: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.resource.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
