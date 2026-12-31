import crypto from 'node:crypto';

export interface CreateOrderResult {
  provider: string;
  providerOrderId: string;
}

export interface ProcessRefundResult {
  providerRefundId: string;
  status: 'PROCESSED' | 'FAILED';
}

export interface PaymentProvider {
  readonly name: string;
  createOrder(params: {
    amountPaise: number;
    currency: string;
    invoiceNumber: string;
    idempotencyKey: string;
  }): Promise<CreateOrderResult>;
  processRefund(params: {
    providerPaymentId: string;
    amountPaise: number;
    currency: string;
    reason: string;
  }): Promise<ProcessRefundResult>;
}

/**
 * Mock payment provider for development and testing ONLY.
 * Strictly forbidden in production. Never collects or stores card details.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';

  constructor(nodeEnv: string) {
    if (nodeEnv === 'production') {
      throw new Error('MockPaymentProvider cannot be enabled in production');
    }
  }

  createOrder(params: {
    amountPaise: number;
    currency: string;
    invoiceNumber: string;
    idempotencyKey: string;
  }): Promise<CreateOrderResult> {
    const hash = crypto
      .createHash('sha256')
      .update(`${params.invoiceNumber}:${params.idempotencyKey}`)
      .digest('hex')
      .slice(0, 12);
    return Promise.resolve({
      provider: this.name,
      providerOrderId: `mock_ord_${hash}`,
    });
  }

  processRefund(params: {
    providerPaymentId: string;
    amountPaise: number;
    currency: string;
    reason: string;
  }): Promise<ProcessRefundResult> {
    return Promise.resolve({
      providerRefundId: `mock_ref_${params.providerPaymentId.slice(-6)}_${crypto.randomUUID().slice(0, 8)}`,
      status: 'PROCESSED',
    });
  }
}

export function signWebhookPayload(rawBody: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

export function verifyWebhookSignature(
  rawBody: string,
  signature: string | undefined,
  secret: string | undefined,
): boolean {
  if (!signature || !secret) return false;
  const expected = signWebhookPayload(rawBody, secret);
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
