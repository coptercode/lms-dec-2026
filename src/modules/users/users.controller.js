const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const usersService = require('./users.service');

const listUsers = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await usersService.listUsers(schoolId, req.query);
  res.json({ success: true, data });
});

const getUserById = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await usersService.getUserById(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const updateUser = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await usersService.updateUser(req.params.id, req.body, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const listParentLinks = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await usersService.listParentLinks(schoolId, req.query);
  res.json({ success: true, data });
});

const createParentLink = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await usersService.createParentLink(req.body, schoolId, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateParentLinkStatus = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await usersService.updateParentLinkStatus(req.params.id, req.body, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteParentLink = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await usersService.deleteParentLink(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'Parent-student link removed' });
});

const issueActivation = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await usersService.issueActivation(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const issuePasswordReset = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await usersService.issuePasswordReset(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const getMyChildren = asyncHandler(async (req, res) => {
  const data = await usersService.getMyChildren(req.user.id);
  res.json({ success: true, data });
});

module.exports = {
  listUsers,
  getUserById,
  updateUser,
  issueActivation,
  issuePasswordReset,
  listParentLinks,
  createParentLink,
  updateParentLinkStatus,
  deleteParentLink,
  getMyChildren,
};
