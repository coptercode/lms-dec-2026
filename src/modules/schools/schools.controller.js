const { asyncHandler } = require('../../utils/errors');
const schoolsService = require('./schools.service');
const schoolReportsService = require('./schoolReports.service');

const listSchools = asyncHandler(async (req, res) => {
  const data = await schoolsService.listSchools(req.query);
  res.json({ success: true, data });
});

const createSchool = asyncHandler(async (req, res) => {
  const data = await schoolsService.createSchool(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const getSchool = asyncHandler(async (req, res) => {
  const data = await schoolsService.getSchool(req.params.id, req.user);
  res.json({ success: true, data });
});

const updateSchool = asyncHandler(async (req, res) => {
  const data = await schoolsService.updateSchool(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const updateSchoolStatus = asyncHandler(async (req, res) => {
  const data = await schoolsService.updateSchoolStatus(req.params.id, req.body.isActive, req.user, req.ip);
  res.json({ success: true, data });
});

const getSchoolReportSummary = asyncHandler(async (req, res) => {
  const data = await schoolReportsService.getSchoolReportSummary(req.params.id, req.user);
  res.json({ success: true, data });
});

const exportSchoolReport = asyncHandler(async (req, res) => {
  const type = String(req.query.type || 'students');
  const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
  const result = await schoolReportsService.exportSchoolReport(req.params.id, type, format, req.user);
  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(result.buffer);
});

const listPlatformSettings = asyncHandler(async (req, res) => {
  const data = await schoolsService.listPlatformSettings();
  res.json({ success: true, data });
});

const upsertPlatformSetting = asyncHandler(async (req, res) => {
  const data = await schoolsService.upsertPlatformSetting(req.params.key, req.body.value, req.user, req.ip);
  res.json({ success: true, data });
});

module.exports = {
  listSchools,
  createSchool,
  getSchool,
  updateSchool,
  updateSchoolStatus,
  getSchoolReportSummary,
  exportSchoolReport,
  listPlatformSettings,
  upsertPlatformSetting,
};
