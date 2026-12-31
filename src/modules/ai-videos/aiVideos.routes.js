const express = require('express');
const controller = require('./aiVideos.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createAiVideoSchema,
  updateAiVideoSchema,
  generateScriptSchema,
  rejectAiVideoSchema,
  publishAiVideoSchema,
} = require('./aiVideos.schema');

const router = express.Router();
router.use(authenticate);

const creatorRoles = authorize('super_admin', 'teacher');
const approverRoles = authorize('super_admin');

router.get('/capabilities', controller.getCapabilities);
router.get('/', controller.listAiVideos);
router.get('/:id', controller.getAiVideoById);
router.post('/', creatorRoles, validate(createAiVideoSchema), controller.createAiVideo);
router.patch('/:id', creatorRoles, validate(updateAiVideoSchema), controller.updateAiVideo);
router.post('/:id/generate-script', creatorRoles, validate(generateScriptSchema), controller.generateScript);
router.post('/:id/approve-script', creatorRoles, controller.approveScript);
router.post('/:id/generate', creatorRoles, controller.submitRenderJob);
router.post('/:id/retry', creatorRoles, controller.retryRenderJob);
router.post('/:id/refresh-status', creatorRoles, controller.refreshJobStatus);
router.post('/:id/reject', creatorRoles, validate(rejectAiVideoSchema), controller.rejectAiVideo);
router.post('/:id/reopen', creatorRoles, controller.reopenAiVideo);
router.post('/:id/approve', approverRoles, controller.approveAiVideo);
router.post('/:id/publish', approverRoles, validate(publishAiVideoSchema), controller.publishAiVideo);
router.post('/:id/link-study-material', approverRoles, controller.linkToStudyMaterial);
router.delete('/:id', creatorRoles, controller.deleteAiVideo);

module.exports = router;
