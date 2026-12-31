const { z } = require('zod');
const { QUESTION_TYPES, validateQuestionFields } = require('../assessments/questionValidation');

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

const difficultyEnum = z.enum(['easy', 'medium', 'hard']);

const baseBankFields = {
  subjectId: z.string().uuid(),
  chapterId: z.string().uuid().optional().nullable(),
  topicId: z.string().uuid().optional().nullable(),
  questionType: z.enum(QUESTION_TYPES),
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
  difficulty: difficultyEnum.optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  explanation: z.string().max(2000).optional().nullable(),
};

const createQuestionBankItemSchema = z.object(baseBankFields).superRefine((data, ctx) => {
  const result = validateQuestionFields(data);
  if (!result.valid) {
    for (const msg of result.errors) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: msg });
    }
  }
});

const updateQuestionBankItemSchema = z.object(baseBankFields).partial();

module.exports = {
  createQuestionBankItemSchema,
  updateQuestionBankItemSchema,
};
