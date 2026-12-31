import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  GuardianLinkStatus,
  RoleCode,
  StudyMaterialCategory,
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
import { assertSubjectAllowedForGrade } from '../subjects/grade-subjects.service.js';

export interface RequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface CreateMaterialInput {
  schoolId?: string;
  courseId?: string | null;
  gradeLevel?: number | null;
  subjectName: string;
  chapterOrder?: number;
  chapterTitle?: string;
  topicTitle?: string;
  title: string;
  description?: string;
  category?: StudyMaterialCategory;
  author?: string | null;
  publisher?: string | null;
  edition?: string | null;
  coverImageUrl?: string | null;
  fileUrl?: string | null;
  pageCount?: number;
  textContent?: string;
  allowDownload?: boolean;
  completionThresholdPercent?: number;
  status?: string;
}

function resolveSchoolId(auth: AuthContext, requested?: string): string {
  if (isSuperAdmin(auth)) {
    const sid = requested ?? auth.schoolId;
    if (!sid) throw new BadRequestError('schoolId is required');
    return sid;
  }
  if (!auth.schoolId) throw new ForbiddenError('School membership is required');
  if (requested && requested !== auth.schoolId) {
    throw new ForbiddenError('Cross-school library access is forbidden', {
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

export class LibraryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly storage: StorageAdapter,
  ) {}

  async listMaterials(
    auth: AuthContext,
    filters: {
      schoolId?: string;
      gradeLevel?: number;
      subjectName?: string;
      category?: StudyMaterialCategory;
      search?: string;
      status?: string;
    },
  ) {
    const schoolId = resolveSchoolId(auth, filters.schoolId);
    const staff = isStaff(auth, schoolId);

    const items = await this.prisma.studyMaterial.findMany({
      where: {
        schoolId,
        ...(staff ? (filters.status ? { status: filters.status } : {}) : { status: 'PUBLISHED' }),
        ...(filters.gradeLevel ? { gradeLevel: filters.gradeLevel } : {}),
        ...(filters.subjectName
          ? { subjectName: { contains: filters.subjectName, mode: 'insensitive' } }
          : {}),
        ...(filters.category ? { category: filters.category } : {}),
        ...(filters.search
          ? {
              OR: [
                { title: { contains: filters.search, mode: 'insensitive' } },
                { subjectName: { contains: filters.search, mode: 'insensitive' } },
                { chapterTitle: { contains: filters.search, mode: 'insensitive' } },
                { author: { contains: filters.search, mode: 'insensitive' } },
                { description: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { createdBy: { select: { fullName: true } } },
      orderBy: [{ gradeLevel: 'asc' }, { chapterOrder: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });

    const progressRows = await this.prisma.materialReadingProgress.findMany({
      where: {
        schoolId,
        studentUserId: auth.userId,
        materialId: { in: items.map((m) => m.id) },
      },
    });
    const progressMap = new Map(progressRows.map((p) => [p.materialId, p]));

    return {
      items: items.map((m) => ({
        ...m,
        hasUploadedFile: Boolean(m.storageKey),
        accessUrl: m.storageKey ? `/api/v1/library/materials/${m.id}/file` : m.fileUrl,
        progress: progressMap.get(m.id) ?? null,
      })),
    };
  }

  async getMaterialDetail(auth: AuthContext, id: string) {
    const schoolId = resolveSchoolId(auth);
    const staff = isStaff(auth, schoolId);

    const material = await this.prisma.studyMaterial.findFirst({
      where: { id, schoolId },
      include: { createdBy: { select: { fullName: true } } },
    });
    if (!material) throw new NotFoundError('Study material not found');
    if (!staff && material.status !== 'PUBLISHED') {
      throw new ForbiddenError('This material is not published yet');
    }

    const [progress, bookmarks, notes] = await Promise.all([
      this.prisma.materialReadingProgress.findUnique({
        where: { materialId_studentUserId: { materialId: id, studentUserId: auth.userId } },
      }),
      this.prisma.materialBookmark.findMany({
        where: { schoolId, materialId: id, userId: auth.userId },
        orderBy: { pageNumber: 'asc' },
      }),
      this.prisma.personalStudyNote.findMany({
        where: { schoolId, materialId: id, userId: auth.userId },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return {
      material: {
        ...material,
        hasUploadedFile: Boolean(material.storageKey),
        accessUrl: material.storageKey ? `/api/v1/library/materials/${material.id}/file` : material.fileUrl,
      },
      progress,
      bookmarks,
      notes,
    };
  }

  async createMaterial(auth: AuthContext, input: CreateMaterialInput, meta: RequestMeta) {
    const schoolId = resolveSchoolId(auth, input.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can add study materials');
    }

    // Respect Grades 9–12 subject rules when gradeLevel is provided
    if (input.gradeLevel && [9, 10, 11, 12].includes(input.gradeLevel)) {
      assertSubjectAllowedForGrade(input.gradeLevel, input.subjectName, input.subjectName);
    }

    const material = await this.prisma.$transaction(async (tx) => {
      const created = await tx.studyMaterial.create({
        data: {
          schoolId,
          createdById: auth.userId,
          courseId: input.courseId ?? null,
          gradeLevel: input.gradeLevel ?? null,
          subjectName: input.subjectName.trim(),
          chapterOrder: input.chapterOrder ?? 1,
          chapterTitle: input.chapterTitle ?? 'Chapter 1',
          topicTitle: input.topicTitle ?? '',
          title: input.title.trim(),
          description: input.description ?? '',
          category: input.category ?? StudyMaterialCategory.STUDY_NOTES,
          author: input.author ?? null,
          publisher: input.publisher ?? null,
          edition: input.edition ?? null,
          coverImageUrl: input.coverImageUrl ?? null,
          fileUrl: input.fileUrl ?? null,
          pageCount: input.pageCount ?? 1,
          textContent: input.textContent ?? '',
          allowDownload: input.allowDownload ?? true,
          completionThresholdPercent: input.completionThresholdPercent ?? 85,
          status: input.status ?? 'PUBLISHED',
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'STUDY_MATERIAL_CREATED',
        entityType: 'StudyMaterial',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { title: created.title, category: created.category, gradeLevel: created.gradeLevel },
      });

      return created;
    });

    return { material };
  }

  async updateMaterial(auth: AuthContext, id: string, input: Partial<CreateMaterialInput>) {
    const existing = await this.prisma.studyMaterial.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Study material not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to edit this material');
    }

    const updated = await this.prisma.studyMaterial.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.allowDownload !== undefined ? { allowDownload: input.allowDownload } : {}),
        ...(input.textContent !== undefined ? { textContent: input.textContent } : {}),
        ...(input.pageCount !== undefined ? { pageCount: input.pageCount } : {}),
      },
    });
    return { material: updated };
  }

  async deleteMaterial(auth: AuthContext, id: string) {
    const existing = await this.prisma.studyMaterial.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Study material not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to delete this material');
    }
    if (existing.storageKey) {
      await this.storage.deleteObject(existing.storageKey).catch(() => null);
    }
    await this.prisma.studyMaterial.delete({ where: { id } });
    return { deleted: true };
  }

  async uploadMaterialFile(
    auth: AuthContext,
    id: string,
    mimeType: string,
    buffer: Buffer,
  ) {
    const existing = await this.prisma.studyMaterial.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Study material not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Not authorized to upload files');
    }
    if (!buffer || buffer.length === 0) throw new BadRequestError('Empty file upload');
    if (!['application/pdf', 'image/png', 'image/jpeg'].includes(mimeType)) {
      throw new BadRequestError('Allowed upload formats: PDF, PNG, JPEG');
    }

    const storageKey = this.storage.generateStorageKey(`schools/${schoolId}/library`, id, mimeType);
    await this.storage.writeObject(storageKey, buffer);

    const updated = await this.prisma.studyMaterial.update({
      where: { id },
      data: { storageKey, mimeType, fileSizeBytes: buffer.length, fileUrl: null },
    });
    return {
      material: { ...updated, accessUrl: `/api/v1/library/materials/${updated.id}/file` },
    };
  }

  async getMaterialFile(auth: AuthContext, id: string, download: boolean) {
    const schoolId = resolveSchoolId(auth);
    const staff = isStaff(auth, schoolId);
    const material = await this.prisma.studyMaterial.findFirst({
      where: { id, schoolId },
    });
    if (!material || !material.storageKey) throw new NotFoundError('File not found');
    if (!staff && material.status !== 'PUBLISHED') {
      throw new ForbiddenError('Material is not published');
    }
    if (download && !material.allowDownload && !staff) {
      throw new ForbiddenError('Downloads are disabled for this material');
    }
    const data = await this.storage.readObject(material.storageKey);
    return {
      data,
      mimeType: material.mimeType ?? 'application/pdf',
      title: material.title,
      allowDownload: material.allowDownload || staff,
    };
  }

  async saveReadingProgress(
    auth: AuthContext,
    materialId: string,
    input: { lastPage: number; totalPages: number; readingSeconds: number },
  ) {
    const schoolId = resolveSchoolId(auth);
    const material = await this.prisma.studyMaterial.findFirst({
      where: { id: materialId, schoolId },
      select: { id: true, pageCount: true, completionThresholdPercent: true },
    });
    if (!material) throw new NotFoundError('Study material not found');

    const totalPages = Math.max(input.totalPages, material.pageCount, 1);
    const lastPage = Math.max(1, Math.min(Math.round(input.lastPage), totalPages));
    const existing = await this.prisma.materialReadingProgress.findUnique({
      where: { materialId_studentUserId: { materialId, studentUserId: auth.userId } },
    });

    const readingSeconds = Math.max(existing?.readingSeconds ?? 0, Math.round(input.readingSeconds));
    const completionPercent = Math.min(100, Math.round((lastPage / totalPages) * 100));
    const isCompleted = Boolean(existing?.isCompleted || completionPercent >= material.completionThresholdPercent);
    const now = new Date();

    const progress = await this.prisma.materialReadingProgress.upsert({
      where: { materialId_studentUserId: { materialId, studentUserId: auth.userId } },
      update: {
        lastPage: Math.max(existing?.lastPage ?? 1, lastPage),
        totalPages,
        readingSeconds,
        completionPercent: Math.max(existing?.completionPercent ?? 0, completionPercent),
        isCompleted,
        completedAt: existing?.completedAt ?? (isCompleted ? now : null),
      },
      create: {
        schoolId,
        materialId,
        studentUserId: auth.userId,
        lastPage,
        totalPages,
        readingSeconds,
        completionPercent,
        isCompleted,
        completedAt: isCompleted ? now : null,
      },
    });
    return { progress };
  }

  async addBookmark(auth: AuthContext, materialId: string, pageNumber: number, label: string) {
    const schoolId = resolveSchoolId(auth);
    const bookmark = await this.prisma.materialBookmark.create({
      data: { schoolId, materialId, userId: auth.userId, pageNumber: Math.max(1, Math.round(pageNumber)), label: label.trim() },
    });
    return { bookmark };
  }

  async deleteBookmark(auth: AuthContext, bookmarkId: string) {
    const b = await this.prisma.materialBookmark.findUnique({ where: { id: bookmarkId } });
    if (!b || b.userId !== auth.userId) throw new NotFoundError('Bookmark not found');
    await this.prisma.materialBookmark.delete({ where: { id: bookmarkId } });
    return { deleted: true };
  }

  async listNotes(auth: AuthContext, search?: string) {
    const schoolId = resolveSchoolId(auth);
    const items = await this.prisma.personalStudyNote.findMany({
      where: {
        schoolId,
        userId: auth.userId,
        ...(search
          ? {
              OR: [
                { heading: { contains: search, mode: 'insensitive' } },
                { content: { contains: search, mode: 'insensitive' } },
                { subjectName: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    return { items };
  }

  async createNote(
    auth: AuthContext,
    input: { materialId?: string; subjectName?: string; chapterTitle?: string; heading: string; content: string },
  ) {
    const schoolId = resolveSchoolId(auth);
    const note = await this.prisma.personalStudyNote.create({
      data: {
        schoolId,
        userId: auth.userId,
        materialId: input.materialId ?? null,
        subjectName: input.subjectName?.trim() || 'General',
        chapterTitle: input.chapterTitle?.trim() || '',
        heading: input.heading.trim(),
        content: input.content.trim(),
      },
    });
    return { note };
  }

  async deleteNote(auth: AuthContext, noteId: string) {
    const n = await this.prisma.personalStudyNote.findUnique({ where: { id: noteId } });
    if (!n || n.userId !== auth.userId) throw new NotFoundError('Note not found');
    await this.prisma.personalStudyNote.delete({ where: { id: noteId } });
    return { deleted: true };
  }

  async getParentReadingSummary(auth: AuthContext, studentUserId: string) {
    const schoolId = resolveSchoolId(auth);
    const link = await this.prisma.guardianLink.findFirst({
      where: { schoolId, guardianUserId: auth.userId, studentUserId, status: GuardianLinkStatus.APPROVED },
      include: { consents: { where: { granted: true, revokedAt: null }, take: 1 } },
    });
    if (!link || link.consents.length === 0) {
      throw new ForbiddenError('No verified guardian access to this student');
    }

    const progressRows = await this.prisma.materialReadingProgress.findMany({
      where: { schoolId, studentUserId },
      include: { material: { select: { title: true, subjectName: true, category: true } } },
      orderBy: { updatedAt: 'desc' },
    });

    return {
      studentUserId,
      materialsOpened: progressRows.length,
      materialsCompleted: progressRows.filter((p) => p.isCompleted).length,
      totalReadingMinutes: Math.round(progressRows.reduce((s, p) => s + p.readingSeconds, 0) / 60),
      recentlyRead: progressRows.slice(0, 6),
    };
  }

  async getAdminOverview(auth: AuthContext, requestedSchoolId?: string) {
    const schoolId = resolveSchoolId(auth, requestedSchoolId);
    if (!isSuperAdmin(auth) && !isSchoolAdminFor(auth, schoolId)) {
      throw new ForbiddenError('Only school administrators can view library overview');
    }
    const [totalMaterials, publishedMaterials, booksCount, totalReads] = await Promise.all([
      this.prisma.studyMaterial.count({ where: { schoolId } }),
      this.prisma.studyMaterial.count({ where: { schoolId, status: 'PUBLISHED' } }),
      this.prisma.studyMaterial.count({
        where: {
          schoolId,
          category: { in: [StudyMaterialCategory.DIGITAL_TEXTBOOK, StudyMaterialCategory.REFERENCE_BOOK] },
        },
      }),
      this.prisma.materialReadingProgress.count({ where: { schoolId } }),
    ]);
    return { totalMaterials, publishedMaterials, booksCount, totalReads };
  }
}
