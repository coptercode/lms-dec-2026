const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./privacy.service');

const listConsents = asyncHandler(async (req, res) => {
  const data = await service.listConsents(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const createConsent = asyncHandler(async (req, res) => {
  const data = await service.createConsent(resolveSchoolId(req), req.body, req.user, req.ip, req.id);
  res.status(201).json({ success: true, data });
});

const revokeConsent = asyncHandler(async (req, res) => {
  const data = await service.revokeConsent(req.params.id, resolveSchoolId(req), req.user, req.ip, req.id);
  res.json({ success: true, data });
});

const listDataRequests = asyncHandler(async (req, res) => {
  const data = await service.listDataRequests(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getDataRequest = asyncHandler(async (req, res) => {
  const data = await service.getDataRequest(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const createDataRequest = asyncHandler(async (req, res) => {
  const data = await service.createDataRequest(resolveSchoolId(req), req.body, req.user, req.ip, req.id);
  res.status(201).json({ success: true, data });
});

const reviewDataRequest = asyncHandler(async (req, res) => {
  const data = await service.reviewDataRequest(req.params.id, req.body, req.user, req.ip, req.id);
  res.json({ success: true, data });
});

const completeDataRequest = asyncHandler(async (req, res) => {
  const data = await service.completeDataRequest(req.params.id, req.user, req.ip, req.id);
  res.json({ success: true, data });
});

module.exports = {
  listConsents,
  createConsent,
  revokeConsent,
  listDataRequests,
  getDataRequest,
  createDataRequest,
  reviewDataRequest,
  completeDataRequest,
};
