const express = require('express');
const controller = require('./subjectCatalog.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createCatalogSchema,
  updateCatalogSchema,
  mapOfferingsSchema,
  bulkImportSchema,
  applyPresetSchema,
  configureSchoolSubjectSchema,
  bulkConfigureSchoolSubjectsSchema,
} = require('./subjectCatalog.schema');

const router = express.Router();
router.use(authenticate);

const schoolAdminRoles = authorize('super_admin');

// School-level subject assignment & activation (static paths before /:id)
router.get('/school-subjects', controller.listSchoolSubjects);
router.post('/school-subjects/bulk', schoolAdminRoles, validate(bulkConfigureSchoolSubjectsSchema), controller.bulkConfigureSchoolSubjects);
router.put('/school-subjects/:subjectId', schoolAdminRoles, validate(configureSchoolSubjectSchema), controller.configureSchoolSubject);

// Canonical catalog management & bulk tools
router.get('/templates/bulk', authorize('super_admin'), controller.getBulkTemplate);
router.post('/bulk-import', authorize('super_admin'), validate(bulkImportSchema), controller.bulkImportCatalog);
router.post('/apply-preset', authorize('super_admin'), validate(applyPresetSchema), controller.applyPreset);

router.get('/', controller.listCatalog);
router.post('/', authorize('super_admin'), validate(createCatalogSchema), controller.createCatalog);
router.get('/:id', controller.getCatalogById);
router.patch('/:id', authorize('super_admin'), validate(updateCatalogSchema), controller.updateCatalog);
router.post('/:id/map-offerings', authorize('super_admin'), validate(mapOfferingsSchema), controller.mapOfferings);

module.exports = router;
