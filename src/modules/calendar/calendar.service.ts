import {
  LiveClassStatus,
  RoleCode,
  type PrismaClient,
} from '../../generated/prisma/client.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { isSchoolAdminFor, isSuperAdmin } from '../../shared/rbac/policies.js';
import type { CreateLiveClassInput } from './calendar.schema.js';

export class CalendarService {
  constructor(private readonly prisma: PrismaClient) {}

  async listEvents(auth: AuthContext) {
    const schoolId = auth.schoolId;
    if (!schoolId && !isSuperAdmin(auth)) {
      throw new ForbiddenError('School membership is required');
    }

    const whereSchool = schoolId ? { schoolId } : {};

    const [liveClasses, tasks, exams] = await Promise.all([
      this.prisma.liveClass.findMany({
        where: whereSchool,
        include: { teacher: { select: { fullName: true } } },
        orderBy: { scheduledStartAt: 'asc' },
        take: 100,
      }),
      this.prisma.courseTask.findMany({
        where: { ...whereSchool, dueAt: { not: null }, status: 'PUBLISHED' },
        include: { course: { select: { name: true, code: true } } },
        orderBy: { dueAt: 'asc' },
        take: 100,
      }),
      this.prisma.examination.findMany({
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
      ...tasks
        .filter((t): t is typeof t & { dueAt: Date } => t.dueAt !== null)
        .map((t) => ({
          id: `task-${t.id}`,
          type: 'ASSIGNMENT_DEADLINE' as const,
          title: t.title,
          subtitle: `${t.course.name} · ${t.taskType}`,
          startAt: t.dueAt,
          endAt: null,
          href: t.taskType === 'ASSIGNMENT' ? '/assignments' : '/courses',
          status: t.status,
          meetingUrl: null,
        })),
      ...exams.map((ex) => ({
        id: `exam-${ex.id}`,
        type: 'EXAMINATION' as const,
        title: ex.title,
        subtitle: `Grade ${String(ex.gradeLevel)} · ${ex.subjectName} · ${String(ex.durationMinutes)} min${ex.scheduledStartAt ? '' : ' · Open / Unscheduled'}`,
        startAt: ex.scheduledStartAt ?? ex.createdAt,
        endAt: ex.scheduledEndAt,
        href: '/exams',
        status: ex.status,
        meetingUrl: null,
      })),
    ].sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

    return { events };
  }

  async listLiveClasses(auth: AuthContext) {
    const schoolId = auth.schoolId;
    if (!schoolId && !isSuperAdmin(auth)) {
      throw new ForbiddenError('School membership is required');
    }
    const whereSchool = schoolId ? { schoolId } : {};
    const [classes, sections, subjects] = await Promise.all([
      this.prisma.liveClass.findMany({
        where: whereSchool,
        include: { teacher: { select: { id: true, fullName: true } } },
        orderBy: { scheduledStartAt: 'asc' },
        take: 100,
      }),
      this.prisma.section.findMany({
        where: whereSchool,
        select: { id: true, name: true, code: true },
        take: 50,
      }),
      this.prisma.subject.findMany({
        select: { id: true, name: true, code: true },
        take: 50,
      }),
    ]);

    return { classes, sections, subjects };
  }

  async createLiveClass(auth: AuthContext, input: CreateLiveClassInput) {
    const schoolId = auth.schoolId;
    if (!schoolId) throw new ForbiddenError('School scope is required');

    const isAllowed =
      isSuperAdmin(auth) ||
      isSchoolAdminFor(auth, schoolId) ||
      auth.roles.some((r) => r.code === RoleCode.TEACHER);
    if (!isAllowed) {
      throw new ForbiddenError('Only teachers or administrators can schedule live classes');
    }

    const start = new Date(input.scheduledStartAt);
    const end = new Date(input.scheduledEndAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestError('End time must be after start time');
    }

    // Prevent overlapping classes for the same teacher
    const overlap = await this.prisma.liveClass.findFirst({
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

    const liveClass = await this.prisma.liveClass.create({
      data: {
        schoolId,
        sectionId: input.sectionId,
        subjectId: input.subjectId,
        teacherUserId: auth.userId,
        title: input.title.trim(),
        agenda: input.agenda?.trim() ?? null,
        scheduledStartAt: start,
        scheduledEndAt: end,
        status: LiveClassStatus.SCHEDULED,
        providerRoomId: input.meetingUrl.trim(),
      },
      include: { teacher: { select: { id: true, fullName: true } } },
    });

    return { liveClass };
  }

  async updateLiveClassStatus(auth: AuthContext, id: string, status: LiveClassStatus) {
    const existing = await this.prisma.liveClass.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Live class not found');
    const isAdmin = isSuperAdmin(auth) || isSchoolAdminFor(auth, existing.schoolId);
    if (!isAdmin && existing.teacherUserId !== auth.userId) {
      throw new ForbiddenError('Not authorized to update this live class');
    }

    const liveClass = await this.prisma.liveClass.update({
      where: { id },
      data: {
        status,
        ...(status === LiveClassStatus.LIVE ? { startedAt: new Date() } : {}),
        ...(status === LiveClassStatus.ENDED ? { endedAt: new Date() } : {}),
      },
    });
    return { liveClass };
  }
}
