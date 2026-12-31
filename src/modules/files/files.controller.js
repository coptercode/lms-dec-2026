const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./files.service');

const uploadFile = asyncHandler(async (req, res) => {
  const data = await service.uploadFile(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const listFiles = asyncHandler(async (req, res) => {
  const data = await service.listFiles(resolveSchoolId(req), req.query, req.user);
  res.json({ success: true, data });
});

const getFileMetadata = asyncHandler(async (req, res) => {
  const data = await service.getFileMetadata(req.params.id, resolveSchoolId(req), req.user);
  res.json({ success: true, data });
});

const downloadFile = asyncHandler(async (req, res) => {
  const { file, buffer } = await service.downloadFile(req.params.id, resolveSchoolId(req), req.user);
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(buffer);
});

const deleteFile = asyncHandler(async (req, res) => {
  await service.deleteFile(req.params.id, resolveSchoolId(req), req.user, req.ip);
  res.json({ success: true, message: 'File deleted' });
});

const updateScanStatus = asyncHandler(async (req, res) => {
  const data = await service.updateFileScanStatus(req.params.id, resolveSchoolId(req), req.body, req.user, req.ip);
  res.json({ success: true, data });
});

module.exports = {
  uploadFile,
  listFiles,
  getFileMetadata,
  downloadFile,
  updateScanStatus,
  deleteFile,
};
