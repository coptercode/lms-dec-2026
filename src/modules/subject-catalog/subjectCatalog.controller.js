const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./subjectCatalog.service');

const listCatalog = asyncHandler(async (req, res) => {
  const data = await service.listCatalog(req.query);
  res.json({ success: true, data });
});

const getCatalogById = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await service.getCatalogById(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const createCatalog = asyncHandler(async (req, res) => {
  const data = await service.createCatalog(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateCatalog = asyncHandler(async (req, res) => {
  const data = await service.updateCatalog(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const mapOfferings = asyncHandler(async (req, res) => {
  const data = await service.mapOfferings(req.params.id, req.body.mappings, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const bulkImportCatalog = asyncHandler(async (req, res) => {
  const data = await service.bulkImportCatalog(req.body, req.user, req.ip);
  res.status(req.body.previewOnly ? 200 : 201).json({ success: true, data });
});

const getBulkTemplate = asyncHandler(async (req, res) => {
  const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
  const tpl = await service.generateBulkTemplate(format);
  res.setHeader('Content-Type', tpl.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${tpl.filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(tpl.buffer);
});

const applyPreset = asyncHandler(async (req, res) => {
  const data = await service.applyPreset(req.body, req.user, req.ip);
  res.status(req.body.previewOnly ? 200 : 201).json({ success: true, data });
});

const listSchoolSubjects = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await service.listSchoolSubjects(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const configureSchoolSubject = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.configureSchoolSubject(
    schoolId,
    req.params.subjectId,
    req.body.isActive,
    req.user,
    req.ip
  );
  res.json({ success: true, data });
});

const bulkConfigureSchoolSubjects = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.bulkConfigureSchoolSubjects(
    schoolId,
    req.body.configs,
    req.user,
    req.ip
  );
  res.json({ success: true, data });
});

module.exports = {
  listCatalog,
  getCatalogById,
  createCatalog,
  updateCatalog,
  mapOfferings,
  bulkImportCatalog,
  getBulkTemplate,
  applyPreset,
  listSchoolSubjects,
  configureSchoolSubject,
  bulkConfigureSchoolSubjects,
};
