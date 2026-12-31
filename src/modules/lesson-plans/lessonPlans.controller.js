const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./lessonPlans.service');

const listLessonPlans = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listLessonPlans(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const getLessonPlanById = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getLessonPlanById(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const createLessonPlan = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.createLessonPlan(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateLessonPlan = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.updateLessonPlan(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteLessonPlan = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await service.deleteLessonPlan(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'Lesson plan deleted' });
});

module.exports = {
  getLessonPlanById,
  listLessonPlans,
  createLessonPlan,
  updateLessonPlan,
  deleteLessonPlan,
};
