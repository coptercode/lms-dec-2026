import { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { LearningTaskType } from '../../generated/prisma/client.js';
import { createRequireAuth, getAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError } from '../../shared/errors/app-error.js';
import { CourseCompletionService, type RequestMeta } from './course-completion.service.js';

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : null,
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

const createTaskSchema = z.object({
  schoolId: z.uuid().optional(),
  courseId: z.uuid(),
  chapterOrder: z.number().int().min(1).optional(),
  chapterTitle: z.string().max(200).optional(),
  taskOrder: z.number().int().min(1).optional(),
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional(),
  taskType: z.enum(LearningTaskType),
  isMandatory: z.boolean().optional(),
  weightPercent: z.number().int().min(1).max(100).optional(),
  estimatedMinutes: z.number().int().min(1).max(600).optional(),
  passingPercent: z.number().int().min(0).max(100).nullable().optional(),
  dueAt: z.string().nullable().optional(),
  videoLectureId: z.uuid().nullable().optional(),
  resourceUrl: z.string().max(2000).nullable().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  requireSequence: z.boolean().optional(),
});

export function createCourseCompletionRouter(prisma: PrismaClient, env: Env): Router {
  const router = Router();
  const service = new CourseCompletionService(prisma);
  const requireAuth = createRequireAuth(prisma, env);

  router.use(requireAuth);

  router.get('/my-courses', async (req, res) => {
    res.status(200).json(await service.listMyCourses(getAuth(req)));
  });

  router.post('/courses', async (req, res) => {
    const parsed = z
      .object({
        schoolId: z.uuid().optional(),
        code: z.string().min(2).max(40),
        name: z.string().min(2).max(160),
        description: z.string().max(1000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid course payload', { issues: parsed.error.issues });
    res.status(201).json(await service.createCourse(getAuth(req), parsed.data));
  });

  router.get('/admin/analytics', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    res.status(200).json(await service.getAdminAnalytics(getAuth(req), schoolId));
  });

  router.get('/parent/:studentUserId/overview', async (req, res) => {
    const studentUserId = req.params['studentUserId'];
    if (!studentUserId) throw new BadRequestError('studentUserId is required');
    res.status(200).json(await service.getParentChildOverview(getAuth(req), studentUserId));
  });

  router.get('/courses/:courseId/tasks', async (req, res) => {
    const courseId = req.params['courseId'];
    if (!courseId) throw new BadRequestError('courseId is required');
    res.status(200).json(await service.listCourseTasks(getAuth(req), courseId));
  });

  router.get('/courses/:courseId/students', async (req, res) => {
    const courseId = req.params['courseId'];
    if (!courseId) throw new BadRequestError('courseId is required');
    res.status(200).json(await service.listCourseStudentsProgress(getAuth(req), courseId));
  });

  router.get('/courses/:courseId/notes-pdf', async (req, res) => {
    const courseId = req.params['courseId'];
    if (!courseId) throw new BadRequestError('courseId is required');
    const pdf = await service.generateCourseNotesPdf(getAuth(req), courseId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="course-notes-${courseId}.pdf"`);
    res.status(200).send(pdf);
  });

  router.get('/courses/:courseId/certificate', async (req, res) => {
    const courseId = req.params['courseId'];
    if (!courseId) throw new BadRequestError('courseId is required');
    const pdf = await service.generateCertificatePdf(getAuth(req), courseId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="certificate-${courseId}.pdf"`);
    res.status(200).send(pdf);
  });

  router.post('/tasks', async (req, res) => {
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid task payload', { issues: parsed.error.issues });
    res.status(201).json(await service.createTask(getAuth(req), parsed.data, getMeta(req)));
  });

  router.delete('/tasks/:taskId', async (req, res) => {
    const taskId = req.params['taskId'];
    if (!taskId) throw new BadRequestError('taskId is required');
    res.status(200).json(await service.deleteTask(getAuth(req), taskId));
  });

  router.post('/tasks/:taskId/complete', async (req, res) => {
    const taskId = req.params['taskId'];
    if (!taskId) throw new BadRequestError('taskId is required');
    const parsed = z.object({ scorePercent: z.number().min(0).max(100).optional() }).safeParse(req.body ?? {});
    if (!parsed.success) throw new BadRequestError('Invalid completion payload');
    res.status(200).json(await service.completeTask(getAuth(req), taskId, parsed.data));
  });

  router.post('/tasks/:taskId/submit', async (req, res) => {
    const taskId = req.params['taskId'];
    if (!taskId) throw new BadRequestError('taskId is required');
    const parsed = z
      .object({
        submissionText: z.string().max(10000).optional(),
        submissionUrl: z.string().max(2000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid submission payload');
    res.status(200).json(await service.submitAssignment(getAuth(req), taskId, parsed.data));
  });

  router.post('/progress/:progressId/grade', async (req, res) => {
    const progressId = req.params['progressId'];
    if (!progressId) throw new BadRequestError('progressId is required');
    const parsed = z
      .object({
        scorePercent: z.number().min(0).max(100),
        feedback: z.string().max(2000).optional(),
        approved: z.boolean(),
      })
      .safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid grading payload');
    res.status(200).json(await service.gradeSubmission(getAuth(req), progressId, parsed.data));
  });

  return router;
}
