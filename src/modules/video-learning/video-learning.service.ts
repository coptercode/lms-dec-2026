import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import {
  GuardianLinkStatus,
  RoleCode,
  VideoLectureStatus,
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
import type { StorageAdapter } from '../../shared/storage/storage.js';

export interface RequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface MarkerItem {
  timestampSeconds: number;
  label: string;
  type?: 'CHAPTER' | 'TOPIC' | 'CONCEPT';
}

export interface ResourceItem {
  title: string;
  type: 'PDF' | 'ANIMATION' | 'DIAGRAM' | 'WORKSHEET' | 'LINK';
  url: string;
}

export interface CreateLectureInput {
  schoolId?: string;
  courseId?: string;
  subjectId?: string;
  unitTitle?: string;
  chapterOrder?: number;
  chapterTitle?: string;
  topicTitle?: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  subtitleUrl?: string;
  durationSeconds?: number;
  completionThresholdPercent?: number;
  displayOrder?: number;
  status?: VideoLectureStatus;
  scheduledAt?: string;
  keyConcepts?: string[];
  formulas?: string[];
  summary?: string;
  markers?: MarkerItem[];
  resources?: ResourceItem[];
  sectionIds?: string[];
}

export type UpdateLectureInput = Partial<CreateLectureInput>;

function resolveSchoolId(auth: AuthContext, requested?: string): string {
  if (isSuperAdmin(auth)) {
    const sid = requested ?? auth.schoolId;
    if (!sid) throw new BadRequestError('schoolId is required');
    return sid;
  }
  if (!auth.schoolId) {
    throw new ForbiddenError('School membership is required to access learning content');
  }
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

function computeStreakDays(dates: Date[]): number {
  if (dates.length === 0) return 0;
  const uniqueDays = new Set(
    dates.map((d) => {
      const y = String(d.getFullYear());
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }),
  );
  let streak = 0;
  const cursor = new Date();
  // Allow streak to continue if user watched today or yesterday
  const todayKey = `${String(cursor.getFullYear())}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
  if (!uniqueDays.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  for (;;) {
    const key = `${String(cursor.getFullYear())}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    if (!uniqueDays.has(key)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export class VideoLearningService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly storage: StorageAdapter,
  ) {}

  async listLectures(
    auth: AuthContext,
    filters: {
      schoolId?: string;
      courseId?: string;
      subjectId?: string;
      status?: VideoLectureStatus;
      search?: string;
    },
  ) {
    const schoolId = resolveSchoolId(auth, filters.schoolId);
    const staff = isStaff(auth, schoolId);

    const lectures = await this.prisma.videoLecture.findMany({
      where: {
        schoolId,
        ...(staff ? (filters.status ? { status: filters.status } : {}) : { status: VideoLectureStatus.PUBLISHED }),
        ...(filters.courseId ? { courseId: filters.courseId } : {}),
        ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
        ...(filters.search
          ? {
              OR: [
                { title: { contains: filters.search, mode: 'insensitive' } },
                { chapterTitle: { contains: filters.search, mode: 'insensitive' } },
                { topicTitle: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        creator: { select: { id: true, fullName: true } },
        course: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
        _count: { select: { questions: true, doubts: true } },
      },
      orderBy: [{ chapterOrder: 'asc' }, { displayOrder: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });

    const progressMap = new Map<string, { lastPositionSeconds: number; completionPercent: number; isCompleted: boolean; watchedSeconds: number }>();
    if (!staff || hasRole(auth, RoleCode.STUDENT)) {
      const progressRows = await this.prisma.videoProgress.findMany({
        where: {
          schoolId,
          studentUserId: auth.userId,
          lectureId: { in: lectures.map((l) => l.id) },
        },
      });
      for (const p of progressRows) {
        progressMap.set(p.lectureId, {
          lastPositionSeconds: p.lastPositionSeconds,
          completionPercent: p.completionPercent,
          isCompleted: p.isCompleted,
          watchedSeconds: p.watchedSeconds,
        });
      }
    }

    return {
      items: lectures.map((l) => ({
        ...l,
        hasUploadedVideo: Boolean(l.storageKey),
        streamUrl: l.storageKey ? `/api/v1/video-learning/stream/${l.id}` : l.videoUrl,
        progress: progressMap.get(l.id) ?? null,
      })),
    };
  }

  async getStudentDashboard(auth: AuthContext) {
    const schoolId = resolveSchoolId(auth);

    const [lectures, progressRows, upcomingLiveClasses] = await Promise.all([
      this.prisma.videoLecture.findMany({
        where: { schoolId, status: VideoLectureStatus.PUBLISHED },
        include: {
          creator: { select: { id: true, fullName: true } },
          course: { select: { id: true, code: true, name: true } },
          subject: { select: { id: true, code: true, name: true } },
          _count: { select: { questions: true } },
        },
        orderBy: [{ chapterOrder: 'asc' }, { displayOrder: 'asc' }],
        take: 100,
      }),
      this.prisma.videoProgress.findMany({
        where: { schoolId, studentUserId: auth.userId },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.liveClass
        .findMany({
          where: {
            schoolId,
            scheduledStartAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
          },
          include: {
            teacher: { select: { fullName: true } },
          },
          orderBy: { scheduledStartAt: 'asc' },
          take: 5,
        })
        .catch(() => []),
    ]);

    const progressMap = new Map(progressRows.map((p) => [p.lectureId, p]));
    const enriched = lectures.map((l) => ({
      ...l,
      hasUploadedVideo: Boolean(l.storageKey),
      streamUrl: l.storageKey ? `/api/v1/video-learning/stream/${l.id}` : l.videoUrl,
      progress: progressMap.get(l.id) ?? null,
    }));

    const continueLearning = enriched
      .filter((l) => l.progress && !l.progress.isCompleted && l.progress.lastPositionSeconds > 0)
      .sort((a, b) => (b.progress?.updatedAt.getTime() ?? 0) - (a.progress?.updatedAt.getTime() ?? 0))
      .slice(0, 6);

    const recentlyWatched = enriched
      .filter((l) => l.progress)
      .sort((a, b) => (b.progress?.updatedAt.getTime() ?? 0) - (a.progress?.updatedAt.getTime() ?? 0))
      .slice(0, 6);

    const completedLessons = enriched.filter((l) => l.progress?.isCompleted);

    // Real recommendations: incomplete/unstarted lectures ordered next after user's recent progress
    const recommended = enriched
      .filter((l) => !l.progress?.isCompleted)
      .sort((a, b) => {
        const aStarted = a.progress && a.progress.completionPercent > 0 ? 0 : 1;
        const bStarted = b.progress && b.progress.completionPercent > 0 ? 0 : 1;
        if (aStarted !== bStarted) return aStarted - bStarted;
        if (a.chapterOrder !== b.chapterOrder) return a.chapterOrder - b.chapterOrder;
        return a.displayOrder - b.displayOrder;
      })
      .slice(0, 6);

    const totalWatchedSeconds = progressRows.reduce((sum, p) => sum + p.watchedSeconds, 0);
    const avgCompletionPercent =
      lectures.length > 0
        ? Math.round(
            enriched.reduce((sum, l) => sum + (l.progress?.completionPercent ?? 0), 0) /
              lectures.length,
          )
        : 0;

    return {
      stats: {
        totalLectures: lectures.length,
        startedCount: progressRows.length,
        completedCount: completedLessons.length,
        totalWatchMinutes: Math.round(totalWatchedSeconds / 60),
        avgCompletionPercent,
        streakDays: computeStreakDays(progressRows.map((p) => p.updatedAt)),
      },
      continueLearning,
      recentlyWatched,
      recommended,
      completedLessons,
      allLectures: enriched,
      upcomingLiveClasses,
    };
  }

  async getLectureDetail(auth: AuthContext, lectureId: string) {
    const schoolId = resolveSchoolId(auth);
    const staff = isStaff(auth, schoolId);

    const lecture = await this.prisma.videoLecture.findFirst({
      where: { id: lectureId, schoolId },
      include: {
        creator: { select: { id: true, fullName: true } },
        course: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
        questions: { orderBy: { timestampSeconds: 'asc' } },
      },
    });
    if (!lecture) throw new NotFoundError('Video lecture not found');
    if (!staff && lecture.status !== VideoLectureStatus.PUBLISHED) {
      throw new ForbiddenError('This lecture is not yet published');
    }

    const [progress, bookmarks, notes, doubts, siblings] = await Promise.all([
      this.prisma.videoProgress.findUnique({
        where: { lectureId_studentUserId: { lectureId, studentUserId: auth.userId } },
      }),
      this.prisma.lectureBookmark.findMany({
        where: { schoolId, lectureId, userId: auth.userId },
        orderBy: { timestampSeconds: 'asc' },
      }),
      this.prisma.lectureNote.findMany({
        where: { schoolId, lectureId, userId: auth.userId },
        orderBy: { timestampSeconds: 'asc' },
      }),
      this.prisma.lectureDoubt.findMany({
        where: {
          schoolId,
          lectureId,
          ...(staff ? {} : { studentUserId: auth.userId }),
        },
        include: {
          student: { select: { fullName: true } },
          answeredBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.videoLecture.findMany({
        where: {
          schoolId,
          ...(staff ? {} : { status: VideoLectureStatus.PUBLISHED }),
          ...(lecture.courseId ? { courseId: lecture.courseId } : {}),
        },
        select: { id: true, title: true, chapterOrder: true, displayOrder: true, durationSeconds: true },
        orderBy: [{ chapterOrder: 'asc' }, { displayOrder: 'asc' }],
      }),
    ]);

    const answeredMap = ((progress?.answeredQuestionsJson ?? {}) as Record<string, { selectedIndex: number; correct: boolean }>);
    const currentIdx = siblings.findIndex((s) => s.id === lecture.id);

    return {
      lecture: {
        ...lecture,
        hasUploadedVideo: Boolean(lecture.storageKey),
        streamUrl: lecture.storageKey ? `/api/v1/video-learning/stream/${lecture.id}` : lecture.videoUrl,
        questions: lecture.questions.map((q) => ({
          id: q.id,
          timestampSeconds: q.timestampSeconds,
          questionText: q.questionText,
          options: q.optionsJson as string[],
          points: q.points,
          ...(staff || answeredMap[q.id]
            ? { correctOptionIndex: q.correctOptionIndex, explanation: q.explanation }
            : {}),
          answered: answeredMap[q.id] ?? null,
        })),
      },
      progress,
      bookmarks,
      notes,
      doubts,
      prevLecture: currentIdx > 0 ? siblings[currentIdx - 1] ?? null : null,
      nextLecture: currentIdx >= 0 && currentIdx < siblings.length - 1 ? siblings[currentIdx + 1] ?? null : null,
    };
  }

  async createLecture(auth: AuthContext, input: CreateLectureInput, meta: RequestMeta) {
    const schoolId = resolveSchoolId(auth, input.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can create video lectures');
    }

    const status = input.status ?? VideoLectureStatus.DRAFT;
    const now = new Date();
    const lecture = await this.prisma.$transaction(async (tx) => {
      const created = await tx.videoLecture.create({
        data: {
          schoolId,
          createdById: auth.userId,
          courseId: input.courseId ?? null,
          subjectId: input.subjectId ?? null,
          unitTitle: input.unitTitle ?? 'Unit 1',
          chapterOrder: input.chapterOrder ?? 1,
          chapterTitle: input.chapterTitle ?? 'Chapter 1',
          topicTitle: input.topicTitle ?? 'Core Concept',
          title: input.title.trim(),
          description: input.description ?? '',
          thumbnailUrl: input.thumbnailUrl ?? null,
          videoUrl: input.videoUrl ?? null,
          subtitleUrl: input.subtitleUrl ?? null,
          durationSeconds: input.durationSeconds ?? 0,
          completionThresholdPercent: input.completionThresholdPercent ?? 85,
          displayOrder: input.displayOrder ?? 1,
          status,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          publishedAt: status === VideoLectureStatus.PUBLISHED ? now : null,
          keyConcepts: input.keyConcepts ?? [],
          formulas: input.formulas ?? [],
          summary: input.summary ?? '',
          markersJson: (input.markers ?? []) as unknown as Prisma.InputJsonValue,
          resourcesJson: (input.resources ?? []) as unknown as Prisma.InputJsonValue,
          sectionIds: input.sectionIds ?? [],
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'VIDEO_LECTURE_CREATED',
        entityType: 'VideoLecture',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { title: created.title, status: created.status },
      });

      return created;
    });

    return { lecture };
  }

  async updateLecture(
    auth: AuthContext,
    lectureId: string,
    input: UpdateLectureInput,
    meta: RequestMeta,
  ) {
    const existing = await this.prisma.videoLecture.findUnique({ where: { id: lectureId } });
    if (!existing) throw new NotFoundError('Video lecture not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to edit this lecture');
    }

    const lecture = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.videoLecture.update({
        where: { id: lectureId },
        data: {
          ...(input.courseId !== undefined ? { courseId: input.courseId } : {}),
          ...(input.subjectId !== undefined ? { subjectId: input.subjectId } : {}),
          ...(input.unitTitle !== undefined ? { unitTitle: input.unitTitle } : {}),
          ...(input.chapterOrder !== undefined ? { chapterOrder: input.chapterOrder } : {}),
          ...(input.chapterTitle !== undefined ? { chapterTitle: input.chapterTitle } : {}),
          ...(input.topicTitle !== undefined ? { topicTitle: input.topicTitle } : {}),
          ...(input.title !== undefined ? { title: input.title.trim() } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.thumbnailUrl !== undefined ? { thumbnailUrl: input.thumbnailUrl } : {}),
          ...(input.videoUrl !== undefined ? { videoUrl: input.videoUrl } : {}),
          ...(input.subtitleUrl !== undefined ? { subtitleUrl: input.subtitleUrl } : {}),
          ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
          ...(input.completionThresholdPercent !== undefined
            ? { completionThresholdPercent: input.completionThresholdPercent }
            : {}),
          ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
          ...(input.status !== undefined
            ? {
                status: input.status,
                ...(input.status === VideoLectureStatus.PUBLISHED && !existing.publishedAt
                  ? { publishedAt: new Date() }
                  : {}),
              }
            : {}),
          ...(input.scheduledAt !== undefined
            ? { scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null }
            : {}),
          ...(input.keyConcepts !== undefined ? { keyConcepts: input.keyConcepts } : {}),
          ...(input.formulas !== undefined ? { formulas: input.formulas } : {}),
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          ...(input.markers !== undefined
            ? { markersJson: input.markers as unknown as Prisma.InputJsonValue }
            : {}),
          ...(input.resources !== undefined
            ? { resourcesJson: input.resources as unknown as Prisma.InputJsonValue }
            : {}),
          ...(input.sectionIds !== undefined ? { sectionIds: input.sectionIds } : {}),
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'VIDEO_LECTURE_UPDATED',
        entityType: 'VideoLecture',
        entityId: updated.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { status: updated.status },
      });

      return updated;
    });

    return { lecture };
  }

  async reorderLectures(auth: AuthContext, orderedIds: string[]) {
    const schoolId = resolveSchoolId(auth);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to reorder lectures');
    }

    await this.prisma.$transaction(
      orderedIds.map((id, idx) =>
        this.prisma.videoLecture.updateMany({
          where: { id, schoolId },
          data: { displayOrder: idx + 1 },
        }),
      ),
    );
    return { reordered: orderedIds.length };
  }

  async uploadVideoFile(
    auth: AuthContext,
    lectureId: string,
    mimeType: string,
    buffer: Buffer,
  ) {
    const existing = await this.prisma.videoLecture.findUnique({ where: { id: lectureId } });
    if (!existing) throw new NotFoundError('Video lecture not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to upload video content');
    }
    if (buffer.length === 0) {
      throw new BadRequestError('Empty file upload');
    }
    if (mimeType !== 'video/mp4') {
      throw new BadRequestError('Only MP4 video uploads are currently supported');
    }

    const storageKey = this.storage.generateStorageKey(`schools/${schoolId}/videos`, lectureId, mimeType);
    await this.storage.writeObject(storageKey, buffer);

    const updated = await this.prisma.videoLecture.update({
      where: { id: lectureId },
      data: {
        storageKey,
        mimeType,
        videoUrl: null,
      },
    });
    return {
      lecture: {
        ...updated,
        streamUrl: `/api/v1/video-learning/stream/${updated.id}`,
      },
    };
  }

  async getStreamBuffer(auth: AuthContext, lectureId: string) {
    const schoolId = resolveSchoolId(auth);
    const staff = isStaff(auth, schoolId);
    const lecture = await this.prisma.videoLecture.findFirst({
      where: { id: lectureId, schoolId },
      select: { id: true, storageKey: true, mimeType: true, status: true },
    });
    if (!lecture || !lecture.storageKey) throw new NotFoundError('Video file not found');
    if (!staff && lecture.status !== VideoLectureStatus.PUBLISHED) {
      throw new ForbiddenError('Video is not published');
    }
    const data = await this.storage.readObject(lecture.storageKey);
    return { data, mimeType: lecture.mimeType ?? 'video/mp4' };
  }

  async saveProgress(
    auth: AuthContext,
    lectureId: string,
    input: { lastPositionSeconds: number; watchedSeconds: number; totalDurationSeconds: number; completedReplay?: boolean },
  ) {
    const schoolId = resolveSchoolId(auth);
    const lecture = await this.prisma.videoLecture.findFirst({
      where: { id: lectureId, schoolId },
      select: { id: true, durationSeconds: true, completionThresholdPercent: true },
    });
    if (!lecture) throw new NotFoundError('Video lecture not found');

    const totalDuration = Math.max(input.totalDurationSeconds, lecture.durationSeconds, 1);
    const existing = await this.prisma.videoProgress.findUnique({
      where: { lectureId_studentUserId: { lectureId, studentUserId: auth.userId } },
    });

    const watchedSeconds = Math.max(existing?.watchedSeconds ?? 0, Math.round(input.watchedSeconds));
    const completionPercent = Math.min(100, Math.round((watchedSeconds / totalDuration) * 100));
    const meetsThreshold = completionPercent >= lecture.completionThresholdPercent;
    const isCompleted = existing?.isCompleted ?? meetsThreshold;
    const now = new Date();

    const progress = await this.prisma.videoProgress.upsert({
      where: { lectureId_studentUserId: { lectureId, studentUserId: auth.userId } },
      update: {
        lastPositionSeconds: Math.round(input.lastPositionSeconds),
        watchedSeconds,
        totalDurationSeconds: totalDuration,
        completionPercent,
        isCompleted,
        completedAt: existing?.completedAt ?? (isCompleted ? now : null),
        ...(input.completedReplay ? { replayCount: { increment: 1 } } : {}),
      },
      create: {
        schoolId,
        lectureId,
        studentUserId: auth.userId,
        lastPositionSeconds: Math.round(input.lastPositionSeconds),
        watchedSeconds,
        totalDurationSeconds: totalDuration,
        completionPercent,
        isCompleted,
        completedAt: isCompleted ? now : null,
        replayCount: input.completedReplay ? 1 : 0,
      },
    });

    return { progress };
  }

  async addQuestion(
    auth: AuthContext,
    lectureId: string,
    input: {
      timestampSeconds: number;
      questionText: string;
      options: string[];
      correctOptionIndex: number;
      explanation?: string;
      points?: number;
    },
  ) {
    const lecture = await this.prisma.videoLecture.findUnique({ where: { id: lectureId } });
    if (!lecture) throw new NotFoundError('Video lecture not found');
    const schoolId = resolveSchoolId(auth, lecture.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to add interactive questions');
    }
    if (input.correctOptionIndex < 0 || input.correctOptionIndex >= input.options.length) {
      throw new BadRequestError('correctOptionIndex is out of bounds');
    }

    const question = await this.prisma.interactiveQuestion.create({
      data: {
        schoolId,
        lectureId,
        timestampSeconds: input.timestampSeconds,
        questionText: input.questionText.trim(),
        optionsJson: input.options,
        correctOptionIndex: input.correctOptionIndex,
        explanation: input.explanation ?? '',
        points: input.points ?? 1,
      },
    });
    return { question };
  }

  async answerQuestion(
    auth: AuthContext,
    lectureId: string,
    questionId: string,
    selectedIndex: number,
  ) {
    const schoolId = resolveSchoolId(auth);
    const question = await this.prisma.interactiveQuestion.findFirst({
      where: { id: questionId, lectureId, schoolId },
    });
    if (!question) throw new NotFoundError('Interactive question not found');

    const correct = selectedIndex === question.correctOptionIndex;

    const existing = await this.prisma.videoProgress.findUnique({
      where: { lectureId_studentUserId: { lectureId, studentUserId: auth.userId } },
    });
    const currentAnswers = ((existing?.answeredQuestionsJson ?? {}) as Record<string, { selectedIndex: number; correct: boolean }>);
    currentAnswers[questionId] = { selectedIndex, correct };

    await this.prisma.videoProgress.upsert({
      where: { lectureId_studentUserId: { lectureId, studentUserId: auth.userId } },
      update: { answeredQuestionsJson: currentAnswers },
      create: {
        schoolId,
        lectureId,
        studentUserId: auth.userId,
        answeredQuestionsJson: currentAnswers,
      },
    });

    return {
      correct,
      correctOptionIndex: question.correctOptionIndex,
      explanation: question.explanation,
      pointsEarned: correct ? question.points : 0,
    };
  }

  async deleteQuestion(auth: AuthContext, questionId: string) {
    const q = await this.prisma.interactiveQuestion.findUnique({ where: { id: questionId } });
    if (!q) throw new NotFoundError('Question not found');
    const schoolId = resolveSchoolId(auth, q.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to delete question');
    }
    await this.prisma.interactiveQuestion.delete({ where: { id: questionId } });
    return { deleted: true };
  }

  async addBookmark(auth: AuthContext, lectureId: string, timestampSeconds: number, label: string) {
    const schoolId = resolveSchoolId(auth);
    const bookmark = await this.prisma.lectureBookmark.create({
      data: { schoolId, lectureId, userId: auth.userId, timestampSeconds: Math.round(timestampSeconds), label: label.trim() },
    });
    return { bookmark };
  }

  async deleteBookmark(auth: AuthContext, bookmarkId: string) {
    const b = await this.prisma.lectureBookmark.findUnique({ where: { id: bookmarkId } });
    if (!b || b.userId !== auth.userId) throw new NotFoundError('Bookmark not found');
    await this.prisma.lectureBookmark.delete({ where: { id: bookmarkId } });
    return { deleted: true };
  }

  async addNote(auth: AuthContext, lectureId: string, timestampSeconds: number, content: string) {
    const schoolId = resolveSchoolId(auth);
    const note = await this.prisma.lectureNote.create({
      data: { schoolId, lectureId, userId: auth.userId, timestampSeconds: Math.round(timestampSeconds), content: content.trim() },
    });
    return { note };
  }

  async deleteNote(auth: AuthContext, noteId: string) {
    const n = await this.prisma.lectureNote.findUnique({ where: { id: noteId } });
    if (!n || n.userId !== auth.userId) throw new NotFoundError('Note not found');
    await this.prisma.lectureNote.delete({ where: { id: noteId } });
    return { deleted: true };
  }

  async askDoubt(auth: AuthContext, lectureId: string, timestampSeconds: number, question: string) {
    const schoolId = resolveSchoolId(auth);
    const doubt = await this.prisma.lectureDoubt.create({
      data: { schoolId, lectureId, studentUserId: auth.userId, timestampSeconds: Math.round(timestampSeconds), question: question.trim() },
      include: { student: { select: { fullName: true } } },
    });
    return { doubt };
  }

  async answerDoubt(auth: AuthContext, doubtId: string, answer: string) {
    const d = await this.prisma.lectureDoubt.findUnique({ where: { id: doubtId } });
    if (!d) throw new NotFoundError('Doubt not found');
    const schoolId = resolveSchoolId(auth, d.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can answer doubts');
    }
    const updated = await this.prisma.lectureDoubt.update({
      where: { id: doubtId },
      data: { answer: answer.trim(), answeredById: auth.userId, answeredAt: new Date() },
      include: { student: { select: { fullName: true } }, answeredBy: { select: { fullName: true } } },
    });
    return { doubt: updated };
  }

  async getParentChildSummary(auth: AuthContext, studentUserId: string) {
    const schoolId = resolveSchoolId(auth);
    const link = await this.prisma.guardianLink.findFirst({
      where: {
        schoolId,
        guardianUserId: auth.userId,
        studentUserId,
        status: GuardianLinkStatus.APPROVED,
      },
      include: {
        consents: { where: { granted: true, revokedAt: null }, take: 1 },
      },
    });
    if (!link || link.consents.length === 0) {
      throw new ForbiddenError('You do not have verified guardian access to this student');
    }

    const [lectures, progressRows] = await Promise.all([
      this.prisma.videoLecture.findMany({
        where: { schoolId, status: VideoLectureStatus.PUBLISHED },
        include: { subject: { select: { name: true } }, course: { select: { name: true } } },
      }),
      this.prisma.videoProgress.findMany({
        where: { schoolId, studentUserId },
        include: { lecture: { select: { id: true, title: true, chapterTitle: true, subject: { select: { name: true } } } } },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    const completedCount = progressRows.filter((p) => p.isCompleted).length;
    const totalWatchMinutes = Math.round(progressRows.reduce((s, p) => s + p.watchedSeconds, 0) / 60);
    const avgCompletion =
      lectures.length > 0
        ? Math.round(progressRows.reduce((s, p) => s + p.completionPercent, 0) / lectures.length)
        : 0;

    return {
      studentUserId,
      stats: {
        totalAvailableLectures: lectures.length,
        lessonsWatched: progressRows.length,
        completedLessons: completedCount,
        totalWatchMinutes,
        avgCompletionPercent: avgCompletion,
        streakDays: computeStreakDays(progressRows.map((p) => p.updatedAt)),
      },
      recentlyWatched: progressRows.slice(0, 6).map((p) => ({
        lectureId: p.lectureId,
        title: p.lecture.title,
        chapterTitle: p.lecture.chapterTitle,
        subjectName: p.lecture.subject?.name ?? 'General',
        completionPercent: p.completionPercent,
        isCompleted: p.isCompleted,
        updatedAt: p.updatedAt,
      })),
    };
  }

  async getAdminOverview(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveSchoolId(auth, requestedSchoolId);
    if (!isSuperAdmin(auth) && !isSchoolAdminFor(auth, schoolId)) {
      throw new ForbiddenError('Only school administrators can view content overview');
    }

    const [totalLectures, publishedLectures, draftLectures, totalProgressRows, completedRows, pendingDoubts] =
      await Promise.all([
        this.prisma.videoLecture.count({ where: { schoolId } }),
        this.prisma.videoLecture.count({ where: { schoolId, status: VideoLectureStatus.PUBLISHED } }),
        this.prisma.videoLecture.count({ where: { schoolId, status: VideoLectureStatus.DRAFT } }),
        this.prisma.videoProgress.count({ where: { schoolId } }),
        this.prisma.videoProgress.count({ where: { schoolId, isCompleted: true } }),
        this.prisma.lectureDoubt.count({ where: { schoolId, answeredAt: null } }),
      ]);

    return {
      totalLectures,
      publishedLectures,
      draftLectures,
      totalViews: totalProgressRows,
      completedViews: completedRows,
      completionRate: totalProgressRows > 0 ? Math.round((completedRows / totalProgressRows) * 100) : 0,
      pendingDoubts,
    };
  }
}
