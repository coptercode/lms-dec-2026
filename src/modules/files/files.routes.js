const express = require('express');
const controller = require('./files.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { uploadFileSchema, updateScanStatusSchema } = require('./files.schema');

const router = express.Router();
router.use(authenticate);

router.get('/limits', controller.getUploadLimits);
router.get('/', controller.listFiles);
router.post('/upload', validate(uploadFileSchema), controller.uploadFile);
router.post('/upload-stream', controller.uploadFileStream);
router.get('/:id', controller.getFileMetadata);
router.get('/:id/download', controller.downloadFile);
router.patch('/:id/scan-result', authorize('super_admin'), validate(updateScanStatusSchema), controller.updateScanStatus);
router.delete('/:id', controller.deleteFile);

module.exports = router;
