import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  EnrolmentStatus,
  ManagedSubjectStatus,
  ManagedTargetType,
  RoleCode,
  type PrismaClient,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import { type AuthContext, createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/errors/app-error.js';
import { GradeSubjectsService } from './grade-subjects.service.js';

function getAuth(req: Request): AuthContext {
  if (!req.auth) throw new UnauthorizedError('Authentication required');
  return req.auth;
}

function hasAnyRole(auth: AuthContext, roles: RoleCode[]): boolean {
  return auth.roles.some((r) => roles.includes(r.code));
}

function requireTenantId(auth: AuthContext): string {
  if (!auth.schoolId) {
    throw new ForbiddenError('Tenant school/college context is required');
  }
  return auth.schoolId;
}

function requireStaff(auth: AuthContext): string {
  const schoolId = requireTenantId(auth);
  if (
    !hasAnyRole(auth, [
      RoleCode.TEACHER,
      RoleCode.COORDINATOR,
      RoleCode.SCHOOL_ADMIN,
    ])
  ) {
    throw new ForbiddenError('Teacher or staff role required');
  }
  return schoolId;
}

const createSubjectSchema = z.object({
  name: z.string().trim().min(2).max(160),
  code: z.string().trim().min(2).max(40),
  description: z.string().trim().max(2000).optional().default(''),
  department: z.string().trim().min(1).max(120),
  course: z.string().trim().min(1).max(120),
  semester: z.string().trim().min(1).max(60),
  academicYearLabel: z.string().trim().min(2).max(40),
  isVisible: z.boolean().optional().default(false),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional().default('DRAFT'),
});

const updateSubjectSchema = createSubjectSchema.partial();

const createAssignmentSchema = z.object({
  targetType: z.enum(['SECTION', 'COURSE', 'STUDENT_GROUP', 'STUDENT']),
  sectionId: z.uuid().nullable().optional(),
  course: z.string().trim().max(120).nullable().optional(),
  semester: z.string().trim().max(60).nullable().optional(),
  groupName: z.string().trim().max(120).nullable().optional(),
  studentUserId: z.uuid().nullable().optional(),
});

const createChapterSchema = z.object({
  chapterOrder: z.number().int().min(1).max(500).optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional().default(''),
  isPublished: z.boolean().optional().default(false),
});

const updateChapterSchema = createChapterSchema.partial();

const createItemSchema = z.object({
  itemType: z.enum(['LESSON', 'QUIZ', 'ASSIGNMENT', 'EXAMINATION']),
  title: z.string().trim().min(2).max(200),
  content: z.string().trim().max(20_000).optional().default(''),
  maxMarks: z.number().min(0).max(1000).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(600).nullable().optional(),
  passPercent: z.number().min(0).max(100).nullable().optional(),
  dueAt: z.iso.datetime().nullable().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional().default('DRAFT'),
});

const updateItemSchema = createItemSchema.partial();

export function createSubjectsRouter(prisma: PrismaClient, env: Env) {
  const router = Router();
  const requireAuth = createRequireAuth(prisma, env);
  const gradeService = new GradeSubjectsService(prisma);
  router.use(requireAuth);

  // =========================================================================
  // Class-wise Subject Management (Grades 9–12)
  // =========================================================================
  router.get('/grade-rules', (_req, res) => {
    res.status(200).json(gradeService.getCanonicalRules());
  });

  router.get('/grade-mappings', async (req, res, next) => {
    try {
      const gradeRaw = typeof req.query['gradeLevel'] === 'string' ? Number(req.query['gradeLevel']) : undefined;
      const gradeLevel = gradeRaw && [9, 10, 11, 12].includes(gradeRaw) ? gradeRaw : undefined;
      const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
      res.status(200).json(await gradeService.listMappings(getAuth(req), gradeLevel, schoolId));
    } catch (err) {
      next(err);
    }
  });

  router.get('/grade-mappings/stats', async (req, res, next) => {
    try {
      const schoolId = typeof req.query['schoolId'] === 'string' ? req.query['schoolId'] : undefined;
      res.status(200).json(await gradeService.getStats(getAuth(req), schoolId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/grade-mappings/seed-defaults', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireTenantId(auth);
      if (!hasAnyRole(auth, [RoleCode.SCHOOL_ADMIN, RoleCode.SUPER_ADMIN])) {
        throw new ForbiddenError('Only school administrators can seed default grade subjects');
      }
      const ensured = await gradeService.ensureDefaultMappingsForSchool(schoolId);
      res.status(200).json({ ensured });
    } catch (err) {
      next(err);
    }
  });

  router.post('/grade-mappings', async (req, res, next) => {
    try {
      const parsed = z
        .object({
          schoolId: z.string().uuid().optional(),
          gradeLevel: z.number().int().min(9).max(12),
          subjectCode: z.string().min(2).max(60),
          subjectName: z.string().min(2).max(120),
          description: z.string().max(500).optional(),
          isCore: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid grade subject payload', { issues: parsed.error.issues });
      res.status(201).json(await gradeService.addCustomMapping(getAuth(req), parsed.data));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/grade-mappings/:mappingId', async (req, res, next) => {
    try {
      const id = req.params['mappingId'];
      if (!id) throw new BadRequestError('mappingId is required');
      const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('isActive boolean is required');
      res.status(200).json(await gradeService.toggleMapping(getAuth(req), id, parsed.data.isActive));
    } catch (err) {
      next(err);
    }
  });

  // Backend-controlled automatic student subjects by enrolled class (Grades 9–12)
  router.get('/student/grade-subjects', async (req, res, next) => {
    try {
      res.status(200).json(await gradeService.getStudentGradeSubjects(getAuth(req)));
    } catch (err) {
      next(err);
    }
  });

  // Student endpoint: ONLY published, visible subjects assigned to this student in their college
  router.get('/student/assigned', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireTenantId(auth);

      const enrolments = await prisma.enrolment.findMany({
        where: { schoolId, studentUserId: auth.userId, status: EnrolmentStatus.ACTIVE },
        select: { sectionId: true },
      });
      const sectionIds = enrolments.map((e) => e.sectionId);

      const subjects = await prisma.managedSubject.findMany({
        where: {
          schoolId,
          status: ManagedSubjectStatus.PUBLISHED,
          isVisible: true,
          assignments: {
            some: {
              schoolId,
              OR: [
                { targetType: ManagedTargetType.STUDENT, studentUserId: auth.userId },
                ...(sectionIds.length > 0
                  ? [{ targetType: ManagedTargetType.SECTION, sectionId: { in: sectionIds } }]
                  : []),
              ],
            },
          },
        },
        include: {
          createdBy: { select: { id: true, fullName: true } },
          chapters: {
            where: { isPublished: true },
            orderBy: { chapterOrder: 'asc' },
            include: {
              items: {
                where: { status: ManagedSubjectStatus.PUBLISHED },
                orderBy: { createdAt: 'asc' },
              },
            },
          },
        },
        orderBy: [{ name: 'asc' }],
      });

      res.status(200).json({ items: subjects });
    } catch (err) {
      next(err);
    }
  });

  // Teacher/staff: list classes/sections in own college for subject assignment dropdown
  router.get('/options/sections', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const items = await prisma.section.findMany({
        where: { schoolId },
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      });
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  // Teacher/staff: list subjects in own college only
  router.get('/', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);

      const items = await prisma.managedSubject.findMany({
        where: { schoolId },
        include: {
          createdBy: { select: { id: true, fullName: true } },
          assignments: true,
          chapters: {
            orderBy: { chapterOrder: 'asc' },
            include: {
              items: { orderBy: { createdAt: 'asc' } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  // Teacher/staff: create a new subject
  router.post('/', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const parsed = createSubjectSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid subject payload', z.treeifyError(parsed.error));

      const data = parsed.data;
      const existing = await prisma.managedSubject.findUnique({
        where: {
          schoolId_code_academicYearLabel: {
            schoolId,
            code: data.code.toUpperCase(),
            academicYearLabel: data.academicYearLabel,
          },
        },
      });
      if (existing) {
        throw new ConflictError(`Subject code ${data.code.toUpperCase()} already exists for ${data.academicYearLabel}`);
      }

      const subject = await prisma.$transaction(async (tx) => {
        const created = await tx.managedSubject.create({
          data: {
            schoolId,
            createdByTeacherId: auth.userId,
            name: data.name,
            code: data.code.toUpperCase(),
            description: data.description,
            department: data.department,
            course: data.course,
            semester: data.semester,
            academicYearLabel: data.academicYearLabel,
            isVisible: data.isVisible,
            status: data.status,
            publishedAt: data.status === 'PUBLISHED' ? new Date() : null,
          },
          include: { assignments: true, chapters: { include: { items: true } } },
        });
        await writeAuditEvent(tx, {
          schoolId,
          actorId: auth.userId,
          actorRole: auth.roles[0]?.code ?? 'TEACHER',
          action: 'MANAGED_SUBJECT_CREATED',
          entityType: 'ManagedSubject',
          entityId: created.id,
        });
        return created;
      });

      res.status(201).json({ subject });
    } catch (err) {
      next(err);
    }
  });

  // Get single subject (tenant-isolated; students see only if assigned + published + visible)
  router.get('/:id', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireTenantId(auth);
      const subjectId = req.params.id;

      const isStaff = hasAnyRole(auth, [
        RoleCode.TEACHER,
        RoleCode.COORDINATOR,
        RoleCode.SCHOOL_ADMIN,
      ]);

      if (isStaff) {
        const subject = await prisma.managedSubject.findFirst({
          where: { id: subjectId, schoolId },
          include: {
            createdBy: { select: { id: true, fullName: true } },
            assignments: true,
            chapters: {
              orderBy: { chapterOrder: 'asc' },
              include: { items: { orderBy: { createdAt: 'asc' } } },
            },
          },
        });
        if (!subject) throw new NotFoundError('Subject not found');
        res.status(200).json({ subject });
        return;
      }

      // Student path: verify assigned + published + visible within same tenant
      const enrolments = await prisma.enrolment.findMany({
        where: { schoolId, studentUserId: auth.userId, status: EnrolmentStatus.ACTIVE },
        select: { sectionId: true },
      });
      const sectionIds = enrolments.map((e) => e.sectionId);

      const subject = await prisma.managedSubject.findFirst({
        where: {
          id: subjectId,
          schoolId,
          status: ManagedSubjectStatus.PUBLISHED,
          isVisible: true,
          assignments: {
            some: {
              schoolId,
              OR: [
                { targetType: ManagedTargetType.STUDENT, studentUserId: auth.userId },
                ...(sectionIds.length > 0
                  ? [{ targetType: ManagedTargetType.SECTION, sectionId: { in: sectionIds } }]
                  : []),
              ],
            },
          },
        },
        include: {
          createdBy: { select: { id: true, fullName: true } },
          chapters: {
            where: { isPublished: true },
            orderBy: { chapterOrder: 'asc' },
            include: {
              items: {
                where: { status: ManagedSubjectStatus.PUBLISHED },
                orderBy: { createdAt: 'asc' },
              },
            },
          },
        },
      });
      if (!subject) throw new NotFoundError('Subject not found');
      res.status(200).json({ subject });
    } catch (err) {
      next(err);
    }
  });

  // Update subject metadata, visibility, or publication status
  router.patch('/:id', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const parsed = updateSubjectSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid update payload', z.treeifyError(parsed.error));

      const existing = await prisma.managedSubject.findFirst({ where: { id: subjectId, schoolId } });
      if (!existing) throw new NotFoundError('Subject not found');

      const data = parsed.data;
      const subject = await prisma.managedSubject.update({
        where: { id: subjectId },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.code !== undefined ? { code: data.code.toUpperCase() } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.department !== undefined ? { department: data.department } : {}),
          ...(data.course !== undefined ? { course: data.course } : {}),
          ...(data.semester !== undefined ? { semester: data.semester } : {}),
          ...(data.academicYearLabel !== undefined ? { academicYearLabel: data.academicYearLabel } : {}),
          ...(data.isVisible !== undefined ? { isVisible: data.isVisible } : {}),
          ...(data.status !== undefined
            ? {
                status: data.status,
                publishedAt: data.status === 'PUBLISHED' ? new Date() : existing.publishedAt,
              }
            : {}),
        },
        include: { assignments: true, chapters: { include: { items: true } } },
      });

      res.status(200).json({ subject });
    } catch (err) {
      next(err);
    }
  });

  // Delete subject
  router.delete('/:id', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;

      const existing = await prisma.managedSubject.findFirst({ where: { id: subjectId, schoolId } });
      if (!existing) throw new NotFoundError('Subject not found');

      await prisma.managedSubject.delete({ where: { id: subjectId } });
      res.status(200).json({ deleted: true, id: subjectId });
    } catch (err) {
      next(err);
    }
  });

  // Assign subject to class/section, course/semester, student group, or student
  router.post('/:id/assignments', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const parsed = createAssignmentSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid assignment payload', z.treeifyError(parsed.error));

      const subject = await prisma.managedSubject.findFirst({ where: { id: subjectId, schoolId } });
      if (!subject) throw new NotFoundError('Subject not found');

      const data = parsed.data;
      if (data.targetType === 'SECTION') {
        if (!data.sectionId) throw new BadRequestError('sectionId is required for SECTION assignment');
        const sec = await prisma.section.findFirst({ where: { id: data.sectionId, schoolId } });
        if (!sec) throw new NotFoundError('Section not found in this college');
      }
      if (data.targetType === 'STUDENT') {
        if (!data.studentUserId) throw new BadRequestError('studentUserId is required for STUDENT assignment');
        const stu = await prisma.user.findFirst({ where: { id: data.studentUserId, schoolId } });
        if (!stu) throw new NotFoundError('Student not found in this college');
      }

      const assignment = await prisma.managedSubjectAssignment.create({
        data: {
          schoolId,
          subjectId,
          targetType: data.targetType,
          sectionId: data.sectionId ?? null,
          course: data.course ?? null,
          semester: data.semester ?? null,
          groupName: data.groupName ?? null,
          studentUserId: data.studentUserId ?? null,
        },
      });

      res.status(201).json({ assignment });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/assignments/:assignmentId', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const assignmentId = req.params.assignmentId;

      const existing = await prisma.managedSubjectAssignment.findFirst({
        where: { id: assignmentId, subjectId, schoolId },
      });
      if (!existing) throw new NotFoundError('Assignment not found');

      await prisma.managedSubjectAssignment.delete({ where: { id: assignmentId } });
      res.status(200).json({ deleted: true, id: assignmentId });
    } catch (err) {
      next(err);
    }
  });

  // Add chapter inside subject
  router.post('/:id/chapters', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const parsed = createChapterSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid chapter payload', z.treeifyError(parsed.error));

      const subject = await prisma.managedSubject.findFirst({ where: { id: subjectId, schoolId } });
      if (!subject) throw new NotFoundError('Subject not found');

      const nextOrder =
        parsed.data.chapterOrder ??
        (await prisma.managedChapter.count({ where: { subjectId, schoolId } })) + 1;

      const chapter = await prisma.managedChapter.create({
        data: {
          schoolId,
          subjectId,
          chapterOrder: nextOrder,
          title: parsed.data.title,
          description: parsed.data.description,
          isPublished: parsed.data.isPublished,
        },
        include: { items: true },
      });

      res.status(201).json({ chapter });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/chapters/:chapterId', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const chapterId = req.params.chapterId;
      const parsed = updateChapterSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid chapter update', z.treeifyError(parsed.error));

      const existing = await prisma.managedChapter.findFirst({
        where: { id: chapterId, subjectId, schoolId },
      });
      if (!existing) throw new NotFoundError('Chapter not found');

      const chapter = await prisma.managedChapter.update({
        where: { id: chapterId },
        data: {
          ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
          ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
          ...(parsed.data.chapterOrder !== undefined ? { chapterOrder: parsed.data.chapterOrder } : {}),
          ...(parsed.data.isPublished !== undefined ? { isPublished: parsed.data.isPublished } : {}),
        },
        include: { items: true },
      });

      res.status(200).json({ chapter });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/chapters/:chapterId', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const chapterId = req.params.chapterId;

      const existing = await prisma.managedChapter.findFirst({
        where: { id: chapterId, subjectId, schoolId },
      });
      if (!existing) throw new NotFoundError('Chapter not found');

      await prisma.managedChapter.delete({ where: { id: chapterId } });
      res.status(200).json({ deleted: true, id: chapterId });
    } catch (err) {
      next(err);
    }
  });

  // Add lesson, quiz, assignment, or examination under a chapter
  router.post('/:id/chapters/:chapterId/items', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const chapterId = req.params.chapterId;
      const parsed = createItemSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid item payload', z.treeifyError(parsed.error));

      const chapter = await prisma.managedChapter.findFirst({
        where: { id: chapterId, subjectId, schoolId },
      });
      if (!chapter) throw new NotFoundError('Chapter not found');

      const data = parsed.data;
      const item = await prisma.managedChapterItem.create({
        data: {
          schoolId,
          chapterId,
          itemType: data.itemType,
          title: data.title,
          content: data.content,
          maxMarks: data.maxMarks ?? null,
          durationMinutes: data.durationMinutes ?? null,
          passPercent: data.passPercent ?? null,
          dueAt: data.dueAt ? new Date(data.dueAt) : null,
          status: data.status,
          publishedAt: data.status === 'PUBLISHED' ? new Date() : null,
          createdById: auth.userId,
        },
      });

      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/chapters/:chapterId/items/:itemId', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const chapterId = req.params.chapterId;
      const itemId = req.params.itemId;
      const parsed = updateItemSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid item update', z.treeifyError(parsed.error));

      const existing = await prisma.managedChapterItem.findFirst({
        where: { id: itemId, chapterId, schoolId, chapter: { subjectId } },
      });
      if (!existing) throw new NotFoundError('Item not found');

      const data = parsed.data;
      const item = await prisma.managedChapterItem.update({
        where: { id: itemId },
        data: {
          ...(data.itemType !== undefined ? { itemType: data.itemType } : {}),
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.content !== undefined ? { content: data.content } : {}),
          ...(data.maxMarks !== undefined ? { maxMarks: data.maxMarks } : {}),
          ...(data.durationMinutes !== undefined ? { durationMinutes: data.durationMinutes } : {}),
          ...(data.passPercent !== undefined ? { passPercent: data.passPercent } : {}),
          ...(data.dueAt !== undefined ? { dueAt: data.dueAt ? new Date(data.dueAt) : null } : {}),
          ...(data.status !== undefined
            ? {
                status: data.status,
                publishedAt: data.status === 'PUBLISHED' ? new Date() : existing.publishedAt,
              }
            : {}),
        },
      });

      res.status(200).json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/chapters/:chapterId/items/:itemId', async (req, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = requireStaff(auth);
      const subjectId = req.params.id;
      const chapterId = req.params.chapterId;
      const itemId = req.params.itemId;

      const existing = await prisma.managedChapterItem.findFirst({
        where: { id: itemId, chapterId, schoolId, chapter: { subjectId } },
      });
      if (!existing) throw new NotFoundError('Item not found');

      await prisma.managedChapterItem.delete({ where: { id: itemId } });
      res.status(200).json({ deleted: true, id: itemId });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
