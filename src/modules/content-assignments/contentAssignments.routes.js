const express = require('express');
const controller = require('./contentAssignments.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createContentAssignmentSchema,
  updateContentAssignmentSchema,
} = require('./contentAssignments.schema');

const router = express.Router();
router.use(authenticate);

const staffRoles = authorize('super_admin', 'teacher');

router.get('/', controller.listContentAssignments);
router.get('/:id', controller.getContentAssignment);
router.post('/', staffRoles, validate(createContentAssignmentSchema), controller.createContentAssignment);
router.patch('/:id', staffRoles, validate(updateContentAssignmentSchema), controller.updateContentAssignment);
router.delete('/:id', staffRoles, controller.deleteContentAssignment);

module.exports = router;
