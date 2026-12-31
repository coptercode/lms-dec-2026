const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./assignments.service');

const listAssignments = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listAssignments(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const getAssignment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getAssignment(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const createAssignment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.createAssignment(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateAssignment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.updateAssignment(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteAssignment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await service.deleteAssignment(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'Assignment deleted' });
});

const submitAssignment = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.submitAssignment(req.params.id, schoolId, req.body, req.user);
  res.status(201).json({ success: true, data });
});

const listSubmissions = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listSubmissions(req.params.id, schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const gradeSubmission = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.gradeSubmission(req.params.id, req.params.submissionId, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listSubmissionRevisions = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listSubmissionRevisions(req.params.id, req.params.submissionId, schoolId, req.user);
  res.json({ success: true, data });
});

const listMilestones = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listMilestones(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const createMilestone = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.createMilestone(req.params.id, schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateMilestone = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.updateMilestone(req.params.id, req.params.milestoneId, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteMilestone = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await service.deleteMilestone(req.params.id, req.params.milestoneId, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'Project milestone deleted' });
});

module.exports = {
  listAssignments,
  getAssignment,
  createAssignment,
  updateAssignment,
  deleteAssignment,
  submitAssignment,
  listSubmissions,
  listSubmissionRevisions,
  gradeSubmission,
  listMilestones,
  createMilestone,
  updateMilestone,
  deleteMilestone,
};
