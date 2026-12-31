import { z } from 'zod';
import { AttendanceStatus, NotificationChannel } from '../../generated/prisma/client.js';
import { ErrorResponseSchema, openApiRegistry } from '../../shared/openapi/registry.js';

const decimalStringSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v), {
    error: 'Marks must be a non-negative decimal with up to 4 decimal places',
  });

export const CreateAssignmentBodySchema = z
  .object({
    sectionId: z.uuid(),
    subjectId: z.uuid(),
    topicKey: z.uuid().nullable().optional(),
    rubricId: z.uuid().nullable().optional(),
    title: z.string().min(2).max(200),
    instructions: z.string().min(2).max(10000),
    maxMarks: decimalStringSchema,
    dueAt: z.iso.datetime(),
    allowLateSubmission: z.boolean().default(true),
    allowResubmission: z.boolean().default(true),
    maxSubmissions: z.number().int().min(1).max(20).default(3),
    isGroupProject: z.boolean().default(false),
  })
  .openapi('CreateAssignmentRequest');

export const CreateAssignmentGroupBodySchema = z
  .object({
    name: z.string().min(1).max(100),
    memberStudentIds: z.array(z.uuid()).min(1).max(20),
  })
  .openapi('CreateAssignmentGroupRequest');

export const SubmitAssignmentBodySchema = z
  .object({
    textContent: z.string().max(20000).optional(),
    groupId: z.uuid().nullable().optional(),
  })
  .openapi('SubmitAssignmentRequest');

export const SubmissionUploadUrlBodySchema = z
  .object({
    mimeType: z.string().min(3).max(120),
    sizeBytes: z.number().int().positive(),
  })
  .openapi('SubmissionUploadUrlRequest');

export const GradeSubmissionBodySchema = z
  .object({
    earnedMarks: decimalStringSchema,
    rubricScores: z.record(z.string(), z.unknown()).optional(),
    feedback: z.string().max(5000).optional(),
    reason: z.string().min(3).max(500).optional(),
  })
  .openapi('GradeSubmissionRequest');

export const CreateRoomBodySchema = z
  .object({
    campusId: z.uuid().nullable().optional(),
    code: z.string().min(1).max(40),
    name: z.string().min(1).max(120),
    capacity: z.number().int().positive().optional(),
  })
  .openapi('CreateRoomRequest');

export const CreateTimetableSlotBodySchema = z
  .object({
    academicYearId: z.uuid(),
    sectionId: z.uuid(),
    subjectId: z.uuid(),
    teacherUserId: z.uuid(),
    roomId: z.uuid(),
    dayOfWeek: z.number().int().min(1).max(7),
    startMinute: z.number().int().min(0).max(1438),
    endMinute: z.number().int().min(1).max(1439),
  })
  .refine((d) => d.startMinute < d.endMinute, { error: 'startMinute must be before endMinute' })
  .openapi('CreateTimetableSlotRequest');

export const CreateSubstitutionBodySchema = z
  .object({
    timetableSlotId: z.uuid(),
    substitutionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Use YYYY-MM-DD' }),
    substituteTeacherUserId: z.uuid(),
    reason: z.string().min(3).max(500),
  })
  .openapi('CreateSubstitutionRequest');

export const CreateAttendanceSessionBodySchema = z
  .object({
    sectionId: z.uuid(),
    timetableSlotId: z.uuid().nullable().optional(),
    sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Use YYYY-MM-DD' }),
  })
  .openapi('CreateAttendanceSessionRequest');

export const UpsertAttendanceRecordsBodySchema = z
  .object({
    records: z
      .array(
        z.object({
          studentUserId: z.uuid(),
          status: z.enum(AttendanceStatus),
          note: z.string().max(500).optional(),
        }),
      )
      .min(1),
    reason: z.string().min(3).max(500).optional(),
  })
  .openapi('UpsertAttendanceRecordsRequest');

export const UpsertNotificationPreferenceBodySchema = z
  .object({
    channel: z.enum(NotificationChannel),
    enabled: z.boolean().default(true),
    quietHoursStartMinute: z.number().int().min(0).max(1439).nullable().optional(),
    quietHoursEndMinute: z.number().int().min(0).max(1439).nullable().optional(),
    timezone: z.string().min(1).max(60).default('Asia/Kolkata'),
  })
  .openapi('UpsertNotificationPreferenceRequest');

export const IdParamSchema = z.object({ id: z.uuid() });
export const SubIdParamSchema = z.object({ subId: z.uuid() });
export const StudentIdParamSchema = z.object({ studentUserId: z.uuid() });
export const TokenParamSchema = z.object({ token: z.string().min(10) });

const jsonContent = (schema: z.ZodType) => ({ 'application/json': { schema } });
const errorResponses = {
  400: { description: 'Bad request', content: jsonContent(ErrorResponseSchema) },
  401: { description: 'Unauthorized', content: jsonContent(ErrorResponseSchema) },
  403: { description: 'Forbidden', content: jsonContent(ErrorResponseSchema) },
  404: { description: 'Not found', content: jsonContent(ErrorResponseSchema) },
  409: { description: 'Conflict', content: jsonContent(ErrorResponseSchema) },
  422: { description: 'Validation error', content: jsonContent(ErrorResponseSchema) },
};

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/assignments',
  tags: ['Assignments'],
  summary: 'Create a DRAFT assignment',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateAssignmentBodySchema) } },
  responses: { 201: { description: 'Assignment created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/timetable/slots',
  tags: ['Timetable'],
  summary: 'Create a timetable slot with concurrent clash detection',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateTimetableSlotBodySchema) } },
  responses: { 201: { description: 'Slot created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/attendance/sessions',
  tags: ['Attendance'],
  summary: 'Create an attendance session (one per slot and date)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateAttendanceSessionBodySchema) } },
  responses: { 201: { description: 'Session created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'put',
  path: '/api/v1/notifications/preferences',
  tags: ['Notifications'],
  summary: 'Configure notification channel preferences and quiet hours',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(UpsertNotificationPreferenceBodySchema) } },
  responses: { 200: { description: 'Preference saved' }, ...errorResponses },
});
