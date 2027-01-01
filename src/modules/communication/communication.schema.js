const { z } = require('zod');

const createAnnouncementSchema = z.object({
  targetRole: z
    .enum(['student', 'teacher', 'parent', 'super_admin'])
    .optional()
    .nullable(),
  sectionId: z.string().uuid().optional().nullable(),
  title: z.string().min(2).max(180),
  body: z.string().min(2).max(4000),
});

const sendDirectMessageSchema = z.object({
  recipientId: z.string().uuid(),
  subject: z.string().min(1).max(180),
  body: z.string().min(1).max(4000),
});

const createLiveClassSchema = z
  .object({
    sectionId: z.string().uuid(),
    subjectId: z.string().uuid(),
    teacherId: z.string().uuid().optional(),
    title: z.string().min(2).max(180),
    description: z.string().max(2000).optional().nullable(),
    autoGenerateMeeting: z.boolean().optional().default(false),
    meetingUrl: z.string().url().max(1000).optional().nullable(),
    provider: z.string().max(60).optional().nullable(),
    externalMeetingId: z.string().max(180).optional().nullable(),
    recordingUrl: z.string().url().max(1000).optional().nullable(),
    status: z.enum(['scheduled', 'live', 'completed', 'cancelled']).optional().default('scheduled'),
    cancelledReason: z.string().max(500).optional().nullable(),
    scheduledStart: z.coerce.date(),
    scheduledEnd: z.coerce.date(),
  })
  .refine((d) => d.autoGenerateMeeting || Boolean(d.meetingUrl), {
    message: 'Provide a meetingUrl or set autoGenerateMeeting=true (requires Jitsi Meet configured)',
  });

const updateLiveClassSchema = z.object({
  sectionId: z.string().uuid().optional(),
  subjectId: z.string().uuid().optional(),
  teacherId: z.string().uuid().optional(),
  title: z.string().min(2).max(180).optional(),
  description: z.string().max(2000).optional().nullable(),
  meetingUrl: z.string().url().max(1000).optional(),
  provider: z.string().max(60).optional().nullable(),
  externalMeetingId: z.string().max(180).optional().nullable(),
  recordingUrl: z.string().url().max(1000).optional().nullable(),
  status: z.enum(['scheduled', 'live', 'completed', 'cancelled']).optional(),
  cancelledReason: z.string().max(500).optional().nullable(),
  scheduledStart: z.coerce.date().optional(),
  scheduledEnd: z.coerce.date().optional(),
});

const markLiveClassAttendanceSchema = z.object({
  records: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        status: z.enum(['present', 'absent', 'late', 'excused']),
        joinedAt: z.coerce.date().optional().nullable(),
        leftAt: z.coerce.date().optional().nullable(),
        durationMinutes: z.number().int().nonnegative().max(1440).optional().nullable(),
        remarks: z.string().max(500).optional().nullable(),
      })
    )
    .min(1)
    .max(200),
});

const lockLiveClassSchema = z.object({
  isLocked: z.boolean(),
});

const updateParticipantSchema = z.object({
  isMuted: z.boolean().optional(),
  remove: z.boolean().optional(),
});

const startRecordingSchema = z.object({
  storageKey: z.string().max(500).optional().nullable(),
  storedFileId: z.string().uuid().optional().nullable(),
  retentionPeriod: z.string().max(40).optional().default('365d'),
});

const stopRecordingSchema = z.object({
  storageKey: z.string().max(500).optional().nullable(),
  storedFileId: z.string().uuid().optional().nullable(),
  stoppedReason: z.string().max(500).optional().nullable(),
});

module.exports = {
  createAnnouncementSchema,
  sendDirectMessageSchema,
  createLiveClassSchema,
  updateLiveClassSchema,
  markLiveClassAttendanceSchema,
  lockLiveClassSchema,
  updateParticipantSchema,
  startRecordingSchema,
  stopRecordingSchema,
};
