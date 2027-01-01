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
  const data = await service.getPlatformOverview(req.user);
  res.json({ success: true, data });
});

const getFacultyActivityReport = asyncHandler(async (req, res) => {
  const schoolId = req.query.schoolId || null;
  const data = await service.getFacultyActivityReport(schoolId);
  res.json({ success: true, data });
});

const getAssignmentPerformanceReport = asyncHandler(async (req, res) => {
  const schoolId = req.query.schoolId || null;
  const data = await service.getAssignmentPerformanceReport(schoolId);
  res.json({ success: true, data });
});

const getAttendanceReport = asyncHandler(async (req, res) => {
  const schoolId = req.query.schoolId || null;
  const data = await service.getAttendanceReport(schoolId, req.query);
  res.json({ success: true, data });
});

const getCurriculumReport = asyncHandler(async (req, res) => {
  const data = await service.getCurriculumReport();
  res.json({ success: true, data });
});

module.exports = {
  getSchoolOverview,
  getTeacherOverview,
  getStudentDashboard: getStudentDashboardHandler,
  getParentDashboard: getParentDashboardHandler,
  getStudentProgress,
  getPlatformOverview,
  getFacultyActivityReport,
  getAssignmentPerformanceReport,
  getAttendanceReport,
  getCurriculumReport,
};
