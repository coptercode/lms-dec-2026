const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./assessments.service');
const analyticsService = require('./assessmentsAnalytics.service');

const listAssessments = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listAssessments(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const getAssessment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getAssessment(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const createAssessment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.createAssessment(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateAssessment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.updateAssessment(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteAssessment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await service.deleteAssessment(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'Assessment deleted' });
});

const publishAssessment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.publishAssessment(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const unpublishAssessment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.unpublishAssessment(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const publishResults = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.publishResults(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const getAssessmentAnalytics = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await analyticsService.getAssessmentAnalytics(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const exportAssessmentAnalyticsCsv = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const { filename, csv } = await analyticsService.exportAssessmentAnalyticsCsv(req.params.id, schoolId, req.user);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(csv);
});

const addQuestion = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.addQuestion(req.params.id, schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const addQuestionFromBank = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.addQuestionFromBank(req.params.id, schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateQuestion = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.updateQuestion(req.params.id, req.params.questionId, schoolId, req.body, req.user);
  res.json({ success: true, data });
});

const deleteQuestion = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await service.deleteQuestion(req.params.id, req.params.questionId, schoolId, req.user);
  res.json({ success: true, message: 'Question deleted' });
});

module.exports = {
  listAssessments,
  getAssessment,
  createAssessment,
  updateAssessment,
  deleteAssessment,
  publishAssessment,
  unpublishAssessment,
  publishResults,
  getAssessmentAnalytics,
  exportAssessmentAnalyticsCsv,
  addQuestion,
  addQuestionFromBank,
  updateQuestion,
  deleteQuestion,
};
