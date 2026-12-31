import express, { Router, type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import type { MalwareScanner } from '../../shared/scanning/malware-scanner.js';
import type { StorageAdapter } from '../../shared/storage/storage.js';
import type { RequestMeta } from '../identity/identity.service.js';
import {
  CreateAssignmentBodySchema,
  CreateAssignmentGroupBodySchema,
  CreateAttendanceSessionBodySchema,
  CreateRoomBodySchema,
  CreateSubstitutionBodySchema,
  CreateTimetableSlotBodySchema,
  GradeSubmissionBodySchema,
  IdParamSchema,
  StudentIdParamSchema,
  SubIdParamSchema,
  SubmissionUploadUrlBodySchema,
  SubmitAssignmentBodySchema,
  TokenParamSchema,
  UpsertAttendanceRecordsBodySchema,
  UpsertNotificationPreferenceBodySchema,
} from './workflows.schema.js';
import { WorkflowsService } from './workflows.service.js';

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

export function createWorkflowRouters(
  prisma: PrismaClient,
  env: Env,
  storage: StorageAdapter,
  scanner: MalwareScanner,
) {
  const service = new WorkflowsService(prisma, env, storage, scanner);
  const requireAuth = createRequireAuth(prisma, env);

  const assignmentsRouter = Router();
  assignmentsRouter.put(
    '/submissions/uploads/:token',
    express.raw({ type: '*/*', limit: env.MAX_UPLOAD_BYTES }),
    async (req, res, next) => {
      try {
        const params = TokenParamSchema.parse(req.params);
        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        res.status(200).json(await service.handleSubmissionUpload(params.token, body));
      } catch (err) {
        next(err);
      }
    },
  );
  assignmentsRouter.use(requireAuth);

  assignmentsRouter.post('/', async (req, res, next) => {
    try {
      const body = CreateAssignmentBodySchema.parse(req.body);
      res.status(201).json({ assignment: await service.createAssignment(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  assignmentsRouter.get('/', async (req, res, next) => {
    try {
      res.status(200).json(await service.listStudentAssignments(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });
  assignmentsRouter.post('/:id/publish', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      res.status(200).json({ assignment: await service.publishAssignment(getAuth(req), params.id, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  assignmentsRouter.post('/:id/groups', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = CreateAssignmentGroupBodySchema.parse(req.body);
      res.status(201).json({ group: await service.createAssignmentGroup(getAuth(req), params.id, body) });
    } catch (err) {
      next(err);
    }
  });
  assignmentsRouter.post('/:id/submissions', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = SubmitAssignmentBodySchema.parse(req.body);
      res.status(201).json({ submission: await service.submitAssignment(getAuth(req), params.id, body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  assignmentsRouter.get('/submissions/:subId', async (req, res, next) => {
    try {
      const params = SubIdParamSchema.parse(req.params);
      res.status(200).json({ submission: await service.getSubmission(getAuth(req), params.subId) });
    } catch (err) {
      next(err);
    }
  });
  assignmentsRouter.post('/submissions/:subId/upload-url', async (req, res, next) => {
    try {
      const params = SubIdParamSchema.parse(req.params);
      const body = SubmissionUploadUrlBodySchema.parse(req.body);
      res.status(200).json(await service.requestSubmissionUploadUrl(getAuth(req), params.subId, body));
    } catch (err) {
      next(err);
    }
  });
  assignmentsRouter.post('/submissions/:subId/grade', async (req, res, next) => {
    try {
      const params = SubIdParamSchema.parse(req.params);
      const body = GradeSubmissionBodySchema.parse(req.body);
      res.status(200).json({ submission: await service.gradeSubmission(getAuth(req), params.subId, body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  assignmentsRouter.post('/submissions/:subId/publish-feedback', async (req, res, next) => {
    try {
      const params = SubIdParamSchema.parse(req.params);
      res.status(200).json({ submission: await service.publishSubmissionFeedback(getAuth(req), params.subId, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  const timetableRouter = Router();
  timetableRouter.use(requireAuth);
  timetableRouter.post('/rooms', async (req, res, next) => {
    try {
      const body = CreateRoomBodySchema.parse(req.body);
      res.status(201).json({ room: await service.createRoom(getAuth(req), body) });
    } catch (err) {
      next(err);
    }
  });
  timetableRouter.post('/slots', async (req, res, next) => {
    try {
      const body = CreateTimetableSlotBodySchema.parse(req.body);
      res.status(201).json({ slot: await service.createTimetableSlot(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  timetableRouter.post('/substitutions', async (req, res, next) => {
    try {
      const body = CreateSubstitutionBodySchema.parse(req.body);
      res.status(201).json({ substitution: await service.createSubstitution(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });

  const attendanceRouter = Router();
  attendanceRouter.use(requireAuth);
  attendanceRouter.post('/sessions', async (req, res, next) => {
    try {
      const body = CreateAttendanceSessionBodySchema.parse(req.body);
      res.status(201).json({ session: await service.createAttendanceSession(getAuth(req), body, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  attendanceRouter.post('/sessions/:id/lock', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      res.status(200).json({ session: await service.lockAttendanceSession(getAuth(req), params.id, getRequestMeta(req)) });
    } catch (err) {
      next(err);
    }
  });
  attendanceRouter.put('/sessions/:id/records', async (req, res, next) => {
    try {
      const params = IdParamSchema.parse(req.params);
      const body = UpsertAttendanceRecordsBodySchema.parse(req.body);
      res.status(200).json(await service.upsertAttendanceRecords(getAuth(req), params.id, body, getRequestMeta(req)));
    } catch (err) {
      next(err);
    }
  });
  attendanceRouter.get('/students/:studentUserId', async (req, res, next) => {
    try {
      const params = StudentIdParamSchema.parse(req.params);
      res.status(200).json(await service.getStudentAttendance(getAuth(req), params.studentUserId));
    } catch (err) {
      next(err);
    }
  });

  const notificationsRouter = Router();
  notificationsRouter.use(requireAuth);
  notificationsRouter.get('/', async (req, res, next) => {
    try {
      res.status(200).json(await service.listOwnNotifications(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });
  notificationsRouter.put('/preferences', async (req, res, next) => {
    try {
      const body = UpsertNotificationPreferenceBodySchema.parse(req.body);
      res.status(200).json({ preference: await service.upsertPreference(getAuth(req), body) });
    } catch (err) {
      next(err);
    }
  });

  return { assignmentsRouter, timetableRouter, attendanceRouter, notificationsRouter };
}
