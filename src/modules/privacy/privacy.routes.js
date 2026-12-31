const express = require('express');
const controller = require('./privacy.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createConsentSchema,
  createDataRequestSchema,
  reviewDataRequestSchema,
} = require('./privacy.schema');

const router = express.Router();
router.use(authenticate);

const adminRoles = authorize('super_admin');

router.get('/consents', controller.listConsents);
router.post('/consents', authorize('super_admin', 'parent'), validate(createConsentSchema), controller.createConsent);
router.post('/consents/:id/revoke', authorize('super_admin', 'parent'), controller.revokeConsent);

router.get('/data-requests', controller.listDataRequests);
router.get('/data-requests/:id', controller.getDataRequest);
router.post('/data-requests', validate(createDataRequestSchema), controller.createDataRequest);
router.patch('/data-requests/:id/review', adminRoles, validate(reviewDataRequestSchema), controller.reviewDataRequest);
router.post('/data-requests/:id/complete', adminRoles, controller.completeDataRequest);

module.exports = router;
