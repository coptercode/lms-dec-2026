const express = require('express');
const controller = require('./assignments.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createAssignmentSchema,
  updateAssignmentSchema,
  submitAssignmentSchema,
  gradeSubmissionSchema,
  createMilestoneSchema,
  updateMilestoneSchema,
} = require('./assignments.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');

router.get('/', controller.listAssignments);
router.get('/:id', controller.getAssignment);
router.post('/', staffRoles, validate(createAssignmentSchema), controller.createAssignment);
router.patch('/:id', staffRoles, validate(updateAssignmentSchema), controller.updateAssignment);
router.delete('/:id', staffRoles, controller.deleteAssignment);

router.get('/:id/milestones', controller.listMilestones);
router.post('/:id/milestones', staffRoles, validate(createMilestoneSchema), controller.createMilestone);
router.patch('/:id/milestones/:milestoneId', staffRoles, validate(updateMilestoneSchema), controller.updateMilestone);
router.delete('/:id/milestones/:milestoneId', staffRoles, controller.deleteMilestone);

router.post('/:id/submit', authorize('student'), validate(submitAssignmentSchema), controller.submitAssignment);
router.get('/:id/submissions', controller.listSubmissions);
router.get('/:id/submissions/:submissionId/revisions', controller.listSubmissionRevisions);
router.post('/:id/submissions/:submissionId/grade', staffRoles, validate(gradeSubmissionSchema), controller.gradeSubmission);

module.exports = router;
