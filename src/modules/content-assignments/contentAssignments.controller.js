const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./contentAssignments.service');

const listContentAssignments = asyncHandler(async (req, res) => {
  const data = await service.listContentAssignments(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getContentAssignment = asyncHandler(async (req, res) => {
  const data = await service.getContentAssignment(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const createContentAssignment = asyncHandler(async (req, res) => {
  const data = await service.createContentAssignment(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateContentAssignment = asyncHandler(async (req, res) => {
  const data = await service.updateContentAssignment(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteContentAssignment = asyncHandler(async (req, res) => {
  await service.deleteContentAssignment(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, message: 'Content assignment deleted' });
});

module.exports = {
  listContentAssignments,
  getContentAssignment,
  createContentAssignment,
  updateContentAssignment,
  deleteContentAssignment,
};
