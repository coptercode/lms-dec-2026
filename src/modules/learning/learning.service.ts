import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  AllocationStatus,
  ContentStatus,
  EnrolmentStatus,
  ResourceType,
  RoleCode,
  ScanStatus,
  SelectionStatus,
  SyllabusStatus,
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
  isContentReviewer,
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
import type { RequestMeta } from '../identity/identity.service.js';
import { isChapterUnlockedForStudent } from '../assessment/assessment.service.js';

export class LearningService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
    private readonly storage: StorageAdapter,
    private readonly scanner: MalwareScanner,
  ) {}

  private async assertCanManageGlobal(actor: AuthContext, boardId: string): Promise<void> {
    if (actor.schoolId !== null) {
      throw new ForbiddenError('Only platform-level users may manage global content');
    }
    if (isSuperAdmin(actor)) return;
    if (isContentReviewer(actor)) {
      const assigned = await this.prisma.reviewerBoardAssignment.findUnique({
        where: { userId_boardId: { userId: actor.userId, boardId } },
      });
      if (assigned) return;
      throw new ForbiddenError('CONTENT_REVIEWER is not assigned to this board');
    }
    throw new ForbiddenError('Insufficient permissions for global content');
  }

  private async assertCanCreateContent(
    actor: AuthContext,
    scope: 'GLOBAL' | 'SCHOOL',
    boardId: string,
    topicKey: string,
  ): Promise<{ schoolId: string | null }> {
    if (scope === 'GLOBAL') {
      await this.assertCanManageGlobal(actor, boardId);
      return { schoolId: null };
    }

    if (!actor.schoolId) {
      throw new ForbiddenError('School scope required for school-owned content');
    }
    const schoolId = actor.schoolId;

    if (isSchoolAdminFor(actor, schoolId) || isCoordinatorFor(actor, schoolId)) {
      return { schoolId };
    }

    // Teachers may create content ONLY for subjects they are currently allocated to.
    if (hasRole(actor, RoleCode.TEACHER)) {
      const allocations = await this.prisma.teacherAllocation.findMany({
        where: {
          schoolId,
          teacherUserId: actor.userId,
          status: AllocationStatus.ACTIVE,
        },
        select: { subjectId: true },
      });
      const subjectIds = allocations.map((a) => a.subjectId);
      if (subjectIds.length === 0) {
        throw new ForbiddenError('Teacher has no active subject allocations');
      }

      const topicMatch = await this.prisma.topic.findFirst({
        where: {
          topicKey,
          syllabusVersion: {
            boardId,
            subjectId: { in: subjectIds },
          },
        },
        select: { id: true },
      });
      if (!topicMatch) {
        throw new ForbiddenError(
          'Teacher may only create content for topics in their currently allocated subjects',
        );
      }
      return { schoolId };
    }

    throw new ForbiddenError('Insufficient permissions to create school content');
  }

  private async assertCanApproveOrPublish(
    actor: AuthContext,
    content: { schoolId: string | null; boardId: string },
  ): Promise<void> {
    if (content.schoolId === null) {
      await this.assertCanManageGlobal(actor, content.boardId);
      return;
    }
    if (
      isSchoolAdminFor(actor, content.schoolId) ||
      isCoordinatorFor(actor, content.schoolId)
    ) {
      return;
    }
    throw new ForbiddenError(
      'Only same-school COORDINATOR or SCHOOL_ADMIN may approve or publish school content',
    );
  }

  private async assertCanEditDraft(
    actor: AuthContext,
    content: { schoolId: string | null; boardId: string; createdById: string; status: ContentStatus },
  ): Promise<void> {
    if (content.status !== ContentStatus.DRAFT) {
      throw new ConflictError(`Content in status ${content.status} cannot be edited`);
    }
    if (content.schoolId === null) {
      await this.assertCanManageGlobal(actor, content.boardId);
      return;
    }
    if (content.schoolId !== actor.schoolId) {
      throw new ForbiddenError('Cannot modify another school content');
    }
    if (
      content.createdById === actor.userId ||
      isSchoolAdminFor(actor, content.schoolId) ||
      isCoordinatorFor(actor, content.schoolId)
    ) {
      return;
    }
    throw new ForbiddenError('Insufficient permissions to edit this draft');
  }

  private async assertStudentCanAccessTopic(
    studentUserId: string,
    schoolId: string,
    topicKey: string,
  ): Promise<void> {
    const enrolments = await this.prisma.enrolment.findMany({
      where: {
        studentUserId,
        schoolId,
        status: EnrolmentStatus.ACTIVE,
      },
      include: {
        section: true,
        academicYear: true,
        subjectSelections: {
          where: { status: SelectionStatus.ACTIVE },
          select: { subjectId: true },
        },
      },
    });

    if (enrolments.length === 0) {
      throw new ForbiddenError('No active enrolment found for student');
    }

    for (const enr of enrolments) {
      const subjectIds = enr.subjectSelections.map((s) => s.subjectId);
      if (subjectIds.length === 0) continue;

      const match = await this.prisma.topic.findFirst({
        where: {
          topicKey,
          syllabusVersion: {
            status: SyllabusStatus.PUBLISHED,
            boardId: enr.section.boardId,
            classId: enr.section.classId,
            streamId: enr.section.streamId,
            medium: enr.section.medium,
            academicYearLabel: enr.academicYear.label,
            subjectId: { in: subjectIds },
          },
        },
        select: { id: true },
      });
      if (match) return;
    }

    throw new ForbiddenError('Topic is not in your enrolled, selected subjects');
  }

  // ---- Lessons ----

  async createLesson(
    actor: AuthContext,
    input: {
      boardId: string;
      topicKey: string;
      scope: 'GLOBAL' | 'SCHOOL';
      title: string;
      summary?: string;
      body: string;
    },
    meta: RequestMeta,
  ) {
    const { schoolId } = await this.assertCanCreateContent(
      actor,
      input.scope,
      input.boardId,
      input.topicKey,
    );

    return this.prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.create({
        data: {
          schoolId,
          boardId: input.boardId,
          topicKey: input.topicKey,
          title: input.title,
          summary: input.summary ?? null,
          body: input.body,
          status: ContentStatus.DRAFT,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'LESSON_CREATED',
        entityType: 'Lesson',
        entityId: lesson.id,
        requestId: meta.requestId,
      });
      return lesson;
    });
  }

  async updateLesson(
    actor: AuthContext,
    lessonId: string,
    input: { title?: string; summary?: string; body?: string },
  ) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!lesson) throw new NotFoundError('Lesson not found');
    await this.assertCanEditDraft(actor, lesson);

    return this.prisma.lesson.update({
      where: { id: lessonId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
      },
    });
  }

  async submitLessonForReview(actor: AuthContext, lessonId: string, meta: RequestMeta) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!lesson) throw new NotFoundError('Lesson not found');
    await this.assertCanEditDraft(actor, lesson);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.lesson.update({
        where: { id: lessonId },
        data: { status: ContentStatus.IN_REVIEW },
      });
      await writeAuditEvent(tx, {
        schoolId: lesson.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'LESSON_SUBMITTED_REVIEW',
        entityType: 'Lesson',
        entityId: lessonId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async approveLesson(actor: AuthContext, lessonId: string, meta: RequestMeta) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!lesson) throw new NotFoundError('Lesson not found');
    await this.assertCanApproveOrPublish(actor, lesson);

    if (lesson.status !== ContentStatus.IN_REVIEW) {
      throw new ConflictError(`Only IN_REVIEW lessons can be approved (current: ${lesson.status})`);
    }
    if (lesson.createdById === actor.userId) {
      throw new ForbiddenError('The author of a lesson cannot approve it');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.lesson.update({
        where: { id: lessonId },
        data: {
          status: ContentStatus.APPROVED,
          approvedById: actor.userId,
          approvedAt: new Date(),
        },
      });
      await writeAuditEvent(tx, {
        schoolId: lesson.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'LESSON_APPROVED',
        entityType: 'Lesson',
        entityId: lessonId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async publishLesson(actor: AuthContext, lessonId: string, meta: RequestMeta) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!lesson) throw new NotFoundError('Lesson not found');
    await this.assertCanApproveOrPublish(actor, lesson);

    if (lesson.status !== ContentStatus.APPROVED) {
      throw new ConflictError(`Only APPROVED lessons can be published (current: ${lesson.status})`);
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.lesson.updateMany({
        where: {
          lineageId: lesson.lineageId,
          id: { not: lesson.id },
          status: ContentStatus.PUBLISHED,
        },
        data: { status: ContentStatus.ARCHIVED, archivedAt: now },
      });

      const updated = await tx.lesson.update({
        where: { id: lessonId },
        data: {
          status: ContentStatus.PUBLISHED,
          publishedById: actor.userId,
          publishedAt: now,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: lesson.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'LESSON_PUBLISHED',
        entityType: 'Lesson',
        entityId: lessonId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async reviseLesson(actor: AuthContext, lessonId: string, meta: RequestMeta) {
    const source = await this.prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!source) throw new NotFoundError('Lesson not found');
    if (source.status !== ContentStatus.PUBLISHED && source.status !== ContentStatus.APPROVED) {
      throw new ConflictError('Only APPROVED or PUBLISHED lessons can be revised');
    }
    const scope = source.schoolId === null ? 'GLOBAL' : 'SCHOOL';
    await this.assertCanCreateContent(actor, scope, source.boardId, source.topicKey);

    const maxRow = await this.prisma.lesson.aggregate({
      where: { lineageId: source.lineageId },
      _max: { versionNumber: true },
    });
    const nextVersion = (maxRow._max.versionNumber ?? 0) + 1;

    return this.prisma.$transaction(async (tx) => {
      const revision = await tx.lesson.create({
        data: {
          lineageId: source.lineageId,
          versionNumber: nextVersion,
          previousVersionId: source.id,
          schoolId: source.schoolId,
          boardId: source.boardId,
          topicKey: source.topicKey,
          title: source.title,
          summary: source.summary,
          body: source.body,
          status: ContentStatus.DRAFT,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: source.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'LESSON_REVISED',
        entityType: 'Lesson',
        entityId: revision.id,
        metadata: { previousVersionId: source.id, versionNumber: nextVersion },
        requestId: meta.requestId,
      });
      return revision;
    });
  }

  // ---- Resources & Uploads ----

  async createResource(
    actor: AuthContext,
    input: {
      boardId: string;
      topicKey: string;
      lessonId?: string | null;
      scope: 'GLOBAL' | 'SCHOOL';
      title: string;
      resourceType: ResourceType;
      externalUrl?: string;
      copyrightOwner: string;
      license: string;
      licenseRef?: string;
    },
    meta: RequestMeta,
  ) {
    const { schoolId } = await this.assertCanCreateContent(
      actor,
      input.scope,
      input.boardId,
      input.topicKey,
    );

    const scanStatus =
      input.resourceType === ResourceType.LINK
        ? ScanStatus.NOT_APPLICABLE
        : ScanStatus.PENDING_UPLOAD;

    return this.prisma.$transaction(async (tx) => {
      const resource = await tx.resource.create({
        data: {
          schoolId,
          boardId: input.boardId,
          topicKey: input.topicKey,
          lessonId: input.lessonId ?? null,
          title: input.title,
          resourceType: input.resourceType,
          externalUrl: input.externalUrl ?? null,
          copyrightOwner: input.copyrightOwner,
          license: input.license,
          licenseRef: input.licenseRef ?? null,
          status: ContentStatus.DRAFT,
          scanStatus,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'RESOURCE_CREATED',
        entityType: 'Resource',
        entityId: resource.id,
        metadata: { resourceType: input.resourceType, license: input.license },
        requestId: meta.requestId,
      });
      return resource;
    });
  }

  async requestUploadUrl(
    actor: AuthContext,
    resourceId: string,
    input: { mimeType: string; sizeBytes: number },
  ) {
    const resource = await this.prisma.resource.findUnique({ where: { id: resourceId } });
    if (!resource) throw new NotFoundError('Resource not found');
    await this.assertCanEditDraft(actor, resource);

    if (resource.resourceType === ResourceType.LINK) {
      throw new BadRequestError('LINK resources do not accept file uploads');
    }
    if (resource.scanStatus === ScanStatus.CLEAN) {
      throw new ConflictError('A CLEAN file cannot be overwritten; create a new revision instead');
    }
    if (!ALLOWED_UPLOAD_TYPES[input.mimeType]) {
      throw new BadRequestError(`Unsupported MIME type: ${input.mimeType}`);
    }
    if (input.sizeBytes > this.env.MAX_UPLOAD_BYTES) {
      throw new BadRequestError(
        `File exceeds maximum allowed size of ${String(this.env.MAX_UPLOAD_BYTES)} bytes`,
      );
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + this.env.SIGNED_URL_TTL_SECONDS * 1000);
    const scopePrefix = resource.schoolId ?? 'global';
    const storageKey = this.storage.generateStorageKey(scopePrefix, resource.id, input.mimeType);

    await this.prisma.resource.update({
      where: { id: resource.id },
      data: {
        storageKey,
        declaredMimeType: input.mimeType,
        expectedSizeBytes: input.sizeBytes,
        uploadTokenHash: tokenHash,
        uploadTokenExpiresAt: expiresAt,
        uploadTokenConsumedAt: null,
        scanStatus: ScanStatus.PENDING_UPLOAD,
      },
    });

    return {
      uploadUrl: `/api/v1/learning/uploads/${rawToken}`,
      expiresAt: expiresAt.toISOString(),
      method: 'PUT',
    };
  }

  /**
   * Handles the one-time upload URL. Validates actual magic bytes, size limit,
   * stores under server-generated key, and automatically runs malware scanning.
   */
  async handleUpload(rawToken: string, data: Buffer, meta: RequestMeta) {
    const tokenHash = hashOpaqueToken(rawToken);
    const now = new Date();

    const resource = await this.prisma.resource.findUnique({
      where: { uploadTokenHash: tokenHash },
      include: { school: { select: { status: true } } },
    });
    if (!resource || !resource.storageKey || !resource.declaredMimeType) {
      throw new BadRequestError('Invalid upload URL');
    }
    if (resource.school && resource.school.status === 'SUSPENDED') {
      throw new ForbiddenError('School is suspended; upload URL is blocked');
    }
    if (resource.scanStatus === ScanStatus.CLEAN) {
      throw new ConflictError('A CLEAN file cannot be overwritten');
    }
    if (resource.uploadTokenConsumedAt !== null) {
      throw new ConflictError('Upload URL has already been used');
    }
    if (!resource.uploadTokenExpiresAt || resource.uploadTokenExpiresAt <= now) {
      throw new BadRequestError('Upload URL has expired');
    }

    // Atomically consume the one-time upload URL before writing bytes
    const consumed = await this.prisma.resource.updateMany({
      where: {
        id: resource.id,
        uploadTokenHash: tokenHash,
        uploadTokenConsumedAt: null,
        uploadTokenExpiresAt: { gt: now },
        scanStatus: { not: ScanStatus.CLEAN },
      },
      data: {
        uploadTokenConsumedAt: now,
        scanStatus: ScanStatus.PENDING_SCAN,
      },
    });
    if (consumed.count !== 1) {
      throw new ConflictError('Upload URL has already been consumed or file is immutable');
    }

    if (data.length === 0 || data.length > this.env.MAX_UPLOAD_BYTES) {
      await this.prisma.resource.update({
        where: { id: resource.id },
        data: { scanStatus: ScanStatus.SCAN_FAILED, scanReport: 'Invalid uploaded file size' },
      });
      throw new BadRequestError('Uploaded file size is invalid or exceeds limit');
    }

    // Verify actual content signature (and OOXML structure/macros/zip-bombs for DOCX/PPTX)
    try {
      await validateUploadContent(data, resource.declaredMimeType);
    } catch (err) {
      await this.prisma.resource.update({
        where: { id: resource.id },
        data: {
          scanStatus: ScanStatus.SCAN_FAILED,
          scanReport: err instanceof Error ? err.message : 'File validation failed',
        },
      });
      throw err;
    }

    await this.storage.writeObject(resource.storageKey, data);

    // Run malware scan automatically; users cannot choose scan result
    const scanResult = await this.scanner.scan(data, resource.declaredMimeType);
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.resource.update({
        where: { id: resource.id },
        data: {
          mimeType: resource.declaredMimeType,
          sizeBytes: data.length,
          scanStatus: scanResult.status === 'CLEAN' ? ScanStatus.CLEAN : ScanStatus.INFECTED,
          scannedAt: new Date(),
          scanReport: scanResult.report,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: resource.schoolId,
        actorId: null,
        actorRole: 'SYSTEM_SCANNER',
        action: scanResult.status === 'CLEAN' ? 'RESOURCE_SCAN_CLEAN' : 'RESOURCE_SCAN_INFECTED',
        entityType: 'Resource',
        entityId: resource.id,
        metadata: { report: scanResult.report, sizeBytes: data.length },
        requestId: meta.requestId,
      });
      return saved;
    });

    return {
      resourceId: updated.id,
      scanStatus: updated.scanStatus,
      sizeBytes: updated.sizeBytes,
    };
  }

  async submitResourceForReview(actor: AuthContext, resourceId: string, meta: RequestMeta) {
    const resource = await this.prisma.resource.findUnique({ where: { id: resourceId } });
    if (!resource) throw new NotFoundError('Resource not found');
    await this.assertCanEditDraft(actor, resource);

    if (resource.resourceType !== ResourceType.LINK && resource.scanStatus !== ScanStatus.CLEAN) {
      throw new ConflictError('A file resource cannot be submitted unless its scan status is CLEAN');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.resource.update({
        where: { id: resourceId },
        data: { status: ContentStatus.IN_REVIEW },
      });
      await writeAuditEvent(tx, {
        schoolId: resource.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'RESOURCE_SUBMITTED_REVIEW',
        entityType: 'Resource',
        entityId: resourceId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async approveResource(actor: AuthContext, resourceId: string, meta: RequestMeta) {
    const resource = await this.prisma.resource.findUnique({ where: { id: resourceId } });
    if (!resource) throw new NotFoundError('Resource not found');
    await this.assertCanApproveOrPublish(actor, resource);

    if (resource.status !== ContentStatus.IN_REVIEW) {
      throw new ConflictError(`Only IN_REVIEW resources can be approved (current: ${resource.status})`);
    }
    if (resource.createdById === actor.userId) {
      throw new ForbiddenError('The author of a resource cannot approve it');
    }
    if (resource.resourceType !== ResourceType.LINK && resource.scanStatus !== ScanStatus.CLEAN) {
      throw new ConflictError('A file resource cannot be approved unless its scan status is CLEAN');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.resource.update({
        where: { id: resourceId },
        data: {
          status: ContentStatus.APPROVED,
          approvedById: actor.userId,
          approvedAt: new Date(),
        },
      });
      await writeAuditEvent(tx, {
        schoolId: resource.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'RESOURCE_APPROVED',
        entityType: 'Resource',
        entityId: resourceId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async publishResource(actor: AuthContext, resourceId: string, meta: RequestMeta) {
    const resource = await this.prisma.resource.findUnique({ where: { id: resourceId } });
    if (!resource) throw new NotFoundError('Resource not found');
    await this.assertCanApproveOrPublish(actor, resource);

    if (resource.status !== ContentStatus.APPROVED) {
      throw new ConflictError(`Only APPROVED resources can be published (current: ${resource.status})`);
    }
    if (resource.resourceType !== ResourceType.LINK && resource.scanStatus !== ScanStatus.CLEAN) {
      throw new ConflictError('A file resource cannot be published unless its scan status is CLEAN');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.resource.updateMany({
        where: {
          lineageId: resource.lineageId,
          id: { not: resource.id },
          status: ContentStatus.PUBLISHED,
        },
        data: { status: ContentStatus.ARCHIVED, archivedAt: now },
      });

      const updated = await tx.resource.update({
        where: { id: resourceId },
        data: {
          status: ContentStatus.PUBLISHED,
          publishedById: actor.userId,
          publishedAt: now,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: resource.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'RESOURCE_PUBLISHED',
        entityType: 'Resource',
        entityId: resourceId,
        requestId: meta.requestId,
      });
      return updated;
    });
  }

  async reviseResource(actor: AuthContext, resourceId: string, meta: RequestMeta) {
    const source = await this.prisma.resource.findUnique({ where: { id: resourceId } });
    if (!source) throw new NotFoundError('Resource not found');
    if (source.status !== ContentStatus.PUBLISHED && source.status !== ContentStatus.APPROVED) {
      throw new ConflictError('Only APPROVED or PUBLISHED resources can be revised');
    }
    const scope = source.schoolId === null ? 'GLOBAL' : 'SCHOOL';
    await this.assertCanCreateContent(actor, scope, source.boardId, source.topicKey);

    const maxRow = await this.prisma.resource.aggregate({
      where: { lineageId: source.lineageId },
      _max: { versionNumber: true },
    });
    const nextVersion = (maxRow._max.versionNumber ?? 0) + 1;

    return this.prisma.$transaction(async (tx) => {
      const revision = await tx.resource.create({
        data: {
          lineageId: source.lineageId,
          versionNumber: nextVersion,
          previousVersionId: source.id,
          schoolId: source.schoolId,
          boardId: source.boardId,
          topicKey: source.topicKey,
          lessonId: source.lessonId,
          title: source.title,
          resourceType: source.resourceType,
          externalUrl: source.externalUrl,
          copyrightOwner: source.copyrightOwner,
          license: source.license,
          licenseRef: source.licenseRef,
          status: ContentStatus.DRAFT,
          // New file revision MUST be uploaded and scanned again before approval/publish
          scanStatus:
            source.resourceType === ResourceType.LINK
              ? ScanStatus.NOT_APPLICABLE
              : ScanStatus.PENDING_UPLOAD,
          createdById: actor.userId,
        },
      });
      await writeAuditEvent(tx, {
        schoolId: source.schoolId,
        actorId: actor.userId,
        actorRole: primaryRoleCode(actor),
        action: 'RESOURCE_REVISED',
        entityType: 'Resource',
        entityId: revision.id,
        metadata: { previousVersionId: source.id, versionNumber: nextVersion },
        requestId: meta.requestId,
      });
      return revision;
    });
  }

  async getDownloadUrl(actor: AuthContext, resourceId: string) {
    const resource = await this.prisma.resource.findUnique({ where: { id: resourceId } });
    if (!resource) throw new NotFoundError('Resource not found');

    if (resource.schoolId !== null && resource.schoolId !== actor.schoolId && !isSuperAdmin(actor)) {
      throw new ForbiddenError('Cannot access resources from another school');
    }

    if (hasRole(actor, RoleCode.STUDENT) && !isSuperAdmin(actor)) {
      if (!actor.schoolId) throw new ForbiddenError('School scope required');
      if (resource.status !== ContentStatus.PUBLISHED) {
        throw new ForbiddenError('Students can access only PUBLISHED resources');
      }
      await this.assertStudentCanAccessTopic(actor.userId, actor.schoolId, resource.topicKey);
      await this.assertStudentTopicChapterUnlocked(actor.userId, actor.schoolId, resource.topicKey);
    }

    if (resource.resourceType === ResourceType.LINK) {
      return { url: resource.externalUrl, external: true };
    }

    if (resource.scanStatus !== ScanStatus.CLEAN || !resource.storageKey) {
      throw new ConflictError('File is unavailable until malware scan passes as CLEAN');
    }

    const token = this.storage.signDownloadToken(
      resource.storageKey,
      this.env.SIGNED_URL_TTL_SECONDS,
    );
    return {
      downloadUrl: `/api/v1/learning/downloads/${token}`,
      expiresInSeconds: this.env.SIGNED_URL_TTL_SECONDS,
      external: false,
    };
  }

  async streamDownload(token: string) {
    const verified = this.storage.verifyDownloadToken(token);
    if (!verified) {
      throw new ForbiddenError('Invalid or expired download URL');
    }
    const resource = await this.prisma.resource.findUnique({
      where: { storageKey: verified.storageKey },
      include: { school: { select: { status: true } } },
    });
    if (resource?.school && resource.school.status === 'SUSPENDED') {
      throw new ForbiddenError('School is suspended; download URL is blocked');
    }
    if (!resource || resource.scanStatus !== ScanStatus.CLEAN) {
      throw new ConflictError('File is unavailable');
    }
    const data = await this.storage.readObject(verified.storageKey);
    return { data, mimeType: resource.mimeType ?? 'application/octet-stream' };
  }

  private async assertStudentTopicChapterUnlocked(
    studentUserId: string,
    schoolId: string,
    topicKey: string,
  ): Promise<void> {
    const topicRow = await this.prisma.topic.findFirst({
      where: {
        topicKey,
        syllabusVersion: { status: SyllabusStatus.PUBLISHED },
      },
      select: { chapterId: true, syllabusVersionId: true },
    });
    if (topicRow) {
      const unlocked = await isChapterUnlockedForStudent(
        this.prisma,
        schoolId,
        studentUserId,
        topicRow.syllabusVersionId,
        topicRow.chapterId,
      );
      if (!unlocked) {
        throw new ForbiddenError('This chapter is LOCKED');
      }
    }
  }

  // ---- Student Topic Package, Progress, Bookmarks, Private Notes ----

  async getTopicPackage(actor: AuthContext, topicKey: string) {
    if (!actor.schoolId) {
      throw new ForbiddenError('School scope required for topic learning package');
    }
    if (hasRole(actor, RoleCode.STUDENT)) {
      await this.assertStudentCanAccessTopic(actor.userId, actor.schoolId, topicKey);
      await this.assertStudentTopicChapterUnlocked(actor.userId, actor.schoolId, topicKey);
    }

    const [lessons, resources, progress, bookmarks, notes] = await Promise.all([
      this.prisma.lesson.findMany({
        where: {
          topicKey,
          status: ContentStatus.PUBLISHED,
          OR: [{ schoolId: null }, { schoolId: actor.schoolId }],
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.resource.findMany({
        where: {
          topicKey,
          status: ContentStatus.PUBLISHED,
          OR: [{ schoolId: null }, { schoolId: actor.schoolId }],
          AND: [
            {
              OR: [
                { resourceType: ResourceType.LINK },
                { scanStatus: ScanStatus.CLEAN },
              ],
            },
          ],
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.topicProgress.findUnique({
        where: {
          schoolId_studentUserId_topicKey: {
            schoolId: actor.schoolId,
            studentUserId: actor.userId,
            topicKey,
          },
        },
      }),
      this.prisma.bookmark.findMany({
        where: { schoolId: actor.schoolId, studentUserId: actor.userId, topicKey },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.learnerNote.findMany({
        where: { schoolId: actor.schoolId, studentUserId: actor.userId, topicKey },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return { topicKey, lessons, resources, progress, bookmarks, notes };
  }

  async saveProgress(
    actor: AuthContext,
    topicKey: string,
    input: {
      videoPositionSeconds: number;
      videoDurationSeconds?: number;
      videoCompleted: boolean;
      notesViewed: boolean;
    },
  ) {
    if (!actor.schoolId || !hasRole(actor, RoleCode.STUDENT)) {
      throw new ForbiddenError('Only enrolled students can save topic progress');
    }
    await this.assertStudentCanAccessTopic(actor.userId, actor.schoolId, topicKey);
    await this.assertStudentTopicChapterUnlocked(actor.userId, actor.schoolId, topicKey);

    const now = new Date();
    const progress = await this.prisma.topicProgress.upsert({
      where: {
        schoolId_studentUserId_topicKey: {
          schoolId: actor.schoolId,
          studentUserId: actor.userId,
          topicKey,
        },
      },
      update: {
        videoPositionSeconds: input.videoPositionSeconds,
        ...(input.videoDurationSeconds !== undefined
          ? { videoDurationSeconds: input.videoDurationSeconds }
          : {}),
        videoCompleted: input.videoCompleted,
        notesViewed: input.notesViewed,
        lastAccessedAt: now,
      },
      create: {
        schoolId: actor.schoolId,
        studentUserId: actor.userId,
        topicKey,
        videoPositionSeconds: input.videoPositionSeconds,
        videoDurationSeconds: input.videoDurationSeconds ?? null,
        videoCompleted: input.videoCompleted,
        notesViewed: input.notesViewed,
        lastAccessedAt: now,
      },
    });

    // Video completion intentionally NEVER grants mastery or unlocks any chapter.
    return progress;
  }

  async createBookmark(
    actor: AuthContext,
    input: { topicKey: string; lessonId?: string | null; resourceId?: string | null; label?: string },
  ) {
    if (!actor.schoolId || !hasRole(actor, RoleCode.STUDENT)) {
      throw new ForbiddenError('Only students can create bookmarks');
    }
    await this.assertStudentCanAccessTopic(actor.userId, actor.schoolId, input.topicKey);

    return this.prisma.bookmark.create({
      data: {
        schoolId: actor.schoolId,
        studentUserId: actor.userId,
        topicKey: input.topicKey,
        lessonId: input.lessonId ?? null,
        resourceId: input.resourceId ?? null,
        label: input.label ?? null,
      },
    });
  }

  async createNote(
    actor: AuthContext,
    input: { topicKey: string; lessonId?: string | null; content: string },
  ) {
    if (!actor.schoolId || !hasRole(actor, RoleCode.STUDENT)) {
      throw new ForbiddenError('Only students can create private notes');
    }
    await this.assertStudentCanAccessTopic(actor.userId, actor.schoolId, input.topicKey);

    return this.prisma.learnerNote.create({
      data: {
        schoolId: actor.schoolId,
        studentUserId: actor.userId,
        topicKey: input.topicKey,
        lessonId: input.lessonId ?? null,
        content: input.content,
      },
    });
  }

  async getNoteById(actor: AuthContext, noteId: string) {
    const note = await this.prisma.learnerNote.findUnique({ where: { id: noteId } });
    if (!note) throw new NotFoundError('Note not found');
    if (note.studentUserId !== actor.userId) {
      throw new ForbiddenError('Learner notes are strictly private to their owner');
    }
    return note;
  }

  async updateNote(actor: AuthContext, noteId: string, content: string) {
    const note = await this.prisma.learnerNote.findUnique({ where: { id: noteId } });
    if (!note) throw new NotFoundError('Note not found');
    if (note.studentUserId !== actor.userId) {
      throw new ForbiddenError('Learner notes are strictly private to their owner');
    }
    return this.prisma.learnerNote.update({ where: { id: noteId }, data: { content } });
  }

  async deleteNote(actor: AuthContext, noteId: string): Promise<void> {
    const note = await this.prisma.learnerNote.findUnique({ where: { id: noteId } });
    if (!note) throw new NotFoundError('Note not found');
    if (note.studentUserId !== actor.userId) {
      throw new ForbiddenError('Learner notes are strictly private to their owner');
    }
    await this.prisma.learnerNote.delete({ where: { id: noteId } });
  }
}
