import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  AttemptStatus,
  ContentStatus,
  EnrolmentStatus,
  ExportFormat,
  ExportReportType,
  ExportStatus,
  GuardianLinkStatus,
  type InterventionStatus,
  type PortfolioItemType,
  PortfolioVisibility,
  PracticalStatus,
  RoleCode,
  ScanStatus,
  SelectionStatus,
} from '../../generated/prisma/client.js';
import { writeAuditEvent } from '../../shared/audit/audit.service.js';
import type { AuthContext } from '../../shared/auth/middleware.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../shared/auth/tokens.js';
import type { Env } from '../../shared/config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import {
  hasRole,
  isCoordinatorFor,
  isSchoolAdminFor,
  isSuperAdmin,
  primaryRoleCode,
} from '../../shared/rbac/policies.js';
import type { MalwareScanner } from '../../shared/scanning/malware-scanner.js';
import {
  ALLOWED_UPLOAD_TYPES,
  type StorageAdapter,
  validateUploadContent,
} from '../../shared/storage/storage.js';
import {
  comparePercentRatios,
  isStrictlyAboveThreshold,
} from '../assessment/progression.helpers.js';
import type { RequestMeta } from '../identity/identity.service.js';
import { buildCsvBuffer, buildPdfBuffer, buildXlsxBuffer } from './export-formatters.js';

export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
    private readonly storage: StorageAdapter,
    private readonly scanner: MalwareScanner,
  ) {}

  private requireSchool(actor: AuthContext): string {
    if (!actor.schoolId) throw new ForbiddenError('School scope required');
    return actor.schoolId;
  }

  private isAdminOrCoordinator(actor: AuthContext, schoolId: string): boolean {
    return (
      isSuperAdmin(actor) || isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)
    );
  }

  private async hasConsentedLink(
    schoolId: string,
    guardianUserId: string,
    studentUserId: string,
  ): Promise<boolean> {
    const link = await this.prisma.guardianLink.findFirst({
      where: {
        schoolId,
        guardianUserId,
        studentUserId,
        status: GuardianLinkStatus.APPROVED,
        consents: { some: { granted: true, revokedAt: null } },
      },
      select: { id: true },
    });
    return link !== null;
  }

  private async getTeacherAllocatedPairs(schoolId: string, teacherUserId: string) {
    return this.prisma.teacherAllocation.findMany({
      where: { schoolId, teacherUserId, status: AllocationStatus.ACTIVE },
      select: { sectionId: true, subjectId: true },
    });
  }

  private async assertTeacherAllocatedToStudent(
    actor: AuthContext,
    schoolId: string,
    studentUserId: string,
    subjectId?: string | null,
  ): Promise<void> {
    if (this.isAdminOrCoordinator(actor, schoolId)) return;
    if (!hasRole(actor, RoleCode.TEACHER)) throw new ForbiddenError('Insufficient permissions');

    const allocs = await this.prisma.teacherAllocation.findMany({
      where: {
        schoolId,
        teacherUserId: actor.userId,
        status: AllocationStatus.ACTIVE,
        ...(subjectId ? { subjectId } : {}),
      },
      select: { sectionId: true, subjectId: true },
    });
    if (allocs.length === 0) {
      throw new ForbiddenError('No active teacher allocation found');
    }

    const match = await this.prisma.enrolment.findFirst({
      where: {
        schoolId,
        studentUserId,
        status: EnrolmentStatus.ACTIVE,
        OR: allocs.map((a) => ({
          sectionId: a.sectionId,
          subjectSelections: { some: { subjectId: a.subjectId, status: SelectionStatus.ACTIVE } },
        })),
      },
      select: { id: true },
    });
    if (!match) {
      throw new ForbiddenError('Teacher is not allocated to this student and subject');
    }
  }

  // ---- Dashboards & Factual Analytics (NO predictions or automatic labelling) ----

  async getParentDashboard(actor: AuthContext, studentUserId: string) {
    const schoolId = this.requireSchool(actor);
    if (!this.isAdminOrCoordinator(actor, schoolId)) {
      if (!hasRole(actor, RoleCode.PARENT)) {
        throw new ForbiddenError('Only consented parents or school staff may view this dashboard');
      }
      const ok = await this.hasConsentedLink(schoolId, actor.userId, studentUserId);
      if (!ok) throw new ForbiddenError('No approved consented guardian link for this learner');
    }

    const [attendanceRecords, chapterUnlocks, submissions, practicals, assessmentAttempts] =
      await Promise.all([
        this.prisma.attendanceRecord.findMany({
          where: { schoolId, studentUserId },
          select: { status: true },
        }),
        this.prisma.chapterUnlock.findMany({
          where: { schoolId, studentUserId },
          select: { chapterId: true, state: true, unlockSource: true, reviewRequired: true },
        }),
        this.prisma.submission.findMany({
          where: { schoolId, studentUserId, feedbackPublished: true },
          select: {
            id: true,
            assignmentId: true,
            earnedMarks: true,
            feedback: true,
            feedbackPublishedAt: true,
          },
        }),
        this.prisma.practicalRecord.findMany({
          where: {
            schoolId,
            studentUserId,
            status: { in: [PracticalStatus.GRADED, PracticalStatus.VERIFIED] },
          },
          select: { id: true, title: true, earnedMarks: true, maxMarks: true, status: true },
        }),
        this.prisma.attempt.findMany({
          where: {
            schoolId,
            studentUserId,
            status: AttemptStatus.FINALIZED,
            assessment: { schoolId, resultsReleased: true },
          },
          select: {
            assessmentId: true,
            attemptNumber: true,
            finalizedAt: true,
            assessment: {
              select: {
                title: true,
                subjectId: true,
                chapterId: true,
              },
            },
            scores: {
              where: { isFinal: true },
              orderBy: { versionNumber: 'desc' },
              take: 1,
              select: {
                earnedMarks: true,
                maxMarks: true,
                hasUngradedSubjective: true,
              },
            },
          },
          orderBy: [{ assessmentId: 'asc' }, { attemptNumber: 'desc' }],
        }),
      ]);

    const attendanceSummary = {
      present: attendanceRecords.filter((r) => r.status === 'PRESENT').length,
      absent: attendanceRecords.filter((r) => r.status === 'ABSENT').length,
      late: attendanceRecords.filter((r) => r.status === 'LATE').length,
      excused: attendanceRecords.filter((r) => r.status === 'EXCUSED').length,
      total: attendanceRecords.length,
    };

    return {
      studentUserId,
      attendanceSummary,
      chapterUnlocks,
      publishedAssignmentFeedback: submissions,
      publishedAssessmentResults: assessmentAttempts.flatMap((attempt) => {
        const score = attempt.scores[0];
        if (!score || score.hasUngradedSubjective) return [];

        const earned = Number(score.earnedMarks);
        const max = Number(score.maxMarks);

        return [
          {
            assessmentId: attempt.assessmentId,
            title: attempt.assessment.title,
            subjectId: attempt.assessment.subjectId,
            chapterId: attempt.assessment.chapterId,
            attemptNumber: attempt.attemptNumber,
            finalizedAt: attempt.finalizedAt,
            earnedMarks: score.earnedMarks.toString(),
            maxMarks: score.maxMarks.toString(),
            percentage: max > 0 ? ((earned / max) * 100).toFixed(2) : '0.00',
            status: 'RESULT_PUBLISHED',
          },
        ];
      }),
      practicals,
    };
  }

  async getTeacherDashboard(actor: AuthContext) {
    const schoolId = this.requireSchool(actor);
    if (!hasRole(actor, RoleCode.TEACHER)) {
      throw new ForbiddenError('Teacher role required');
    }
    const allocs = await this.getTeacherAllocatedPairs(schoolId, actor.userId);
    if (allocs.length === 0) {
      return { allocatedSectionsCount: 0, enrolledStudentsCount: 0, pendingGradingCount: 0 };
    }

    const [enrolledStudentsCount, pendingGradingCount] = await Promise.all([
      this.prisma.enrolment.count({
        where: {
          schoolId,
          status: EnrolmentStatus.ACTIVE,
          OR: allocs.map((a) => ({
            sectionId: a.sectionId,
            subjectSelections: { some: { subjectId: a.subjectId, status: SelectionStatus.ACTIVE } },
          })),
        },
      }),
      this.prisma.attempt.count({
        where: {
          schoolId,
          status: AttemptStatus.PENDING_GRADING,
          assessment: { subjectId: { in: allocs.map((a) => a.subjectId) } },
        },
      }),
    ]);

    return {
      allocatedSectionsCount: allocs.length,
      enrolledStudentsCount,
      pendingGradingCount,
    };
  }

  /**
   * Computes factual analytics following the school's active ProgressionPolicy.attemptPolicy
   * (LATEST, HIGHEST, or TEACHER_SELECTED), NOT every raw attempt.
   * Video completion is strictly excluded and NEVER counted as mastery.
   * Returns NO predictions or automatic student labels.
   */
  async getAnalyticsSummary(actor: AuthContext, syllabusVersionId: string, subjectId?: string) {
    const schoolId = this.requireSchool(actor);
    let allowedSubjectIds: string[] | undefined;
    if (this.isAdminOrCoordinator(actor, schoolId)) {
      allowedSubjectIds = subjectId ? [subjectId] : undefined;
    } else if (hasRole(actor, RoleCode.TEACHER)) {
      const allocs = await this.getTeacherAllocatedPairs(schoolId, actor.userId);
      const allocatedIds = Array.from(new Set(allocs.map((a) => a.subjectId)));
      allowedSubjectIds = subjectId ? allocatedIds.filter((id) => id === subjectId) : allocatedIds;
      if (allowedSubjectIds.length === 0) {
        return {
          policyAttemptRule: null,
          topicMastery: [],
          weakAreas: [],
          syllabusCoverage: { totalTopics: 0, topicsWithPublishedLessons: 0 },
        };
      }
    } else {
      throw new ForbiddenError('Insufficient permissions for school analytics');
    }

    const policy = await this.prisma.progressionPolicy.findFirst({
      where: { schoolId, isActive: true },
      orderBy: { versionNumber: 'desc' },
    });
    const threshold = policy?.thresholdPercent ?? new Prisma.Decimal('70.0000');
    const attemptPolicy = policy?.attemptPolicy ?? 'LATEST';

    const assessments = await this.prisma.assessment.findMany({
      where: {
        schoolId,
        syllabusVersionId,
        ...(allowedSubjectIds ? { subjectId: { in: allowedSubjectIds } } : {}),
      },
      include: {
        attempts: {
          where: { status: AttemptStatus.FINALIZED },
          include: {
            scores: {
              where: { isFinal: true },
              orderBy: { versionNumber: 'desc' },
              take: 1,
            },
          },
          orderBy: { finalizedAt: 'desc' },
        },
      },
    });

    // Apply school's attemptPolicy per (student, assessment)
    let passedCount = 0;
    let belowThresholdCount = 0;
    const weakTopicsMap = new Map<string, number>();

    for (const assessment of assessments) {
      const byStudent = new Map<string, typeof assessment.attempts>();
      for (const att of assessment.attempts) {
        const list = byStudent.get(att.studentUserId) ?? [];
        list.push(att);
        byStudent.set(att.studentUserId, list);
      }

      for (const studentAttempts of byStudent.values()) {
        const valid = studentAttempts
          .map((a) => ({ attempt: a, score: a.scores[0] }))
          .filter(
            (
              x,
            ): x is {
              attempt: (typeof studentAttempts)[number];
              score: NonNullable<(typeof x)['score']>;
            } => Boolean(x.score),
          );
        if (valid.length === 0) continue;

        let chosen = valid[0];
        if (attemptPolicy === 'HIGHEST') {
          for (const cand of valid) {
            if (
              chosen &&
              comparePercentRatios(
                cand.score.earnedMarks,
                cand.score.maxMarks,
                chosen.score.earnedMarks,
                chosen.score.maxMarks,
              ) > 0
            ) {
              chosen = cand;
            }
          }
        } else if (attemptPolicy === 'TEACHER_SELECTED') {
          chosen = valid.find((x) => x.attempt.selectedByTeacher);
        }

        if (!chosen) continue;

        const passed = isStrictlyAboveThreshold(
          chosen.score.earnedMarks,
          chosen.score.maxMarks,
          threshold,
        );
        if (passed) {
          passedCount += 1;
        } else {
          belowThresholdCount += 1;
          weakTopicsMap.set(assessment.topicKey, (weakTopicsMap.get(assessment.topicKey) ?? 0) + 1);
        }
      }
    }

    const totalTopics = await this.prisma.topic.count({ where: { syllabusVersionId } });
    const topicRows = await this.prisma.topic.findMany({
      where: { syllabusVersionId },
      select: { topicKey: true },
    });
    const topicKeys = topicRows.map((t) => t.topicKey);
    const topicsWithPublishedLessons =
      topicKeys.length === 0
        ? 0
        : (
            await this.prisma.lesson.findMany({
              where: {
                topicKey: { in: topicKeys },
                status: ContentStatus.PUBLISHED,
                OR: [{ schoolId: null }, { schoolId }],
              },
              select: { topicKey: true },
              distinct: ['topicKey'],
            })
          ).length;

    return {
      policyAttemptRule: attemptPolicy,
      thresholdPercent: threshold.toString(),
      masteryCounts: {
        passed: passedCount,
        belowThreshold: belowThresholdCount,
        videoCompletionCountedAsMastery: false,
      },
      weakAreas: Array.from(weakTopicsMap.entries()).map(([topicKey, count]) => ({
        topicKey,
        belowThresholdCount: count,
      })),
      syllabusCoverage: {
        totalTopics,
        topicsWithPublishedLessons,
      },
    };
  }

  // ---- Exports (CSV, XLSX, PDF with formula injection protection & expiry cleanup) ----

  async createExport(
    actor: AuthContext,
    input: {
      reportType: ExportReportType;
      format: ExportFormat;
      subjectId?: string;
      studentUserId?: string;
      expiresInMinutes: number;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    const isAdmin = this.isAdminOrCoordinator(actor, schoolId);
    const isTeacher = hasRole(actor, RoleCode.TEACHER);
    if (!isAdmin && !isTeacher) {
      throw new ForbiddenError('Only school staff or teachers may create exports');
    }

    let headers: string[];
    let rows: unknown[][];

    if (input.reportType === ExportReportType.ATTENDANCE) {
      headers = ['studentUserId', 'sessionDate', 'status', 'note'];
      const where: Prisma.AttendanceRecordWhereInput = { schoolId };
      if (input.studentUserId) where.studentUserId = input.studentUserId;
      if (!isAdmin && isTeacher) {
        const allocs = await this.getTeacherAllocatedPairs(schoolId, actor.userId);
        where.session = { sectionId: { in: allocs.map((a) => a.sectionId) } };
      }
      const records = await this.prisma.attendanceRecord.findMany({
        where,
        include: { session: true },
      });
      rows = records.map((r) => [
        r.studentUserId,
        r.session.sessionDate.toISOString().slice(0, 10),
        r.status,
        r.note ?? '',
      ]);
    } else if (input.reportType === ExportReportType.INTERVENTIONS) {
      headers = ['studentUserId', 'reason', 'evidence', 'status', 'outcome'];
      const where: Prisma.InterventionWhereInput = { schoolId };
      if (input.studentUserId) where.studentUserId = input.studentUserId;
      if (!isAdmin && isTeacher) {
        where.ownerUserId = actor.userId;
      }
      const items = await this.prisma.intervention.findMany({ where });
      rows = items.map((i) => [i.studentUserId, i.reason, i.evidence, i.status, i.outcome ?? '']);
    } else if (input.reportType === ExportReportType.PROGRESSION) {
      headers = ['studentUserId', 'chapterId', 'state', 'unlockSource', 'reviewRequired'];
      const items = await this.prisma.chapterUnlock.findMany({
        where: {
          schoolId,
          ...(input.studentUserId ? { studentUserId: input.studentUserId } : {}),
        },
      });
      rows = items.map((u) => [
        u.studentUserId,
        u.chapterId,
        u.state,
        u.unlockSource ?? '',
        String(u.reviewRequired),
      ]);
    } else if (input.reportType === ExportReportType.USERS) {
      if (!isAdmin && !isSuperAdmin(actor)) {
        throw new ForbiddenError('Only SCHOOL_ADMIN or SUPER_ADMIN may export school users');
      }
      headers = ['id', 'email', 'fullName', 'phone', 'status', 'roles', 'createdAt'];
      const users = await this.prisma.user.findMany({
        where: { schoolId },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          status: true,
          createdAt: true,
          userRoles: { select: { role: { select: { code: true } } } },
        },
        orderBy: { createdAt: 'asc' },
      });
      rows = users.map((u) => [
        u.id,
        u.email,
        u.fullName,
        u.phone ?? '',
        u.status,
        u.userRoles.map((ur) => ur.role.code).join(';'),
        u.createdAt.toISOString(),
      ]);
    } else {
      headers = ['studentUserId', 'title', 'earnedMarks', 'maxMarks', 'status'];
      const where: Prisma.PracticalRecordWhereInput = { schoolId };
      if (input.studentUserId) where.studentUserId = input.studentUserId;
      if (!isAdmin && isTeacher) {
        const allocs = await this.getTeacherAllocatedPairs(schoolId, actor.userId);
        where.OR = allocs.map((a) => ({ sectionId: a.sectionId, subjectId: a.subjectId }));
      }
      const items = await this.prisma.practicalRecord.findMany({ where });
      rows = items.map((p) => [
        p.studentUserId,
        p.title,
        p.earnedMarks?.toString() ?? '',
        p.maxMarks.toString(),
        p.status,
      ]);
    }

    let buffer: Buffer;
    let mimeType: string;
    if (input.format === ExportFormat.CSV) {
      buffer = buildCsvBuffer(headers, rows);
      mimeType = 'application/pdf'; // use pdf ext key fallback? No, handle csv directly
    } else if (input.format === ExportFormat.XLSX) {
      buffer = await buildXlsxBuffer(input.reportType, headers, rows);
      mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else {
      buffer = await buildPdfBuffer(`Report: ${input.reportType}`, headers, rows);
      mimeType = 'application/pdf';
    }

    const exportId = crypto.randomUUID();
    const ext = input.format.toLowerCase();
    const storageKey = `exports_${schoolId}/${exportId}.${ext}`;
    await this.storage.writeObject(storageKey, buffer);
    const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60_000);

    const record = await this.prisma.$transaction(async (tx) => {
      const created = await tx.exportRequest.create({
        data: {
          id: exportId,
          schoolId,
          requestedById: actor.userId,
          reportType: input.reportType,
          format: input.format,
          filtersJson: {
            subjectId: input.subjectId ?? null,
            studentUserId: input.studentUserId ?? null,
            mimeType,
          },
          status: ExportStatus.READY,
          storageKey,
          expiresAt,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'EXPORT_CREATED',
        entityType: 'ExportRequest',
        entityId: created.id,
        metadata: { reportType: input.reportType, format: input.format, rowCount: rows.length },
        requestId: meta.requestId,
      });
      return created;
    });

    return record;
  }

  async getExportDownloadUrl(actor: AuthContext, exportId: string, meta: RequestMeta) {
    const schoolId = this.requireSchool(actor);
    const exp = await this.prisma.exportRequest.findUnique({ where: { id: exportId } });
    if (!exp || exp.schoolId !== schoolId) throw new NotFoundError('Export not found');

    // Recheck permission at download time
    if (exp.requestedById !== actor.userId && !this.isAdminOrCoordinator(actor, schoolId)) {
      throw new ForbiddenError('Not authorized to download this export');
    }
    if (exp.status !== ExportStatus.READY || !exp.storageKey || exp.expiresAt <= new Date()) {
      throw new ConflictError('Export has expired or is no longer available');
    }

    const token = this.storage.signDownloadToken(exp.storageKey, this.env.SIGNED_URL_TTL_SECONDS);
    await writeAuditEvent(this.prisma, {
      schoolId,
      actorId: actor.userId,
      actorRole: primaryRoleCode(actor),
      action: 'EXPORT_DOWNLOADED',
      entityType: 'ExportRequest',
      entityId: exp.id,
      requestId: meta.requestId,
    });
    await this.prisma.exportRequest.update({
      where: { id: exp.id },
      data: { downloadedAt: new Date(), downloadCount: { increment: 1 } },
    });

    return {
      downloadUrl: `/api/v1/exports/downloads/${token}`,
      expiresAt: exp.expiresAt.toISOString(),
    };
  }

  async streamExportDownload(token: string) {
    const verified = this.storage.verifyDownloadToken(token);
    if (!verified) throw new ForbiddenError('Invalid or expired download URL');
    const exp = await this.prisma.exportRequest.findUnique({
      where: { storageKey: verified.storageKey },
      include: { school: { select: { status: true } } },
    });
    if (exp?.school.status === 'SUSPENDED') {
      throw new ForbiddenError('School is suspended; export download URL is blocked');
    }
    if (!exp || exp.status !== ExportStatus.READY || exp.expiresAt <= new Date()) {
      throw new ConflictError('Export has expired');
    }
    const data = await this.storage.readObject(verified.storageKey);
    const contentType =
      exp.format === ExportFormat.CSV
        ? 'text/csv; charset=utf-8'
        : exp.format === ExportFormat.XLSX
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/pdf';
    return { data, contentType };
  }

  async deleteExpiredExports(now = new Date()): Promise<number> {
    const expired = await this.prisma.exportRequest.findMany({
      where: {
        status: ExportStatus.READY,
        expiresAt: { lte: now },
      },
    });
    let deletedCount = 0;
    for (const exp of expired) {
      if (exp.storageKey) {
        await this.storage.deleteObject(exp.storageKey);
      }
      await this.prisma.exportRequest.update({
        where: { id: exp.id },
        data: { status: ExportStatus.EXPIRED, storageKey: null, deletedAt: now },
      });
      deletedCount += 1;
    }
    return deletedCount;
  }

  // ---- Interventions ----

  async createIntervention(
    actor: AuthContext,
    input: {
      studentUserId: string;
      sectionId?: string | null;
      subjectId?: string | null;
      topicKey?: string | null;
      ownerUserId: string;
      reason: string;
      evidence: string;
      internalNotes?: string;
      dueAt: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    await this.assertTeacherAllocatedToStudent(
      actor,
      schoolId,
      input.studentUserId,
      input.subjectId,
    );

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.intervention.create({
        data: {
          schoolId,
          studentUserId: input.studentUserId,
          sectionId: input.sectionId ?? null,
          subjectId: input.subjectId ?? null,
          topicKey: input.topicKey ?? null,
          ownerUserId: input.ownerUserId,
          createdById: actor.userId,
          reason: input.reason,
          evidence: input.evidence,
          internalNotes: input.internalNotes ?? null,
          dueAt: new Date(input.dueAt),
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'INTERVENTION_CREATED',
        entityType: 'Intervention',
        entityId: created.id,
        reason: input.reason,
        requestId: meta.requestId,
      });
      return created;
    });
  }

  async getInterventionById(actor: AuthContext, id: string) {
    const schoolId = this.requireSchool(actor);
    const row = await this.prisma.intervention.findUnique({ where: { id } });
    if (!row || row.schoolId !== schoolId) throw new NotFoundError('Intervention not found');

    if (this.isAdminOrCoordinator(actor, schoolId)) return row;
    if (hasRole(actor, RoleCode.TEACHER)) {
      await this.assertTeacherAllocatedToStudent(actor, schoolId, row.studentUserId, row.subjectId);
      return row;
    }
    if (hasRole(actor, RoleCode.PARENT)) {
      const ok = await this.hasConsentedLink(schoolId, actor.userId, row.studentUserId);
      if (!ok) throw new ForbiddenError('No consented guardian link');
      return { ...row, internalNotes: null }; // Strictly hide internal notes from parents
    }
    if (hasRole(actor, RoleCode.STUDENT) && row.studentUserId === actor.userId) {
      return { ...row, internalNotes: null }; // Strictly hide internal notes from students
    }
    throw new ForbiddenError('Not authorized to view this intervention');
  }

  async updateIntervention(
    actor: AuthContext,
    id: string,
    input: {
      status?: InterventionStatus;
      outcome?: string;
      internalNotes?: string;
      dueAt?: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    const row = await this.prisma.intervention.findUnique({ where: { id } });
    if (!row || row.schoolId !== schoolId) throw new NotFoundError('Intervention not found');
    await this.assertTeacherAllocatedToStudent(actor, schoolId, row.studentUserId, row.subjectId);

    const closing = input.status === 'COMPLETED' || input.status === 'CANCELLED';
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.intervention.update({
        where: { id },
        data: {
          ...(input.status ? { status: input.status } : {}),
          ...(input.outcome !== undefined ? { outcome: input.outcome } : {}),
          ...(input.internalNotes !== undefined ? { internalNotes: input.internalNotes } : {}),
          ...(input.dueAt ? { dueAt: new Date(input.dueAt) } : {}),
          ...(closing ? { closedAt: new Date() } : {}),
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'INTERVENTION_UPDATED',
        entityType: 'Intervention',
        entityId: id,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  // ---- Practical / Lab Records & Portfolios (PDF section 13) ----

  async createPractical(
    actor: AuthContext,
    input: {
      sectionId: string;
      subjectId: string;
      studentUserId: string;
      title: string;
      experimentDate: string;
      objective: string;
      apparatus: string;
      procedure: string;
      observations: string;
      result: string;
      maxMarks: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    await this.assertTeacherAllocatedToStudent(
      actor,
      schoolId,
      input.studentUserId,
      input.subjectId,
    );

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.practicalRecord.create({
        data: {
          schoolId,
          sectionId: input.sectionId,
          subjectId: input.subjectId,
          studentUserId: input.studentUserId,
          title: input.title,
          experimentDate: new Date(`${input.experimentDate}T00:00:00.000Z`),
          objective: input.objective,
          apparatus: input.apparatus,
          procedure: input.procedure,
          observations: input.observations,
          result: input.result,
          maxMarks: new Prisma.Decimal(input.maxMarks),
          status: PracticalStatus.SUBMITTED,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'PRACTICAL_CREATED',
        entityType: 'PracticalRecord',
        entityId: created.id,
        requestId: meta.requestId,
      });
      return created;
    });
  }

  async gradePractical(
    actor: AuthContext,
    id: string,
    input: { earnedMarks: string; vivaMarks?: string; vivaNotes?: string; verify: boolean },
    meta: RequestMeta,
  ) {
    const schoolId = this.requireSchool(actor);
    const rec = await this.prisma.practicalRecord.findUnique({ where: { id } });
    if (!rec || rec.schoolId !== schoolId) throw new NotFoundError('Practical record not found');
    await this.assertTeacherAllocatedToStudent(actor, schoolId, rec.studentUserId, rec.subjectId);

    const earned = new Prisma.Decimal(input.earnedMarks);
    if (earned.lt(0) || earned.gt(rec.maxMarks)) {
      throw new BadRequestError(`earnedMarks must be between 0 and ${rec.maxMarks.toString()}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const updated = await tx.practicalRecord.update({
        where: { id },
        data: {
          earnedMarks: earned,
          vivaMarks:
            input.vivaMarks !== undefined ? new Prisma.Decimal(input.vivaMarks) : rec.vivaMarks,
          vivaNotes: input.vivaNotes ?? rec.vivaNotes,
          status: input.verify ? PracticalStatus.VERIFIED : PracticalStatus.GRADED,
          gradedById: actor.userId,
          gradedAt: now,
          ...(input.verify ? { verifiedById: actor.userId, verifiedAt: now } : {}),
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: input.verify ? 'PRACTICAL_VERIFIED' : 'PRACTICAL_GRADED',
        entityType: 'PracticalRecord',
        entityId: id,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async createPortfolioItem(
    actor: AuthContext,
    input: {
      studentUserId?: string;
      subjectId?: string | null;
      topicKey?: string | null;
      title: string;
      description?: string;
      itemType: PortfolioItemType;
      milestones?: Array<{ title: string; completed: boolean }>;
      visibility: PortfolioVisibility;
    },
  ) {
    const schoolId = this.requireSchool(actor);
    const targetStudentId = input.studentUserId ?? actor.userId;
    if (targetStudentId !== actor.userId) {
      await this.assertTeacherAllocatedToStudent(actor, schoolId, targetStudentId, input.subjectId);
    }

    return this.prisma.portfolioItem.create({
      data: {
        schoolId,
        studentUserId: targetStudentId,
        subjectId: input.subjectId ?? null,
        topicKey: input.topicKey ?? null,
        title: input.title,
        description: input.description ?? null,
        itemType: input.itemType,
        milestonesJson: input.milestones ?? Prisma.JsonNull,
        visibility: input.visibility,
        createdById: actor.userId,
      },
    });
  }

  async listStudentPortfolio(actor: AuthContext, studentUserId: string) {
    const schoolId = this.requireSchool(actor);
    if (actor.userId === studentUserId) {
      const items = await this.prisma.portfolioItem.findMany({
        where: { schoolId, studentUserId },
        orderBy: { createdAt: 'desc' },
      });
      return { items };
    }
    if (this.isAdminOrCoordinator(actor, schoolId)) {
      const items = await this.prisma.portfolioItem.findMany({
        where: { schoolId, studentUserId, visibility: { not: PortfolioVisibility.PRIVATE } },
        orderBy: { createdAt: 'desc' },
      });
      return { items };
    }
    if (hasRole(actor, RoleCode.TEACHER)) {
      await this.assertTeacherAllocatedToStudent(actor, schoolId, studentUserId);
      const items = await this.prisma.portfolioItem.findMany({
        where: {
          schoolId,
          studentUserId,
          visibility: {
            in: [PortfolioVisibility.TEACHER_VISIBLE, PortfolioVisibility.PARENT_VISIBLE],
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      return { items };
    }
    if (hasRole(actor, RoleCode.PARENT)) {
      const ok = await this.hasConsentedLink(schoolId, actor.userId, studentUserId);
      if (!ok) throw new ForbiddenError('No consented guardian link');
      const items = await this.prisma.portfolioItem.findMany({
        where: { schoolId, studentUserId, visibility: PortfolioVisibility.PARENT_VISIBLE },
        orderBy: { createdAt: 'desc' },
      });
      return { items };
    }
    throw new ForbiddenError('Not authorized to view portfolio');
  }

  async addPortfolioFeedback(actor: AuthContext, id: string, feedback: string) {
    const schoolId = this.requireSchool(actor);
    const item = await this.prisma.portfolioItem.findUnique({ where: { id } });
    if (!item || item.schoolId !== schoolId) throw new NotFoundError('Portfolio item not found');
    await this.assertTeacherAllocatedToStudent(actor, schoolId, item.studentUserId, item.subjectId);
    return this.prisma.portfolioItem.update({
      where: { id },
      data: { feedback, feedbackById: actor.userId, feedbackAt: new Date() },
    });
  }

  async requestPortfolioUploadUrl(
    actor: AuthContext,
    id: string,
    input: { mimeType: string; sizeBytes: number },
  ) {
    const schoolId = this.requireSchool(actor);
    const item = await this.prisma.portfolioItem.findUnique({ where: { id } });
    if (!item || item.schoolId !== schoolId) throw new NotFoundError('Portfolio item not found');
    if (item.studentUserId !== actor.userId && item.createdById !== actor.userId) {
      throw new ForbiddenError('Not authorized to upload to this portfolio item');
    }
    if (item.scanStatus === ScanStatus.CLEAN) {
      throw new ConflictError('A CLEAN file cannot be overwritten');
    }
    if (!ALLOWED_UPLOAD_TYPES[input.mimeType]) {
      throw new BadRequestError(`Unsupported MIME type: ${input.mimeType}`);
    }
    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + this.env.SIGNED_URL_TTL_SECONDS * 1000);
    const storageKey = this.storage.generateStorageKey(`port_${schoolId}`, item.id, input.mimeType);
    await this.prisma.portfolioItem.update({
      where: { id: item.id },
      data: {
        storageKey,
        declaredMimeType: input.mimeType,
        expectedSizeBytes: input.sizeBytes,
        uploadTokenHash: hashOpaqueToken(rawToken),
        uploadTokenExpiresAt: expiresAt,
        uploadTokenConsumedAt: null,
        scanStatus: ScanStatus.PENDING_UPLOAD,
      },
    });
    return {
      uploadUrl: `/api/v1/portfolios/uploads/${rawToken}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async handlePortfolioUpload(rawToken: string, data: Buffer) {
    const tokenHash = hashOpaqueToken(rawToken);
    const now = new Date();
    const item = await this.prisma.portfolioItem.findUnique({
      where: { uploadTokenHash: tokenHash },
      include: { school: { select: { status: true } } },
    });
    if (!item || !item.storageKey || !item.declaredMimeType) {
      throw new BadRequestError('Invalid upload URL');
    }
    if (item.school.status === 'SUSPENDED') {
      throw new ForbiddenError('School is suspended; upload URL is blocked');
    }
    const consumed = await this.prisma.portfolioItem.updateMany({
      where: {
        id: item.id,
        uploadTokenHash: tokenHash,
        uploadTokenConsumedAt: null,
        uploadTokenExpiresAt: { gt: now },
        scanStatus: { not: ScanStatus.CLEAN },
      },
      data: { uploadTokenConsumedAt: now, scanStatus: ScanStatus.PENDING_SCAN },
    });
    if (consumed.count !== 1) throw new ConflictError('Upload URL already used or expired');
    try {
      await validateUploadContent(data, item.declaredMimeType);
    } catch (err) {
      await this.prisma.portfolioItem.update({
        where: { id: item.id },
        data: {
          scanStatus: ScanStatus.SCAN_FAILED,
          scanReport: err instanceof Error ? err.message : 'Invalid signature',
        },
      });
      throw err;
    }
    await this.storage.writeObject(item.storageKey, data);
    const scan = await this.scanner.scan(data, item.declaredMimeType);
    const updated = await this.prisma.portfolioItem.update({
      where: { id: item.id },
      data: {
        mimeType: item.declaredMimeType,
        sizeBytes: data.length,
        scanStatus: scan.status === 'CLEAN' ? ScanStatus.CLEAN : ScanStatus.INFECTED,
        scannedAt: new Date(),
        scanReport: scan.report,
      },
    });
    return { portfolioItemId: updated.id, scanStatus: updated.scanStatus };
  }
}
