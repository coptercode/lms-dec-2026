import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  AttemptStatus,
  ContentStatus,
  EnrolmentStatus,
  ExamSessionStatus,
  ExportFormat,
  ExportReportType,
  ExportStatus,
  GuardianLinkStatus,
  InterventionStatus,
  type PortfolioItemType,
  PortfolioVisibility,
  PracticalStatus,
  RoleCode,
  ScanStatus,
  SelectionStatus,
  SyllabusStatus,
  VideoLectureStatus,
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
import { comparePercentRatios, isStrictlyAboveThreshold } from '../assessment/progression.helpers.js';
import type { RequestMeta } from '../identity/identity.service.js';
import { buildCsvBuffer, buildPdfBuffer, buildXlsxBuffer } from './export-formatters.js';
import {
  ATTENDANCE_RISK_THRESHOLD_PERCENT,
  averageDecimalDown,
  averageNumbersAsDecimalDown,
  buildCohortPredictionUnavailable,
  buildRevisionSuggestions,
  buildScoreBucketLabels,
  classifyScoreBucketIndex,
  computeLinearTrendPrediction,
  decimalToNumberDown2,
  DEFAULT_ANALYTICS_LOOKBACK_DAYS,
  formatCountRate,
  formatDecimalDown,
  formatPercentRatioDown,
  type ExamWeakTopicInput,
  type HistoricalScorePoint,
  type RevisionResourceRef,
  type WeakTopicInput,
} from './performance-analytics.helpers.js';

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
      isSuperAdmin(actor) ||
      isSchoolAdminFor(actor, schoolId) ||
      isCoordinatorFor(actor, schoolId)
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

    const [attendanceRecords, chapterUnlocks, submissions, practicals] = await Promise.all([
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
        select: { id: true, assignmentId: true, earnedMarks: true, feedback: true, feedbackPublishedAt: true },
      }),
      this.prisma.practicalRecord.findMany({
        where: { schoolId, studentUserId, status: { in: [PracticalStatus.GRADED, PracticalStatus.VERIFIED] } },
        select: { id: true, title: true, earnedMarks: true, maxMarks: true, status: true },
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
      allowedSubjectIds = subjectId
        ? allocatedIds.filter((id) => id === subjectId)
        : allocatedIds;
      if (allowedSubjectIds.length === 0) {
        return { policyAttemptRule: null, topicMastery: [], weakAreas: [], syllabusCoverage: { totalTopics: 0, topicsWithPublishedLessons: 0 } };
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
            (x): x is { attempt: (typeof studentAttempts)[number]; score: NonNullable<(typeof x)['score']> } =>
              Boolean(x.score),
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
          weakTopicsMap.set(
            assessment.topicKey,
            (weakTopicsMap.get(assessment.topicKey) ?? 0) + 1,
          );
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

  /**
   * Comprehensive performance analytics for Teachers, Academic Coordinators, School Admins,
   * and school-scoped Super Admins.
   *
   * Security & integrity rules:
   * - Strictly scoped by school (tenant) and, for TEACHERS, active TeacherAllocation pairs.
   * - Follows active ProgressionPolicy.attemptPolicy and exact Decimal strict > threshold.
   * - Video/reading completion measures engagement only; NEVER counted as mastery.
   * - Revision suggestions are DRAFT_ADVISORY and require teacher review.
   * - Performance prediction is returned ONLY when sufficient historical data exists.
   */
  async getPerformanceAnalytics(
    actor: AuthContext,
    filters: {
      schoolId?: string;
      syllabusVersionId?: string;
      subjectId?: string;
      sectionId?: string;
      studentUserId?: string;
    },
  ) {
    const superAdmin = isSuperAdmin(actor);
    const schoolId = superAdmin ? (filters.schoolId ?? actor.schoolId) : this.requireSchool(actor);
    if (!schoolId) {
      throw new BadRequestError('schoolId is required for platform super admin analytics queries');
    }
    if (!superAdmin && filters.schoolId && filters.schoolId !== schoolId) {
      throw new ForbiddenError('Cross-school analytics access is forbidden');
    }
    if (superAdmin) {
      const schoolExists = await this.prisma.school.findUnique({
        where: { id: schoolId },
        select: { id: true },
      });
      if (!schoolExists) {
        throw new NotFoundError('School not found');
      }
    }

    const isAdminOrCoord = this.isAdminOrCoordinator(actor, schoolId);
    const isTeacher = !isAdminOrCoord && hasRole(actor, RoleCode.TEACHER);
    if (!isAdminOrCoord && !isTeacher) {
      throw new ForbiddenError(
        'Only teachers, academic coordinators, or school administrators may access performance analytics',
      );
    }

    const lookbackStart = new Date(Date.now() - DEFAULT_ANALYTICS_LOOKBACK_DAYS * 86_400_000);

    const policy = await this.prisma.progressionPolicy.findFirst({
      where: { schoolId, isActive: true },
      orderBy: { versionNumber: 'desc' },
    });
    const threshold = policy?.thresholdPercent ?? new Prisma.Decimal('70.0000');
    const thresholdStr = formatDecimalDown(threshold);
    const thresholdNum = Number(threshold.toString());
    const attemptPolicy = policy?.attemptPolicy ?? 'LATEST';

    let teacherAllocs: Array<{ sectionId: string; subjectId: string; courseId: string | null }> = [];
    if (isTeacher) {
      teacherAllocs = await this.prisma.teacherAllocation.findMany({
        where: { schoolId, teacherUserId: actor.userId, status: AllocationStatus.ACTIVE },
        select: { sectionId: true, subjectId: true, courseId: true },
      });
      if (filters.sectionId && !teacherAllocs.some((a) => a.sectionId === filters.sectionId)) {
        throw new ForbiddenError('Teacher is not allocated to the requested section');
      }
      if (filters.subjectId && !teacherAllocs.some((a) => a.subjectId === filters.subjectId)) {
        throw new ForbiddenError('Teacher is not allocated to the requested subject');
      }
      if (filters.sectionId && filters.subjectId) {
        const pairOk = teacherAllocs.some(
          (a) => a.sectionId === filters.sectionId && a.subjectId === filters.subjectId,
        );
        if (!pairOk) {
          throw new ForbiddenError('Teacher is not allocated to this section and subject pair');
        }
      }
    } else if (filters.sectionId) {
      const sec = await this.prisma.section.findFirst({
        where: { id: filters.sectionId, schoolId },
        select: { id: true },
      });
      if (!sec) {
        throw new NotFoundError('Section not found in this school');
      }
    }

    const activeTeacherAllocs = isTeacher
      ? teacherAllocs.filter(
          (a) =>
            (!filters.sectionId || a.sectionId === filters.sectionId) &&
            (!filters.subjectId || a.subjectId === filters.subjectId),
        )
      : [];

    const teacherAllocatedCourseIds = Array.from(
      new Set(
        activeTeacherAllocs
          .map((a) => a.courseId)
          .filter((cid): cid is string => cid !== null),
      ),
    );

    // Fetch active enrolments in scope (capped to prevent unbounded memory growth)
    const allScopeEnrolments = isTeacher
      ? teacherAllocs.length === 0
        ? []
        : await this.prisma.enrolment.findMany({
            where: {
              schoolId,
              status: EnrolmentStatus.ACTIVE,
              OR: teacherAllocs.map((a) => ({
                sectionId: a.sectionId,
                subjectSelections: {
                  some: { subjectId: a.subjectId, status: SelectionStatus.ACTIVE },
                },
              })),
            },
            include: {
              student: { select: { id: true, fullName: true } },
              section: { select: { id: true, name: true, code: true } },
              subjectSelections: {
                where: { status: SelectionStatus.ACTIVE },
                include: { subject: { select: { id: true, name: true, code: true } } },
              },
            },
            take: 2000,
          })
      : await this.prisma.enrolment.findMany({
          where: { schoolId, status: EnrolmentStatus.ACTIVE },
          include: {
            student: { select: { id: true, fullName: true } },
            section: { select: { id: true, name: true, code: true } },
            subjectSelections: {
              where: { status: SelectionStatus.ACTIVE },
              include: { subject: { select: { id: true, name: true, code: true } } },
            },
          },
          take: 2000,
        });

    // Build authorized filter options across caller's full scope (before single-student narrowing)
    const allowedSectionMap = new Map<string, { id: string; name: string; code: string }>();
    const allowedSubjectMap = new Map<string, { id: string; name: string; code: string }>();
    const allowedStudentMap = new Map<string, { id: string; fullName: string }>();
    const studentAllowedSubjectIds = new Map<string, Set<string>>();
    const studentAllowedSubjectNames = new Map<string, Set<string>>();

    for (const enr of allScopeEnrolments) {
      if (isTeacher) {
        const matchedAllocs = teacherAllocs.filter((a) => a.sectionId === enr.sectionId);
        const matchingSelections = enr.subjectSelections.filter((sel) =>
          matchedAllocs.some((a) => a.subjectId === sel.subjectId),
        );
        if (matchingSelections.length === 0) continue;

        allowedSectionMap.set(enr.section.id, enr.section);
        allowedStudentMap.set(enr.student.id, enr.student);
        const subjIdSet = studentAllowedSubjectIds.get(enr.student.id) ?? new Set<string>();
        const subjNameSet = studentAllowedSubjectNames.get(enr.student.id) ?? new Set<string>();
        for (const sel of matchingSelections) {
          allowedSubjectMap.set(sel.subject.id, sel.subject);
          subjIdSet.add(sel.subject.id);
          subjNameSet.add(sel.subject.name.trim().toLowerCase());
        }
        studentAllowedSubjectIds.set(enr.student.id, subjIdSet);
        studentAllowedSubjectNames.set(enr.student.id, subjNameSet);
      } else {
        allowedSectionMap.set(enr.section.id, enr.section);
        allowedStudentMap.set(enr.student.id, enr.student);
        const subjIdSet = studentAllowedSubjectIds.get(enr.student.id) ?? new Set<string>();
        const subjNameSet = studentAllowedSubjectNames.get(enr.student.id) ?? new Set<string>();
        for (const sel of enr.subjectSelections) {
          allowedSubjectMap.set(sel.subject.id, sel.subject);
          subjIdSet.add(sel.subject.id);
          subjNameSet.add(sel.subject.name.trim().toLowerCase());
        }
        studentAllowedSubjectIds.set(enr.student.id, subjIdSet);
        studentAllowedSubjectNames.set(enr.student.id, subjNameSet);
      }
    }

    if (filters.studentUserId && !allowedStudentMap.has(filters.studentUserId)) {
      throw new ForbiddenError('Not authorized to view performance analytics for this student');
    }

    // Apply requested filters to determine the effective cohort
    const cohortEnrolments = allScopeEnrolments.filter((enr) => {
      if (filters.sectionId && enr.sectionId !== filters.sectionId) return false;
      if (filters.studentUserId && enr.studentUserId !== filters.studentUserId) return false;
      if (isTeacher) {
        return activeTeacherAllocs.some(
          (a) =>
            a.sectionId === enr.sectionId &&
            enr.subjectSelections.some((sel) => sel.subjectId === a.subjectId),
        );
      }
      if (filters.subjectId) {
        return enr.subjectSelections.some((sel) => sel.subjectId === filters.subjectId);
      }
      return true;
    });

    const cohortStudentIds = Array.from(new Set(cohortEnrolments.map((e) => e.studentUserId)));
    const cohortSectionIds = Array.from(new Set(cohortEnrolments.map((e) => e.sectionId)));
    const cohortStudentSectionPairs = Array.from(
      new Map(
        cohortEnrolments.map((e) => [
          `${e.studentUserId}:${e.sectionId}`,
          { studentUserId: e.studentUserId, sectionId: e.sectionId },
        ]),
      ).values(),
    );
    const cohortSubjectIds = isTeacher
      ? Array.from(new Set(activeTeacherAllocs.map((a) => a.subjectId)))
      : filters.subjectId
        ? [filters.subjectId]
        : Array.from(allowedSubjectMap.keys());

    // Exact effective subject IDs allowed per student inside the filtered cohort
    const cohortSubjectIdSet = new Set(cohortSubjectIds);
    const cohortStudentEffectiveSubjectIds = new Map<string, Set<string>>();
    const cohortStudentEffectiveSubjectNames = new Map<string, Set<string>>();
    const cohortSubjectNamesSet = new Set<string>();

    for (const sid of cohortStudentIds) {
      const baseIds = studentAllowedSubjectIds.get(sid) ?? new Set<string>();
      const effIds = new Set<string>();
      const effNames = new Set<string>();
      for (const subjId of baseIds) {
        if (!cohortSubjectIdSet.has(subjId)) continue;
        effIds.add(subjId);
        const subj = allowedSubjectMap.get(subjId);
        if (subj) {
          const norm = subj.name.trim().toLowerCase();
          effNames.add(norm);
          cohortSubjectNamesSet.add(norm);
        }
      }
      cohortStudentEffectiveSubjectIds.set(sid, effIds);
      cohortStudentEffectiveSubjectNames.set(sid, effNames);
    }

    const cohortSubjectNames = Array.from(cohortSubjectNamesSet);

    // Fetch published syllabi available in scope for filter dropdown
    const syllabusRows =
      isTeacher && cohortSubjectIds.length === 0
        ? []
        : await this.prisma.syllabusVersion.findMany({
            where: {
              status: SyllabusStatus.PUBLISHED,
              ...(isTeacher && cohortSubjectIds.length > 0
                ? { subjectId: { in: cohortSubjectIds } }
                : filters.subjectId
                  ? { subjectId: filters.subjectId }
                  : {}),
            },
            select: {
              id: true,
              title: true,
              subjectId: true,
              subject: { select: { id: true, name: true, code: true } },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
            take: 100,
          });

    // Build authorized topicKey -> Set<subjectId> strictly for TopicProgress scoping
    const scopedTopicRows =
      isTeacher && cohortSubjectIds.length === 0
        ? []
        : filters.syllabusVersionId || isTeacher || filters.subjectId
          ? await this.prisma.topic.findMany({
              where: {
                ...(filters.syllabusVersionId ? { syllabusVersionId: filters.syllabusVersionId } : {}),
                ...(isTeacher || filters.subjectId
                  ? {
                      syllabusVersion: {
                        subjectId: { in: cohortSubjectIds },
                      },
                    }
                  : {}),
              },
              select: {
                topicKey: true,
                syllabusVersion: { select: { subjectId: true } },
              },
              take: 5000,
            })
          : [];

    const allowedTopicSubjectsMap = new Map<string, Set<string>>();
    for (const row of scopedTopicRows) {
      const set = allowedTopicSubjectsMap.get(row.topicKey) ?? new Set<string>();
      set.add(row.syllabusVersion.subjectId);
      allowedTopicSubjectsMap.set(row.topicKey, set);
    }
    const allowedTopicKeys = Array.from(allowedTopicSubjectsMap.keys());
    const mustFilterTopicProgress = Boolean(filters.syllabusVersionId || isTeacher || filters.subjectId);

    // Assessments in scope (with lookback date limit & take cap)
    const hasScopedSubjects = !(isTeacher || filters.subjectId) || cohortSubjectIds.length > 0;
    const assessments =
      cohortStudentIds.length === 0 || !hasScopedSubjects
        ? []
        : await this.prisma.assessment.findMany({
            where: {
              schoolId,
              ...(filters.syllabusVersionId ? { syllabusVersionId: filters.syllabusVersionId } : {}),
              ...(cohortSubjectIds.length > 0
                ? { subjectId: { in: cohortSubjectIds } }
                : filters.subjectId
                  ? { subjectId: filters.subjectId }
                  : {}),
            },
            include: {
              attempts: {
                where: {
                  status: AttemptStatus.FINALIZED,
                  studentUserId: { in: cohortStudentIds },
                  finalizedAt: { gte: lookbackStart },
                },
                include: {
                  scores: {
                    where: { isFinal: true },
                    orderBy: { versionNumber: 'desc' },
                    take: 1,
                  },
                },
                orderBy: [{ finalizedAt: 'desc' }, { id: 'desc' }],
              },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
            take: 500,
          });

    // Resolve topic, chapter, subject metadata deterministically
    const topicKeysSet = new Set<string>();
    const subjectIdsSet = new Set<string>(cohortSubjectIds);
    for (const a of assessments) {
      topicKeysSet.add(a.topicKey);
      subjectIdsSet.add(a.subjectId);
    }

    const [topicRows, subjectRows] = await Promise.all([
      topicKeysSet.size === 0
        ? []
        : this.prisma.topic.findMany({
            where: {
              topicKey: { in: Array.from(topicKeysSet) },
              ...(filters.syllabusVersionId ? { syllabusVersionId: filters.syllabusVersionId } : {}),
            },
            select: {
              topicKey: true,
              title: true,
              syllabusVersionId: true,
              chapter: { select: { title: true } },
            },
            orderBy: [{ syllabusVersion: { createdAt: 'desc' } }, { id: 'asc' }],
            take: 2000,
          }),
      subjectIdsSet.size === 0
        ? []
        : this.prisma.subject.findMany({
            where: { id: { in: Array.from(subjectIdsSet) } },
            select: { id: true, name: true, code: true },
            orderBy: { name: 'asc' },
          }),
    ]);

    const topicMetaByComposite = new Map<
      string,
      { topicTitle: string; chapterTitle: string; syllabusVersionId: string }
    >();
    const topicMetaFallback = new Map<
      string,
      { topicTitle: string; chapterTitle: string; syllabusVersionId: string }
    >();
    for (const t of topicRows) {
      const meta = {
        topicTitle: t.title,
        chapterTitle: t.chapter.title,
        syllabusVersionId: t.syllabusVersionId,
      };
      topicMetaByComposite.set(`${t.syllabusVersionId}:${t.topicKey}`, meta);
      if (!topicMetaFallback.has(t.topicKey)) {
        topicMetaFallback.set(t.topicKey, meta);
      }
    }

    const subjectMetaMap = new Map<string, { id: string; name: string; code: string }>();
    for (const s of subjectRows) {
      subjectMetaMap.set(s.id, s);
      if (!allowedSubjectMap.has(s.id) && !isTeacher) {
        allowedSubjectMap.set(s.id, s);
      }
    }

    // Track per-student, per-subject, per-(syllabusVersion, topic) metrics
    interface PerfAgg {
      percents: Prisma.Decimal[];
      passed: number;
      belowThreshold: number;
    }
    const makeAgg = (): PerfAgg => ({ percents: [], passed: 0, belowThreshold: 0 });

    const allPercents: Prisma.Decimal[] = [];
    let passedCount = 0;
    let belowThresholdCount = 0;
    let pendingTeacherSelectionCount = 0;
    const bucketCounts = [0, 0, 0, 0, 0];
    const bucketLabels = buildScoreBucketLabels(threshold);
    const subjectAggMap = new Map<string, PerfAgg>();
    const topicAggMap = new Map<
      string,
      {
        topicKey: string;
        subjectId: string;
        syllabusVersionId: string;
        agg: PerfAgg;
        belowThresholdStudentIds: Set<string>;
      }
    >();
    const studentAggMap = new Map<string, PerfAgg>();
    // Strictly single-student chapter assessment historical points ONLY (never mix exams or pool students)
    const individualAssessmentPoints: HistoricalScorePoint[] = [];

    for (const assessment of assessments) {
      const effectiveAttemptPolicy = assessment.attemptPolicyOverride ?? attemptPolicy;
      const byStudent = new Map<string, typeof assessment.attempts>();
      for (const att of assessment.attempts) {
        if (isTeacher) {
          const allowedForStudent = cohortStudentEffectiveSubjectIds.get(att.studentUserId);
          if (!allowedForStudent || !allowedForStudent.has(assessment.subjectId)) continue;
        }
        const list = byStudent.get(att.studentUserId) ?? [];
        list.push(att);
        byStudent.set(att.studentUserId, list);
      }

      for (const [stuId, studentAttempts] of byStudent.entries()) {
        const valid = studentAttempts
          .map((a) => ({ attempt: a, score: a.scores[0] }))
          .filter(
            (x): x is { attempt: (typeof studentAttempts)[number]; score: NonNullable<(typeof x)['score']> } =>
              Boolean(x.score),
          );
        if (valid.length === 0) continue;

        let chosen = valid[0];
        if (effectiveAttemptPolicy === 'HIGHEST') {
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
        } else if (effectiveAttemptPolicy === 'TEACHER_SELECTED') {
          chosen = valid.find((x) => x.attempt.selectedByTeacher);
          if (!chosen) {
            pendingTeacherSelectionCount += 1;
            continue;
          }
        }

        if (!chosen || chosen.score.maxMarks.lte(0)) continue;

        const pctDecimal = chosen.score.earnedMarks
          .mul(new Prisma.Decimal(100))
          .div(chosen.score.maxMarks);
        const passed = isStrictlyAboveThreshold(
          chosen.score.earnedMarks,
          chosen.score.maxMarks,
          threshold,
        );
        const bucketIdx = classifyScoreBucketIndex(
          chosen.score.earnedMarks,
          chosen.score.maxMarks,
          threshold,
        );
        bucketCounts[bucketIdx] = (bucketCounts[bucketIdx] ?? 0) + 1;

        allPercents.push(pctDecimal);
        if (passed) passedCount += 1;
        else belowThresholdCount += 1;

        const subjAgg = subjectAggMap.get(assessment.subjectId) ?? makeAgg();
        subjAgg.percents.push(pctDecimal);
        if (passed) subjAgg.passed += 1;
        else subjAgg.belowThreshold += 1;
        subjectAggMap.set(assessment.subjectId, subjAgg);

        const compositeTopicKey = `${assessment.syllabusVersionId}:${assessment.topicKey}`;
        const topicEntry = topicAggMap.get(compositeTopicKey) ?? {
          topicKey: assessment.topicKey,
          subjectId: assessment.subjectId,
          syllabusVersionId: assessment.syllabusVersionId,
          agg: makeAgg(),
          belowThresholdStudentIds: new Set<string>(),
        };
        topicEntry.agg.percents.push(pctDecimal);
        if (passed) topicEntry.agg.passed += 1;
        else {
          topicEntry.agg.belowThreshold += 1;
          topicEntry.belowThresholdStudentIds.add(stuId);
        }
        topicAggMap.set(compositeTopicKey, topicEntry);

        const stuAgg = studentAggMap.get(stuId) ?? makeAgg();
        stuAgg.percents.push(pctDecimal);
        if (passed) stuAgg.passed += 1;
        else stuAgg.belowThreshold += 1;
        studentAggMap.set(stuId, stuAgg);

        if (filters.studentUserId && stuId === filters.studentUserId) {
          const evaluatedAt =
            chosen.attempt.finalizedAt ?? chosen.attempt.submittedAt ?? chosen.attempt.createdAt;
          const pctStr = formatPercentRatioDown(chosen.score.earnedMarks, chosen.score.maxMarks);
          if (pctStr !== null) {
            individualAssessmentPoints.push({
              timestampMs: evaluatedAt.getTime(),
              dateIso: evaluatedAt.toISOString(),
              label: assessment.title,
              percent: Number(pctStr),
            });
          }
        }
      }
    }

    // Teacher intervention strict SQL filter: exact (studentUserId, subjectId) pairs
    const teacherInterventionPairs = isTeacher
      ? cohortStudentIds.flatMap((sid) => {
          const subjIds = cohortStudentEffectiveSubjectIds.get(sid);
          if (!subjIds) return [];
          return Array.from(subjIds).map((subjectId) => ({ studentUserId: sid, subjectId }));
        })
      : [];

    // Fetch Attendance (exact student+section pairs), Learning Progress, Video Progress, Material Progress,
    // Course Completion, Exams (SQL subjectName filter), Interventions in parallel — all date-bounded & capped
    const [
      attendanceRecords,
      topicProgressRows,
      videoProgressRows,
      materialProgressRows,
      courseCompletionRows,
      examSessions,
      activeInterventionsCount,
    ] =
      cohortStudentIds.length === 0
        ? [[], [], [], [], [], [], 0]
        : await Promise.all([
            cohortStudentSectionPairs.length === 0
              ? Promise.resolve([])
              : this.prisma.attendanceRecord.findMany({
                  where: {
                    schoolId,
                    OR: cohortStudentSectionPairs.map((pair) => ({
                      studentUserId: pair.studentUserId,
                      session: {
                        sectionId: pair.sectionId,
                        sessionDate: { gte: lookbackStart },
                      },
                    })),
                  },
                  select: {
                    studentUserId: true,
                    status: true,
                    session: { select: { id: true, sectionId: true, sessionDate: true } },
                  },
                  take: 5000,
                }),
            mustFilterTopicProgress && allowedTopicKeys.length === 0
              ? Promise.resolve([])
              : this.prisma.topicProgress.findMany({
                  where: {
                    schoolId,
                    studentUserId: { in: cohortStudentIds },
                    lastAccessedAt: { gte: lookbackStart },
                    ...(mustFilterTopicProgress ? { topicKey: { in: allowedTopicKeys } } : {}),
                  },
                  select: {
                    studentUserId: true,
                    topicKey: true,
                    videoCompleted: true,
                    notesViewed: true,
                  },
                  take: 5000,
                }),
            (isTeacher || filters.subjectId) && cohortSubjectIds.length === 0
              ? Promise.resolve([])
              : this.prisma.videoProgress.findMany({
                  where: {
                    schoolId,
                    studentUserId: { in: cohortStudentIds },
                    updatedAt: { gte: lookbackStart },
                    ...(isTeacher || filters.subjectId
                      ? { lecture: { subjectId: { in: cohortSubjectIds } } }
                      : {}),
                  },
                  select: {
                    studentUserId: true,
                    completionPercent: true,
                    isCompleted: true,
                    watchedSeconds: true,
                    lecture: { select: { subjectId: true } },
                  },
                  take: 5000,
                }),
            (isTeacher || filters.subjectId) && cohortSubjectNames.length === 0
              ? Promise.resolve([])
              : this.prisma.materialReadingProgress.findMany({
                  where: {
                    schoolId,
                    studentUserId: { in: cohortStudentIds },
                    updatedAt: { gte: lookbackStart },
                    ...(isTeacher || filters.subjectId
                      ? {
                          material: {
                            OR: cohortSubjectNames.map((name) => ({
                              subjectName: { equals: name, mode: 'insensitive' as const },
                            })),
                          },
                        }
                      : {}),
                  },
                  select: {
                    studentUserId: true,
                    completionPercent: true,
                    isCompleted: true,
                    material: { select: { subjectName: true } },
                  },
                  take: 5000,
                }),
            isTeacher && teacherAllocatedCourseIds.length === 0
              ? Promise.resolve([])
              : this.prisma.courseCompletionRecord.findMany({
                  where: {
                    schoolId,
                    studentUserId: { in: cohortStudentIds },
                    updatedAt: { gte: lookbackStart },
                    ...(isTeacher ? { courseId: { in: teacherAllocatedCourseIds } } : {}),
                  },
                  select: {
                    studentUserId: true,
                    weightedPercent: true,
                    isCompleted: true,
                  },
                  take: 2000,
                }),
            (isTeacher || filters.subjectId) && cohortSubjectNames.length === 0
              ? Promise.resolve([])
              : this.prisma.examSession.findMany({
                  where: {
                    schoolId,
                    studentUserId: { in: cohortStudentIds },
                    status: { in: [ExamSessionStatus.SUBMITTED, ExamSessionStatus.EVALUATED] },
                    submittedAt: { gte: lookbackStart },
                    ...(isTeacher || filters.subjectId
                      ? {
                          examination: {
                            OR: cohortSubjectNames.map((name) => ({
                              subjectName: { equals: name, mode: 'insensitive' as const },
                            })),
                          },
                        }
                      : {}),
                  },
                  select: {
                    id: true,
                    studentUserId: true,
                    percentage: true,
                    isPassed: true,
                    weakTopics: true,
                    submittedAt: true,
                    examination: {
                      select: { title: true, subjectName: true, chapterTitle: true },
                    },
                  },
                  orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
                  take: 5000,
                }),
            isTeacher
              ? teacherInterventionPairs.length === 0
                ? Promise.resolve(0)
                : this.prisma.intervention.count({
                    where: {
                      schoolId,
                      status: { in: [InterventionStatus.OPEN, InterventionStatus.IN_PROGRESS] },
                      OR: teacherInterventionPairs,
                    },
                  })
              : this.prisma.intervention.count({
                  where: {
                    schoolId,
                    studentUserId: { in: cohortStudentIds },
                    status: { in: [InterventionStatus.OPEN, InterventionStatus.IN_PROGRESS] },
                    ...(filters.subjectId
                      ? { OR: [{ subjectId: filters.subjectId }, { subjectId: null }] }
                      : {}),
                  },
                }),
          ]);

    // Per-student enforcement for multi-allocation teachers (prevents leaking subjects from other sections)
    const filteredTopicProgress = isTeacher
      ? topicProgressRows.filter((tp) => {
          const allowedForStudent = cohortStudentEffectiveSubjectIds.get(tp.studentUserId);
          const topicSubjs = allowedTopicSubjectsMap.get(tp.topicKey);
          if (!allowedForStudent || !topicSubjs) return false;
          for (const sid of topicSubjs) {
            if (allowedForStudent.has(sid)) return true;
          }
          return false;
        })
      : topicProgressRows;

    const filteredVideoProgress = isTeacher
      ? videoProgressRows.filter((vp) => {
          if (!vp.lecture.subjectId) return false;
          return cohortStudentEffectiveSubjectIds.get(vp.studentUserId)?.has(vp.lecture.subjectId) ?? false;
        })
      : videoProgressRows;

    const filteredExamSessions = isTeacher
      ? examSessions.filter((s) =>
          cohortStudentEffectiveSubjectNames
            .get(s.studentUserId)
            ?.has(s.examination.subjectName.trim().toLowerCase()) ?? false,
        )
      : examSessions;

    const filteredMaterialProgress = isTeacher
      ? materialProgressRows.filter((m) =>
          cohortStudentEffectiveSubjectNames
            .get(m.studentUserId)
            ?.has(m.material.subjectName.trim().toLowerCase()) ?? false,
        )
      : materialProgressRows;

    // Attendance aggregation: EXCUSED is excluded from the attendance rate denominator
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let excusedCount = 0;
    const attendanceSessionIds = new Set<string>();
    const attendanceByDateMap = new Map<
      string,
      { present: number; absent: number; late: number; excused: number; total: number }
    >();
    const studentAttendanceMap = new Map<string, { attended: number; countedTotal: number }>();

    for (const rec of attendanceRecords) {
      attendanceSessionIds.add(rec.session.id);
      const dateKey = rec.session.sessionDate.toISOString().slice(0, 10);
      const dayEntry = attendanceByDateMap.get(dateKey) ?? {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
        total: 0,
      };
      const stuAtt = studentAttendanceMap.get(rec.studentUserId) ?? {
        attended: 0,
        countedTotal: 0,
      };

      dayEntry.total += 1;

      if (rec.status === 'PRESENT') {
        presentCount += 1;
        dayEntry.present += 1;
        stuAtt.attended += 1;
        stuAtt.countedTotal += 1;
      } else if (rec.status === 'LATE') {
        lateCount += 1;
        dayEntry.late += 1;
        stuAtt.attended += 1;
        stuAtt.countedTotal += 1;
      } else if (rec.status === 'ABSENT') {
        absentCount += 1;
        dayEntry.absent += 1;
        stuAtt.countedTotal += 1;
      } else {
        excusedCount += 1;
        dayEntry.excused += 1;
      }
      attendanceByDateMap.set(dateKey, dayEntry);
      studentAttendanceMap.set(rec.studentUserId, stuAtt);
    }

    const totalAttendance = attendanceRecords.length;
    const attendanceDenominator = presentCount + lateCount + absentCount;
    const attendanceRatePercent = formatCountRate(presentCount + lateCount, attendanceDenominator);
    const attendanceByDate = Array.from(attendanceByDateMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([date, counts]) => ({
        date,
        ...counts,
        ratePercent: formatCountRate(
          counts.present + counts.late,
          counts.present + counts.late + counts.absent,
        ),
      }));

    // Learning progress aggregation (engagement only — never mastery)
    const topicEngagementMap = new Map<string, { videoCompleted: number; notesViewed: number }>();
    const studentTopicsAccessedMap = new Map<string, number>();
    let notesViewedCount = 0;
    let videoCompletedCount = 0;

    for (const tp of filteredTopicProgress) {
      const te = topicEngagementMap.get(tp.topicKey) ?? { videoCompleted: 0, notesViewed: 0 };
      if (tp.videoCompleted) {
        videoCompletedCount += 1;
        te.videoCompleted += 1;
      }
      if (tp.notesViewed) {
        notesViewedCount += 1;
        te.notesViewed += 1;
      }
      topicEngagementMap.set(tp.topicKey, te);
      studentTopicsAccessedMap.set(
        tp.studentUserId,
        (studentTopicsAccessedMap.get(tp.studentUserId) ?? 0) + 1,
      );
    }

    const videoPercentBySubject = new Map<string, number[]>();
    const videoPercentsAll: number[] = [];
    let completedVideos = 0;
    for (const vp of filteredVideoProgress) {
      videoPercentsAll.push(vp.completionPercent);
      if (vp.isCompleted) completedVideos += 1;
      if (vp.lecture.subjectId) {
        const list = videoPercentBySubject.get(vp.lecture.subjectId) ?? [];
        list.push(vp.completionPercent);
        videoPercentBySubject.set(vp.lecture.subjectId, list);
      }
    }
    const avgVideoCompletionPercent = averageNumbersAsDecimalDown(videoPercentsAll);
    const avgMaterialCompletionPercent = averageNumbersAsDecimalDown(
      filteredMaterialProgress.map((m) => m.completionPercent),
    );
    const coursesCompleted = courseCompletionRows.filter((c) => c.isCompleted).length;

    // Examination summary (online exams — kept separate from chapter assessment prediction)
    const subjectNameToIdMap = new Map<string, string>();
    for (const [sid, sMeta] of allowedSubjectMap.entries()) {
      const norm = sMeta.name.trim().toLowerCase();
      if (!subjectNameToIdMap.has(norm)) subjectNameToIdMap.set(norm, sid);
    }

    const examWeakTopicsMap = new Map<string, { topic: string; count: number; subjectName: string }>();
    const examWeakTopicCountsByName = new Map<string, number>();
    let examPassedCount = 0;
    let examFailedCount = 0;
    const examPercentages: number[] = [];

    for (const sess of filteredExamSessions) {
      examPercentages.push(sess.percentage);
      if (sess.isPassed) examPassedCount += 1;
      else examFailedCount += 1;
      const subjName = sess.examination.subjectName.trim();
      for (const wt of sess.weakTopics) {
        const normalized = wt.trim();
        if (!normalized) continue;
        examWeakTopicCountsByName.set(
          normalized,
          (examWeakTopicCountsByName.get(normalized) ?? 0) + 1,
        );
        const key = `${subjName.toLowerCase()}::${normalized.toLowerCase()}`;
        const existing = examWeakTopicsMap.get(key);
        if (existing) existing.count += 1;
        else examWeakTopicsMap.set(key, { topic: normalized, count: 1, subjectName: subjName });
      }
    }
    const examSessionAvgPercent = averageNumbersAsDecimalDown(examPercentages);

    // Build subject performance summaries (using exact Prisma.Decimal comparisons)
    const subjectIdsForReport = Array.from(
      new Set([...subjectAggMap.keys(), ...videoPercentBySubject.keys(), ...cohortSubjectIds]),
    );
    const subjectPerformance = subjectIdsForReport
      .map((sid) => {
        const meta = subjectMetaMap.get(sid) ?? allowedSubjectMap.get(sid);
        const agg = subjectAggMap.get(sid);
        const assessed = agg ? agg.passed + agg.belowThreshold : 0;
        const avgScoreStr = agg ? averageDecimalDown(agg.percents) : null;
        const passRateStr = agg ? formatCountRate(agg.passed, assessed) : null;
        const avgVid = averageNumbersAsDecimalDown(videoPercentBySubject.get(sid) ?? []);
        const isWeak =
          agg !== undefined &&
          (agg.belowThreshold > 0 ||
            (avgScoreStr !== null && new Prisma.Decimal(avgScoreStr).lte(threshold)));

        return {
          subjectId: sid,
          subjectName: meta?.name ?? 'Unknown Subject',
          subjectCode: meta?.code ?? '',
          assessedCount: assessed,
          passedCount: agg?.passed ?? 0,
          belowThresholdCount: agg?.belowThreshold ?? 0,
          avgScorePercent: avgScoreStr,
          passRatePercent: passRateStr,
          avgVideoCompletionPercent: avgVid,
          isWeak,
        };
      })
      .filter((s) => s.assessedCount > 0 || s.avgVideoCompletionPercent !== null)
      .sort((a, b) => {
        if (a.isWeak !== b.isWeak) return a.isWeak ? -1 : 1;
        return Number(a.avgScorePercent ?? 100) - Number(b.avgScorePercent ?? 100);
      });

    // Helper: compute attendance rate strictly for a given set of students (no cohort bleed)
    const attendanceRateForStudents = (studentIds: Set<string>): number | null => {
      let attended = 0;
      let counted = 0;
      for (const sid of studentIds) {
        const sAtt = studentAttendanceMap.get(sid);
        if (!sAtt) continue;
        attended += sAtt.attended;
        counted += sAtt.countedTotal;
      }
      if (counted === 0) return null;
      return decimalToNumberDown2(
        new Prisma.Decimal(attended).mul(new Prisma.Decimal(100)).div(new Prisma.Decimal(counted)),
      );
    };

    // Build topic performance summaries (deterministic metadata + composite key per syllabusVersion)
    const topicPerformance = Array.from(topicAggMap.values())
      .map((entry) => {
        const tMeta =
          topicMetaByComposite.get(`${entry.syllabusVersionId}:${entry.topicKey}`) ??
          topicMetaFallback.get(entry.topicKey);
        const sMeta = subjectMetaMap.get(entry.subjectId) ?? allowedSubjectMap.get(entry.subjectId);
        const tEng = topicEngagementMap.get(entry.topicKey);
        const assessed = entry.agg.passed + entry.agg.belowThreshold;
        const avgScoreStr = averageDecimalDown(entry.agg.percents);
        const passRateStr = formatCountRate(entry.agg.passed, assessed);
        const isWeak = entry.agg.belowThreshold > 0;
        const criticalFloor = Prisma.Decimal.max(
          new Prisma.Decimal(50),
          threshold.sub(new Prisma.Decimal(15)),
        );
        const severity: 'CRITICAL' | 'NEEDS_ATTENTION' | 'ON_TRACK' =
          isWeak &&
          ((avgScoreStr !== null && new Prisma.Decimal(avgScoreStr).lt(criticalFloor)) ||
            entry.agg.belowThreshold >= Math.ceil(assessed * 0.6))
            ? 'CRITICAL'
            : isWeak
              ? 'NEEDS_ATTENTION'
              : 'ON_TRACK';

        return {
          topicKey: entry.topicKey,
          topicTitle: tMeta?.topicTitle ?? 'Topic',
          chapterTitle: tMeta?.chapterTitle ?? 'Chapter',
          subjectId: entry.subjectId,
          subjectName: sMeta?.name ?? 'Subject',
          syllabusVersionId: entry.syllabusVersionId,
          assessedCount: assessed,
          passedCount: entry.agg.passed,
          belowThresholdCount: entry.agg.belowThreshold,
          avgScorePercent: avgScoreStr,
          passRatePercent: passRateStr,
          videoCompletionCount: tEng?.videoCompleted ?? 0,
          notesViewedCount: tEng?.notesViewed ?? 0,
          isWeak,
          severity,
          _belowThresholdStudentIds: entry.belowThresholdStudentIds,
        };
      })
      .sort((a, b) => {
        const rank = { CRITICAL: 0, NEEDS_ATTENTION: 1, ON_TRACK: 2 };
        if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
        if (b.belowThresholdCount !== a.belowThresholdCount) {
          return b.belowThresholdCount - a.belowThresholdCount;
        }
        return a.topicTitle.localeCompare(b.topicTitle);
      });

    const weakTopicsForSuggestions: WeakTopicInput[] = topicPerformance
      .filter(
        (t): t is typeof t & { severity: 'CRITICAL' | 'NEEDS_ATTENTION' } =>
          t.isWeak && t.severity !== 'ON_TRACK',
      )
      .map((t) => ({
        topicKey: t.topicKey,
        topicTitle: t.topicTitle,
        chapterTitle: t.chapterTitle,
        subjectId: t.subjectId,
        subjectName: t.subjectName,
        assessedCount: t.assessedCount,
        passedCount: t.passedCount,
        belowThresholdCount: t.belowThresholdCount,
        avgScorePercent: t.avgScorePercent,
        severity: t.severity,
        affectedStudentsAttendanceRatePercent: attendanceRateForStudents(
          t._belowThresholdStudentIds,
        ),
      }));

    // Build exam weak topics input for revision suggestions
    const examWeakTopicInputs: ExamWeakTopicInput[] = Array.from(examWeakTopicsMap.values()).map(
      (ew) => ({
        topic: ew.topic,
        count: ew.count,
        subjectName: ew.subjectName,
        subjectId: subjectNameToIdMap.get(ew.subjectName.toLowerCase()) ?? null,
      }),
    );

    // Ground personalized revision suggestions strictly in deterministic published content
    const weakTopicKeys = Array.from(new Set(weakTopicsForSuggestions.map((t) => t.topicKey)));
    const suggestionSubjectIds = Array.from(
      new Set([
        ...weakTopicsForSuggestions.map((t) => t.subjectId),
        ...examWeakTopicInputs
          .map((e) => e.subjectId)
          .filter((sid): sid is string => sid !== null),
      ]),
    );
    const suggestionSubjectNames = Array.from(
      new Set([
        ...weakTopicsForSuggestions.map((t) => t.subjectName),
        ...examWeakTopicInputs.map((e) => e.subjectName),
      ]),
    );

    const [pubLessons, pubResources, pubVideos, pubMaterials] =
      weakTopicKeys.length === 0 && suggestionSubjectIds.length === 0 && suggestionSubjectNames.length === 0
        ? [[], [], [], []]
        : await Promise.all([
            weakTopicKeys.length === 0
              ? Promise.resolve([])
              : this.prisma.lesson.findMany({
                  where: {
                    topicKey: { in: weakTopicKeys },
                    status: ContentStatus.PUBLISHED,
                    OR: [{ schoolId: null }, { schoolId }],
                  },
                  select: { id: true, topicKey: true, title: true },
                  orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
                  take: 50,
                }),
            weakTopicKeys.length === 0
              ? Promise.resolve([])
              : this.prisma.resource.findMany({
                  where: {
                    topicKey: { in: weakTopicKeys },
                    status: ContentStatus.PUBLISHED,
                    OR: [{ schoolId: null }, { schoolId }],
                    AND: [{ OR: [{ resourceType: 'LINK' }, { scanStatus: ScanStatus.CLEAN }] }],
                  },
                  select: { id: true, topicKey: true, title: true, externalUrl: true },
                  orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
                  take: 50,
                }),
            suggestionSubjectIds.length === 0
              ? Promise.resolve([])
              : this.prisma.videoLecture.findMany({
                  where: {
                    schoolId,
                    subjectId: { in: suggestionSubjectIds },
                    status: VideoLectureStatus.PUBLISHED,
                  },
                  select: { id: true, subjectId: true, title: true, topicTitle: true },
                  orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
                  take: 50,
                }),
            suggestionSubjectNames.length === 0
              ? Promise.resolve([])
              : this.prisma.studyMaterial.findMany({
                  where: {
                    schoolId,
                    status: 'PUBLISHED',
                    OR: suggestionSubjectNames.map((name) => ({
                      subjectName: { equals: name, mode: 'insensitive' as const },
                    })),
                  },
                  select: { id: true, subjectName: true, title: true, topicTitle: true },
                  orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
                  take: 50,
                }),
          ]);

    const resourcesByTopicKey = new Map<string, RevisionResourceRef[]>();
    const resourcesBySubjectId = new Map<string, RevisionResourceRef[]>();
    const pushRef = (
      map: Map<string, RevisionResourceRef[]>,
      key: string,
      ref: RevisionResourceRef,
    ) => {
      const list = map.get(key) ?? [];
      list.push(ref);
      map.set(key, list);
    };

    for (const l of pubLessons) {
      pushRef(resourcesByTopicKey, l.topicKey, {
        sourceType: 'LESSON',
        id: l.id,
        title: l.title,
        url: null,
      });
    }
    for (const r of pubResources) {
      pushRef(resourcesByTopicKey, r.topicKey, {
        sourceType: 'RESOURCE',
        id: r.id,
        title: r.title,
        url: r.externalUrl,
      });
    }
    for (const v of pubVideos) {
      if (v.subjectId) {
        pushRef(resourcesBySubjectId, v.subjectId, {
          sourceType: 'VIDEO_LECTURE',
          id: v.id,
          title: v.title,
          url: null,
          topicHint: v.topicTitle,
        });
      }
    }
    // Map study materials to ALL matching subjectIds sharing that normalized subject name
    const matchingSubjectIdsByName = new Map<string, Set<string>>();
    for (const t of weakTopicsForSuggestions) {
      const norm = t.subjectName.trim().toLowerCase();
      const s = matchingSubjectIdsByName.get(norm) ?? new Set<string>();
      s.add(t.subjectId);
      matchingSubjectIdsByName.set(norm, s);
    }
    for (const ew of examWeakTopicInputs) {
      if (!ew.subjectId) continue;
      const norm = ew.subjectName.trim().toLowerCase();
      const s = matchingSubjectIdsByName.get(norm) ?? new Set<string>();
      s.add(ew.subjectId);
      matchingSubjectIdsByName.set(norm, s);
    }
    for (const m of pubMaterials) {
      const ids = matchingSubjectIdsByName.get(m.subjectName.trim().toLowerCase());
      if (!ids) continue;
      for (const sid of ids) {
        pushRef(resourcesBySubjectId, sid, {
          sourceType: 'STUDY_MATERIAL',
          id: m.id,
          title: m.title,
          url: null,
          topicHint: m.topicTitle,
        });
      }
    }

    const revisionSuggestions = buildRevisionSuggestions(
      weakTopicsForSuggestions,
      resourcesByTopicKey,
      resourcesBySubjectId,
      thresholdStr,
      examWeakTopicInputs,
    );

    // Student-level summary strictly inside authorized cohort
    const studentSectionsMap = new Map<string, Set<string>>();
    const studentNamesMap = new Map<string, string>();
    for (const enr of cohortEnrolments) {
      studentNamesMap.set(enr.studentUserId, enr.student.fullName);
      const sSet = studentSectionsMap.get(enr.studentUserId) ?? new Set<string>();
      sSet.add(enr.section.name);
      studentSectionsMap.set(enr.studentUserId, sSet);
    }

    const attendanceRiskDec = new Prisma.Decimal(ATTENDANCE_RISK_THRESHOLD_PERCENT);
    const students = cohortStudentIds
      .map((sid) => {
        const sAgg = studentAggMap.get(sid);
        const sAtt = studentAttendanceMap.get(sid);
        const avgStr = sAgg ? averageDecimalDown(sAgg.percents) : null;
        const attRateStr = sAtt ? formatCountRate(sAtt.attended, sAtt.countedTotal) : null;
        const belowCount = sAgg?.belowThreshold ?? 0;
        const needsAttention =
          belowCount > 0 ||
          (attRateStr !== null && new Prisma.Decimal(attRateStr).lt(attendanceRiskDec));

        return {
          studentUserId: sid,
          fullName: studentNamesMap.get(sid) ?? 'Student',
          sectionNames: Array.from(studentSectionsMap.get(sid) ?? []),
          avgScorePercent: avgStr,
          passedCount: sAgg?.passed ?? 0,
          belowThresholdCount: belowCount,
          attendanceRatePercent: attRateStr,
          topicsAccessed: studentTopicsAccessedMap.get(sid) ?? 0,
          needsAttention,
        };
      })
      .sort((a, b) => {
        if (a.needsAttention !== b.needsAttention) return a.needsAttention ? -1 : 1;
        return a.fullName.localeCompare(b.fullName);
      });

    // Prediction is strictly individual-only (never pools different students) and assessment-only (no exams mixed in)
    const prediction = filters.studentUserId
      ? computeLinearTrendPrediction(individualAssessmentPoints, thresholdNum)
      : buildCohortPredictionUnavailable();

    const totalEvaluations = passedCount + belowThresholdCount;

    // Strip internal helper Set before returning topicPerformance
    const publicTopicPerformance = topicPerformance.map(
      ({ _belowThresholdStudentIds: _omit, ...rest }) => rest,
    );

    return {
      scope: {
        schoolId,
        role: isTeacher
          ? 'TEACHER'
          : superAdmin
            ? 'SUPER_ADMIN'
            : isCoordinatorFor(actor, schoolId)
              ? 'COORDINATOR'
              : 'SCHOOL_ADMIN',
        filters: {
          syllabusVersionId: filters.syllabusVersionId ?? null,
          subjectId: filters.subjectId ?? null,
          sectionId: filters.sectionId ?? null,
          studentUserId: filters.studentUserId ?? null,
        },
        studentCount: cohortStudentIds.length,
        sectionCount: cohortSectionIds.length,
        subjectCount: cohortSubjectIds.length,
        policy: {
          thresholdPercent: thresholdStr,
          operator: 'GT' as const,
          attemptPolicy,
        },
      },
      dataAvailability: {
        hasAssessments: totalEvaluations > 0,
        hasAttendance: totalAttendance > 0,
        hasLearningProgress:
          filteredTopicProgress.length > 0 ||
          filteredVideoProgress.length > 0 ||
          filteredMaterialProgress.length > 0 ||
          courseCompletionRows.length > 0,
        hasExaminations: filteredExamSessions.length > 0,
      },
      kpis: {
        averageScorePercent: averageDecimalDown(allPercents),
        strictPassRatePercent: formatCountRate(passedCount, totalEvaluations),
        totalEvaluations,
        passedCount,
        belowThresholdCount,
        pendingTeacherSelectionCount,
        attendanceRatePercent,
        examSessionAvgPercent,
        activeInterventionsCount,
      },
      scoreDistribution: bucketLabels.map((label, idx) => ({
        label,
        count: bucketCounts[idx] ?? 0,
        isPassing: idx >= 3,
      })),
      subjectPerformance,
      topicPerformance: publicTopicPerformance,
      weakSubjects: subjectPerformance.filter((s) => s.isWeak),
      weakTopics: publicTopicPerformance.filter((t) => t.isWeak),
      attendanceBreakdown: {
        present: presentCount,
        absent: absentCount,
        late: lateCount,
        excused: excusedCount,
        total: totalAttendance,
        sessionsCount: attendanceSessionIds.size,
        ratePercent: attendanceRatePercent,
        byDate: attendanceByDate,
      },
      learningProgress: {
        topicsAccessed: filteredTopicProgress.length,
        notesViewedCount,
        videoCompletedCount,
        videosTracked: filteredVideoProgress.length,
        videosCompleted: completedVideos,
        avgVideoCompletionPercent,
        materialsTracked: filteredMaterialProgress.length,
        avgMaterialCompletionPercent,
        coursesTracked: courseCompletionRows.length,
        coursesCompleted,
        videoCompletionCountedAsMastery: false as const,
        note: 'Video and reading completion measure engagement only and are never counted as mastery.',
      },
      examSummary: {
        totalSubmittedSessions: filteredExamSessions.length,
        avgPercentage: examSessionAvgPercent,
        passedCount: examPassedCount,
        failedCount: examFailedCount,
        weakTopics: Array.from(examWeakTopicCountsByName.entries())
          .map(([topic, count]) => ({ topic, count }))
          .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.topic.localeCompare(b.topic)))
          .slice(0, 10),
      },
      revisionSuggestions,
      prediction,
      students,
      filterOptions: {
        syllabi: syllabusRows.map((s) => ({
          id: s.id,
          title: s.title,
          subjectId: s.subjectId,
          subjectName: s.subject.name,
        })),
        subjects: Array.from(allowedSubjectMap.values()).sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
        sections: Array.from(allowedSectionMap.values()).sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
        students: Array.from(allowedStudentMap.values()).sort((a, b) =>
          a.fullName.localeCompare(b.fullName),
        ),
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

    return { downloadUrl: `/api/v1/exports/downloads/${token}`, expiresAt: exp.expiresAt.toISOString() };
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
    await this.assertTeacherAllocatedToStudent(actor, schoolId, input.studentUserId, input.subjectId);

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
    input: { status?: InterventionStatus; outcome?: string; internalNotes?: string; dueAt?: string },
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
    await this.assertTeacherAllocatedToStudent(actor, schoolId, input.studentUserId, input.subjectId);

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
          vivaMarks: input.vivaMarks !== undefined ? new Prisma.Decimal(input.vivaMarks) : rec.vivaMarks,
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
          visibility: { in: [PortfolioVisibility.TEACHER_VISIBLE, PortfolioVisibility.PARENT_VISIBLE] },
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
    return { uploadUrl: `/api/v1/portfolios/uploads/${rawToken}`, expiresAt: expiresAt.toISOString() };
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
