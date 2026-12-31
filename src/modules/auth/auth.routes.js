const express = require('express');
const controller = require('./auth.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { authLimiter } = require('../../middleware/rateLimit');
const {
  loginSchema,
  registerSchema,
  changePasswordSchema,
  requestPasswordResetSchema,
  confirmPasswordResetSchema,
  refreshTokenSchema,
  logoutSchema,
  mfaCodeSchema,
  mfaVerifySchema,
  mfaDisableSchema,
} = require('./auth.schema');

const router = express.Router();

router.post('/login', authLimiter, validate(loginSchema), controller.login);
router.post('/refresh', authLimiter, validate(refreshTokenSchema), controller.refresh);
router.post('/logout', authenticate, validate(logoutSchema), controller.logout);
router.get('/sessions', authenticate, controller.listSessions);
router.post('/sessions/revoke-all', authenticate, controller.revokeAllSessions);
router.delete('/sessions/:id', authenticate, controller.revokeSession);
router.post('/mfa/setup', authenticate, controller.setupMfa);
router.post('/mfa/enable', authenticate, validate(mfaCodeSchema), controller.enableMfa);
router.post('/mfa/disable', authenticate, validate(mfaDisableSchema), controller.disableMfa);
router.post('/mfa/verify', authLimiter, validate(mfaVerifySchema), controller.verifyMfaChallenge);
router.post(
  '/register',
  authenticate,
  authorize('super_admin'),
  validate(registerSchema),
  controller.register
);
router.get('/me', authenticate, controller.me);
router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  controller.changePassword
);
router.post(
  '/password-reset/request',
  authLimiter,
  validate(requestPasswordResetSchema),
  controller.requestPasswordReset
);
router.post(
  '/password-reset/confirm',
  authLimiter,
  validate(confirmPasswordResetSchema),
  controller.confirmPasswordReset
);

module.exports = router;
