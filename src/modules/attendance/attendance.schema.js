const { z } = require('zod');

const markStudentAttendanceSchema = z.object({
  sectionId: z.string().uuid(),
  date: z.coerce.date(),
  records: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        status: z.enum(['present', 'absent', 'late', 'excused']),
        remarks: z.string().max(300).optional().nullable(),
      })
    )
    .min(1)
    .refine(
      (records) => new Set(records.map((r) => r.studentId)).size === records.length,
      { message: 'Duplicate studentId entries are not allowed in bulk attendance records' }
    ),
});

const markTeacherAttendanceSchema = z.object({
  date: z.coerce.date(),
  records: z
    .array(
      z.object({
        teacherId: z.string().uuid(),
        status: z.enum(['present', 'absent', 'leave', 'half_day']),
        remarks: z.string().max(300).optional().nullable(),
      })
    )
    .min(1),
});

module.exports = {
  markStudentAttendanceSchema,
  markTeacherAttendanceSchema,
};
