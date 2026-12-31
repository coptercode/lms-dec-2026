const { z } = require('zod');

const createBoardSchema = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(30).toUpperCase(),
  description: z.string().max(500).optional(),
  isActive: z.boolean().optional(),
});

const updateBoardSchema = createBoardSchema.partial();

const createGradeSchema = z.object({
  gradeNumber: z.number().int().min(1).max(12),
  name: z.string().min(2).max(60),
});

const createExamPatternSchema = z.object({
  boardId: z.string().uuid(),
  gradeLevelId: z.string().uuid(),
  subjectId: z.string().uuid(),
  name: z.string().min(2).max(150),
  totalMarks: z.number().int().positive(),
  durationMinutes: z.number().int().positive(),
  sections: z.array(
    z.object({
      name: z.string().min(1),
      questionType: z.string().min(1),
      count: z.number().int().positive(),
      marksPerQuestion: z.number().positive(),
    })
  ).min(1),
});

const updateExamPatternSchema = createExamPatternSchema.partial();

module.exports = {
  createBoardSchema,
  updateBoardSchema,
  createGradeSchema,
  createExamPatternSchema,
  updateExamPatternSchema,
};
