const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./studyMaterials.service');
const { sendFileResponse } = require('../files/rangeHelper');

const listMaterials = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.listMaterials(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const getMaterialById = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.getMaterialById(req.params.id, schoolId, req.user);
  res.json({ success: true, data });
});

const downloadMaterialFile = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const { file, sizeBytes, buffer, createStream } = await service.downloadMaterialFile(
    req.params.id,
    schoolId,
    req.user
  );
  const inline = req.query.inline === '1' || req.query.inline === 'true';
  return sendFileResponse({ req, res, file, sizeBytes, buffer, createStream, inline });
});

const createMaterial = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.createMaterial(schoolId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateMaterial = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.updateMaterial(req.params.id, schoolId, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const publishMaterial = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.publishMaterial(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const unpublishMaterial = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.unpublishMaterial(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const archiveMaterial = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  const data = await service.archiveMaterial(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteMaterial = asyncHandler(async (req, res) => {
  const schoolId = resolveSchoolId(req);
  await service.deleteMaterial(req.params.id, schoolId, req.user, req.ip);
  res.json({ success: true, message: 'Study material deleted' });
});

module.exports = {
  listMaterials,
  getMaterialById,
  downloadMaterialFile,
  createMaterial,
  updateMaterial,
  publishMaterial,
  unpublishMaterial,
  archiveMaterial,
  deleteMaterial,
};
