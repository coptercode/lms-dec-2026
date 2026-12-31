import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  LiveClassStatus,
  RoleCode,
  type PrismaClient,
} from '../../generated/prisma/client.js';
import { createRequireAuth } from '../../shared/auth/middleware.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { isSchoolAdminFor, isSuperAdmin } from '../../shared/rbac/policies.js';

const createLiveClassBodySchema = z.object({
  title: z.string().min(2).max(200),
  agenda: z.string().max(1000).optional(),
  sectionId: z.string().uuid(),
  subjectId: z.string().uuid(),
  scheduledStartAt: z.string(),
  scheduledEndAt: z.string(),
  meetingUrl: z
    .string()
    .url('Enter a valid meeting URL (https://...)')
    .refine((v) => v.startsWith('https://') || v.startsWith('http://'), 'Meeting URL must use http(s)'),
});

export function createCalendarRouter(prisma: PrismaClient, env: Env): Router {
  const router = Router();
  const requireAuth = createRequireAuth(prisma, env);
  router.use(requireAuth);

  // Unified synchronized Academic Calendar (single source of truth)
  router.get('/events', async (req: Request, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    if (!schoolId && !isSuperAdmin(auth)) {
      throw new ForbiddenError('School membership is required');
    }

    const whereSchool = schoolId ? { schoolId } : {};

    const [liveClasses, tasks, exams] = await Promise.all([
      prisma.liveClass.findMany({
        where: whereSchool,
        include: { teacher: { select: { fullName: true } } },
        orderBy: { scheduledStartAt: 'asc' },
        take: 100,
      }),
      prisma.courseTask.findMany({
        where: { ...whereSchool, dueAt: { not: null }, status: 'PUBLISHED' },
        include: { course: { select: { name: true, code: true } } },
        orderBy: { dueAt: 'asc' },
        take: 100,
      }),
      prisma.examination.findMany({
        where: { ...whereSchool, status: 'PUBLISHED' },
        orderBy: [{ scheduledStartAt: 'asc' }, { createdAt: 'desc' }],
        take: 100,
      }),
    ]);

    const events = [
      ...liveClasses.map((lc) => ({
        id: `lc-${lc.id}`,
        type: 'LIVE_CLASS' as const,
        title: lc.title,
        subtitle: `Host: ${lc.teacher.fullName} · ${lc.status}`,
        startAt: lc.scheduledStartAt,
        endAt: lc.scheduledEndAt,
        href: '/live',
        status: lc.status,
        meetingUrl: lc.providerRoomId,
      })),
      ...tasks.map((t) => ({
        id: `task-${t.id}`,
        type: 'ASSIGNMENT_DEADLINE' as const,
        title: t.title,
        subtitle: `${t.course.name} · ${t.taskType}`,
        startAt: t.dueAt!,
        endAt: null,
        href: t.taskType === 'ASSIGNMENT' ? '/assignments' : '/courses',
        status: t.status,
        meetingUrl: null,
      })),
      ...exams.map((ex) => ({
        id: `exam-${ex.id}`,
        type: 'EXAMINATION' as const,
        title: ex.title,
        subtitle: `Grade ${ex.gradeLevel} · ${ex.subjectName} · ${ex.durationMinutes} min${ex.scheduledStartAt ? '' : ' · Open / Unscheduled'}`,
        startAt: ex.scheduledStartAt ?? ex.createdAt,
        endAt: ex.scheduledEndAt,
        href: '/exams',
        status: ex.status,
        meetingUrl: null,
      })),
    ].sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

    res.status(200).json({ events });
  });

  // Live class listing + scheduling options (real sections & subjects)
  router.get('/live-classes', async (req: Request, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    if (!schoolId && !isSuperAdmin(auth)) {
      throw new ForbiddenError('School membership is required');
    }
    const whereSchool = schoolId ? { schoolId } : {};
    const [classes, sections, subjects] = await Promise.all([
      prisma.liveClass.findMany({
        where: whereSchool,
        include: { teacher: { select: { id: true, fullName: true } } },
        orderBy: { scheduledStartAt: 'asc' },
        take: 100,
      }),
      prisma.section.findMany({
        where: whereSchool,
        select: { id: true, name: true, code: true },
        take: 50,
      }),
      prisma.subject.findMany({
        select: { id: true, name: true, code: true },
        take: 50,
      }),
    ]);

    res.status(200).json({ classes, sections, subjects });
  });

  // Schedule a real live class with external meeting URL (Zoom / Google Meet / Teams)
  router.post('/live-classes', async (req: Request, res) => {
    const auth = req.auth!;
    const schoolId = auth.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope is required');

    const isAllowed =
      isSuperAdmin(auth) ||
      isSchoolAdminFor(auth, schoolId) ||
      auth.roles.some((r) => r.code === RoleCode.TEACHER);
    if (!isAllowed) {
      throw new ForbiddenError('Only teachers or administrators can schedule live classes');
    }

    const parsed = createLiveClassBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError('Invalid live class payload', { issues: parsed.error.issues });
    }

    const start = new Date(parsed.data.scheduledStartAt);
    const end = new Date(parsed.data.scheduledEndAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestError('End time must be after start time');
    }

    // Prevent overlapping classes for the same teacher
    const overlap = await prisma.liveClass.findFirst({
      where: {
        schoolId,
        teacherUserId: auth.userId,
        status: { in: [LiveClassStatus.SCHEDULED, LiveClassStatus.LIVE] },
        scheduledStartAt: { lt: end },
        scheduledEndAt: { gt: start },
      },
      select: { id: true, title: true },
    });
    if (overlap) {
      throw new ConflictError(`You already have a conflicting live class: "${overlap.title}"`);
    }

    const created = await prisma.liveClass.create({
      data: {
        schoolId,
        sectionId: parsed.data.sectionId,
        subjectId: parsed.data.subjectId,
        teacherUserId: auth.userId,
        title: parsed.data.title.trim(),
        agenda: parsed.data.agenda?.trim() ?? null,
        scheduledStartAt: start,
        scheduledEndAt: end,
        status: LiveClassStatus.SCHEDULED,
        providerRoomId: parsed.data.meetingUrl.trim(),
      },
      include: { teacher: { select: { id: true, fullName: true } } },
    });

    res.status(201).json({ liveClass: created });
  });

  router.patch('/live-classes/:id', async (req: Request, res) => {
    const auth = req.auth!;
    const rawId = req.params['id'];
    const id = typeof rawId === 'string' ? rawId : '';
    if (!id) throw new BadRequestError('id is required');
    const existing = await prisma.liveClass.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Live class not found');
    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, existing.schoolId);
    if (!isAdmin && existing.teacherUserId !== auth.userId) {
      throw new ForbiddenError('Not authorized to update this live class');
    }
    const parsed = z
      .object({ status: z.nativeEnum(LiveClassStatus) })
      .safeParse(req.body);
    if (!parsed.success) throw new BadRequestError('Invalid status');

    const updated = await prisma.liveClass.update({
      where: { id },
      data: {
        status: parsed.data.status,
        ...(parsed.data.status === LiveClassStatus.LIVE ? { startedAt: new Date() } : {}),
        ...(parsed.data.status === LiveClassStatus.ENDED ? { endedAt: new Date() } : {}),
      },
    });
    res.status(200).json({ liveClass: updated });
  });

  return router;
}
