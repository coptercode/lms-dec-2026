import { Router, type Request } from 'express';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import type { RequestMeta } from '../identity/identity.service.js';
import {
  AllocationIdParamSchema,
  AssignReviewerBoardBodySchema,
  CreateChapterBodySchema,
  CreateEnrolmentBodySchema,
  CreateOutcomeBodySchema,
  CreatePaperComponentBodySchema,
  CreateSectionBodySchema,
  CreateStreamBodySchema,
  CreateSubjectBodySchema,
  CreateSyllabusBodySchema,
  CreateTeacherAllocationBodySchema,
  CreateTopicBodySchema,
  CreateUnitBodySchema,
  EnrolmentIdParamSchema,
  ImportIdParamSchema,
  ImportPreviewBodySchema,
  SubjectListQuerySchema,
  SyllabusListQuerySchema,
  UpdateSubjectSelectionsBodySchema,
  VersionIdParamSchema,
} from './curriculum.schema.js';
import { CurriculumService } from './curriculum.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : (req.header('x-request-id') ?? null),
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

function getAuth(req: Request) {
  if (!req.auth) {
    throw new UnauthorizedError('Authentication required');
  }
  return req.auth;
}

export function createCurriculumRouter(prisma: PrismaClient, env: Env): Router {
  const router = Router();
  const service = new CurriculumService(prisma);
  const requireAuth = createRequireAuth(prisma, env);

  router.use(requireAuth);

  // Boards, streams, subjects
  router.get('/boards', async (_req, res, next) => {
    try {
      res.status(200).json(await service.listBoards());
    } catch (err) {
      next(err);
    }
  });

  router.post('/reviewer-boards', async (req, res, next) => {
    try {
      const body = AssignReviewerBoardBodySchema.parse(req.body);
      const assignment = await service.assignReviewerBoard(
        getAuth(req),
        body,
        getRequestMeta(req),
      );
      res.status(201).json({ assignment });
    } catch (err) {
      next(err);
    }
  });

  router.get('/streams', async (_req, res, next) => {
    try {
      res.status(200).json(await service.listStreams());
    } catch (err) {
      next(err);
    }
  });

  router.post('/streams', async (req, res, next) => {
    try {
      const body = CreateStreamBodySchema.parse(req.body);
      const stream = await service.createStream(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ stream });
    } catch (err) {
      next(err);
    }
  });

  router.get('/subjects', async (req, res, next) => {
    try {
      const query = SubjectListQuerySchema.parse(req.query);
      res.status(200).json(await service.listSubjects(query.boardId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/subjects', async (req, res, next) => {
    try {
      const body = CreateSubjectBodySchema.parse(req.body);
      const subject = await service.createSubject(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ subject });
    } catch (err) {
      next(err);
    }
  });

  // Import workflow
  router.get('/import/template', (_req, res) => {
    res.status(200).json(service.getImportTemplate());
  });

  router.post('/import/preview', async (req, res, next) => {
    try {
      const body = ImportPreviewBodySchema.parse(req.body);
      const result = await service.previewImport(getAuth(req), body, getRequestMeta(req));
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/import/:importId/approve', async (req, res, next) => {
    try {
      const params = ImportIdParamSchema.parse(req.params);
      const result = await service.approveImport(
        getAuth(req),
        params.importId,
        getRequestMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/import/:importId/rollback', async (req, res, next) => {
    try {
      const params = ImportIdParamSchema.parse(req.params);
      const importRecord = await service.rollbackImport(
        getAuth(req),
        params.importId,
        getRequestMeta(req),
      );
      res.status(200).json({ importRecord });
    } catch (err) {
      next(err);
    }
  });

  // Syllabus versions & authoring
  router.get('/syllabi', async (req, res, next) => {
    try {
      const query = SyllabusListQuerySchema.parse(req.query);
      res.status(200).json(await service.listSyllabi(getAuth(req), query));
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi', async (req, res, next) => {
    try {
      const body = CreateSyllabusBodySchema.parse(req.body);
      const syllabus = await service.createSyllabus(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ syllabus });
    } catch (err) {
      next(err);
    }
  });

  router.get('/syllabi/:versionId', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const syllabus = await service.getSyllabusById(getAuth(req), params.versionId);
      res.status(200).json({ syllabus });
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi/:versionId/paper-components', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const body = CreatePaperComponentBodySchema.parse(req.body);
      const paperComponent = await service.addPaperComponent(getAuth(req), params.versionId, body);
      res.status(201).json({ paperComponent });
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi/:versionId/units', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const body = CreateUnitBodySchema.parse(req.body);
      const unit = await service.addUnit(getAuth(req), params.versionId, body);
      res.status(201).json({ unit });
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi/:versionId/chapters', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const body = CreateChapterBodySchema.parse(req.body);
      const chapter = await service.addChapter(getAuth(req), params.versionId, body);
      res.status(201).json({ chapter });
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi/:versionId/topics', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const body = CreateTopicBodySchema.parse(req.body);
      const topic = await service.addTopic(getAuth(req), params.versionId, body);
      res.status(201).json({ topic });
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi/:versionId/outcomes', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const body = CreateOutcomeBodySchema.parse(req.body);
      const outcome = await service.addOutcome(getAuth(req), params.versionId, body);
      res.status(201).json({ outcome });
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi/:versionId/clone', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const syllabus = await service.cloneSyllabus(
        getAuth(req),
        params.versionId,
        getRequestMeta(req),
      );
      res.status(201).json({ syllabus });
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi/:versionId/approve', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const syllabus = await service.approveSyllabus(
        getAuth(req),
        params.versionId,
        getRequestMeta(req),
      );
      res.status(200).json({ syllabus });
    } catch (err) {
      next(err);
    }
  });

  router.post('/syllabi/:versionId/publish', async (req, res, next) => {
    try {
      const params = VersionIdParamSchema.parse(req.params);
      const syllabus = await service.publishSyllabus(
        getAuth(req),
        params.versionId,
        getRequestMeta(req),
      );
      res.status(200).json({ syllabus });
    } catch (err) {
      next(err);
    }
  });

  // School-scoped sections, enrolments, subject selections & teacher allocations
  router.get('/sections', async (req, res, next) => {
    try {
      res.status(200).json(await service.listSections(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/sections', async (req, res, next) => {
    try {
      const body = CreateSectionBodySchema.parse(req.body);
      const section = await service.createSection(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ section });
    } catch (err) {
      next(err);
    }
  });

  router.post('/enrolments', async (req, res, next) => {
    try {
      const body = CreateEnrolmentBodySchema.parse(req.body);
      const enrolment = await service.enrolStudent(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ enrolment });
    } catch (err) {
      next(err);
    }
  });

  router.post('/enrolments/:enrolmentId/withdraw', async (req, res, next) => {
    try {
      const params = EnrolmentIdParamSchema.parse(req.params);
      const enrolment = await service.withdrawEnrolment(
        getAuth(req),
        params.enrolmentId,
        getRequestMeta(req),
      );
      res.status(200).json({ enrolment });
    } catch (err) {
      next(err);
    }
  });

  router.put('/enrolments/:enrolmentId/subjects', async (req, res, next) => {
    try {
      const params = EnrolmentIdParamSchema.parse(req.params);
      const body = UpdateSubjectSelectionsBodySchema.parse(req.body);
      const result = await service.setStudentSubjects(
        getAuth(req),
        params.enrolmentId,
        body.subjectIds,
        getRequestMeta(req),
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/teacher-allocations', async (req, res, next) => {
    try {
      const body = CreateTeacherAllocationBodySchema.parse(req.body);
      const allocation = await service.allocateTeacher(getAuth(req), body, getRequestMeta(req));
      res.status(201).json({ allocation });
    } catch (err) {
      next(err);
    }
  });

  router.post('/teacher-allocations/:allocationId/end', async (req, res, next) => {
    try {
      const params = AllocationIdParamSchema.parse(req.params);
      const allocation = await service.endTeacherAllocation(
        getAuth(req),
        params.allocationId,
        getRequestMeta(req),
      );
      res.status(200).json({ allocation });
    } catch (err) {
      next(err);
    }
  });

  router.get('/my-students', async (req, res, next) => {
    try {
      res.status(200).json(await service.listMyStudents(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });

  // Paginated list APIs for frontend v1 screens
  router.get('/academic-years', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      if (!auth.schoolId && !isSA) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'School scope required' } });
        return;
      }
      const where = auth.schoolId ? { schoolId: auth.schoolId } : {};
      const [items, total] = await Promise.all([
        prisma.academicYear.findMany({ where, orderBy: { startDate: 'desc' }, take: limit, skip: offset }),
        prisma.academicYear.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  router.get('/classes', async (req, res, next) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const [items, total] = await Promise.all([
        prisma.class.findMany({ orderBy: { displayOrder: 'asc' }, take: limit, skip: offset }),
        prisma.class.count(),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  router.get('/enrolments', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const isAdmin = auth.roles.some((r) => r.code === 'SCHOOL_ADMIN' || r.code === 'COORDINATOR');
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      if (!isAdmin && !isSA) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin or coordinator access required' } });
        return;
      }
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const where = isSA ? {} : { schoolId: auth.schoolId ?? '' };
      const [items, total] = await Promise.all([
        prisma.enrolment.findMany({
          where,
          include: {
            student: { select: { id: true, fullName: true, email: true } },
            section: { select: { id: true, name: true, code: true } },
            subjectSelections: { select: { subjectId: true, status: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.enrolment.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  router.get('/teacher-allocations', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const isAdmin = auth.roles.some((r) => r.code === 'SCHOOL_ADMIN' || r.code === 'COORDINATOR');
      const isTeacher = auth.roles.some((r) => r.code === 'TEACHER');
      const isSA = auth.roles.some((r) => r.code === 'SUPER_ADMIN');
      if (!isAdmin && !isTeacher && !isSA) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Staff access required' } });
        return;
      }
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
      const status = req.query.status;

      if (status !== undefined && status !== 'ACTIVE' && status !== 'ENDED') {
        res.status(400).json({
          error: {
            code: 'BAD_REQUEST',
            message: 'Allocation status must be ACTIVE or ENDED',
          },
        });
        return;
      }

      const scope = isSA
        ? {}
        : isAdmin
          ? { schoolId: auth.schoolId ?? '' }
          : { schoolId: auth.schoolId ?? '', teacherUserId: auth.userId };

      const where: Prisma.TeacherAllocationWhereInput = {
        ...scope,
        ...(status === 'ACTIVE' || status === 'ENDED' ? { status } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.teacherAllocation.findMany({
          where,
          include: {
            teacher: { select: { id: true, fullName: true, email: true } },
            section: { select: { id: true, name: true, code: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        prisma.teacherAllocation.count({ where }),
      ]);
      res.status(200).json({ items, total, limit, offset });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
