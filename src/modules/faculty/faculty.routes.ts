import { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { EmploymentStatus, UserStatus } from '../../generated/prisma/client.js';
import { createRequireAuth, getAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError } from '../../shared/errors/app-error.js';
import type { AuthMessageSender } from '../../shared/notifications/auth-message-sender.js';
import type { RequestMeta } from '../invitations/invitations.service.js';
import { FacultyService } from './faculty.service.js';

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : null,
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

const departmentSchema = z.object({
  schoolId: z.uuid().optional(),
  code: z.string().min(2).max(32),
  name: z.string().min(2).max(160),
  description: z.string().max(500).optional(),
});

const courseSchema = z.object({
  schoolId: z.uuid().optional(),
  code: z.string().min(2).max(32),
  name: z.string().min(2).max(160),
  departmentId: z.uuid().optional(),
  boardId: z.uuid().optional(),
  description: z.string().max(500).optional(),
});

const updateProfileSchema = z.object({
  schoolId: z.uuid().optional(),
  campusId: z.uuid().nullable().optional(),
  departmentId: z.uuid().nullable().optional(),
  employeeId: z.string().max(80).nullable().optional(),
  designation: z.string().max(120).nullable().optional(),
  qualification: z.string().max(160).nullable().optional(),
  specialization: z.string().max(160).nullable().optional(),
  experienceYears: z.number().int().min(0).max(80).nullable().optional(),
  employmentStatus: z.enum(EmploymentStatus).optional(),
  preferredCourseIds: z.array(z.uuid()).optional(),
});

const expertiseSchema = z.object({
  schoolId: z.uuid().optional(),
  subjectId: z.uuid().optional(),
  courseId: z.uuid().optional(),
  proficiencyLevel: z.string().max(60).optional(),
  notes: z.string().max(500).optional(),
});

const bulkInviteSchema = z.object({
  schoolId: z.uuid().optional(),
  invitations: z
    .array(
      z.object({
        email: z.email(),
        fullName: z.string().min(2).max(160),
        phone: z.string().max(40).optional(),
        employeeId: z.string().max(80).optional(),
        departmentId: z.uuid().optional(),
        designation: z.string().max(120).optional(),
        qualification: z.string().max(160).optional(),
        specialization: z.string().max(160).optional(),
        experienceYears: z.number().int().min(0).max(80).optional(),
        preferredCourseIds: z.array(z.uuid()).optional(),
        subjectIds: z.array(z.uuid()).optional(),
        academicYearId: z.uuid().optional(),
        campusId: z.uuid().optional(),
        employmentStatus: z.enum(EmploymentStatus).optional(),
      }),
    )
    .min(1)
    .max(100),
});

const allocationSchema = z.object({
  schoolId: z.uuid().optional(),
  academicYearId: z.uuid(),
  sectionId: z.uuid(),
  subjectId: z.uuid(),
  teacherUserId: z.uuid(),
  departmentId: z.uuid().optional(),
  courseId: z.uuid().optional(),
  campusId: z.uuid().optional(),
  responsibility: z.string().max(160).optional(),
});

const approvalSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().max(500).optional(),
});

const transferSchema = z.object({
  targetSectionId: z.uuid(),
  reason: z.string().max(500).optional(),
});

export function createFacultyRouter(
  prisma: PrismaClient,
  env: Env,
  messageSender: AuthMessageSender,
): Router {
  const router = Router();
  const service = new FacultyService(prisma, env, messageSender);
  const requireAuth = createRequireAuth(prisma, env);

  router.use(requireAuth);

  router.get('/departments', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    res.status(200).json(await service.listDepartments(getAuth(req), schoolId));
  });

  router.post('/departments', async (req, res) => {
    const parsed = departmentSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid department payload', { issues: parsed.error.issues });
    res.status(201).json(await service.createDepartment(getAuth(req), parsed.data, getMeta(req)));
  });

  router.get('/courses', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    res.status(200).json(await service.listCourses(getAuth(req), schoolId));
  });

  router.post('/courses', async (req, res) => {
    const parsed = courseSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid course payload', { issues: parsed.error.issues });
    res.status(201).json(await service.createCourse(getAuth(req), parsed.data, getMeta(req)));
  });

  router.post('/invitations/bulk', async (req, res) => {
    const parsed = bulkInviteSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid bulk invitation payload', { issues: parsed.error.issues });
    res.status(200).json(await service.bulkInviteFaculty(getAuth(req), parsed.data.schoolId, parsed.data.invitations, getMeta(req)));
  });

  router.get('/workload', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    res.status(200).json(await service.getWorkload(getAuth(req), schoolId));
  });

  router.post('/allocations', async (req, res) => {
    const parsed = allocationSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid allocation payload', { issues: parsed.error.issues });
    res.status(201).json(await service.createAllocation(getAuth(req), parsed.data, getMeta(req)));
  });

  router.get('/allocations/history', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    res.status(200).json(await service.getAllocationHistory(getAuth(req), schoolId));
  });

  router.get('/my-students', async (req, res) => {
    res.status(200).json(await service.getMyStudents(getAuth(req)));
  });

  router.post('/enrolments/:enrolmentId/approval', async (req, res) => {
    const enrolmentId = req.params['enrolmentId'];
    if (!enrolmentId) throw new BadRequestError('enrolmentId is required');
    const parsed = approvalSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid approval payload', { issues: parsed.error.issues });
    res.status(200).json(await service.decideEnrolmentApproval(getAuth(req), enrolmentId, parsed.data.decision, parsed.data.reason, getMeta(req)));
  });

  router.post('/enrolments/:enrolmentId/transfer', async (req, res) => {
    const enrolmentId = req.params['enrolmentId'];
    if (!enrolmentId) throw new BadRequestError('enrolmentId is required');
    const parsed = transferSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid transfer payload', { issues: parsed.error.issues });
    res.status(200).json(await service.transferEnrolment(getAuth(req), enrolmentId, parsed.data.targetSectionId, parsed.data.reason, getMeta(req)));
  });

  router.get('/', async (req, res) => {
    const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : undefined;
    const statusRaw = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
    const status =
      statusRaw && Object.values(UserStatus).includes(statusRaw as UserStatus)
        ? (statusRaw as UserStatus)
        : undefined;
    res.status(200).json(await service.listFaculty(getAuth(req), { schoolId, status, search }));
  });

  router.patch('/:userId', async (req, res) => {
    const userId = req.params['userId'];
    if (!userId) throw new BadRequestError('userId is required');
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid faculty profile payload', { issues: parsed.error.issues });
    res.status(200).json(await service.updateFacultyProfile(getAuth(req), userId, parsed.data, getMeta(req)));
  });

  router.post('/:userId/expertise', async (req, res) => {
    const userId = req.params['userId'];
    if (!userId) throw new BadRequestError('userId is required');
    const parsed = expertiseSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid expertise payload', { issues: parsed.error.issues });
    res.status(201).json(await service.addExpertise(getAuth(req), userId, parsed.data, getMeta(req)));
  });

  router.delete('/:userId/expertise/:expertiseId', async (req, res) => {
    const userId = req.params['userId'];
    const expertiseId = req.params['expertiseId'];
    if (!userId || !expertiseId) throw new BadRequestError('userId and expertiseId are required');
    res.status(200).json(await service.removeExpertise(getAuth(req), userId, expertiseId, getMeta(req)));
  });

  return router;
}
