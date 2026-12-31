const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./leaveRequests.service');

const listLeaveRequests = asyncHandler(async (req, res) => {
  const data = await service.listLeaveRequests(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getLeaveRequest = asyncHandler(async (req, res) => {
  const data = await service.getLeaveRequest(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const createLeaveRequest = asyncHandler(async (req, res) => {
  const data = await service.createLeaveRequest(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const reviewLeaveRequest = asyncHandler(async (req, res) => {
  const data = await service.reviewLeaveRequest(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const cancelLeaveRequest = asyncHandler(async (req, res) => {
  const data = await service.cancelLeaveRequest(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, data });
});

module.exports = {
  listLeaveRequests,
  getLeaveRequest,
  createLeaveRequest,
  reviewLeaveRequest,
  cancelLeaveRequest,
};
