const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./aiVideos.service');

const getCapabilities = asyncHandler(async (req, res) => {
  res.json({ success: true, data: service.getCapabilities() });
});

const listAiVideos = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listAiVideos(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const getAiVideoById = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getAiVideoById(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const createAiVideo = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.createAiVideo(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const generateScript = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.generateScript(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const approveScript = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.approveScript(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const submitRenderJob = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.submitRenderJob(req.params.id, schoolId, req.user, req.ip);
  res.status(202).json({ success: true, data });
});

const retryRenderJob = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.retryRenderJob(req.params.id, schoolId, req.user, req.ip);
  res.status(202).json({ success: true, data });
});

const refreshJobStatus = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.refreshJobStatus(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const updateAiVideo = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.updateAiVideo(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const approveAiVideo = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.approveAiVideo(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const rejectAiVideo = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.rejectAiVideo(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const reopenAiVideo = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.reopenAiVideo(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const publishAiVideo = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.publishAiVideo(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const linkToStudyMaterial = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.linkToStudyMaterial(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteAiVideo = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await service.deleteAiVideo(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'AI video deleted' });
});

module.exports = {
  getCapabilities,
  listAiVideos,
  getAiVideoById,
  createAiVideo,
  generateScript,
  approveScript,
  submitRenderJob,
  retryRenderJob,
  refreshJobStatus,
  updateAiVideo,
  approveAiVideo,
  rejectAiVideo,
  reopenAiVideo,
  publishAiVideo,
  linkToStudyMaterial,
  deleteAiVideo,
};
