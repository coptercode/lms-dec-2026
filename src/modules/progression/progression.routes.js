const express = require('express');
const controller = require('./progression.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  overrideProgressionSchema,
  createProgressionPolicySchema,
  createRegradeRequestSchema,
  reviewRegradeRequestSchema,
  createFacultyOverrideSchema,
  reviewFacultyOverrideSchema,
} = require('./progression.schema');

const router = express.Router();
router.use(authenticate);

const adminRoles = authorize('super_admin');
const staffRoles = authorize('super_admin', 'teacher');
const requesterRoles = authorize('student', 'parent');

router.get('/', controller.listProgression);
router.post('/override', staffRoles, validate(overrideProgressionSchema), controller.overrideProgression);

router.get('/policies', staffRoles, controller.listPolicies);
router.post('/policies', adminRoles, validate(createProgressionPolicySchema), controller.createPolicy);

router.get('/evaluations', controller.listEvaluations);

router.get('/regrade-requests', controller.listRegradeRequests);
router.post('/regrade-requests', requesterRoles, validate(createRegradeRequestSchema), controller.createRegradeRequest);
router.patch('/regrade-requests/:id/review', staffRoles, validate(reviewRegradeRequestSchema), controller.reviewRegradeRequest);

router.get('/faculty-overrides', staffRoles, controller.listFacultyOverrides);
router.post('/faculty-overrides', staffRoles, validate(createFacultyOverrideSchema), controller.createFacultyOverride);
router.patch('/faculty-overrides/:id/review', adminRoles, validate(reviewFacultyOverrideSchema), controller.reviewFacultyOverride);

module.exports = router;
