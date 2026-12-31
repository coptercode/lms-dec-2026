const { z } = require('zod');

const TUTOR_MODES = ['doubt', 'explain', 'example', 'summary', 'revision'];

const createSessionSchema = z.object({
  topicId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(180),
});

const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  mode: z.enum(TUTOR_MODES).optional().default('doubt'),
});

module.exports = {
  TUTOR_MODES,
  createSessionSchema,
  sendMessageSchema,
};
