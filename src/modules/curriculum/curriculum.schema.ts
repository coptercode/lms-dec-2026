import { z } from 'zod';
import {
  Medium,
  PaperComponentType,
  SubjectType,
  SyllabusStatus,
} from '../../generated/prisma/client.js';
import { ErrorResponseSchema, openApiRegistry } from '../../shared/openapi/registry.js';

export const IMPORT_LIMITS = {
  MAX_PAPER_COMPONENTS: 10,
  MAX_UNITS: 20,
  MAX_CHAPTERS_PER_UNIT: 25,
  MAX_TOPICS_PER_CHAPTER: 30,
  MAX_OUTCOMES_PER_TOPIC: 15,
  MAX_TOTAL_UNITS: 20,
  MAX_TOTAL_CHAPTERS: 100,
  MAX_TOTAL_TOPICS: 500,
  MAX_TOTAL_OUTCOMES: 1000,
} as const;

export const MediumSchema = z.enum(Medium);
export const SubjectTypeSchema = z.enum(SubjectType);
export const SyllabusStatusSchema = z.enum(SyllabusStatus);
export const PaperComponentTypeSchema = z.enum(PaperComponentType);

export const AssignReviewerBoardBodySchema = z
  .object({
    userId: z.uuid(),
    boardId: z.uuid(),
  })
  .openapi('AssignReviewerBoardRequest');

export const CreateStreamBodySchema = z
  .object({
    code: z.string().min(2).max(40),
    name: z.string().min(2).max(120),
    description: z.string().max(500).optional(),
  })
  .openapi('CreateStreamRequest');

export const CreateSubjectBodySchema = z
  .object({
    boardId: z.uuid(),
    code: z.string().min(2).max(40),
    name: z.string().min(2).max(120),
    subjectType: SubjectTypeSchema.default(SubjectType.COMPULSORY),
  })
  .openapi('CreateSubjectRequest');

export const CreateSyllabusBodySchema = z
  .object({
    boardId: z.uuid(),
    classId: z.uuid(),
    streamId: z.uuid().nullable().optional(),
    subjectId: z.uuid(),
    medium: MediumSchema.default(Medium.ENGLISH),
    academicYearLabel: z.string().min(4).max(20),
    paperCode: z.string().min(1).max(40).nullable().optional(),
    title: z.string().min(2).max(200),
    isSample: z.boolean().default(false),
  })
  .openapi('CreateSyllabusRequest');

export const CreatePaperComponentBodySchema = z
  .object({
    code: z.string().min(1).max(40),
    title: z.string().min(2).max(200),
    componentType: PaperComponentTypeSchema.default(PaperComponentType.THEORY),
    sequenceOrder: z.number().int().min(1),
  })
  .openapi('CreatePaperComponentRequest');

export const CreateUnitBodySchema = z
  .object({
    paperComponentId: z.uuid().nullable().optional(),
    code: z.string().min(1).max(40),
    title: z.string().min(2).max(200),
    sequenceOrder: z.number().int().min(1),
  })
  .openapi('CreateUnitRequest');

export const CreateChapterBodySchema = z
  .object({
    unitId: z.uuid(),
    code: z.string().min(1).max(40),
    title: z.string().min(2).max(200),
    sequenceOrder: z.number().int().min(1),
    estimatedHours: z.number().int().min(1).max(500).optional(),
  })
  .openapi('CreateChapterRequest');

export const CreateTopicBodySchema = z
  .object({
    chapterId: z.uuid(),
    code: z.string().min(1).max(40),
    title: z.string().min(2).max(200),
    sequenceOrder: z.number().int().min(1),
    objectives: z.string().max(1000).optional(),
    prerequisites: z.string().max(1000).optional(),
    difficulty: z.string().max(40).optional(),
    estimatedMinutes: z.number().int().min(1).max(600).optional(),
  })
  .openapi('CreateTopicRequest');

export const CreateOutcomeBodySchema = z
  .object({
    topicId: z.uuid(),
    code: z.string().min(1).max(40),
    statement: z.string().min(2).max(1000),
    bloomLevel: z.string().max(40).optional(),
  })
  .openapi('CreateOutcomeRequest');

const ImportOutcomeSchema = z.object({
  code: z.string().min(1).max(40),
  statement: z.string().min(2).max(1000),
  bloomLevel: z.string().max(40).optional(),
});

const ImportTopicSchema = z.object({
  code: z.string().min(1).max(40),
  title: z.string().min(2).max(200),
  sequenceOrder: z.number().int().min(1),
  objectives: z.string().max(1000).optional(),
  outcomes: z.array(ImportOutcomeSchema).max(IMPORT_LIMITS.MAX_OUTCOMES_PER_TOPIC).default([]),
});

const ImportChapterSchema = z.object({
  code: z.string().min(1).max(40),
  title: z.string().min(2).max(200),
  sequenceOrder: z.number().int().min(1),
  estimatedHours: z.number().int().min(1).max(500).optional(),
  topics: z.array(ImportTopicSchema).max(IMPORT_LIMITS.MAX_TOPICS_PER_CHAPTER).default([]),
});

const ImportUnitSchema = z.object({
  paperComponentCode: z.string().min(1).max(40).optional(),
  code: z.string().min(1).max(40),
  title: z.string().min(2).max(200),
  sequenceOrder: z.number().int().min(1),
  chapters: z.array(ImportChapterSchema).max(IMPORT_LIMITS.MAX_CHAPTERS_PER_UNIT).default([]),
});

const ImportPaperComponentSchema = z.object({
  code: z.string().min(1).max(40),
  title: z.string().min(2).max(200),
  componentType: PaperComponentTypeSchema.default(PaperComponentType.THEORY),
  sequenceOrder: z.number().int().min(1),
});

export const ImportPreviewBodySchema = z
  .object({
    boardId: z.uuid(),
    classId: z.uuid(),
    streamId: z.uuid().nullable().optional(),
    subjectId: z.uuid(),
    medium: MediumSchema.default(Medium.ENGLISH),
    academicYearLabel: z.string().min(4).max(20),
    paperCode: z.string().min(1).max(40).nullable().optional(),
    title: z.string().min(2).max(200),
    isSample: z.boolean().default(true),
    paperComponents: z
      .array(ImportPaperComponentSchema)
      .max(IMPORT_LIMITS.MAX_PAPER_COMPONENTS)
      .default([]),
    units: z.array(ImportUnitSchema).min(1).max(IMPORT_LIMITS.MAX_UNITS),
  })
  .openapi('ImportPreviewRequest');

export type ImportPreviewPayload = z.infer<typeof ImportPreviewBodySchema>;

export const CreateSectionBodySchema = z
  .object({
    academicYearId: z.uuid(),
    campusId: z.uuid().nullable().optional(),
    boardId: z.uuid(),
    classId: z.uuid(),
    streamId: z.uuid().nullable().optional(),
    medium: MediumSchema.default(Medium.ENGLISH),
    code: z.string().min(1).max(40),
    name: z.string().min(1).max(120),
  })
  .openapi('CreateSectionRequest');

export const CreateEnrolmentBodySchema = z
  .object({
    academicYearId: z.uuid(),
    sectionId: z.uuid(),
    studentUserId: z.uuid(),
    subjectIds: z.array(z.uuid()).default([]),
  })
  .openapi('CreateEnrolmentRequest');

export const UpdateSubjectSelectionsBodySchema = z
  .object({
    subjectIds: z.array(z.uuid()).min(1),
  })
  .openapi('UpdateSubjectSelectionsRequest');

export const CreateTeacherAllocationBodySchema = z
  .object({
    academicYearId: z.uuid(),
    sectionId: z.uuid(),
    subjectId: z.uuid(),
    teacherUserId: z.uuid(),
  })
  .openapi('CreateTeacherAllocationRequest');

export const SyllabusListQuerySchema = z.object({
  boardId: z.uuid().optional(),
  classId: z.uuid().optional(),
  subjectId: z.uuid().optional(),
  medium: MediumSchema.optional(),
  status: SyllabusStatusSchema.optional(),
  academicYearLabel: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const SubjectListQuerySchema = z.object({
  boardId: z.uuid().optional(),
});

export const VersionIdParamSchema = z.object({ versionId: z.uuid() });
export const ImportIdParamSchema = z.object({ importId: z.uuid() });
export const EnrolmentIdParamSchema = z.object({ enrolmentId: z.uuid() });
export const AllocationIdParamSchema = z.object({ allocationId: z.uuid() });

const jsonContent = (schema: z.ZodType) => ({
  'application/json': { schema },
});

const errorResponses = {
  400: { description: 'Bad request', content: jsonContent(ErrorResponseSchema) },
  401: { description: 'Unauthorized', content: jsonContent(ErrorResponseSchema) },
  403: { description: 'Forbidden', content: jsonContent(ErrorResponseSchema) },
  404: { description: 'Not found', content: jsonContent(ErrorResponseSchema) },
  409: { description: 'Conflict', content: jsonContent(ErrorResponseSchema) },
  422: { description: 'Validation error', content: jsonContent(ErrorResponseSchema) },
};

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/curriculum/boards',
  tags: ['Curriculum'],
  summary: 'List boards and allowed class levels (ICSE and ISC separate)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Boards list' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/curriculum/syllabi',
  tags: ['Curriculum'],
  summary: 'List syllabus versions (students see only PUBLISHED matching their enrolment)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Paginated syllabi' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/curriculum/syllabi',
  tags: ['Curriculum'],
  summary: 'Create a DRAFT syllabus version (platform-only)',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(CreateSyllabusBodySchema) } },
  responses: { 201: { description: 'Syllabus created' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/curriculum/syllabi/{versionId}',
  tags: ['Curriculum'],
  summary: 'Get full syllabus tree (paper components -> units -> chapters -> topics -> outcomes)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Syllabus tree' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/curriculum/syllabi/{versionId}/clone',
  tags: ['Curriculum'],
  summary: 'Clone syllabus into a new DRAFT preserving stable topicKey values',
  security: [{ bearerAuth: [] }],
  responses: { 201: { description: 'Cloned draft syllabus' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/curriculum/syllabi/{versionId}/approve',
  tags: ['Curriculum'],
  summary: 'Approve a DRAFT syllabus (creator cannot approve)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Syllabus approved' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/curriculum/syllabi/{versionId}/publish',
  tags: ['Curriculum'],
  summary: 'Publish an APPROVED syllabus and archive any prior published version',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Syllabus published' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/curriculum/import/template',
  tags: ['Curriculum'],
  summary: 'Get curriculum import JSON template with clearly labelled [SAMPLE] data',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Import template' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/curriculum/import/preview',
  tags: ['Curriculum'],
  summary: 'Validate and preview a curriculum import without mutating syllabus tables',
  security: [{ bearerAuth: [] }],
  request: { body: { content: jsonContent(ImportPreviewBodySchema) } },
  responses: { 201: { description: 'Import preview saved' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/curriculum/import/{importId}/approve',
  tags: ['Curriculum'],
  summary: 'Approve and apply a previewed import into a DRAFT syllabus (creator cannot approve)',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Import applied' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/curriculum/import/{importId}/rollback',
  tags: ['Curriculum'],
  summary: 'Rollback an applied import while the draft is unedited, uncloned and still DRAFT',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Import rolled back' }, ...errorResponses },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/curriculum/my-students',
  tags: ['Curriculum'],
  summary: 'List actively enrolled students taking the teacher allocated subject in that section',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Allocated students' }, ...errorResponses },
});
