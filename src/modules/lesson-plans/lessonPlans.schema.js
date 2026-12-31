const { z } = require('zod');

const createLessonPlanSchema = z.object({
  sectionId: z.string().uuid(),
  topicId: z.string().uuid(),
  title: z.string().min(2).max(180),
  objectives: z.string().max(2000).optional().nullable(),
  notes: z.string().max(4000).optional().nullable(),
  scheduledDate: z.coerce.date(),
  status: z.enum(['planned', 'in_progress', 'completed', 'cancelled']).optional().default('planned'),
});

const updateLessonPlanSchema = createLessonPlanSchema.omit({ sectionId: true, topicId: true }).partial();

module.exports = {
  createLessonPlanSchema,
  updateLessonPlanSchema,
};
