const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { calculateInvoiceTotals } = require('../src/modules/billing/billing.service');
const { isWithinQuietHours } = require('../src/modules/notifications/notifications.service');
const { createCouponSchema, createRefundSchema } = require('../src/modules/billing/billing.schema');
const { updatePreferencesSchema } = require('../src/modules/notifications/notifications.schema');
const { updateScanStatusSchema } = require('../src/modules/files/files.schema');

describe('Phase 5C Unit: Billing Calculations, Quiet Hours & Schemas', () => {
  it('calculates invoice totals with percent/fixed coupons and GST bps', () => {
    const percentInv = calculateInvoiceTotals({
      subtotalAmount: 1000,
      coupon: { discountType: 'percent', value: 20 },
      taxRateBps: 1800, // 18%
    });
    assert.deepEqual(percentInv, { subtotal: 1000, discount: 200, tax: 144, total: 944 });

    const fixedInv = calculateInvoiceTotals({
      subtotalAmount: 500,
      coupon: { discountType: 'fixed', value: 700 },
      taxRateBps: 1800,
    });
    assert.deepEqual(fixedInv, { subtotal: 500, discount: 500, tax: 0, total: 0 });
  });

  it('evaluates normal and overnight quiet-hours windows accurately', () => {
    // 23:00 UTC = 04:30 IST (inside 22:00 -> 07:00 IST overnight window)
    const overnight = new Date('2026-12-31T23:00:00Z');
    const prefs = {
      quietHoursStartMinute: 22 * 60,
      quietHoursEndMinute: 7 * 60,
      timezone: 'Asia/Kolkata',
    };
    assert.equal(isWithinQuietHours(overnight, prefs), true);

    // 06:00 UTC = 11:30 IST (outside 22:00 -> 07:00 IST)
    const daytime = new Date('2026-12-31T06:00:00Z');
    assert.equal(isWithinQuietHours(daytime, prefs), false);
    assert.equal(isWithinQuietHours(daytime, { quietHoursStartMinute: null, quietHoursEndMinute: null }), false);
  });

  it('validates coupon, refund, quiet-hours, and scan-status schemas', () => {
    assert.equal(
      createCouponSchema.safeParse({ code: 'SAVE150', discountType: 'percent', value: 150 }).success,
      false
    );
    assert.equal(
      createCouponSchema.safeParse({ code: 'save20', discountType: 'percent', value: 20 }).data.code,
      'SAVE20'
    );
    assert.equal(
      createRefundSchema.safeParse({
        schoolId: '11111111-1111-4111-8111-111111111111',
        paymentId: '22222222-2222-4222-8222-222222222222',
        amount: 0,
        reason: 'Zero invalid',
      }).success,
      false
    );
    assert.equal(
      updatePreferencesSchema.safeParse({
        quietHoursStartMinute: 1320,
        quietHoursEndMinute: 420,
        timezone: 'Invalid/Zone',
      }).success,
      false
    );
    assert.equal(
      updateScanStatusSchema.safeParse({ scanStatus: 'infected', scanReport: 'EICAR detected' }).success,
      true
    );
  });
});
