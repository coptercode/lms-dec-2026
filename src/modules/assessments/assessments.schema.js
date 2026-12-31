const { z } = require('zod');
const { QUESTION_TYPES, validateQuestionFields } = require('./questionValidation');

const jsonValueSchema = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ])
);

const createAssessmentSchema = z
  .object({
    subjectId: z.string().uuid(),
    chapterId: z.string().uuid().optional().nullable(),
    sectionId: z.string().uuid().optional().nullable(),
    title: z.string().min(2).max(180),
    type: z.enum(['chapter_quiz', 'unit_test', 'term_exam', 'practice']),
    durationMinutes: z.number().int().positive(),
    totalMarks: z.number().positive(),
    passPercentage: z.number().finite().min(0).max(100).optional(),
    maxAttempts: z.number().int().positive().max(100).optional().nullable(),
    scheduledAt: z.coerce.date().optional().nullable(),
    endsAt: z.coerce.date().optional().nullable(),
    shuffleQuestions: z.boolean().optional(),
    shuffleOptions: z.boolean().optional(),
    isResultPublished: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.scheduledAt && data.endsAt && data.endsAt <= data.scheduledAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'endsAt must be after scheduledAt',
      });
    }
  });

const updateAssessmentSchema = z
  .object({
    subjectId: z.string().uuid().optional(),
    chapterId: z.string().uuid().optional().nullable(),
    sectionId: z.string().uuid().optional().nullable(),
    title: z.string().min(2).max(180).optional(),
    type: z.enum(['chapter_quiz', 'unit_test', 'term_exam', 'practice']).optional(),
    durationMinutes: z.number().int().positive().optional(),
    totalMarks: z.number().positive().optional(),
    passPercentage: z.number().finite().min(0).max(100).optional(),
    maxAttempts: z.number().int().positive().max(100).optional().nullable(),
    scheduledAt: z.coerce.date().optional().nullable(),
    endsAt: z.coerce.date().optional().nullable(),
    shuffleQuestions: z.boolean().optional(),
    shuffleOptions: z.boolean().optional(),
    isResultPublished: z.boolean().optional(),
  });

const addQuestionFromBankSchema = z.object({
  questionBankItemId: z.string().uuid(),
  orderIndex: z.number().int().positive(),
  marks: z.number().finite().positive().optional(),
});

const questionTypeEnum = z.enum(QUESTION_TYPES);

const baseQuestionFields = {
  questionType: questionTypeEnum,
  prompt: z.string().min(2).max(4000),
  options: jsonValueSchema.optional().nullable(),
  correctAnswer: jsonValueSchema.optional().nullable(),
  marks: z.number().finite().positive(),
  negativeMarks: z.number().finite().nonnegative().optional().nullable(),
  partialCredit: z.boolean().optional(),
  numericTolerance: z.number().finite().nonnegative().optional().nullable(),
  numericUnit: z.string().trim().min(1).max(40).optional().nullable(),
  maxWords: z.number().int().positive().max(10000).optional().nullable(),
  maxChars: z.number().int().positive().max(50000).optional().nullable(),
  orderIndex: z.number().int().positive(),
  explanation: z.string().max(2000).optional().nullable(),
};

const createQuestionSchema = z.object(baseQuestionFields).superRefine((data, ctx) => {
  const result = validateQuestionFields(data);
  if (!result.valid) {
    for (const msg of result.errors) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: msg,
      });
    }
  }
});

// Partial update schema; full cross-field validation runs in service after merging with existing DB row.
const updateQuestionSchema = z.object(baseQuestionFields).partial();

module.exports = {
  createAssessmentSchema,
  updateAssessmentSchema,
  createQuestionSchema,
  updateQuestionSchema,
  addQuestionFromBankSchema,
};
