const { z } = require('zod');

const createPlanSchema = z.object({
  name: z.string().min(2).max(120),
  maxStudents: z.number().int().positive(),
  maxTeachers: z.number().int().positive(),
  storageLimitMb: z.number().int().positive(),
  aiTokenLimit: z.number().int().positive(),
  priceMonthly: z.number().nonnegative(),
  billingCycle: z.enum(['monthly', 'yearly']).optional().default('monthly'),
  taxRateBps: z.number().int().min(0).max(5000).optional().default(0),
  trialDays: z.number().int().min(0).max(365).optional().default(0),
  isActive: z.boolean().optional().default(true),
  features: z.record(z.any()).optional().nullable(),
});

const updatePlanSchema = createPlanSchema.partial();

const createSubscriptionSchema = z.object({
  schoolId: z.string().uuid(),
  planId: z.string().uuid(),
  status: z
    .enum(['trial', 'active', 'past_due', 'grace', 'cancelled', 'expired', 'refunded'])
    .optional()
    .default('active'),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  trialEndsAt: z.coerce.date().optional().nullable(),
  syncSchoolLimits: z.boolean().optional().default(true),
});

const updateSubscriptionStatusSchema = z.object({
  status: z.enum(['trial', 'active', 'past_due', 'grace', 'cancelled', 'expired', 'refunded']),
  cancelAtPeriodEnd: z.boolean().optional(),
  pendingPlanId: z.string().uuid().optional().nullable(),
  graceEndsAt: z.coerce.date().optional().nullable(),
});

const createCouponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(40)
      .transform((v) => v.toUpperCase()),
    discountType: z.enum(['percent', 'fixed']),
    value: z.number().positive(),
    maxRedemptions: z.number().int().positive().optional().default(1),
    expiresAt: z.coerce.date().optional().nullable(),
    isActive: z.boolean().optional().default(true),
  })
  .refine((d) => (d.discountType === 'percent' ? d.value <= 100 : true), {
    message: 'Percent coupon value cannot exceed 100',
    path: ['value'],
  });

const updateCouponSchema = z.object({
  maxRedemptions: z.number().int().positive().optional(),
  expiresAt: z.coerce.date().optional().nullable(),
  isActive: z.boolean().optional(),
});

const createInvoiceSchema = z.object({
  schoolId: z.string().uuid(),
  subscriptionId: z.string().uuid(),
  kind: z.enum(['new', 'upgrade', 'downgrade', 'renewal', 'retry']).optional().default('new'),
  subtotalAmount: z.number().nonnegative().optional(),
  couponCode: z.string().trim().min(3).max(40).optional().nullable(),
  taxRateBps: z.number().int().min(0).max(5000).optional(),
  currency: z.string().min(3).max(6).optional().default('INR'),
});

const createPaymentSchema = z.object({
  schoolId: z.string().uuid(),
  subscriptionId: z.string().uuid().optional().nullable(),
  invoiceId: z.string().uuid().optional().nullable(),
  amount: z.number().positive(),
  currency: z.string().min(3).max(6).optional().default('INR'),
  status: z.enum(['paid', 'pending', 'authorized', 'failed', 'refunded']).optional().default('paid'),
  provider: z.string().min(2).max(40).optional().default('manual'),
  providerOrderId: z.string().max(120).optional().nullable(),
  providerPaymentId: z.string().max(120).optional().nullable(),
  idempotencyKey: z.string().min(6).max(128).optional().nullable(),
  referenceNo: z.string().min(3).max(100),
  paidAt: z.coerce.date().optional().nullable(),
});

const createRefundSchema = z.object({
  schoolId: z.string().uuid(),
  paymentId: z.string().uuid(),
  amount: z.number().positive(),
  reason: z.string().trim().min(5).max(1000),
});

const reviewRefundSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  reviewNote: z.string().max(1000).optional().nullable(),
});

const processRefundSchema = z.object({
  providerRefundId: z.string().max(120).optional().nullable(),
});

module.exports = {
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
};
