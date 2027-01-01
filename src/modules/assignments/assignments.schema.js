const { z } = require('zod');

const assignmentTargetSchema = z
  .object({
    targetType: z.enum(['section', 'student']),
    sectionId: z.string().uuid().optional().nullable(),
    studentId: z.string().uuid().optional().nullable(),
  })
  .refine(
    (t) =>
      (t.targetType === 'section' && Boolean(t.sectionId) && !t.studentId) ||
      (t.targetType === 'student' && Boolean(t.studentId) && !t.sectionId),
    { message: 'Target must specify sectionId for section or studentId for student (not both)' }
  );

const createAssignmentSchema = z.object({
  subjectId: z.string().uuid(),
  chapterId: z.string().uuid().optional().nullable(),
  topicId: z.string().uuid().optional().nullable(),
  sectionId: z.string().uuid(),
  storedFileId: z.string().uuid().optional().nullable(),
  assignmentType: z.enum(['homework', 'mini_assignment', 'project']).optional().default('homework'),
  status: z.enum(['draft', 'published', 'closed']).optional().default('published'),
  title: z.string().min(2).max(180),
  description: z.string().min(2).max(4000),
  dueDate: z.coerce.date(),
  maxMarks: z.number().positive(),
  allowLate: z.boolean().optional().default(true),
  maxResubmissions: z.number().int().nonnegative().max(20).optional().nullable(),
  rubric: z.any().optional().nullable(),
  targets: z.array(assignmentTargetSchema).max(200).optional(),
});

const updateAssignmentSchema = createAssignmentSchema
  .omit({ subjectId: true, sectionId: true })
  .partial();

const submitAssignmentSchema = z
  .object({
    submissionText: z.string().max(10000).optional().nullable(),
    submissionUrl: z.string().url().max(1000).optional().nullable(),
    storedFileId: z.string().uuid().optional().nullable(),
  })
  .refine((d) => Boolean(d.submissionText || d.submissionUrl || d.storedFileId), {
    message: 'Either submissionText, submissionUrl, or storedFileId is required',
  });

const gradeSubmissionSchema = z.object({
  marks: z.number().nonnegative(),
  feedback: z.string().max(2000).optional().nullable(),
  status: z.enum(['graded', 'returned']).optional().default('graded'),
  resubmissionDueDate: z.coerce.date().optional().nullable(),
});

const createMilestoneSchema = z.object({
  title: z.string().trim().min(2).max(180),
  description: z.string().max(2000).optional().nullable(),
  orderIndex: z.number().int().nonnegative(),
  dueDate: z.coerce.date(),
  maxMarks: z.number().positive().optional().nullable(),
});

const updateMilestoneSchema = createMilestoneSchema.partial();

module.exports = {
  assignmentTargetSchema,
  createAssignmentSchema,
  updateAssignmentSchema,
  submitAssignmentSchema,
  gradeSubmissionSchema,
  createMilestoneSchema,
  updateMilestoneSchema,
};
