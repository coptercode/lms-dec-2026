const { asyncHandler } = require('../../utils/errors');
const { AppError } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const env = require('../../config/env');
const service = require('./files.service');
const { sendFileResponse } = require('./rangeHelper');

const uploadFile = asyncHandler(async (req, res) => {
  const data = await service.uploadFile(resolveSchoolId(req), req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const uploadFileStream = asyncHandler(async (req, res) => {
  const filename = req.headers['x-filename'] || req.query.filename;
  const mimeType = req.headers['x-mime-type'] || req.query.mimeType;
  const purpose = req.headers['x-purpose'] || req.query.purpose;
  if (!filename || !mimeType || !purpose) {
    throw new AppError(400, 'filename, mimeType, and purpose headers or query parameters are required');
  }
  const data = await service.uploadFileStream({
    schoolId: resolveSchoolId(req),
    req,
    filename: decodeURIComponent(String(filename)),
    mimeType: String(mimeType).trim(),
    purpose: String(purpose).trim(),
    actor: req.user,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
});

const getUploadLimits = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      storageDriver: env.storageDriver,
      maxFileSizeBytes: env.maxFileSizeBytes,
      maxFileSizeMb: Math.round((env.maxFileSizeBytes / (1024 * 1024)) * 100) / 100,
    },
  });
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
  const { file, sizeBytes, buffer, createStream } = await service.downloadFile(
    req.params.id,
    resolveSchoolId(req),
    req.user
  );
  const inline = req.query.inline === '1' || req.query.inline === 'true';
  return sendFileResponse({ req, res, file, sizeBytes, buffer, createStream, inline });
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
  uploadFileStream,
  getUploadLimits,
  listFiles,
  getFileMetadata,
  downloadFile,
  updateScanStatus,
  deleteFile,
};
