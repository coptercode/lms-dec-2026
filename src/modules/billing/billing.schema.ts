import { z } from 'zod';
import { openApiRegistry } from '../../shared/openapi/registry.js';

export const createPlanSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  pricePaise: z.number().int().min(0),
  currency: z.string().length(3).default('INR'),
  billingCycle: z.enum(['MONTHLY', 'YEARLY']),
  maxSeats: z.number().int().min(1),
  taxRateBps: z.number().int().min(0).max(5000).default(1800),
  trialDays: z.number().int().min(0).max(90).default(14),
});

export const createCouponSchema = z.object({
  code: z.string().min(2).max(40),
  discountType: z.enum(['PERCENT', 'FIXED_PAISE']),
  value: z.number().int().min(1),
  maxRedemptions: z.number().int().min(1),
  expiresAt: z.iso.datetime().optional(),
});

export const startTrialSchema = z.object({
  planId: z.uuid(),
  schoolId: z.uuid().optional(),
});

export const checkoutSchema = z.object({
  planId: z.uuid(),
  kind: z.enum(['NEW', 'UPGRADE', 'DOWNGRADE', 'RENEWAL', 'RETRY']),
  couponCode: z.string().min(2).max(40).optional(),
  invoiceId: z.uuid().optional(),
  idempotencyKey: z.string().min(4).max(120),
});

export const cancelSubscriptionSchema = z.object({
  immediate: z.boolean().default(false),
});

export const requestRefundSchema = z.object({
  paymentId: z.uuid(),
  amountPaise: z.number().int().min(1),
  reason: z.string().min(5).max(500),
});

export const decideRefundSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reviewNote: z.string().max(500).optional(),
});

export const webhookBodySchema = z.object({
  eventId: z.string().min(3).max(160),
  eventType: z.enum(['payment.authorized', 'payment.captured', 'payment.failed']),
  eventTimestamp: z.iso.datetime(),
  providerOrderId: z.string().min(3).max(160),
  providerPaymentId: z.string().min(3).max(160).optional(),
  amountPaise: z.number().int().min(0),
  currency: z.string().length(3),
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/billing/checkout',
  summary: 'Create server-calculated checkout order (no client amounts, no card details)',
  tags: ['Billing'],
  request: { body: { content: { 'application/json': { schema: checkoutSchema } } } },
  responses: { 201: { description: 'Checkout order created' } },
});
