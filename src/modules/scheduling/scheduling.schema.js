const { z } = require('zod');

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const createTimetableSlotSchema = z.object({
  sectionId: z.string().uuid(),
  subjectId: z.string().uuid(),
  teacherId: z.string().uuid(),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(timeRegex, 'Use HH:MM 24-hour format'),
  endTime: z.string().regex(timeRegex, 'Use HH:MM 24-hour format'),
  room: z.string().max(40).optional().nullable(),
});

const updateTimetableSlotSchema = createTimetableSlotSchema.partial();

const createHolidaySchema = z.object({
  academicYearId: z.string().uuid(),
  title: z.string().min(2).max(160),
  date: z.coerce.date(),
  description: z.string().max(500).optional().nullable(),
});

const updateHolidaySchema = createHolidaySchema.omit({ academicYearId: true }).partial();

const createCalendarEventSchema = z.object({
  academicYearId: z.string().uuid(),
  sectionId: z.string().uuid().optional().nullable(),
  subjectId: z.string().uuid().optional().nullable(),
  targetRole: z.enum(['student', 'teacher', 'parent', 'super_admin']).optional().nullable(),
  title: z.string().min(2).max(180),
  eventType: z.enum(['exam', 'event', 'meeting', 'deadline']),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  description: z.string().max(1000).optional().nullable(),
});

const updateCalendarEventSchema = createCalendarEventSchema.omit({ academicYearId: true }).partial();

module.exports = {
  createTimetableSlotSchema,
  updateTimetableSlotSchema,
  createHolidaySchema,
  updateHolidaySchema,
  createCalendarEventSchema,
  updateCalendarEventSchema,
};
