import { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  ExamCategory,
  ExamDifficulty,
  ExamMode,
  ExamQuestionType,
} from '../../generated/prisma/client.js';
import { createRequireAuth, getAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError } from '../../shared/errors/app-error.js';
import { ExaminationsService, type RequestMeta } from './examinations.service.js';

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : null,
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

const createQuestionSchema = z.object({
  gradeLevel: z.number().int().min(9).max(12),
  subjectName: z.string().min(1).max(120),
  chapterTitle: z.string().max(200).optional(),
  topicTitle: z.string().max(200).optional(),
  questionType: z.enum(ExamQuestionType),
  difficulty: z.enum(ExamDifficulty).optional(),
  questionText: z.string().min(3).max(4000),
  options: z.array(z.string()).optional(),
  correctAnswer: z.unknown().optional(),
  explanation: z.string().max(2000).optional(),
  marks: z.number().min(0.25).max(100).optional(),
  negativeMarks: z.number().min(0).max(50).optional(),
  imageUrl: z.string().max(2000).optional(),
});

const createExamSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional(),
  instructions: z.string().max(3000).optional(),
  category: z.enum(ExamCategory).optional(),
  mode: z.enum(ExamMode).optional(),
  gradeLevel: z.number().int().min(9).max(12),
  subjectName: z.string().min(1).max(120),
  chapterTitle: z.string().max(200).optional(),
  durationMinutes: z.number().int().min(1).max(480).optional(),
  passingPercent: z.number().int().min(0).max(100).optional(),
  negativeMarking: z.boolean().optional(),
  maxAttempts: z.number().int().min(1).max(50).optional(),
  shuffleQuestions: z.boolean().optional(),
  showResultsImmediately: z.boolean().optional(),
  resultReleaseAt: z.string().nullable().optional(),
  scheduledStartAt: z.string().nullable().optional(),
  scheduledEndAt: z.string().nullable().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  questionIds: z.array(z.uuid()).min(1),
});

const autoGenerateSchema = z.object({
  title: z.string().min(2).max(200),
  gradeLevel: z.number().int().min(9).max(12),
  subjectName: z.string().min(1).max(120),
  category: z.enum(ExamCategory).optional(),
  mode: z.enum(ExamMode).optional(),
  durationMinutes: z.number().int().min(1).max(480).optional(),
  passingPercent: z.number().int().min(0).max(100).optional(),
  easyCount: z.number().int().min(0).max(100),
  mediumCount: z.number().int().min(0).max(100),
  hardCount: z.number().int().min(0).max(100),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
});

export function createExaminationsRouter(prisma: PrismaClient, env: Env): Router {
  const router = Router();
  const service = new ExaminationsService(prisma);
  const requireAuth = createRequireAuth(prisma, env);

  router.use(requireAuth);

  router.get('/admin/overview', async (req, res) => {
    res.status(200).json(await service.getAdminOverview(getAuth(req)));
  });

  router.get('/parent/:studentUserId/summary', async (req, res) => {
    const id = req.params['studentUserId'];
    if (!id) throw new BadRequestError('studentUserId is required');
    res.status(200).json(await service.getParentExamSummary(getAuth(req), id));
  });

  // Question Bank
  router.get('/questions', async (req, res) => {
    const gradeRaw = typeof req.query['gradeLevel'] === 'string' ? Number(req.query['gradeLevel']) : undefined;
    const diffRaw = typeof req.query['difficulty'] === 'string' ? req.query['difficulty'] : undefined;
    res.status(200).json(
      await service.listQuestions(getAuth(req), {
        gradeLevel: gradeRaw && [9, 10, 11, 12].includes(gradeRaw) ? gradeRaw : undefined,
        subjectName: typeof req.query['subjectName'] === 'string' ? req.query['subjectName'] : undefined,
        difficulty:
          diffRaw && Object.values(ExamDifficulty).includes(diffRaw as ExamDifficulty)
            ? (diffRaw as ExamDifficulty)
            : undefined,
        search: typeof req.query['search'] === 'string' ? req.query['search'] : undefined,
      }),
    );
  });

  router.post('/questions', async (req, res) => {
    const parsed = createQuestionSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid question payload', { issues: parsed.error.issues });
    res.status(201).json(await service.createQuestion(getAuth(req), parsed.data));
  });

  router.delete('/questions/:id', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    res.status(200).json(await service.deleteQuestion(getAuth(req), id));
  });

  // Examinations
  router.get('/exams', async (req, res) => {
    const gradeRaw = typeof req.query['gradeLevel'] === 'string' ? Number(req.query['gradeLevel']) : undefined;
    const catRaw = typeof req.query['category'] === 'string' ? req.query['category'] : undefined;
    const modeRaw = typeof req.query['mode'] === 'string' ? req.query['mode'] : undefined;
    res.status(200).json(
      await service.listExaminations(getAuth(req), {
        gradeLevel: gradeRaw && [9, 10, 11, 12].includes(gradeRaw) ? gradeRaw : undefined,
        subjectName: typeof req.query['subjectName'] === 'string' ? req.query['subjectName'] : undefined,
        category:
          catRaw && Object.values(ExamCategory).includes(catRaw as ExamCategory)
            ? (catRaw as ExamCategory)
            : undefined,
        mode:
          modeRaw && Object.values(ExamMode).includes(modeRaw as ExamMode)
            ? (modeRaw as ExamMode)
            : undefined,
        status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
      }),
    );
  });

  router.post('/exams', async (req, res) => {
    const parsed = createExamSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid exam payload', { issues: parsed.error.issues });
    res.status(201).json(await service.createExamination(getAuth(req), parsed.data, getMeta(req)));
  });

  router.post('/exams/auto-generate', async (req, res) => {
    const parsed = autoGenerateSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid auto-generate payload', { issues: parsed.error.issues });
    res.status(201).json(await service.autoGenerateExam(getAuth(req), parsed.data, getMeta(req)));
  });

  router.patch('/exams/:id', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    const parsed = z.object({ status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']) }).safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid status');
    res.status(200).json(await service.updateExamStatus(getAuth(req), id, parsed.data.status));
  });

  router.get('/exams/:id/pdf', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    const pdf = await service.generateExamPaperPdf(getAuth(req), id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="exam-paper-${id}.pdf"`);
    res.status(200).send(pdf);
  });

  router.get('/exams/:id/monitor', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    res.status(200).json(await service.monitorExam(getAuth(req), id));
  });

  // Sessions & Attempts (strictly student-only personal results endpoint)
  router.get('/sessions/mine', async (req, res) => {
    const auth = getAuth(req);
    const isStudent = auth.roles.some((r) => r.code === 'STUDENT');
    if (!isStudent) {
      res.status(403).json({
        error: {
          code: 'STUDENT_ROLE_REQUIRED',
          message: 'Personal exam results are only available to student accounts. Use Assessment Analytics for class results.',
          details: null,
          requestId: typeof req.id === 'string' ? req.id : null,
        },
      });
      return;
    }
    res.status(200).json(await service.listMySessions(auth));
  });

  router.post('/exams/:id/start', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('id is required');
    res.status(200).json(await service.startExam(getAuth(req), id));
  });

  router.get('/sessions/:sessionId', async (req, res) => {
    const sessionId = req.params['sessionId'];
    if (!sessionId) throw new BadRequestError('sessionId is required');
    res.status(200).json(await service.getSessionDetail(getAuth(req), sessionId));
  });

  router.put('/sessions/:sessionId/answers', async (req, res) => {
    const sessionId = req.params['sessionId'];
    if (!sessionId) throw new BadRequestError('sessionId is required');
    const parsed = z
      .object({
        answers: z.record(z.string(), z.unknown()).optional(),
        reviewFlags: z.record(z.string(), z.boolean()).optional(),
        tabSwitchIncrement: z.number().int().min(0).max(10).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid answers payload');
    res.status(200).json(await service.saveAnswers(getAuth(req), sessionId, parsed.data));
  });

  router.post('/sessions/:sessionId/submit', async (req, res) => {
    const sessionId = req.params['sessionId'];
    if (!sessionId) throw new BadRequestError('sessionId is required');
    res.status(200).json(await service.submitExam(getAuth(req), sessionId));
  });

  router.post('/sessions/:sessionId/grade', async (req, res) => {
    const sessionId = req.params['sessionId'];
    if (!sessionId) throw new BadRequestError('sessionId is required');
    const parsed = z
      .object({
        subjectiveScore: z.number().min(0),
        feedback: z.string().max(2000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid grade payload');
    res.status(200).json(await service.gradeSubjective(getAuth(req), sessionId, parsed.data));
  });

  return router;
}
