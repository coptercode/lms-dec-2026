const express = require('express');
const controller = require('./studyMaterials.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { createStudyMaterialSchema, updateStudyMaterialSchema } = require('./studyMaterials.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');

router.get('/', controller.listMaterials);
router.get('/:id', controller.getMaterialById);
router.get('/:id/download', controller.downloadMaterialFile);
router.post('/', staffRoles, validate(createStudyMaterialSchema), controller.createMaterial);
router.patch('/:id', staffRoles, validate(updateStudyMaterialSchema), controller.updateMaterial);
router.post('/:id/publish', staffRoles, controller.publishMaterial);
router.post('/:id/unpublish', staffRoles, controller.unpublishMaterial);
router.post('/:id/archive', staffRoles, controller.archiveMaterial);
router.delete('/:id', staffRoles, controller.deleteMaterial);

module.exports = router;
