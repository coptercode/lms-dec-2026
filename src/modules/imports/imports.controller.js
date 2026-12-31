const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./imports.service');

const getTemplate = asyncHandler(async (req, res) => {
  const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
  const tpl = await service.generateTemplate(req.params.type, format);
  res.setHeader('Content-Type', tpl.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${tpl.filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(tpl.buffer);
});

const previewImport = asyncHandler(async (req, res) => {
  const data = await service.previewImport(req.params.type, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const commitImport = asyncHandler(async (req, res) => {
  const data = await service.commitImport(req.params.type, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const listImportJobs = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await service.listImportJobs(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const getImportJob = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? null : resolveSchoolId(req);
  const data = await service.getImportJob(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

module.exports = {
  getTemplate,
  previewImport,
  commitImport,
  listImportJobs,
  getImportJob,
};
