const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./analytics.service');
const { getStudentDashboard } = require('./studentDashboard.service');
const { getParentDashboard } = require('./parentDashboard.service');

const getSchoolOverview = asyncHandler(async (req, res) => {
  const data = await service.getSchoolOverview(resolveSchoolId(req));
  res.json({ success: true, data });
});

const getTeacherOverview = asyncHandler(async (req, res) => {
  const data = await service.getTeacherOverview(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getStudentDashboardHandler = asyncHandler(async (req, res) => {
  const data = await getStudentDashboard(resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const getParentDashboardHandler = asyncHandler(async (req, res) => {
  const data = await getParentDashboard(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getStudentProgress = asyncHandler(async (req, res) => {
  const data = await service.getStudentProgress(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getPlatformOverview = asyncHandler(async (req, res) => {
  const data = await service.getPlatformOverview();
  res.json({ success: true, data });
});

module.exports = {
  getSchoolOverview,
  getTeacherOverview,
  getStudentDashboard: getStudentDashboardHandler,
  getParentDashboard: getParentDashboardHandler,
  getStudentProgress,
  getPlatformOverview,
};
