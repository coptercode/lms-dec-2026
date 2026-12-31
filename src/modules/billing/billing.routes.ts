import express, { Router, type Request } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  type AuthContext,
  createRequireAuth,
  createRequireRecentReauth,
} from '../../shared/auth/middleware.js';
import type { PaymentProvider } from '../../shared/billing/payment-provider.js';
import type { Env } from '../../shared/config/env.js';
import { BadRequestError, UnauthorizedError } from '../../shared/errors/app-error.js';
import {
  cancelSubscriptionSchema,
  checkoutSchema,
  createCouponSchema,
  createPlanSchema,
  decideRefundSchema,
  requestRefundSchema,
  startTrialSchema,
  webhookBodySchema,
} from './billing.schema.js';
import { BillingService, type RequestMeta } from './billing.service.js';

function getAuth(req: Request): AuthContext {
  if (!req.auth) throw new UnauthorizedError('Authentication required');
  return req.auth;
}

function getMeta(req: Request): RequestMeta {
  return {
    requestId: typeof req.id === 'string' ? req.id : undefined,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

function getParam(req: Request, name: string): string {
  const val = req.params[name];
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new BadRequestError(`Missing path parameter: ${name}`);
  }
  return val;
}

export function createBillingRouter(
  prisma: PrismaClient,
  env: Env,
  provider: PaymentProvider,
) {
  const service = new BillingService(prisma, env, provider);
  const requireAuth = createRequireAuth(prisma, env);
  const requireReauth = createRequireRecentReauth(env);
  const router = Router();

  // Raw-body signed webhook endpoint (no bearer auth; verified via HMAC-SHA256)
  router.post(
    '/webhooks/:provider',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req, res, next) => {
      try {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body.toString('utf8')
          : JSON.stringify(req.body ?? {});
        const json = JSON.parse(rawBody) as unknown;
        const parsed = webhookBodySchema.safeParse(json);
        if (!parsed.success) {
          throw new BadRequestError('Invalid webhook payload', z.treeifyError(parsed.error));
        }
        const sig = req.header('x-webhook-signature');
        const result = await service.handleWebhook(
          getParam(req, 'provider'),
          rawBody,
          sig,
          parsed.data,
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.use(requireAuth);

  router.get('/plans', async (_req, res, next) => {
    try {
      res.status(200).json({ plans: await service.listPlans() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/plans', async (req, res, next) => {
    try {
      const parsed = createPlanSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.createPlan(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/coupons', async (req, res, next) => {
    try {
      const parsed = createCouponSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.createCoupon(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/subscriptions/trial', async (req, res, next) => {
    try {
      const parsed = startTrialSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(
        await service.startTrial(getAuth(req), parsed.data.planId, parsed.data.schoolId, getMeta(req)),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/subscriptions/cancel', async (req, res, next) => {
    try {
      const parsed = cancelSubscriptionSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.cancelSubscription(getAuth(req), parsed.data.immediate, getMeta(req)),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/checkout', async (req, res, next) => {
    try {
      const parsed = checkoutSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.checkout(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/invoices', async (req, res, next) => {
    try {
      res.status(200).json({ invoices: await service.listInvoices(getAuth(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/invoices/:id/receipt', async (req, res, next) => {
    try {
      res.status(200).json(await service.getReceipt(getAuth(req), getParam(req, 'id')));
    } catch (err) {
      next(err);
    }
  });

  router.post('/refunds', requireReauth, async (req, res, next) => {
    try {
      const parsed = requestRefundSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(201).json(await service.requestRefund(getAuth(req), parsed.data, getMeta(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/refunds/:id/decision', requireReauth, async (req, res, next) => {
    try {
      const parsed = decideRefundSchema.safeParse(req.body);
      if (!parsed.success) throw new BadRequestError('Invalid request body', z.treeifyError(parsed.error));
      res.status(200).json(
        await service.decideRefund(
          getAuth(req),
          getParam(req, 'id'),
          parsed.data.decision,
          parsed.data.reviewNote,
          getMeta(req),
        ),
      );
    } catch (err) {
      next(err);
    }
  });

  return router;
}
