import PDFDocument from 'pdfkit';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import {
  ExamCategory,
  ExamDifficulty,
  ExamMode,
  ExamQuestionType,
  ExamSessionStatus,
  GuardianLinkStatus,
  RoleCode,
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
import { assertSubjectAllowedForGrade } from '../subjects/grade-subjects.service.js';

export interface RequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const OBJECTIVE_TYPES: ExamQuestionType[] = [
  ExamQuestionType.SINGLE_MCQ,
  ExamQuestionType.MULTIPLE_MCQ,
  ExamQuestionType.TRUE_FALSE,
  ExamQuestionType.FILL_BLANK,
  ExamQuestionType.NUMERICAL,
  ExamQuestionType.ASSERTION_REASON,
];

function resolveSchoolId(auth: AuthContext, requested?: string): string {
  if (isSuperAdmin(auth)) {
    const sid = requested ?? auth.schoolId;
    if (!sid) throw new BadRequestError('schoolId is required');
    return sid;
  }
  if (!auth.schoolId) throw new ForbiddenError('School membership is required');
  if (requested && requested !== auth.schoolId) {
    throw new ForbiddenError('Cross-school examination access is forbidden', {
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

function answersMatch(expected: unknown, given: unknown): boolean {
  if (given === undefined || given === null || given === '') return false;
  if (Array.isArray(expected)) {
    if (!Array.isArray(given)) return false;
    const a = expected.map((v: unknown) => String(v)).sort();
    const b = given.map((v: unknown) => String(v)).sort();
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }
  const toStr = (v: unknown): string =>
    typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v);
  return toStr(expected).trim().toLowerCase() === toStr(given).trim().toLowerCase();
}

export class ExaminationsService {
  constructor(private readonly prisma: PrismaClient) {}

  // =========================================================================
  // QUESTION BANK
  // =========================================================================
  async listQuestions(
    auth: AuthContext,
    filters: { gradeLevel?: number; subjectName?: string; difficulty?: ExamDifficulty; search?: string },
  ) {
    const schoolId = resolveSchoolId(auth);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can view the question bank');
    }
    const items = await this.prisma.examQuestionItem.findMany({
      where: {
        schoolId,
        ...(filters.gradeLevel ? { gradeLevel: filters.gradeLevel } : {}),
        ...(filters.subjectName
          ? { subjectName: { contains: filters.subjectName, mode: 'insensitive' } }
          : {}),
        ...(filters.difficulty ? { difficulty: filters.difficulty } : {}),
        ...(filters.search
          ? {
              OR: [
                { questionText: { contains: filters.search, mode: 'insensitive' } },
                { chapterTitle: { contains: filters.search, mode: 'insensitive' } },
                { topicTitle: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return { items };
  }

  async createQuestion(
    auth: AuthContext,
    input: {
      gradeLevel: number;
      subjectName: string;
      chapterTitle?: string;
      topicTitle?: string;
      questionType: ExamQuestionType;
      difficulty?: ExamDifficulty;
      questionText: string;
      options?: string[];
      correctAnswer?: unknown;
      explanation?: string;
      marks?: number;
      negativeMarks?: number;
      imageUrl?: string;
    },
  ) {
    const schoolId = resolveSchoolId(auth);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can create questions');
    }
    assertSubjectAllowedForGrade(input.gradeLevel, input.subjectName, input.subjectName);

    const item = await this.prisma.examQuestionItem.create({
      data: {
        schoolId,
        createdById: auth.userId,
        gradeLevel: input.gradeLevel,
        subjectName: input.subjectName.trim(),
        chapterTitle: input.chapterTitle?.trim() || 'Chapter 1',
        topicTitle: input.topicTitle?.trim() || '',
        questionType: input.questionType,
        difficulty: input.difficulty ?? ExamDifficulty.MEDIUM,
        questionText: input.questionText.trim(),
        optionsJson: input.options ?? [],
        correctAnswerJson: input.correctAnswer as Prisma.InputJsonValue,
        explanation: input.explanation ?? '',
        marks: input.marks ?? 1,
        negativeMarks: input.negativeMarks ?? 0,
        imageUrl: input.imageUrl ?? null,
      },
    });
    return { item };
  }

  async deleteQuestion(auth: AuthContext, id: string) {
    const q = await this.prisma.examQuestionItem.findUnique({ where: { id } });
    if (!q) throw new NotFoundError('Question not found');
    const schoolId = resolveSchoolId(auth, q.schoolId);
    if (!isStaff(auth, schoolId)) throw new ForbiddenError('Not authorized');
    await this.prisma.examQuestionItem.delete({ where: { id } });
    return { deleted: true };
  }

  // =========================================================================
  // EXAMINATIONS & AUTO PAPER GENERATION
  // =========================================================================
  async listExaminations(
    auth: AuthContext,
    filters: { gradeLevel?: number; subjectName?: string; category?: ExamCategory; mode?: ExamMode; status?: string },
  ) {
    const schoolId = resolveSchoolId(auth);
    const staff = isStaff(auth, schoolId);
    const items = await this.prisma.examination.findMany({
      where: {
        schoolId,
        ...(staff ? (filters.status ? { status: filters.status } : {}) : { status: 'PUBLISHED' }),
        ...(filters.gradeLevel ? { gradeLevel: filters.gradeLevel } : {}),
        ...(filters.subjectName
          ? { subjectName: { contains: filters.subjectName, mode: 'insensitive' } }
          : {}),
        ...(filters.category ? { category: filters.category } : {}),
        ...(filters.mode ? { mode: filters.mode } : {}),
      },
      include: {
        createdBy: { select: { fullName: true } },
        _count: { select: { sessions: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { items };
  }

  async createExamination(
    auth: AuthContext,
    input: {
      title: string;
      description?: string;
      instructions?: string;
      category?: ExamCategory;
      mode?: ExamMode;
      gradeLevel: number;
      subjectName: string;
      chapterTitle?: string;
      durationMinutes?: number;
      passingPercent?: number;
      negativeMarking?: boolean;
      maxAttempts?: number;
      shuffleQuestions?: boolean;
      showResultsImmediately?: boolean;
      resultReleaseAt?: string | null;
      scheduledStartAt?: string | null;
      scheduledEndAt?: string | null;
      status?: string;
      questionIds: string[];
    },
    meta: RequestMeta,
  ) {
    const schoolId = resolveSchoolId(auth);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can create examinations');
    }
    assertSubjectAllowedForGrade(input.gradeLevel, input.subjectName, input.subjectName);

    const questions = await this.prisma.examQuestionItem.findMany({
      where: { schoolId, id: { in: input.questionIds } },
      select: { id: true, marks: true },
    });
    const totalMarks = questions.reduce((s, q) => s + q.marks, 0);

    const exam = await this.prisma.$transaction(async (tx) => {
      const created = await tx.examination.create({
        data: {
          schoolId,
          createdById: auth.userId,
          title: input.title.trim(),
          description: input.description ?? '',
          instructions: input.instructions ?? '',
          category: input.category ?? ExamCategory.MOCK_EXAM,
          mode: input.mode ?? ExamMode.EXAM,
          gradeLevel: input.gradeLevel,
          subjectName: input.subjectName.trim(),
          chapterTitle: input.chapterTitle ?? null,
          durationMinutes: input.durationMinutes ?? 60,
          totalMarks,
          passingPercent: input.passingPercent ?? 40,
          negativeMarking: input.negativeMarking ?? false,
          maxAttempts: input.maxAttempts ?? 1,
          shuffleQuestions: input.shuffleQuestions ?? false,
          showResultsImmediately: input.showResultsImmediately ?? true,
          resultReleaseAt: input.resultReleaseAt ? new Date(input.resultReleaseAt) : null,
          scheduledStartAt: input.scheduledStartAt ? new Date(input.scheduledStartAt) : null,
          scheduledEndAt: input.scheduledEndAt ? new Date(input.scheduledEndAt) : null,
          status: input.status ?? 'PUBLISHED',
          questionIds: questions.map((q) => q.id),
        },
      });

      await writeAuditEvent(tx, {
        schoolId,
        actorId: auth.userId,
        actorRole: primaryRoleCode(auth),
        action: 'EXAMINATION_CREATED',
        entityType: 'Examination',
        entityId: created.id,
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        metadata: { title: created.title, category: created.category, questionCount: created.questionIds.length },
      });

      return created;
    });

    return { exam };
  }

  async autoGenerateExam(
    auth: AuthContext,
    input: {
      title: string;
      gradeLevel: number;
      subjectName: string;
      category?: ExamCategory;
      mode?: ExamMode;
      durationMinutes?: number;
      passingPercent?: number;
      easyCount: number;
      mediumCount: number;
      hardCount: number;
      status?: string;
    },
    meta: RequestMeta,
  ) {
    const schoolId = resolveSchoolId(auth);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can generate examinations');
    }
    assertSubjectAllowedForGrade(input.gradeLevel, input.subjectName, input.subjectName);

    const pool = await this.prisma.examQuestionItem.findMany({
      where: {
        schoolId,
        gradeLevel: input.gradeLevel,
        subjectName: { equals: input.subjectName.trim(), mode: 'insensitive' },
      },
    });

    const pick = (diff: ExamDifficulty, count: number) => {
      const candidates = pool.filter((q) => q.difficulty === diff);
      if (candidates.length < count) {
        throw new BadRequestError(
          `Insufficient ${diff} questions in Question Bank for Grade ${String(input.gradeLevel)} ${input.subjectName}: requested ${String(count)}, available ${String(candidates.length)}.`,
          { code: 'INSUFFICIENT_QUESTIONS' },
        );
      }
      return candidates.slice(0, count);
    };

    const selected = [
      ...pick(ExamDifficulty.EASY, input.easyCount),
      ...pick(ExamDifficulty.MEDIUM, input.mediumCount),
      ...pick(ExamDifficulty.HARD, input.hardCount),
    ];
    if (selected.length === 0) {
      throw new BadRequestError('At least one question is required to generate a paper');
    }

    return this.createExamination(
      auth,
      {
        title: input.title,
        gradeLevel: input.gradeLevel,
        subjectName: input.subjectName,
        category: input.category ?? ExamCategory.MOCK_EXAM,
        mode: input.mode ?? ExamMode.EXAM,
        durationMinutes: input.durationMinutes ?? 60,
        passingPercent: input.passingPercent ?? 40,
        status: input.status ?? 'PUBLISHED',
        questionIds: selected.map((q) => q.id),
      },
      meta,
    );
  }

  async updateExamStatus(auth: AuthContext, id: string, status: string) {
    const existing = await this.prisma.examination.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Examination not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) throw new ForbiddenError('Not authorized');
    const exam = await this.prisma.examination.update({ where: { id }, data: { status } });
    return { exam };
  }

  // =========================================================================
  // SERVER-AUTHORITATIVE SESSION, AUTOSAVE & AUTO-GRADING
  // =========================================================================
  async startExam(auth: AuthContext, examId: string) {
    const schoolId = resolveSchoolId(auth);
    const exam = await this.prisma.examination.findFirst({
      where: { id: examId, schoolId },
    });
    if (!exam) throw new NotFoundError('Examination not found');
    if (exam.status !== 'PUBLISHED' && !isStaff(auth, schoolId)) {
      throw new ForbiddenError('Examination is not available yet');
    }

    const now = new Date();
    if (exam.scheduledStartAt && now < exam.scheduledStartAt && !isStaff(auth, schoolId)) {
      throw new BadRequestError('Examination has not started yet');
    }
    if (exam.scheduledEndAt && now > exam.scheduledEndAt && !isStaff(auth, schoolId)) {
      throw new BadRequestError('Examination window has closed');
    }

    // Resume existing IN_PROGRESS session so refreshing the page CANNOT reset the timer!
    const existingActive = await this.prisma.examSession.findFirst({
      where: {
        schoolId,
        examinationId: examId,
        studentUserId: auth.userId,
        status: ExamSessionStatus.IN_PROGRESS,
      },
    });

    if (existingActive) {
      if (now >= existingActive.deadlineAt) {
        return this.submitSessionInternal(existingActive.id, auth.userId, schoolId, true);
      }
      return this.buildSessionPayload(existingActive.id, auth.userId, schoolId, false);
    }

    const attemptCount = await this.prisma.examSession.count({
      where: { schoolId, examinationId: examId, studentUserId: auth.userId },
    });
    if (attemptCount >= exam.maxAttempts && !isStaff(auth, schoolId)) {
      throw new ForbiddenError(`Maximum attempt limit (${String(exam.maxAttempts)}) reached`, {
        code: 'MAX_ATTEMPTS_REACHED',
      });
    }

    const deadlineAt = new Date(now.getTime() + exam.durationMinutes * 60 * 1000);
    const session = await this.prisma.examSession.create({
      data: {
        schoolId,
        examinationId: examId,
        studentUserId: auth.userId,
        status: ExamSessionStatus.IN_PROGRESS,
        startedAt: now,
        deadlineAt,
        maxScore: exam.totalMarks,
        answersJson: {},
        reviewFlagsJson: {},
      },
    });

    return this.buildSessionPayload(session.id, auth.userId, schoolId, false);
  }

  private async buildSessionPayload(sessionId: string, userId: string, schoolId: string, includeKeys: boolean) {
    const session = await this.prisma.examSession.findFirst({
      where: { id: sessionId, schoolId },
      include: { examination: true },
    });
    if (!session) throw new NotFoundError('Exam session not found');

    const questions = await this.prisma.examQuestionItem.findMany({
      where: { schoolId, id: { in: session.examination.questionIds } },
    });
    const orderMap = new Map(session.examination.questionIds.map((id, i) => [id, i]));
    questions.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));

    return {
      session,
      exam: {
        id: session.examination.id,
        title: session.examination.title,
        subjectName: session.examination.subjectName,
        category: session.examination.category,
        mode: session.examination.mode,
        durationMinutes: session.examination.durationMinutes,
        totalMarks: session.examination.totalMarks,
        passingPercent: session.examination.passingPercent,
        instructions: session.examination.instructions,
      },
      // NEVER expose answer keys or explanations during an active exam!
      questions: questions.map((q) => ({
        id: q.id,
        questionType: q.questionType,
        difficulty: q.difficulty,
        chapterTitle: q.chapterTitle,
        topicTitle: q.topicTitle,
        questionText: q.questionText,
        options: (q.optionsJson as string[] | null) ?? [],
        marks: q.marks,
        negativeMarks: q.negativeMarks,
        imageUrl: q.imageUrl,
        ...(includeKeys
          ? { correctAnswer: q.correctAnswerJson, explanation: q.explanation }
          : {}),
      })),
    };
  }

  async saveAnswers(
    auth: AuthContext,
    sessionId: string,
    input: { answers?: Record<string, unknown>; reviewFlags?: Record<string, boolean>; tabSwitchIncrement?: number },
  ) {
    const schoolId = resolveSchoolId(auth);
    const session = await this.prisma.examSession.findFirst({
      where: { id: sessionId, schoolId, studentUserId: auth.userId },
    });
    if (!session) throw new NotFoundError('Session not found');
    if (session.status !== ExamSessionStatus.IN_PROGRESS) {
      throw new BadRequestError('Session is already submitted');
    }

    if (new Date() >= session.deadlineAt) {
      return this.submitSessionInternal(session.id, auth.userId, schoolId, true);
    }

    const updated = await this.prisma.examSession.update({
      where: { id: sessionId },
      data: {
        ...(input.answers !== undefined ? { answersJson: input.answers as Prisma.InputJsonValue } : {}),
        ...(input.reviewFlags !== undefined ? { reviewFlagsJson: input.reviewFlags } : {}),
        ...(input.tabSwitchIncrement ? { tabSwitchCount: { increment: input.tabSwitchIncrement } } : {}),
      },
    });
    return { saved: true, deadlineAt: updated.deadlineAt, tabSwitchCount: updated.tabSwitchCount };
  }

  async submitExam(auth: AuthContext, sessionId: string) {
    const schoolId = resolveSchoolId(auth);
    return this.submitSessionInternal(sessionId, auth.userId, schoolId, false);
  }

  private async submitSessionInternal(sessionId: string, userId: string, schoolId: string, expired: boolean) {
    const session = await this.prisma.examSession.findFirst({
      where: { id: sessionId, schoolId, studentUserId: userId },
      include: { examination: true },
    });
    if (!session) throw new NotFoundError('Session not found');
    if (session.status !== ExamSessionStatus.IN_PROGRESS) {
      throw new BadRequestError('Examination has already been submitted');
    }

    const questions = await this.prisma.examQuestionItem.findMany({
      where: { schoolId, id: { in: session.examination.questionIds } },
    });
    const answers = (session.answersJson ?? {}) as Record<string, unknown>;

    let objectiveScore = 0;
    let maxScore = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    const weakSet = new Set<string>();

    for (const q of questions) {
      maxScore += q.marks;
      const given = answers[q.id];
      const isEmpty = given === undefined || given === null || given === '';
      if (isEmpty) {
        unansweredCount += 1;
        weakSet.add(q.topicTitle || q.chapterTitle);
        continue;
      }
      if (OBJECTIVE_TYPES.includes(q.questionType)) {
        if (answersMatch(q.correctAnswerJson, given)) {
          objectiveScore += q.marks;
          correctCount += 1;
        } else {
          if (session.examination.negativeMarking) {
            objectiveScore = Math.max(0, objectiveScore - q.negativeMarks);
          }
          incorrectCount += 1;
          weakSet.add(q.topicTitle || q.chapterTitle);
        }
      }
    }

    const totalScore = Math.max(0, objectiveScore + session.subjectiveScore);
    const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;
    const isPassed = percentage >= session.examination.passingPercent;

    await this.prisma.examSession.update({
      where: { id: sessionId },
      data: {
        status: expired ? ExamSessionStatus.EXPIRED : ExamSessionStatus.SUBMITTED,
        submittedAt: new Date(),
        objectiveScore,
        totalScore,
        maxScore,
        percentage,
        isPassed,
        correctCount,
        incorrectCount,
        unansweredCount,
        weakTopics: [...weakSet],
      },
    });

    const reveal = session.examination.showResultsImmediately || Boolean(session.examination.resultReleaseAt && session.examination.resultReleaseAt <= new Date());
    return this.buildSessionPayload(sessionId, userId, schoolId, reveal);
  }

  async getSessionDetail(auth: AuthContext, sessionId: string) {
    const schoolId = resolveSchoolId(auth);
    const staff = isStaff(auth, schoolId);
    const session = await this.prisma.examSession.findFirst({
      where: { id: sessionId, schoolId },
      include: { examination: true },
    });
    if (!session) throw new NotFoundError('Session not found');
    if (!staff && session.studentUserId !== auth.userId) {
      throw new ForbiddenError('Not authorized to view this attempt');
    }
    const submitted = session.status !== ExamSessionStatus.IN_PROGRESS;
    const reveal =
      staff ||
      (submitted &&
        (session.examination.showResultsImmediately ||
          Boolean(session.examination.resultReleaseAt && session.examination.resultReleaseAt <= new Date())));
    return this.buildSessionPayload(sessionId, session.studentUserId, schoolId, reveal);
  }

  async listMySessions(auth: AuthContext) {
    const schoolId = resolveSchoolId(auth);
    const items = await this.prisma.examSession.findMany({
      where: { schoolId, studentUserId: auth.userId },
      include: {
        examination: { select: { id: true, title: true, subjectName: true, category: true, gradeLevel: true, passingPercent: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { items };
  }

  async monitorExam(auth: AuthContext, examId: string) {
    const schoolId = resolveSchoolId(auth);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can monitor exams');
    }
    const sessions = await this.prisma.examSession.findMany({
      where: { schoolId, examinationId: examId },
      include: { student: { select: { fullName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return { sessions };
  }

  async gradeSubjective(
    auth: AuthContext,
    sessionId: string,
    input: { subjectiveScore: number; feedback?: string },
  ) {
    const existing = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: { examination: true },
    });
    if (!existing) throw new NotFoundError('Session not found');
    const schoolId = resolveSchoolId(auth, existing.schoolId);
    if (!isStaff(auth, schoolId)) throw new ForbiddenError('Only faculty can grade exams');

    const totalScore = Math.min(existing.maxScore, existing.objectiveScore + input.subjectiveScore);
    const percentage = existing.maxScore > 0 ? Math.round((totalScore / existing.maxScore) * 1000) / 10 : 0;
    const isPassed = percentage >= existing.examination.passingPercent;

    const updated = await this.prisma.examSession.update({
      where: { id: sessionId },
      data: {
        subjectiveScore: input.subjectiveScore,
        totalScore,
        percentage,
        isPassed,
        feedback: input.feedback ?? null,
        status: ExamSessionStatus.EVALUATED,
      },
    });
    return { session: updated };
  }

  async generateExamPaperPdf(auth: AuthContext, examId: string): Promise<Buffer> {
    const schoolId = resolveSchoolId(auth);
    if (!isStaff(auth, schoolId)) {
      throw new ForbiddenError('Only faculty or administrators can export question papers');
    }
    const [exam, school] = await Promise.all([
      this.prisma.examination.findFirst({ where: { id: examId, schoolId } }),
      this.prisma.school.findUnique({ where: { id: schoolId }, select: { name: true } }),
    ]);
    if (!exam) throw new NotFoundError('Examination not found');

    const questions = await this.prisma.examQuestionItem.findMany({
      where: { schoolId, id: { in: exam.questionIds } },
    });

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => {
        resolve(Buffer.concat(chunks));
      });
      doc.on('error', reject);

      doc.fontSize(16).text(school?.name ?? 'LMS Academy', { align: 'center' });
      doc.fontSize(20).text(exam.title, { align: 'center' });
      doc.moveDown(0.3);
      doc
        .fontSize(11)
        .text(`Grade ${String(exam.gradeLevel)} | ${exam.subjectName} | Duration: ${String(exam.durationMinutes)} min | Total Marks: ${String(exam.totalMarks)}`, { align: 'center' });
      doc.moveDown(1);
      if (exam.instructions) {
        doc.fontSize(10).text(`Instructions: ${exam.instructions}`);
        doc.moveDown(1);
      }

      questions.forEach((q, idx) => {
        doc.fontSize(11).text(`${String(idx + 1)}. ${q.questionText}  [${String(q.marks)} mark(s)]`);
        const opts = (q.optionsJson as string[] | null) ?? [];
        opts.forEach((opt, oi) => {
          doc.fontSize(10).text(`    ${String.fromCharCode(65 + oi)}) ${opt}`);
        });
        doc.moveDown(0.6);
      });

      doc.end();
    });
  }

  async getParentExamSummary(auth: AuthContext, studentUserId: string) {
    const schoolId = resolveSchoolId(auth);
    const link = await this.prisma.guardianLink.findFirst({
      where: { schoolId, guardianUserId: auth.userId, studentUserId, status: GuardianLinkStatus.APPROVED },
      include: { consents: { where: { granted: true, revokedAt: null }, take: 1 } },
    });
    if (!link || link.consents.length === 0) {
      throw new ForbiddenError('No verified guardian access to this student');
    }
    const sessions = await this.prisma.examSession.findMany({
      where: { schoolId, studentUserId, status: { not: ExamSessionStatus.IN_PROGRESS } },
      include: { examination: { select: { title: true, subjectName: true, category: true } } },
      orderBy: { submittedAt: 'desc' },
      take: 20,
    });
    return { studentUserId, attempts: sessions };
  }

  async getAdminOverview(auth: AuthContext) {
    const schoolId = resolveSchoolId(auth);
    if (!isSuperAdmin(auth) && !isSchoolAdminFor(auth, schoolId)) {
      throw new ForbiddenError('Only school administrators can view examination overview');
    }
    const [totalExams, totalQuestions, totalSessions, passedSessions] = await Promise.all([
      this.prisma.examination.count({ where: { schoolId } }),
      this.prisma.examQuestionItem.count({ where: { schoolId } }),
      this.prisma.examSession.count({ where: { schoolId, status: { not: ExamSessionStatus.IN_PROGRESS } } }),
      this.prisma.examSession.count({ where: { schoolId, isPassed: true } }),
    ]);
    return {
      totalExams,
      totalQuestions,
      totalSessions,
      passRate: totalSessions > 0 ? Math.round((passedSessions / totalSessions) * 100) : 0,
    };
  }
}
