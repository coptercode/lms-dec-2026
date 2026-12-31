const express = require('express');
const controller = require('./academics.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createAcademicYearSchema,
  updateAcademicYearSchema,
  createClassRoomSchema,
  updateClassRoomSchema,
  createSectionSchema,
  updateSectionSchema,
  rolloverSchema,
  createSubjectSelectionSchema,
  updateSubjectSelectionSchema,
} = require('./academics.schema');

const router = express.Router();
router.use(authenticate);

const adminRoles = authorize('super_admin');

router.get('/years', controller.listAcademicYears);
router.post('/years', adminRoles, validate(createAcademicYearSchema), controller.createAcademicYear);
router.patch('/years/:id', adminRoles, validate(updateAcademicYearSchema), controller.updateAcademicYear);

router.get('/classrooms', controller.listClassRooms);
router.post('/classrooms', adminRoles, validate(createClassRoomSchema), controller.createClassRoom);
router.patch('/classrooms/:id', adminRoles, validate(updateClassRoomSchema), controller.updateClassRoom);

router.get('/sections', controller.listSections);
router.post('/sections', adminRoles, validate(createSectionSchema), controller.createSection);
router.patch('/sections/:id', adminRoles, validate(updateSectionSchema), controller.updateSection);

const rolloverRoles = authorize('super_admin');
router.post('/rollover/preview', rolloverRoles, validate(rolloverSchema), controller.previewRollover);
router.post('/rollover/execute', rolloverRoles, validate(rolloverSchema), controller.executeRollover);
router.get('/enrollment-history', controller.listEnrollmentHistory);

router.get('/subject-selections', controller.listSubjectSelections);
router.post('/subject-selections', adminRoles, validate(createSubjectSelectionSchema), controller.createSubjectSelection);
router.patch('/subject-selections/:id', adminRoles, validate(updateSubjectSelectionSchema), controller.updateSubjectSelection);

module.exports = router;
