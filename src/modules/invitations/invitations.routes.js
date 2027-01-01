const express = require('express');
const controller = require('./invitations.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { authLimiter } = require('../../middleware/rateLimit');
const {
  createInvitationSchema,
  bulkInvitationSchema,
  resendInvitationSchema,
  acceptInvitationSchema,
} = require('./invitations.schema');

const router = express.Router();

// Public activation endpoints (token verified by SHA-256 hash)
router.get('/verify', authLimiter, controller.verifyInvitation);
router.post('/accept', authLimiter, validate(acceptInvitationSchema), controller.acceptInvitation);

// Admin-only management endpoints
const adminRoles = [authenticate, authorize('super_admin')];
router.get('/email-status', ...adminRoles, controller.getEmailStatus);
router.get('/', ...adminRoles, controller.listInvitations);
router.post('/', ...adminRoles, validate(createInvitationSchema), controller.createInvitation);
router.post('/bulk', ...adminRoles, validate(bulkInvitationSchema), controller.bulkCreateInvitations);
router.post('/:id/resend', ...adminRoles, validate(resendInvitationSchema), controller.resendInvitation);
router.post('/:id/cancel', ...adminRoles, controller.cancelInvitation);

module.exports = router;
