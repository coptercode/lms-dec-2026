const express = require('express');
const controller = require('./assessments.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createAssessmentSchema,
  updateAssessmentSchema,
  createQuestionSchema,
  updateQuestionSchema,
  addQuestionFromBankSchema,
} = require('./assessments.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');

router.get('/', controller.listAssessments);
router.get('/:id', controller.getAssessment);
router.get('/:id/analytics', staffRoles, controller.getAssessmentAnalytics);
router.get('/:id/analytics/export', staffRoles, controller.exportAssessmentAnalyticsCsv);
router.post('/', staffRoles, validate(createAssessmentSchema), controller.createAssessment);
router.patch('/:id', staffRoles, validate(updateAssessmentSchema), controller.updateAssessment);
router.delete('/:id', staffRoles, controller.deleteAssessment);
router.post('/:id/publish', staffRoles, controller.publishAssessment);
router.post('/:id/unpublish', staffRoles, controller.unpublishAssessment);
router.post('/:id/publish-results', staffRoles, controller.publishResults);

router.post('/:id/questions', staffRoles, validate(createQuestionSchema), controller.addQuestion);
router.post('/:id/questions/from-bank', staffRoles, validate(addQuestionFromBankSchema), controller.addQuestionFromBank);
router.patch('/:id/questions/:questionId', staffRoles, validate(updateQuestionSchema), controller.updateQuestion);
router.delete('/:id/questions/:questionId', staffRoles, controller.deleteQuestion);

module.exports = router;
