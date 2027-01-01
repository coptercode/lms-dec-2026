import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  GuardianLinkStatus,
  LearningTaskType,
  RoleCode,
  TaskCompletionStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import {
  hasRole,
  isSchoolAdminFor,
  isSuperAdmin,
  primaryRoleCode,
} from '../../shared/rbac/policies.js';

export interface RequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface CreateCourseTaskInput {
  schoolId?: string;
  courseId: string;
  chapterOrder?: number;
  chapterTitle?: string;
  taskOrder?: number;
  title: string;
  description?: string;
  taskType: LearningTaskType;
  isMandatory?: boolean;
  weightPercent?: number;
  estimatedMinutes?: number;
  passingPercent?: number | null;
  dueAt?: string | null;
  videoLectureId?: string | null;
  resourceUrl?: string | null;
  status?: string;
  requireSequence?: boolean;
}

function resolveSchoolId(auth: AuthContext, requested?: string): string {
  if (isSuperAdmin(auth)) {
    const sid = requested ?? auth.schoolId;
    if (!sid) throw new BadRequestError('schoolId is required');
    return sid;
  }
  if (!auth.schoolId) throw new ForbiddenError('School membership is required');
  if (requested && requested !== auth.schoolId) {
    throw new ForbiddenError('Cross-school access is forbidden', {
      code: 'CROSS_TENANT_FORBIDDEN',
    });
  }
  return auth.schoolId;
}

function isStaff(auth: AuthContext, schoolId: string): boolean {
  return (
    isSuperAdmin(auth) ||
    isSchoolAdminFor(auth, schoolId) ||
    hasRole(auth, RoleCode.TEACHER) ||
    hasRole(auth, RoleCode.COORDINATOR)
  );
}

export class CourseCompletionService {
  constructor(private readonly prisma: PrismaClient) {}

  async createTask(auth: AuthContext, input: CreateCourseTaskInput, meta: RequestMeta) {
    const schoolId = resolveSchoolId(auth, input.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can create course tasks');
    }

    const course = await this.prisma.course.findFirst({
      where: { id: input.courseId, schoolId },
      select: { id: true },
    });
    if (!course) throw new NotFoundError('Course not found in your school');

    const task = await this.prisma.$transaction(async (tx) => {
      const created = await tx.courseTask.create({
        data: {
          schoolId,
          courseId: input.courseId,
          createdById: auth.userId,
          chapterOrder: input.chapterOrder ?? 1,
          chapterTitle: input.chapterTitle ?? 'Chapter 1',
          taskOrder: input.taskOrder ?? 1,
          title: input.title.trim(),
          description: input.description ?? '',
          taskType: input.taskType,
          isMandatory: input.isMandatory ?? true,
          weightPercent: input.weightPercent ?? 20,
          estimatedMinutes: input.estimatedMinutes ?? 15,
          passingPercent: input.passingPercent ?? null,
          dueAt: input.dueAt ? new Date(input.dueAt) : null,
          videoLectureId: input.videoLectureId ?? null,
          resourceUrl: input.resourceUrl ?? null,
          status: input.status ?? 'PUBLISHED',
          requireSequence: input.requireSequence ?? true,
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'COURSE_TASK_CREATED',
        entityType: 'CourseTask',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { courseId: created.courseId, taskType: created.taskType, isMandatory: created.isMandatory },
      });

      return created;
    });

    return { task };
  }

  async deleteTask(auth: AuthContext, taskId: string) {
    const existing = await this.prisma.courseTask.findUnique({ where: { id: taskId } });
    if (!existing) throw new NotFoundError('Course task not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to delete this task');
    }
    await this.prisma.courseTask.delete({ where: { id: taskId } });
    return { deleted: true };
  }

  /**
   * Recomputes CourseCompletionRecord transaction-safely.
   * CRITICAL RULE: A course is ONLY marked COMPLETED when ALL mandatory tasks are COMPLETED,
   * even if weighted progress reaches 100% via optional tasks!
   */
  async recalculateCourseCompletion(schoolId: string, courseId: string, studentUserId: string) {
    const tasks = await this.prisma.courseTask.findMany({
      where: { schoolId, courseId, status: 'PUBLISHED' },
      orderBy: [{ chapterOrder: 'asc' }, { taskOrder: 'asc' }],
    });
    const progressRows = await this.prisma.studentTaskProgress.findMany({
      where: {
        schoolId,
        studentUserId,
        taskId: { in: tasks.map((t) => t.id) },
      },
    });
    const progressMap = new Map(progressRows.map((p) => [p.taskId, p]));

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => progressMap.get(t.id)?.status === TaskCompletionStatus.COMPLETED).length;
    const mandatoryTasks = tasks.filter((t) => t.isMandatory);
    const mandatoryTotal = mandatoryTasks.length;
    const mandatoryCompleted = mandatoryTasks.filter(
      (t) => progressMap.get(t.id)?.status === TaskCompletionStatus.COMPLETED,
    ).length;

    const totalWeight = tasks.reduce((sum, t) => sum + Math.max(1, t.weightPercent), 0);
    const earnedWeight = tasks.reduce((sum, t) => {
      const p = progressMap.get(t.id);
      const pct = p?.status === TaskCompletionStatus.COMPLETED ? 100 : (p?.progressPercent ?? 0);
      return sum + (Math.max(1, t.weightPercent) * pct) / 100;
    }, 0);
    const weightedPercent = totalWeight > 0 ? Math.min(100, Math.round((earnedWeight / totalWeight) * 100)) : 0;

    // Must complete ALL mandatory tasks (and at least 1 task exists)
    const isCompleted = mandatoryTotal > 0 ? mandatoryCompleted === mandatoryTotal : totalTasks > 0 && completedTasks === totalTasks;

    const existing = await this.prisma.courseCompletionRecord.findUnique({
      where: { courseId_studentUserId: { courseId, studentUserId } },
    });

    const now = new Date();
    const certNumber =
      existing?.certificateNumber ??
      (isCompleted
        ? `CERT-${String(now.getFullYear())}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
        : null);

    return this.prisma.courseCompletionRecord.upsert({
      where: { courseId_studentUserId: { courseId, studentUserId } },
      update: {
        totalTasks,
        completedTasks,
        mandatoryTotal,
        mandatoryCompleted,
        weightedPercent,
        isCompleted,
        completedAt: existing?.completedAt ?? (isCompleted ? now : null),
        certificateNumber: certNumber,
      },
      create: {
        schoolId,
        courseId,
        studentUserId,
        totalTasks,
        completedTasks,
        mandatoryTotal,
        mandatoryCompleted,
        weightedPercent,
        isCompleted,
        completedAt: isCompleted ? now : null,
        certificateNumber: certNumber,
      },
    });
  }

  async listCourseTasks(auth: AuthContext, courseId: string) {
    const schoolId = resolveSchoolId(auth);
    const staff = isStaff(auth, schoolId);

    const tasks = await this.prisma.courseTask.findMany({
      where: {
        schoolId,
        courseId,
        ...(staff ? {} : { status: 'PUBLISHED' }),
      },
      orderBy: [{ chapterOrder: 'asc' }, { taskOrder: 'asc' }],
    });

    const progressRows = await this.prisma.studentTaskProgress.findMany({
      where: {
        schoolId,
        studentUserId: auth.userId,
        taskId: { in: tasks.map((t) => t.id) },
      },
    });
    const progressMap = new Map(progressRows.map((p) => [p.taskId, p]));

    const now = new Date();
    let prevMandatoryIncomplete = false;

    const items = tasks.map((t) => {
      const p = progressMap.get(t.id) ?? null;
      const isOverdue = Boolean(t.dueAt && t.dueAt < now && p?.status !== TaskCompletionStatus.COMPLETED);
      const isLocked = !staff && t.requireSequence && prevMandatoryIncomplete;

      if (t.isMandatory && p?.status !== TaskCompletionStatus.COMPLETED) {
        prevMandatoryIncomplete = true;
      }

      return {
        ...t,
        progress: p,
        displayStatus: isLocked
          ? 'LOCKED'
          : isOverdue
            ? 'OVERDUE'
            : p?.status ?? TaskCompletionStatus.NOT_STARTED,
        isLocked,
        isOverdue,
      };
    });

    const isStudent = hasRole(auth, RoleCode.STUDENT);
    const completion = isStudent
      ? await this.recalculateCourseCompletion(schoolId, courseId, auth.userId)
      : {
          totalTasks: tasks.length,
          completedTasks: 0,
          mandatoryTotal: tasks.filter((t) => t.isMandatory).length,
          mandatoryCompleted: 0,
          weightedPercent: 0,
          isCompleted: false,
          completedAt: null,
          certificateNumber: null,
        };

    return { items, completion };
  }

  async createCourse(
    auth: AuthContext,
    input: { schoolId?: string; code: string; name: string; description?: string },
  ) {
    const schoolId = resolveSchoolId(auth, input.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can create courses');
    }
    const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '_');
    const course = await this.prisma.course.upsert({
      where: { schoolId_code: { schoolId, code } },
      update: {
        name: input.name.trim(),
        description: input.description?.trim() ?? '',
        isActive: true,
      },
      create: {
        schoolId,
        code,
        name: input.name.trim(),
        description: input.description?.trim() ?? '',
        isActive: true,
      },
    });
    return { course };
  }

  async listMyCourses(auth: AuthContext) {
    const schoolId = resolveSchoolId(auth);

    const courses = await this.prisma.course.findMany({
      where: { schoolId, isActive: true },
      include: {
        department: { select: { name: true } },
        _count: { select: { courseTasks: true, videoLectures: true } },
      },
      orderBy: { name: 'asc' },
    });

    const isStudent = hasRole(auth, RoleCode.STUDENT);
    const results = [];
    for (const c of courses) {
      if (isStudent) {
        const completion = await this.recalculateCourseCompletion(schoolId, c.id, auth.userId);
        results.push({
          id: c.id,
          code: c.code,
          name: c.name,
          description: c.description,
          departmentName: c.department?.name ?? null,
          totalTasks: completion.totalTasks,
          completedTasks: completion.completedTasks,
          mandatoryTotal: completion.mandatoryTotal,
          mandatoryCompleted: completion.mandatoryCompleted,
          weightedPercent: completion.weightedPercent,
          isCompleted: completion.isCompleted,
          completedAt: completion.completedAt,
          certificateNumber: completion.certificateNumber,
          videoCount: c._count.videoLectures,
        });
      } else {
        const [totalTasks, mandatoryTotal] = await Promise.all([
          this.prisma.courseTask.count({ where: { schoolId, courseId: c.id, status: 'PUBLISHED' } }),
          this.prisma.courseTask.count({ where: { schoolId, courseId: c.id, status: 'PUBLISHED', isMandatory: true } }),
        ]);
        results.push({
          id: c.id,
          code: c.code,
          name: c.name,
          description: c.description,
          departmentName: c.department?.name ?? null,
          totalTasks,
          completedTasks: 0,
          mandatoryTotal,
          mandatoryCompleted: 0,
          weightedPercent: 0,
          isCompleted: false,
          completedAt: null,
          certificateNumber: null,
          videoCount: c._count.videoLectures,
        });
      }
    }

    return { courses: results };
  }

  async completeTask(
    auth: AuthContext,
    taskId: string,
    input: { scorePercent?: number },
  ) {
    const schoolId = resolveSchoolId(auth);
    const task = await this.prisma.courseTask.findFirst({
      where: { id: taskId, schoolId },
    });
    if (!task) throw new NotFoundError('Task not found');

    // Enforce sequential unlocking
    if (task.requireSequence) {
      const priorMandatory = await this.prisma.courseTask.findMany({
        where: {
          schoolId,
          courseId: task.courseId,
          isMandatory: true,
          status: 'PUBLISHED',
          OR: [
            { chapterOrder: { lt: task.chapterOrder } },
            { chapterOrder: task.chapterOrder, taskOrder: { lt: task.taskOrder } },
          ],
        },
        select: { id: true, title: true },
      });
      if (priorMandatory.length > 0) {
        const completedPrior = await this.prisma.studentTaskProgress.count({
          where: {
            schoolId,
            studentUserId: auth.userId,
            taskId: { in: priorMandatory.map((p) => p.id) },
            status: TaskCompletionStatus.COMPLETED,
          },
        });
        if (completedPrior < priorMandatory.length) {
          throw new ForbiddenError('Complete all previous mandatory tasks before starting this task', {
            code: 'TASK_LOCKED',
          });
        }
      }
    }

    // Assignments must be submitted and evaluated by faculty
    if (task.taskType === LearningTaskType.ASSIGNMENT) {
      throw new BadRequestError('Assignments must be submitted and graded by faculty');
    }

    // Video lectures cannot be manually marked complete without actual playback progress
    if (task.taskType === LearningTaskType.VIDEO_LECTURE && task.videoLectureId) {
      const vp = await this.prisma.videoProgress.findUnique({
        where: {
          lectureId_studentUserId: {
            lectureId: task.videoLectureId,
            studentUserId: auth.userId,
          },
        },
      });
      if (!vp?.isCompleted) {
        throw new BadRequestError(
          'Finish watching the assigned video lecture to complete this task.',
          { code: 'VIDEO_INCOMPLETE' },
        );
      }
    }

    // Passing percentage check for quizzes / practice
    if (
      (task.taskType === LearningTaskType.CHAPTER_QUIZ ||
        task.taskType === LearningTaskType.PRACTICE_EXERCISE) &&
      task.passingPercent !== null
    ) {
      const score = input.scorePercent ?? 0;
      if (score < task.passingPercent) {
        await this.prisma.studentTaskProgress.upsert({
          where: { taskId_studentUserId: { taskId, studentUserId: auth.userId } },
          update: {
            status: TaskCompletionStatus.IN_PROGRESS,
            progressPercent: Math.round(score),
            scorePercent: score,
            attempts: { increment: 1 },
          },
          create: {
            schoolId,
            taskId,
            studentUserId: auth.userId,
            status: TaskCompletionStatus.IN_PROGRESS,
            progressPercent: Math.round(score),
            scorePercent: score,
            attempts: 1,
          },
        });
        throw new BadRequestError(
          `Score ${String(score)}% is below the required passing mark of ${String(task.passingPercent)}%. Please retry.`,
          { code: 'QUIZ_FAILED' },
        );
      }
    }

    const now = new Date();
    const progress = await this.prisma.studentTaskProgress.upsert({
      where: { taskId_studentUserId: { taskId, studentUserId: auth.userId } },
      update: {
        status: TaskCompletionStatus.COMPLETED,
        progressPercent: 100,
        scorePercent: input.scorePercent ?? 100,
        completedAt: now,
        attempts: { increment: 1 },
      },
      create: {
        schoolId,
        taskId,
        studentUserId: auth.userId,
        status: TaskCompletionStatus.COMPLETED,
        progressPercent: 100,
        scorePercent: input.scorePercent ?? 100,
        completedAt: now,
        attempts: 1,
      },
    });

    const completion = await this.recalculateCourseCompletion(schoolId, task.courseId, auth.userId);
    return { progress, completion };
  }

  async submitAssignment(
    auth: AuthContext,
    taskId: string,
    input: { submissionText?: string; submissionUrl?: string },
  ) {
    const schoolId = resolveSchoolId(auth);
    const task = await this.prisma.courseTask.findFirst({ where: { id: taskId, schoolId } });
    if (!task) throw new NotFoundError('Assignment task not found');
    if (task.taskType !== LearningTaskType.ASSIGNMENT) {
      throw new BadRequestError('This task is not an assignment');
    }

    const progress = await this.prisma.studentTaskProgress.upsert({
      where: { taskId_studentUserId: { taskId, studentUserId: auth.userId } },
      update: {
        status: TaskCompletionStatus.IN_PROGRESS,
        progressPercent: 50,
        submissionText: input.submissionText ?? null,
        submissionUrl: input.submissionUrl ?? null,
        attempts: { increment: 1 },
      },
      create: {
        schoolId,
        taskId,
        studentUserId: auth.userId,
        status: TaskCompletionStatus.IN_PROGRESS,
        progressPercent: 50,
        submissionText: input.submissionText ?? null,
        submissionUrl: input.submissionUrl ?? null,
        attempts: 1,
      },
    });

    const completion = await this.recalculateCourseCompletion(schoolId, task.courseId, auth.userId);
    return { progress, completion };
  }

  async gradeSubmission(
    auth: AuthContext,
    progressId: string,
    input: { scorePercent: number; feedback?: string; approved: boolean },
  ) {
    const existing = await this.prisma.studentTaskProgress.findUnique({
      where: { id: progressId },
      include: { task: true },
    });
    if (!existing) throw new NotFoundError('Submission not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can evaluate submissions');
    }

    const now = new Date();
    const updated = await this.prisma.studentTaskProgress.update({
      where: { id: progressId },
      data: {
        scorePercent: input.scorePercent,
        feedback: input.feedback ?? null,
        gradedById: auth.userId,
        gradedAt: now,
        status: input.approved ? TaskCompletionStatus.COMPLETED : TaskCompletionStatus.IN_PROGRESS,
        progressPercent: input.approved ? 100 : Math.min(90, Math.round(input.scorePercent)),
        completedAt: input.approved ? now : null,
      },
    });

    const completion = await this.recalculateCourseCompletion(
      schoolId,
      existing.task.courseId,
      existing.studentUserId,
    );
    return { progress: updated, completion };
  }

  async listCourseStudentsProgress(auth: AuthContext, courseId: string) {
    const schoolId = resolveSchoolId(auth);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can monitor student progress');
    }

    const [completions, pendingSubmissions] = await Promise.all([
      this.prisma.courseCompletionRecord.findMany({
        where: {
          schoolId,
          courseId,
          student: { userRoles: { some: { role: { code: RoleCode.STUDENT } } } },
        },
        include: { student: { select: { id: true, fullName: true, email: true } } },
        orderBy: { weightedPercent: 'desc' },
      }),
      this.prisma.studentTaskProgress.findMany({
        where: {
          schoolId,
          task: { courseId, taskType: LearningTaskType.ASSIGNMENT },
          status: TaskCompletionStatus.IN_PROGRESS,
        },
        include: {
          student: { select: { fullName: true, email: true } },
          task: { select: { title: true, chapterOrder: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return { completions, pendingSubmissions };
  }

  async generateCourseNotesPdf(auth: AuthContext, courseId: string): Promise<Buffer> {
    const schoolId = resolveSchoolId(auth);
    const [course, school, tasks] = await Promise.all([
      this.prisma.course.findFirst({ where: { id: courseId, schoolId } }),
      this.prisma.school.findUnique({ where: { id: schoolId }, select: { name: true } }),
      this.prisma.courseTask.findMany({
        where: { schoolId, courseId, status: 'PUBLISHED' },
        orderBy: [{ chapterOrder: 'asc' }, { taskOrder: 'asc' }],
      }),
    ]);
    if (!course) throw new NotFoundError('Course not found');

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => {
        resolve(Buffer.concat(chunks));
      });
      doc.on('error', reject);

      doc.fontSize(12).fillColor('#64748b').text(school?.name ?? 'LMS Academy', { align: 'center' });
      doc.moveDown(0.3);
      doc.fontSize(22).fillColor('#1e293b').text(`${course.name} (${course.code})`, { align: 'center' });
      doc.fontSize(11).fillColor('#475569').text('Course Study Notes & Learning Guide', { align: 'center' });
      doc.moveDown(1);
      if (course.description) {
        doc.fontSize(10).fillColor('#334155').text(course.description);
        doc.moveDown(1);
      }

      if (tasks.length === 0) {
        doc.fontSize(11).fillColor('#64748b').text('No published chapter tasks or notes have been added to this course yet.');
      } else {
        let lastChapter = -1;
        for (const t of tasks) {
          if (t.chapterOrder !== lastChapter) {
            lastChapter = t.chapterOrder;
            doc.moveDown(0.8);
            doc.fontSize(14).fillColor('#3730a3').text(`Chapter ${String(t.chapterOrder)}: ${t.chapterTitle}`);
            doc.moveDown(0.3);
          }
          doc
            .fontSize(11)
            .fillColor('#0f172a')
            .text(`${String(t.taskOrder)}. ${t.title}  [${t.taskType.replace(/_/g, ' ')} • ${t.isMandatory ? 'Mandatory' : 'Optional'} • ${String(t.estimatedMinutes)} min]`);
          if (t.description) {
            doc.fontSize(10).fillColor('#475569').text(`    ${t.description}`);
          }
          doc.moveDown(0.3);
        }
      }

      doc.moveDown(1.5);
      doc.fontSize(9).fillColor('#94a3b8').text(`Generated on ${new Date().toLocaleDateString()}`, { align: 'center' });
      doc.end();
    });
  }

  async generateCertificatePdf(auth: AuthContext, courseId: string): Promise<Buffer> {
    const schoolId = resolveSchoolId(auth);
    const completion = await this.recalculateCourseCompletion(schoolId, courseId, auth.userId);
    if (!completion.isCompleted || !completion.certificateNumber) {
      throw new ForbiddenError(
        'Complete all mandatory course tasks before downloading your completion certificate.',
        { code: 'COURSE_INCOMPLETE' },
      );
    }

    const [student, course, school] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: auth.userId }, select: { fullName: true } }),
      this.prisma.course.findUnique({ where: { id: courseId }, select: { name: true, code: true } }),
      this.prisma.school.findUnique({ where: { id: schoolId }, select: { name: true } }),
    ]);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 50 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => {
        resolve(Buffer.concat(chunks));
      });
      doc.on('error', reject);

      doc.rect(24, 24, doc.page.width - 48, doc.page.height - 48).lineWidth(3).stroke('#3730a3');
      doc.rect(34, 34, doc.page.width - 68, doc.page.height - 68).lineWidth(1).stroke('#d97706');

      doc.moveDown(2);
      doc.fontSize(14).fillColor('#64748b').text(school?.name ?? 'LMS Academy', { align: 'center' });
      doc.moveDown(1);
      doc.fontSize(34).fillColor('#1e293b').text('Certificate of Completion', { align: 'center' });
      doc.moveDown(1.5);
      doc.fontSize(14).fillColor('#475569').text('This certifies that', { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(28).fillColor('#3730a3').text(student?.fullName ?? 'Student', { align: 'center' });
      doc.moveDown(0.8);
      doc.fontSize(14).fillColor('#475569').text('has successfully completed the course', { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(22).fillColor('#0f172a').text(`${course?.name ?? 'Course'} (${course?.code ?? ''})`, { align: 'center' });
      doc.moveDown(2);
      doc
        .fontSize(11)
        .fillColor('#64748b')
        .text(
          `Completed on: ${(completion.completedAt ?? new Date()).toLocaleDateString()}   |   Certificate ID: ${completion.certificateNumber ?? ''}`,
          { align: 'center' },
        );

      doc.end();
    });
  }

  async getParentChildOverview(auth: AuthContext, studentUserId: string) {
    const schoolId = resolveSchoolId(auth);
    const link = await this.prisma.guardianLink.findFirst({
      where: {
        schoolId,
        guardianUserId: auth.userId,
        studentUserId,
        status: GuardianLinkStatus.APPROVED,
      },
      include: { consents: { where: { granted: true, revokedAt: null }, take: 1 } },
    });
    if (!link || link.consents.length === 0) {
      throw new ForbiddenError('No verified guardian access to this student');
    }

    const completions = await this.prisma.courseCompletionRecord.findMany({
      where: { schoolId, studentUserId },
      include: { course: { select: { name: true, code: true } } },
    });

    const overdueCount = await this.prisma.courseTask.count({
      where: {
        schoolId,
        dueAt: { lt: new Date() },
        progress: { none: { studentUserId, status: TaskCompletionStatus.COMPLETED } },
      },
    });

    return {
      studentUserId,
      totalCourses: completions.length,
      completedCourses: completions.filter((c) => c.isCompleted).length,
      overdueTasks: overdueCount,
      courses: completions,
    };
  }

  async getAdminAnalytics(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveSchoolId(auth, requestedSchoolId);
    if (!isSuperAdmin(auth) && !isSchoolAdminFor(auth, schoolId)) {
      throw new ForbiddenError('Only school administrators can view analytics');
    }

    const [activeCourses, totalTasks, completedCourses, pendingAssignments, overdueTasks] =
      await Promise.all([
        this.prisma.course.count({ where: { schoolId, isActive: true } }),
        this.prisma.courseTask.count({ where: { schoolId } }),
        this.prisma.courseCompletionRecord.count({ where: { schoolId, isCompleted: true } }),
        this.prisma.studentTaskProgress.count({
          where: {
            schoolId,
            task: { taskType: LearningTaskType.ASSIGNMENT },
            status: TaskCompletionStatus.IN_PROGRESS,
          },
        }),
        this.prisma.courseTask.count({
          where: { schoolId, dueAt: { lt: new Date() } },
        }),
      ]);

    return {
      activeCourses,
      totalTasks,
      completedCourses,
      pendingAssignments,
      overdueTasks,
    };
  }
}
