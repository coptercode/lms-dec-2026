const express = require('express');
const controller = require('./imports.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { importRequestSchema } = require('./imports.schema');

const router = express.Router();
router.use(authenticate);

const importRoles = authorize('super_admin');

router.get('/', importRoles, controller.listImportJobs);
router.get('/templates/:type', importRoles, controller.getTemplate);
router.get('/:id', importRoles, controller.getImportJob);
router.post('/:type/preview', importRoles, validate(importRequestSchema), controller.previewImport);
router.post('/:type/commit', importRoles, validate(importRequestSchema), controller.commitImport);

module.exports = router;
