import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  EnrolmentStatus,
  ExamSessionStatus,
  VideoLectureStatus,
  type PrismaClient,
} from '../../generated/prisma/client.js';
import { checkContentSafety, stripPiiForAI } from '../../shared/ai/ai-providers.js';
import { getAuth, type AuthContext } from '../../shared/auth/middleware.js';
import { BadRequestError, ForbiddenError } from '../../shared/errors/app-error.js';
import { assertSubjectAllowedForGrade, GRADE_SUBJECT_RULES, type GradeLevel } from '../subjects/grade-subjects.service.js';

const TutorModeSchema = z.enum([
  'TEACHER',
  'SOLVER',
  'DOUBT',
  'EXAM_PREP',
  'QUIZ_MASTER',
  'REVISION',
]);

type TutorMode = z.infer<typeof TutorModeSchema>;

const ChatBodySchema = z.object({
  subjectName: z.string().min(1).max(120),
  mode: TutorModeSchema.default('TEACHER'),
  question: z.string().min(2).max(3000),
  topicTitle: z.string().max(200).optional(),
  lectureId: z.uuid().optional(),
  materialId: z.uuid().optional(),
});

const SaveNoteSchema = z.object({
  subjectName: z.string().min(1).max(120),
  chapterTitle: z.string().max(200).optional(),
  heading: z.string().min(2).max(200),
  content: z.string().min(2).max(10000),
});

interface SourceRef {
  sourceType: 'VIDEO_LECTURE' | 'STUDY_MATERIAL' | 'QUESTION_BANK';
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

function getSchoolId(auth: AuthContext): string {
  if (!auth.schoolId) {
    throw new ForbiddenError('School membership is required to use the AI Tutor');
  }
  return auth.schoolId;
}

function extractKeywords(text: string): string[] {
  const stop = new Set([
    'what', 'when', 'where', 'which', 'about', 'explain', 'please', 'tell', 'give',
    'from', 'with', 'that', 'this', 'have', 'does', 'into', 'your', 'help', 'solve',
    'simple', 'words', 'chapter', 'page', 'like', 'teacher', 'question', 'answer',
    'define', 'meaning', 'notes', 'summary', 'quiz', 'test', 'revise', 'revision',
  ]);
  return [
    ...new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stop.has(w)),
    ),
  ].slice(0, 6);
}

function formatModeHeader(mode: TutorMode, subjectName: string, gradeLevel: number | null): string {
  const gradeLabel = gradeLevel ? `Grade ${String(gradeLevel)} ` : '';
  switch (mode) {
    case 'TEACHER':
      return `### Teacher Explanation — ${gradeLabel}${subjectName}`;
    case 'SOLVER':
      return `### Step-by-Step Solution — ${gradeLabel}${subjectName}`;
    case 'DOUBT':
      return `### Doubt Solver — ${gradeLabel}${subjectName}`;
    case 'EXAM_PREP':
      return `### Exam Preparation Guide — ${gradeLabel}${subjectName}`;
    case 'QUIZ_MASTER':
      return `### Practice Check — ${gradeLabel}${subjectName}`;
    case 'REVISION':
      return `### Smart Revision Session — ${gradeLabel}${subjectName}`;
  }
}

export function createTutorAssistantRouter(prisma: PrismaClient): Router {
  const router = Router();

  // Returns real student context: enrolled grade, allowed subjects, weak topics, lectures, materials
  router.get('/context', async (req: Request, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = getSchoolId(auth);

      const enrolment = await prisma.enrolment.findFirst({
        where: { schoolId, studentUserId: auth.userId, status: EnrolmentStatus.ACTIVE },
        include: {
          section: { include: { class: { select: { level: true, name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      });

      const gradeLevel = enrolment?.section.class.level ?? null;

      let subjects: Array<{ subjectCode: string; subjectName: string }> = [];
      if (gradeLevel && [9, 10, 11, 12].includes(gradeLevel)) {
        const mappings = await prisma.gradeSubjectMapping.findMany({
          where: { schoolId, gradeLevel, isActive: true },
          orderBy: { displayOrder: 'asc' },
          select: { subjectCode: true, subjectName: true },
        });
        subjects =
          mappings.length > 0
            ? mappings
            : GRADE_SUBJECT_RULES[gradeLevel as GradeLevel].map((r) => ({
                subjectCode: r.subjectCode,
                subjectName: r.subjectName,
              }));
      } else {
        // Fallback for non-enrolled staff/preview users: show distinct active subject names
        subjects = [
          { subjectCode: 'MATHEMATICS', subjectName: 'Mathematics' },
          { subjectCode: 'PHYSICS', subjectName: 'Physics' },
          { subjectCode: 'CHEMISTRY', subjectName: 'Chemistry' },
          { subjectCode: 'BIOLOGY', subjectName: 'Biology' },
          { subjectCode: 'ENGLISH', subjectName: 'English' },
          { subjectCode: 'SOCIAL_SCIENCE', subjectName: 'Social Science' },
          { subjectCode: 'COMPUTER_SCIENCE', subjectName: 'Computer Science' },
        ];
      }

      const [sessions, lectures, materials] = await Promise.all([
        prisma.examSession.findMany({
          where: { schoolId, studentUserId: auth.userId, status: { not: ExamSessionStatus.IN_PROGRESS } },
          select: { weakTopics: true, percentage: true, examination: { select: { title: true, subjectName: true } } },
          orderBy: { submittedAt: 'desc' },
          take: 10,
        }),
        prisma.videoLecture.findMany({
          where: { schoolId, status: VideoLectureStatus.PUBLISHED },
          select: { id: true, title: true, chapterTitle: true, unitTitle: true, topicTitle: true },
          orderBy: { updatedAt: 'desc' },
          take: 12,
        }),
        prisma.studyMaterial.findMany({
          where: { schoolId, status: 'PUBLISHED' },
          select: { id: true, title: true, subjectName: true, chapterTitle: true, category: true },
          orderBy: { updatedAt: 'desc' },
          take: 12,
        }),
      ]);

      const weakTopics = [...new Set(sessions.flatMap((s) => s.weakTopics))].slice(0, 8);

      res.status(200).json({
        gradeLevel,
        className: enrolment?.section.class.name ?? null,
        subjects,
        weakTopics,
        recentExams: sessions.slice(0, 4),
        lectures,
        materials,
      });
    } catch (err) {
      next(err);
    }
  });

  // Grounded AI Tutor chat using real LMS records (VideoLecture, StudyMaterial, ExamQuestionItem)
  router.post('/chat', async (req: Request, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = getSchoolId(auth);
      const parsed = ChatBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('Invalid tutor request', { issues: parsed.error.issues });
      }
      const { subjectName, mode, question, topicTitle, lectureId, materialId } = parsed.data;

      // 1. Safety & PII check
      const safety = checkContentSafety(question);
      if (!safety.safe) {
        res.status(200).json({
          reply:
            'I cannot assist with that request because it triggered an educational safety rule. Please ask a curriculum-related question.',
          mode,
          uncertain: true,
          safetyBlocked: true,
          sources: [],
          followUps: ['Explain a key formula from my syllabus', 'Give me a practice question'],
        });
        return;
      }

      const cleanQuestion = stripPiiForAI(question);

      // 2. Verify student grade rules (cannot query forbidden subjects for their grade)
      const enrolment = await prisma.enrolment.findFirst({
        where: { schoolId, studentUserId: auth.userId, status: EnrolmentStatus.ACTIVE },
        include: { section: { include: { class: { select: { level: true } } } } },
        orderBy: { createdAt: 'desc' },
      });
      const gradeLevel = enrolment?.section.class.level ?? null;
      if (gradeLevel && [9, 10, 11, 12].includes(gradeLevel)) {
        assertSubjectAllowedForGrade(gradeLevel, subjectName, subjectName);
      }

      // 3. Retrieve real LMS sources matching question keywords / explicit selection
      const keywords = extractKeywords(`${topicTitle ?? ''} ${cleanQuestion}`);

      const [matchedLectures, matchedMaterials, matchedQuestions, weakSessions] = await Promise.all([
        prisma.videoLecture.findMany({
          where: {
            schoolId,
            status: VideoLectureStatus.PUBLISHED,
            ...(lectureId
              ? { id: lectureId }
              : keywords.length > 0
                ? {
                    OR: keywords.flatMap((kw) => [
                      { title: { contains: kw, mode: 'insensitive' as const } },
                      { chapterTitle: { contains: kw, mode: 'insensitive' as const } },
                      { topicTitle: { contains: kw, mode: 'insensitive' as const } },
                      { summary: { contains: kw, mode: 'insensitive' as const } },
                    ]),
                  }
                : {}),
          },
          select: {
            id: true,
            title: true,
            chapterTitle: true,
            topicTitle: true,
            summary: true,
            keyConcepts: true,
            formulas: true,
          },
          take: 3,
        }),
        prisma.studyMaterial.findMany({
          where: {
            schoolId,
            status: 'PUBLISHED',
            ...(materialId
              ? { id: materialId }
              : {
                  subjectName: { contains: subjectName, mode: 'insensitive' as const },
                  ...(keywords.length > 0
                    ? {
                        OR: keywords.flatMap((kw) => [
                          { title: { contains: kw, mode: 'insensitive' as const } },
                          { chapterTitle: { contains: kw, mode: 'insensitive' as const } },
                          { description: { contains: kw, mode: 'insensitive' as const } },
                          { textContent: { contains: kw, mode: 'insensitive' as const } },
                        ]),
                      }
                    : {}),
                }),
          },
          select: {
            id: true,
            title: true,
            chapterTitle: true,
            pageCount: true,
            description: true,
            textContent: true,
            category: true,
          },
          take: 3,
        }),
        prisma.examQuestionItem.findMany({
          where: {
            schoolId,
            subjectName: { contains: subjectName, mode: 'insensitive' as const },
            ...(gradeLevel ? { gradeLevel } : {}),
            ...(keywords.length > 0
              ? {
                  OR: keywords.flatMap((kw) => [
                    { questionText: { contains: kw, mode: 'insensitive' as const } },
                    { chapterTitle: { contains: kw, mode: 'insensitive' as const } },
                    { topicTitle: { contains: kw, mode: 'insensitive' as const } },
                  ]),
                }
              : {}),
          },
          select: {
            id: true,
            questionText: true,
            optionsJson: true,
            explanation: true,
            chapterTitle: true,
            difficulty: true,
          },
          take: 3,
        }),
        prisma.examSession.findMany({
          where: { schoolId, studentUserId: auth.userId, status: { not: ExamSessionStatus.IN_PROGRESS } },
          select: { weakTopics: true },
          orderBy: { submittedAt: 'desc' },
          take: 5,
        }),
      ]);

      const sources: SourceRef[] = [
        ...matchedLectures.map((l) => ({
          sourceType: 'VIDEO_LECTURE' as const,
          id: l.id,
          title: l.title,
          subtitle: `Video Lecture · ${l.chapterTitle}`,
          href: `/learn/lectures/${l.id}`,
        })),
        ...matchedMaterials.map((m) => ({
          sourceType: 'STUDY_MATERIAL' as const,
          id: m.id,
          title: m.title,
          subtitle: `${m.category.replace(/_/g, ' ')} · ${m.chapterTitle} (${String(m.pageCount)}p)`,
          href: '/library',
        })),
        ...matchedQuestions.map((q) => ({
          sourceType: 'QUESTION_BANK' as const,
          id: q.id,
          title: q.questionText.slice(0, 80),
          subtitle: `${q.difficulty} · ${q.chapterTitle}`,
          href: '/exams',
        })),
      ];

      // 4. Construct grounded, mode-structured educational answer
      const lines: string[] = [formatModeHeader(mode, subjectName, gradeLevel), ''];
      const hasSources = sources.length > 0;

      const firstLecture = matchedLectures[0];
      if (firstLecture) {
        const l = firstLecture;
        lines.push(`**From your Video Lecture — "${l.title}" (${l.chapterTitle}):**`);
        if (l.summary) lines.push(l.summary);
        if (l.keyConcepts.length > 0) {
          lines.push('', '**Key Concepts:**', ...l.keyConcepts.map((c) => `- ${c}`));
        }
        if (l.formulas.length > 0) {
          lines.push('', '**Important Formulas:**', ...l.formulas.map((f) => `- \`${f}\``));
        }
        lines.push('');
      }

      const firstMaterial = matchedMaterials[0];
      if (firstMaterial) {
        const m = firstMaterial;
        const excerpt = (m.textContent || m.description).slice(0, 500).trim();
        lines.push(`**From your Study Library — "${m.title}" (${m.chapterTitle}):**`);
        lines.push(excerpt || 'Open this material in the Digital Library to read the full content.');
        lines.push('');
      }

      if (mode === 'SOLVER') {
        lines.push(
          '**Structured Solution Framework:**',
          '1. **Given:** List all known values and units from your problem.',
          '2. **To Find:** Identify the exact quantity requested.',
          '3. **Formula / Principle:** Select the matching equation from your chapter.',
          '4. **Substitution & Calculation:** Substitute values carefully and keep units consistent.',
          '5. **Final Check:** Verify sign, significant digits, and units to avoid common mistakes.',
          '',
        );
      } else if (mode === 'QUIZ_MASTER' && matchedQuestions.length > 0) {
        lines.push('**Try this Question Bank practice question:**');
        matchedQuestions.forEach((q, idx) => {
          lines.push(`${String(idx + 1)}. **${q.questionText}** *(${q.difficulty})*`);
          const opts = (q.optionsJson as string[] | null) ?? [];
          if (opts.length > 0) {
            opts.forEach((o, oi) => lines.push(`   - ${String.fromCharCode(65 + oi)}) ${o}`));
          }
        });
        lines.push('', '_Head to **Exams & Mocks** to attempt full timed practice tests and get detailed scoring._', '');
      } else if (mode === 'REVISION') {
        const wt = [...new Set(weakSessions.flatMap((s) => s.weakTopics))];
        if (wt.length > 0) {
          lines.push(
            '**Based on your recent exam results, focus first on:**',
            ...wt.slice(0, 5).map((t) => `- ${t}`),
            '',
          );
        } else {
          lines.push('No weak topics recorded from exams yet. Take a chapter mock test in **Exams & Mocks** to unlock personalized revision targeting.', '');
        }
      }

      if (!hasSources) {
        lines.push(
          `I searched your school's published **${subjectName}** video lectures, study materials, and question bank for "${cleanQuestion}", and **no exact LMS material matched yet**.`,
          '',
          '**Next Steps:**',
          '- Ask your faculty to publish lecture notes or videos for this topic in **Video Studio** or **Study Library**.',
          '- Try rephrasing your question with the exact chapter name.',
          '- Check **Exams & Mocks** to see if related practice questions are available.',
        );
      } else if (mode === 'TEACHER') {
        lines.push(
          '**Check Your Understanding:**',
          `- In your own words, how would you summarize the main idea behind "${cleanQuestion.slice(0, 80)}"?`,
        );
      }

      const followUps = [
        `Give me a quick summary of ${matchedLectures[0]?.chapterTitle ?? subjectName}`,
        `Generate a practice quiz on ${subjectName}`,
        `What are the key formulas for ${subjectName}?`,
      ];

      res.status(200).json({
        reply: lines.join('\n'),
        mode,
        uncertain: !hasSources,
        safetyBlocked: false,
        sources,
        followUps,
        aiGeneratedLabel: true,
      });
    } catch (err) {
      next(err);
    }
  });

  // Personalized Study Plan derived from real LMS deadlines, exams, and weak topics
  router.get('/study-plan', async (req: Request, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = getSchoolId(auth);

      const [exams, tasks, sessions] = await Promise.all([
        prisma.examination.findMany({
          where: { schoolId, status: 'PUBLISHED' },
          select: { id: true, title: true, subjectName: true, scheduledStartAt: true, durationMinutes: true },
          orderBy: [{ scheduledStartAt: 'asc' }, { createdAt: 'desc' }],
          take: 5,
        }),
        prisma.courseTask.findMany({
          where: { schoolId, status: 'PUBLISHED', dueAt: { gte: new Date() } },
          select: { id: true, title: true, chapterTitle: true, dueAt: true, taskType: true, estimatedMinutes: true },
          orderBy: { dueAt: 'asc' },
          take: 6,
        }),
        prisma.examSession.findMany({
          where: { schoolId, studentUserId: auth.userId, status: { not: ExamSessionStatus.IN_PROGRESS } },
          select: { weakTopics: true },
          orderBy: { submittedAt: 'desc' },
          take: 5,
        }),
      ]);

      const weakTopics = [...new Set(sessions.flatMap((s) => s.weakTopics))].slice(0, 6);
      const items = [
        ...weakTopics.map((topic) => ({
          kind: 'REVISION' as const,
          title: `Revise weak topic: ${topic}`,
          meta: 'Recommended from recent exam results',
          href: '/learn',
        })),
        ...tasks.map((t) => ({
          kind: 'TASK' as const,
          title: t.title,
          meta: `Due ${t.dueAt ? new Date(t.dueAt).toLocaleDateString() : 'Soon'} · ${String(t.estimatedMinutes)} min`,
          href: t.taskType === 'ASSIGNMENT' ? '/student/assignments' : '/courses',
        })),
        ...exams.map((ex) => ({
          kind: 'EXAM' as const,
          title: `Prepare for: ${ex.title}`,
          meta: `${ex.subjectName} · ${String(ex.durationMinutes)} min${ex.scheduledStartAt ? ` · ${new Date(ex.scheduledStartAt).toLocaleDateString()}` : ''}`,
          href: '/exams',
        })),
      ];

      res.status(200).json({ items, totalCount: items.length });
    } catch (err) {
      next(err);
    }
  });

  // Save AI-generated notes privately to the student's PersonalStudyNote library
  router.post('/save-note', async (req: Request, res, next) => {
    try {
      const auth = getAuth(req);
      const schoolId = getSchoolId(auth);
      const parsed = SaveNoteSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid note payload', { issues: parsed.error.issues });

      const note = await prisma.personalStudyNote.create({
        data: {
          schoolId,
          userId: auth.userId,
          subjectName: parsed.data.subjectName,
          chapterTitle: parsed.data.chapterTitle ?? '',
          heading: `[AI Tutor] ${parsed.data.heading}`,
          content: parsed.data.content,
        },
      });
      res.status(201).json({ note });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
