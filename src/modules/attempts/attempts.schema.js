const { z } = require('zod');

const startAttemptSchema = z.object({
  assessmentId: z.string().uuid(),
});

const studentAnswerValueSchema = z.union([
  z.string().max(50000),
  z.number().finite(),
  z.boolean(),
  z.null(),
  z.array(z.string().max(1000)).max(100),
  z.record(z.string().max(1000), z.union([z.string().max(1000), z.number().finite(), z.null()])),
]);

const submitAttemptSchema = z.object({
  responses: z.array(
    z.object({
      questionId: z.string().uuid(),
      answer: studentAnswerValueSchema.optional(),
    })
  ),
  submitIdempotencyKey: z.string().trim().min(8).max(128).optional().nullable(),
});

const autosaveAttemptSchema = submitAttemptSchema;

const gradeAttemptSchema = z.object({
  grades: z.array(
    z.object({
      questionId: z.string().uuid(),
      marksAwarded: z.number().finite().nonnegative(),
      isCorrect: z.boolean().optional(),
      graderComment: z.string().max(1000).optional().nullable(),
    })
  ).min(1),
});

module.exports = {
  startAttemptSchema,
  autosaveAttemptSchema,
  submitAttemptSchema,
  gradeAttemptSchema,
};
