import express, { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { StudyMaterialCategory } from '../../generated/prisma/client.js';
import { createRequireAuth, getAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError } from '../../shared/errors/app-error.js';
import type { StorageAdapter } from '../../shared/storage/storage.js';
import { LibraryService, type RequestMeta } from './library.service.js';

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : null,
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

const createMaterialSchema = z.object({
  schoolId: z.uuid().optional(),
  courseId: z.uuid().nullable().optional(),
  gradeLevel: z.number().int().min(9).max(12).nullable().optional(),
  subjectName: z.string().min(1).max(120),
  chapterOrder: z.number().int().min(1).optional(),
  chapterTitle: z.string().max(200).optional(),
  topicTitle: z.string().max(200).optional(),
  title: z.string().min(2).max(200),
  description: z.string().max(4000).optional(),
  category: z.enum(StudyMaterialCategory).optional(),
  author: z.string().max(160).nullable().optional(),
  publisher: z.string().max(160).nullable().optional(),
  edition: z.string().max(80).nullable().optional(),
  coverImageUrl: z.string().max(2000).nullable().optional(),
  fileUrl: z.string().max(2000).nullable().optional(),
  pageCount: z.number().int().min(1).max(5000).optional(),
  textContent: z.string().max(200000).optional(),
  allowDownload: z.boolean().optional(),
  completionThresholdPercent: z.number().int().min(10).max(100).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
});

export function createLibraryRouter(
  prisma: PrismaClient,
  env: Env,
  storage: StorageAdapter,
): Router {
  const router = Router();
  const service = new LibraryService(prisma, storage);
  const requireAuth = createRequireAuth(prisma, env);

  router.use(requireAuth);

  router.get('/admin/overview', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    res.status(200).json(await service.getAdminOverview(getAuth(req), schoolId));
  });

  router.get('/parent/:studentUserId/summary', async (req, res) => {
    const studentUserId = req.params['studentUserId'];
    if (!studentUserId) throw new BadRequestError('studentUserId is required');
    res.status(200).json(await service.getParentReadingSummary(getAuth(req), studentUserId));
  });

  router.get('/materials', async (req, res) => {
    const gradeRaw = typeof req.query['gradeLevel'] === 'string' ? Number(req.query['gradeLevel']) : undefined;
    const catRaw = typeof req.query['category'] === 'string' ? req.query['category'] : undefined;
    const category =
      catRaw && Object.values(StudyMaterialCategory).includes(catRaw as StudyMaterialCategory)
        ? (catRaw as StudyMaterialCategory)
        : undefined;
    res.status(200).json(
      await service.listMaterials(getAuth(req), {
        schoolId: typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined,
        gradeLevel: gradeRaw && [9, 10, 11, 12].includes(gradeRaw) ? gradeRaw : undefined,
        subjectName: typeof req.query['subjectName'] === 'string' ? req.query['subjectName'] : undefined,
        category,
        search: typeof req.query['search'] === 'string' ? req.query['search'] : undefined,
        status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
      }),
    );
  });

  router.post('/materials', async (req, res) => {
    const parsed = createMaterialSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid material payload', { issues: parsed.error.issues });
    res.status(201).json(await service.createMaterial(getAuth(req), parsed.data, getMeta(req)));
  });

  router.get('/materials/:id', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    res.status(200).json(await service.getMaterialDetail(getAuth(req), id));
  });

  router.patch('/materials/:id', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    const parsed = createMaterialSchema.partial().safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid update payload');
    res.status(200).json(await service.updateMaterial(getAuth(req), id, parsed.data));
  });

  router.delete('/materials/:id', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    res.status(200).json(await service.deleteMaterial(getAuth(req), id));
  });

  router.post(
    '/materials/:id/upload',
    express.raw({ type: ['application/pdf', 'image/png', 'image/jpeg', 'application/octet-stream'], limit: Math.max(env.MAX_UPLOAD_BYTES, 50 * 1024 * 1024) }),
    async (req, res) => {
      const id = req.params['id'];
      if (!id) throw new BadRequestError('id is required');
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const mimeType = req.header('content-type')?.split(';')[0]?.trim() || 'application/pdf';
      res.status(200).json(
        await service.uploadMaterialFile(
          getAuth(req),
          id,
          mimeType === 'application/octet-stream' ? 'application/pdf' : mimeType,
          body,
        ),
      );
    },
  );

  router.get('/materials/:id/file', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    const download = req.query['download'] === '1';
    const file = await service.getMaterialFile(getAuth(req), id, download);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${file.title.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
    );
    res.status(200).send(file.data);
  });

  router.put('/materials/:id/progress', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    const parsed = z
      .object({
        lastPage: z.number().int().min(1),
        totalPages: z.number().int().min(1),
        readingSeconds: z.number().min(0),
      })
      .safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid progress payload');
    res.status(200).json(await service.saveReadingProgress(getAuth(req), id, parsed.data));
  });

  router.post('/materials/:id/bookmarks', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    const parsed = z.object({ pageNumber: z.number().int().min(1), label: z.string().min(1).max(160) }).safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid bookmark payload');
    res.status(201).json(await service.addBookmark(getAuth(req), id, parsed.data.pageNumber, parsed.data.label));
  });

  router.delete('/bookmarks/:bookmarkId', async (req, res) => {
    const bookmarkId = req.params['bookmarkId'];
    if (!bookmarkId) throw new BadRequestError('bookmarkId is required');
    res.status(200).json(await service.deleteBookmark(getAuth(req), bookmarkId));
  });

  router.get('/notes', async (req, res) => {
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : undefined;
    res.status(200).json(await service.listNotes(getAuth(req), search));
  });

  router.post('/notes', async (req, res) => {
    const parsed = z
      .object({
        materialId: z.uuid().optional(),
        subjectName: z.string().max(120).optional(),
        chapterTitle: z.string().max(200).optional(),
        heading: z.string().min(1).max(200),
        content: z.string().min(1).max(10000),
      })
      .safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid note payload');
    res.status(201).json(await service.createNote(getAuth(req), parsed.data));
  });

  router.delete('/notes/:noteId', async (req, res) => {
    const noteId = req.params['noteId'];
    if (!noteId) throw new BadRequestError('noteId is required');
    res.status(200).json(await service.deleteNote(getAuth(req), noteId));
  });

  return router;
}
