const { asyncHandler } = require('../../utils/errors');
const { resolveSchoolId } = require('../../middleware/auth');
const service = require('./billing.service');

const listPlans = asyncHandler(async (req, res) => {
  const data = await service.listPlans();
  res.json({ success: true, data });
});

const createPlan = asyncHandler(async (req, res) => {
  const data = await service.createPlan(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updatePlan = asyncHandler(async (req, res) => {
  const data = await service.updatePlan(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listSubscriptions = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await service.listSubscriptions(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const createSubscription = asyncHandler(async (req, res) => {
  const data = await service.createSubscription(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateSubscriptionStatus = asyncHandler(async (req, res) => {
  const data = await service.updateSubscriptionStatus(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listCoupons = asyncHandler(async (req, res) => {
  const data = await service.listCoupons(req.query);
  res.json({ success: true, data });
});

const createCoupon = asyncHandler(async (req, res) => {
  const data = await service.createCoupon(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateCoupon = asyncHandler(async (req, res) => {
  const data = await service.updateCoupon(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listInvoices = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await service.listInvoices(schoolId, req.query);
  res.json({ success: true, data });
});

const createInvoice = asyncHandler(async (req, res) => {
  const data = await service.createInvoice(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const voidInvoice = asyncHandler(async (req, res) => {
  const data = await service.voidInvoice(req.params.id, req.user, req.ip);
  res.json({ success: true, data });
});

const listPayments = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await service.listPayments(schoolId, req.query, req.user);
  res.json({ success: true, data });
});

const createPayment = asyncHandler(async (req, res) => {
  const data = await service.createPayment(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const listRefunds = asyncHandler(async (req, res) => {
  const schoolId = req.user.role === 'super_admin' ? req.query.schoolId || null : resolveSchoolId(req);
  const data = await service.listRefunds(schoolId, req.query);
  res.json({ success: true, data });
});

const createRefund = asyncHandler(async (req, res) => {
  const data = await service.createRefund(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const reviewRefund = asyncHandler(async (req, res) => {
  const data = await service.reviewRefund(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const processRefund = asyncHandler(async (req, res) => {
  const data = await service.processRefund(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const handleWebhook = asyncHandler(async (req, res) => {
  const data = await service.handlePaymentWebhook(
    req.params.provider,
    req.body,
    req.get('x-webhook-signature') || null,
    req.headers
  );
  res.json({ success: true, data });
});

module.exports = {
  listPlans,
  createPlan,
  updatePlan,
  listSubscriptions,
  createSubscription,
  updateSubscriptionStatus,
  listCoupons,
  createCoupon,
  updateCoupon,
  listInvoices,
  createInvoice,
  voidInvoice,
  listPayments,
  createPayment,
  listRefunds,
  createRefund,
  reviewRefund,
  processRefund,
  handleWebhook,
};
