const express = require('express');
const controller = require('./attempts.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { startAttemptSchema, autosaveAttemptSchema, submitAttemptSchema, gradeAttemptSchema } = require('./attempts.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');

router.get('/', controller.listAttempts);
router.post('/', authorize('student'), validate(startAttemptSchema), controller.startAttempt);
router.get('/:id', controller.getAttempt);
router.get('/:id/scores', controller.listAttemptScores);
router.post('/:id/autosave', authorize('student'), validate(autosaveAttemptSchema), controller.autosaveAttempt);
router.post('/:id/auto-submit', controller.autoSubmitAttempt);
router.post('/:id/submit', authorize('student'), validate(submitAttemptSchema), controller.submitAttempt);
router.post('/:id/grade', staffRoles, validate(gradeAttemptSchema), controller.gradeAttempt);

module.exports = router;
