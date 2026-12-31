const express = require('express');
const controller = require('./schools.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createSchoolSchema,
  updateSchoolSchema,
  updateSchoolStatusSchema,
  upsertPlatformSettingSchema,
} = require('./schools.schema');

const schoolsRouter = express.Router();
schoolsRouter.use(authenticate);

schoolsRouter.get('/', authorize('super_admin'), controller.listSchools);
schoolsRouter.post('/', authorize('super_admin'), validate(createSchoolSchema), controller.createSchool);
schoolsRouter.get('/:id', authorize('super_admin'), controller.getSchool);
schoolsRouter.patch('/:id', authorize('super_admin'), validate(updateSchoolSchema), controller.updateSchool);
schoolsRouter.patch('/:id/status', authorize('super_admin'), validate(updateSchoolStatusSchema), controller.updateSchoolStatus);
schoolsRouter.get('/:id/reports/summary', authorize('super_admin'), controller.getSchoolReportSummary);
schoolsRouter.get('/:id/reports/export', authorize('super_admin'), controller.exportSchoolReport);

const platformSettingsRouter = express.Router();
platformSettingsRouter.use(authenticate, authorize('super_admin'));

platformSettingsRouter.get('/', controller.listPlatformSettings);
platformSettingsRouter.put('/:key', validate(upsertPlatformSettingSchema), controller.upsertPlatformSetting);

module.exports = { schoolsRouter, platformSettingsRouter };
