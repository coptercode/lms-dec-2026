const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./aiTutor.service');

const getStatus = asyncHandler(async (req, res) => {
  res.json({ success: true, data: service.getTutorStatus() });
});

const listSessions = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listSessions(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const getSessionById = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getSessionById(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const createSession = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.createSession(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const deleteSession = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await service.deleteSession(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'AI tutor session deleted' });
});

const listMessages = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listMessages(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const sendMessage = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.sendMessage(req.params.id, schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const getUsage = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getSchoolMonthlyAiUsage(schoolId);
  res.json({ success: true, data });
});

const getUsageBreakdown = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getUsageBreakdown(schoolId);
  res.json({ success: true, data });
});

const updateLimits = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.updateAiLimits(schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

module.exports = {
  getStatus,
  listSessions,
  getSessionById,
  createSession,
  deleteSession,
  listMessages,
  sendMessage,
  getUsage,
  getUsageBreakdown,
  updateLimits,
};
