import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { EmploymentStatus, InvitationStatus, RoleCode } from '../../generated/prisma/client.js';
import { createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError, ForbiddenError } from '../../shared/errors/app-error.js';
import type { AuthMessageSender } from '../../shared/notifications/auth-message-sender.js';
import { isSchoolAdminFor, isSuperAdmin } from '../../shared/rbac/policies.js';
import { InvitationsService, type RequestMeta } from './invitations.service.js';

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : null,
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

const inviteFacultySchema = z.object({
  schoolId: z.string().uuid().optional(),
  email: z.string().email(),
  fullName: z.string().min(2).max(160),
  phone: z.string().max(40).optional(),
  employeeId: z.string().max(80).optional(),
  departmentId: z.string().uuid().optional(),
  designation: z.string().max(120).optional(),
  qualification: z.string().max(160).optional(),
  specialization: z.string().max(160).optional(),
  experienceYears: z.number().int().min(0).max(80).optional(),
  preferredCourseIds: z.array(z.string().uuid()).optional(),
  subjectIds: z.array(z.string().uuid()).optional(),
  academicYearId: z.string().uuid().optional(),
  campusId: z.string().uuid().optional(),
  employmentStatus: z.nativeEnum(EmploymentStatus).optional(),
  expiresInHours: z.number().int().min(1).max(720).optional(),
});

const inviteStudentSchema = z.object({
  schoolId: z.string().uuid().optional(),
  email: z.string().email(),
  fullName: z.string().min(2).max(160),
  phone: z.string().max(40).optional(),
  registrationId: z.string().max(80).optional(),
  academicYearId: z.string().uuid(),
  sectionId: z.string().uuid(),
  courseId: z.string().uuid().optional(),
  boardId: z.string().uuid().optional(),
  classId: z.string().uuid().optional(),
  streamId: z.string().uuid().optional(),
  subjectIds: z.array(z.string().uuid()).min(1),
  expiresInHours: z.number().int().min(1).max(720).optional(),
});

const inviteParentSchema = z.object({
  schoolId: z.string().uuid().optional(),
  studentUserId: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string().min(2).max(160),
  phone: z.string().max(40).optional(),
  relationship: z.string().min(2).max(60),
  expiresInHours: z.number().int().min(1).max(720).optional(),
});

const acceptSchema = z.object({
  token: z.string().min(16),
  password: z.string().min(10).max(200),
  fullName: z.string().min(2).max(160).optional(),
  phone: z.string().max(40).optional(),
  acceptTerms: z.boolean().optional(),
  designation: z.string().max(120).optional(),
  qualification: z.string().max(160).optional(),
  specialization: z.string().max(160).optional(),
  experienceYears: z.number().int().min(0).max(80).optional(),
  registrationId: z.string().max(80).optional(),
  relationship: z.string().min(2).max(60).optional(),
});

const rejectSchema = z.object({
  token: z.string().min(16),
  reason: z.string().max(500).optional(),
});

const revokeSchema = z.object({
  reason: z.string().max(500).optional(),
});

const bulkStudentInviteSchema = z.object({
  invitations: z.array(inviteStudentSchema).min(1).max(200),
});

export function createInvitationsRouter(
  prisma: PrismaClient,
  env: Env,
  messageSender: AuthMessageSender,
): Router {
  const router = Router();
  const service = new InvitationsService(prisma, env, messageSender);
  const requireAuth = createRequireAuth(prisma, env);

  const publicInviteLimiter = rateLimit({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    limit: env.AUTH_RATE_LIMIT_MAX * 2,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many invitation requests. Please try again later.',
        details: null,
        requestId: 'rate-limit',
      },
    },
  });

  // Public token endpoints (rate-limited)
  router.get('/verify', publicInviteLimiter, async (req, res) => {
    const token = typeof req.query['token'] === 'string' ? req.query['token'] : '';
    if (!token) throw new BadRequestError('token query parameter is required');
    const result = await service.verifyToken(token);
    res.status(200).json(result);
  });

  router.post('/accept', publicInviteLimiter, async (req, res) => {
    const parsed = acceptSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid acceptance payload', { issues: parsed.error.issues });
    }
    const result = await service.acceptInvitation(parsed.data, getMeta(req));
    res.status(200).json(result);
  });

  router.post('/reject', publicInviteLimiter, async (req, res) => {
    const parsed = rejectSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid rejection payload', { issues: parsed.error.issues });
    }
    const result = await service.rejectInvitation(parsed.data.token, parsed.data.reason, getMeta(req));
    res.status(200).json(result);
  });

  // Authenticated invitation management
  router.use(requireAuth);

  router.get('/faculty/options', async (req, res) => {
    const result = await service.listFacultyOptions(req.auth!);
    res.status(200).json(result);
  });

  router.get('/faculty/students', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    const result = await service.listFacultyStudents(req.auth!, schoolId);
    res.status(200).json(result);
  });

  router.get('/parent-links', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    const result = await service.listParentLinks(req.auth!, schoolId);
    res.status(200).json(result);
  });

  router.post('/faculty', async (req, res) => {
    const parsed = inviteFacultySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid faculty invitation payload', { issues: parsed.error.issues });
    }
    const result = await service.inviteFaculty(req.auth!, parsed.data, getMeta(req));
    res.status(201).json(result);
  });

  router.post('/student', async (req, res) => {
    const parsed = inviteStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid student invitation payload', { issues: parsed.error.issues });
    }
    const result = await service.inviteStudent(req.auth!, parsed.data, getMeta(req));
    res.status(201).json(result);
  });

  router.post('/parent', async (req, res) => {
    const parsed = inviteParentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid parent invitation payload', { issues: parsed.error.issues });
    }
    const result = await service.inviteParent(req.auth!, parsed.data, getMeta(req));
    res.status(201).json(result);
  });

  router.post('/student/bulk', async (req, res) => {
    const parsed = bulkStudentInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid bulk student invitation payload', { issues: parsed.error.issues });
    }
    const result = await service.bulkInviteStudents(req.auth!, parsed.data.invitations, getMeta(req));
    res.status(200).json(result);
  });

  router.post('/expire-stale', async (req, res) => {
    const auth = req.auth!;
    const schoolId = isSuperAdmin(auth) ? undefined : auth.schoolId ?? undefined;
    if (!isSuperAdmin(auth) && (!schoolId || !isSchoolAdminFor(auth, schoolId))) {
      throw new ForbiddenError('Only school administrators or platform super admins can expire stale invitations');
    }
    const result = await service.expireStaleInvitations(schoolId);
    res.status(200).json(result);
  });

  router.get('/', async (req, res) => {
    const statusRaw = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
    const roleRaw = typeof req.query['roleCode'] === 'string' ? req.query['roleCode'] : undefined;
    const sectionId = typeof req.query['sectionId'] === 'string' ? req.query['sectionId'] : undefined;
    const subjectId = typeof req.query['subjectId'] === 'string' ? req.query['subjectId'] : undefined;
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : undefined;
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;

    const status =
      statusRaw && Object.values(InvitationStatus).includes(statusRaw as InvitationStatus)
        ? (statusRaw as InvitationStatus)
        : undefined;
    const roleCode =
      roleRaw && Object.values(RoleCode).includes(roleRaw as RoleCode)
        ? (roleRaw as RoleCode)
        : undefined;

    const result = await service.listInvitations(req.auth!, {
      status,
      roleCode,
      sectionId,
      subjectId,
      search,
      schoolId,
    });
    res.status(200).json(result);
  });

  router.post('/:id/resend', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('Invitation id is required');
    const result = await service.resendInvitation(req.auth!, id, getMeta(req));
    res.status(200).json(result);
  });

  router.post('/:id/revoke', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('Invitation id is required');
    const parsed = revokeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new BadRequestError('Invalid revoke payload', { issues: parsed.error.issues });
    }
    const result = await service.revokeInvitation(req.auth!, id, parsed.data.reason, getMeta(req));
    res.status(200).json(result);
  });

  router.post('/:id/cancel', async (req, res) => {
    const id = req.params['id'];
    if (!id) throw new BadRequestError('Invitation id is required');
    const parsed = revokeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new BadRequestError('Invalid cancel payload', { issues: parsed.error.issues });
    }
    const result = await service.cancelInvitation(req.auth!, id, parsed.data.reason, getMeta(req));
    res.status(200).json(result);
  });

  return router;
}
