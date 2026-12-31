const { z } = require('zod');

const createSubjectSchema = z.object({
  gradeLevelId: z.string().uuid(),
  catalogId: z.string().uuid().optional().nullable(),
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(40),
  description: z.string().max(500).optional(),
  curriculumVersion: z.string().trim().min(1).max(40).optional(),
  isActive: z.boolean().optional(),
  isGlobal: z.boolean().optional().default(false),
});

const updateSubjectSchema = z.object({
  catalogId: z.string().uuid().optional().nullable(),
  name: z.string().min(2).max(120).optional(),
  code: z.string().min(2).max(40).optional(),
  description: z.string().max(500).optional().nullable(),
  curriculumVersion: z.string().trim().min(1).max(40).optional(),
  isActive: z.boolean().optional(),
});

const createChapterSchema = z.object({
  subjectId: z.string().uuid(),
  title: z.string().min(2).max(180),
  orderIndex: z.number().int().positive(),
  description: z.string().max(1000).optional(),
});

const updateChapterSchema = z.object({
  title: z.string().min(2).max(180).optional(),
  orderIndex: z.number().int().positive().optional(),
  description: z.string().max(1000).optional().nullable(),
});

const createTopicSchema = z.object({
  chapterId: z.string().uuid(),
  title: z.string().min(2).max(180),
  orderIndex: z.number().int().positive(),
  contentSummary: z.string().max(2000).optional(),
  learningObjectives: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
});

const updateTopicSchema = z.object({
  title: z.string().min(2).max(180).optional(),
  orderIndex: z.number().int().positive().optional(),
  contentSummary: z.string().max(2000).optional().nullable(),
  learningObjectives: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
});

const createCurriculumVersionSchema = z.object({
  boardId: z.string().uuid(),
  gradeLevelId: z.string().uuid(),
  versionLabel: z.string().trim().min(1).max(60),
  notes: z.string().max(1000).optional().nullable(),
  isGlobal: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
  publish: z.boolean().optional().default(false),
});

const createTeacherAssignmentSchema = z.object({
  teacherId: z.string().uuid(),
  sectionId: z.string().uuid(),
  subjectId: z.string().uuid(),
  academicYearId: z.string().uuid(),
});

const importCurriculumSchema = z.object({
  boardCode: z.string().trim().min(2).max(30).toUpperCase(),
  gradeNumber: z.number().int().min(9).max(12),
  subjects: z.array(
    z.object({
      code: z.string().trim().min(2).max(40),
      name: z.string().trim().min(2).max(120),
      description: z.string().max(500).optional().nullable(),
      chapters: z.array(
        z.object({
          orderIndex: z.number().int().positive(),
          title: z.string().trim().min(2).max(180),
          description: z.string().max(1000).optional().nullable(),
          topics: z.array(
            z.object({
              orderIndex: z.number().int().positive(),
              title: z.string().trim().min(2).max(180),
              contentSummary: z.string().max(2000).optional().nullable(),
            })
          ).optional().default([]),
        })
      ).optional().default([]),
    })
  ).min(1),
});

module.exports = {
  createSubjectSchema,
  updateSubjectSchema,
  createChapterSchema,
  updateChapterSchema,
  createTopicSchema,
  updateTopicSchema,
  createCurriculumVersionSchema,
  createTeacherAssignmentSchema,
  importCurriculumSchema,
};
