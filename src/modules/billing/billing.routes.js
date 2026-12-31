const express = require('express');
const controller = require('./billing.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createPlanSchema,
  updatePlanSchema,
  createSubscriptionSchema,
  updateSubscriptionStatusSchema,
  createCouponSchema,
  updateCouponSchema,
  createInvoiceSchema,
  createPaymentSchema,
  createRefundSchema,
  reviewRefundSchema,
  processRefundSchema,
} = require('./billing.schema');

const router = express.Router();

// Signed webhook endpoint (unauthenticated JWT, verified via HMAC-SHA256 secret; honest 503 if unconfigured)
router.post('/webhooks/:provider', controller.handleWebhook);

router.use(authenticate);
const adminRoles = authorize('super_admin');

router.get('/plans', controller.listPlans);
router.post('/plans', adminRoles, validate(createPlanSchema), controller.createPlan);
router.patch('/plans/:id', adminRoles, validate(updatePlanSchema), controller.updatePlan);

router.get('/subscriptions', adminRoles, controller.listSubscriptions);
router.post('/subscriptions', adminRoles, validate(createSubscriptionSchema), controller.createSubscription);
router.patch('/subscriptions/:id/status', adminRoles, validate(updateSubscriptionStatusSchema), controller.updateSubscriptionStatus);

router.get('/coupons', adminRoles, controller.listCoupons);
router.post('/coupons', adminRoles, validate(createCouponSchema), controller.createCoupon);
router.patch('/coupons/:id', adminRoles, validate(updateCouponSchema), controller.updateCoupon);

router.get('/invoices', adminRoles, controller.listInvoices);
router.post('/invoices', adminRoles, validate(createInvoiceSchema), controller.createInvoice);
router.post('/invoices/:id/void', adminRoles, controller.voidInvoice);

router.get('/payments', adminRoles, controller.listPayments);
router.post('/payments', adminRoles, validate(createPaymentSchema), controller.createPayment);

router.get('/refunds', adminRoles, controller.listRefunds);
router.post('/refunds', adminRoles, validate(createRefundSchema), controller.createRefund);
router.patch('/refunds/:id/review', adminRoles, validate(reviewRefundSchema), controller.reviewRefund);
router.post('/refunds/:id/process', adminRoles, validate(processRefundSchema), controller.processRefund);

module.exports = router;
