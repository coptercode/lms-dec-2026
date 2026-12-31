const { z } = require('zod');

const createAcademicYearSchema = z.object({
  name: z.string().min(4).max(40),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  isCurrent: z.boolean().optional().default(false),
});

const updateAcademicYearSchema = createAcademicYearSchema.partial();

const createClassRoomSchema = z.object({
  gradeLevelId: z.string().uuid(),
  academicYearId: z.string().uuid(),
  name: z.string().min(1).max(80),
});

const updateClassRoomSchema = z.object({
  name: z.string().min(1).max(80).optional(),
});

const createSectionSchema = z.object({
  classRoomId: z.string().uuid(),
  name: z.string().min(1).max(40),
  classTeacherId: z.string().uuid().optional().nullable(),
});

const updateSectionSchema = z.object({
  name: z.string().min(1).max(40).optional(),
  classTeacherId: z.string().uuid().optional().nullable(),
});

const rolloverSchema = z.object({
  sourceAcademicYearId: z.string().uuid(),
  targetAcademicYearId: z.string().uuid(),
  setTargetAsCurrent: z.boolean().optional().default(false),
  classMappings: z
    .array(
      z.object({
        sourceClassRoomId: z.string().uuid(),
        targetGradeLevelId: z.string().uuid().optional(),
        targetClassName: z.string().trim().min(1).max(80).optional(),
        cloneSections: z.boolean().optional().default(true),
      })
    )
    .optional()
    .default([]),
  studentPromotions: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        targetClassName: z.string().trim().min(1).max(80),
        targetSectionName: z.string().trim().min(1).max(40),
        rollNumber: z.string().max(30).optional().nullable(),
      })
    )
    .optional()
    .default([]),
});

const createSubjectSelectionSchema = z.object({
  studentId: z.string().uuid(),
  academicYearId: z.string().uuid(),
  subjectId: z.string().uuid(),
});

const updateSubjectSelectionSchema = z.object({
  status: z.enum(['active', 'dropped']),
});

module.exports = {
  createAcademicYearSchema,
  updateAcademicYearSchema,
  createClassRoomSchema,
  updateClassRoomSchema,
  createSectionSchema,
  updateSectionSchema,
  rolloverSchema,
  createSubjectSelectionSchema,
  updateSubjectSelectionSchema,
};
