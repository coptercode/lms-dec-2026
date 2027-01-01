const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./invitations.service');

const getEmailStatus = asyncHandler(async (req, res) => {
  res.json({ success: true, data: service.getEmailStatus() });
});

const listInvitations = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listInvitations(schoolId, req.query);
  res.json({ success: true, data });
});

const createInvitation = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.createInvitation(req.body, schoolId, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const bulkCreateInvitations = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.bulkCreateInvitations(req.body, schoolId, req.user, req.ip);
  res.status(req.body.previewOnly ? 200 : 201).json({ success: true, data });
});

const resendInvitation = asyncHandler(async (req, res) => {
  const data = await service.resendInvitation(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const cancelInvitation = asyncHandler(async (req, res) => {
  const data = await service.cancelInvitation(req.params.id, req.user, req.ip);
  res.json({ success: true, data });
});

const verifyInvitation = asyncHandler(async (req, res) => {
  const data = await service.verifyInvitationToken(req.query.token);
  res.json({ success: true, data });
});

const acceptInvitation = asyncHandler(async (req, res) => {
  const data = await service.acceptInvitation(req.body, req.ip);
  res.status(201).json({ success: true, data });
});

module.exports = {
  getEmailStatus,
  listInvitations,
  createInvitation,
  bulkCreateInvitations,
  resendInvitation,
  cancelInvitation,
  verifyInvitation,
  acceptInvitation,
};
