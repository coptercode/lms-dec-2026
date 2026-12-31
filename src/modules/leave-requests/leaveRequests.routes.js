const express = require('express');
const controller = require('./leaveRequests.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createLeaveRequestSchema,
  reviewLeaveRequestSchema,
} = require('./leaveRequests.schema');

const router = express.Router();
router.use(authenticate);

const requesterRoles = authorize('student', 'parent');
const reviewerRoles = authorize('super_admin', 'teacher');
const cancelRoles = authorize('student', 'parent', 'super_admin');

router.get('/', controller.listLeaveRequests);
router.get('/:id', controller.getLeaveRequest);
router.post('/', requesterRoles, validate(createLeaveRequestSchema), controller.createLeaveRequest);
router.patch('/:id/review', reviewerRoles, validate(reviewLeaveRequestSchema), controller.reviewLeaveRequest);
router.post('/:id/cancel', cancelRoles, controller.cancelLeaveRequest);

module.exports = router;
