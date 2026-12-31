const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./progression.service');

const listProgression = asyncHandler(async (req, res) => {
  const data = await service.listProgression(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const overrideProgression = asyncHandler(async (req, res) => {
  const data = await service.overrideProgression(resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listPolicies = asyncHandler(async (req, res) => {
  const data = await service.listPolicies(resolveSchoolId(req));
  res.json({ success: true, data });
});

const createPolicy = asyncHandler(async (req, res) => {
  const data = await service.createPolicy(resolveSchoolId(req), req.body, req.user, req.ip, req.id);
  res.status(201).json({ success: true, data });
});

const listEvaluations = asyncHandler(async (req, res) => {
  const data = await service.listEvaluations(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const listRegradeRequests = asyncHandler(async (req, res) => {
  const data = await service.listRegradeRequests(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const createRegradeRequest = asyncHandler(async (req, res) => {
  const data = await service.createRegradeRequest(resolveSchoolId(req), req.body, req.user, req.ip, req.id);
  res.status(201).json({ success: true, data });
});

const reviewRegradeRequest = asyncHandler(async (req, res) => {
  const data = await service.reviewRegradeRequest(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip, req.id);
  res.json({ success: true, data });
});

const listFacultyOverrides = asyncHandler(async (req, res) => {
  const data = await service.listFacultyOverrides(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const createFacultyOverride = asyncHandler(async (req, res) => {
  const data = await service.createFacultyOverride(resolveSchoolId(req), req.body, req.user, req.ip, req.id);
  res.status(201).json({ success: true, data });
});

const reviewFacultyOverride = asyncHandler(async (req, res) => {
  const data = await service.reviewFacultyOverride(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip, req.id);
  res.json({ success: true, data });
});

module.exports = {
  listProgression,
  overrideProgression,
  listPolicies,
  createPolicy,
  listEvaluations,
  listRegradeRequests,
  createRegradeRequest,
  reviewRegradeRequest,
  listFacultyOverrides,
  createFacultyOverride,
  reviewFacultyOverride,
};
