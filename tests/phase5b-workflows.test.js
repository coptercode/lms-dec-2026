const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  generateSecret,
  computeHotp,
  getCurrentStep,
  verifyTotpCode,
  buildOtpauthUri,
  generateRecoveryCodes,
  hashRecoveryCode,
} = require('../src/utils/totp');
const { evaluatePolicyThreshold, DEFAULT_POLICY } = require('../src/modules/progression/progression.service');
const { createConsentSchema, createDataRequestSchema } = require('../src/modules/privacy/privacy.schema');
const { createProgressionPolicySchema, createFacultyOverrideSchema } = require('../src/modules/progression/progression.schema');

describe('Phase 5B Unit: TOTP MFA, Progression Policy Thresholds & Governance Schemas', () => {
  it('generates valid TOTP codes, builds otpauth URI, and blocks replayed steps', () => {
    const secret = generateSecret(20);
    const ts = 1798716000000;
    const step = getCurrentStep(ts);
    const code = computeHotp(secret, step);
    assert.match(code, /^\d{6}$/);

    const ok = verifyTotpCode(secret, code, { timestampMs: ts });
    assert.equal(ok.valid, true);
    assert.equal(ok.step, step);

    // Replay at same or earlier step is rejected
    const replay = verifyTotpCode(secret, code, { timestampMs: ts, lastTotpStep: step });
    assert.equal(replay.valid, false);

    // Bad format rejected
    assert.equal(verifyTotpCode(secret, 'abc123', { timestampMs: ts }).valid, false);

    const uri = buildOtpauthUri({ secret, accountName: 'user@example.com' });
    assert.ok(uri.startsWith('otpauth://totp/'));
    assert.ok(uri.includes('secret='));

    const { plainCodes, hashes } = generateRecoveryCodes(8);
    assert.equal(plainCodes.length, 8);
    assert.equal(hashes.length, 8);
    assert.equal(hashRecoveryCode(plainCodes[0]), hashes[0]);
  });

  it('evaluates GT and GTE progression policy thresholds accurately', () => {
    assert.equal(evaluatePolicyThreshold(70, DEFAULT_POLICY), false);
    assert.equal(evaluatePolicyThreshold(70.01, DEFAULT_POLICY), true);

    assert.equal(evaluatePolicyThreshold(60, { thresholdPercent: 60, operator: 'GTE' }), true);
    assert.equal(evaluatePolicyThreshold(59.99, { thresholdPercent: 60, operator: 'GTE' }), false);
  });

  it('validates privacy and progression Zod schemas', () => {
    assert.equal(
      createConsentSchema.safeParse({
        guardianLinkId: '11111111-1111-4111-8111-111111111111',
        purpose: 'live_class_recording',
        policyVersion: 'v1.0',
        granted: true,
        method: 'verified_email',
      }).success,
      true
    );
    assert.equal(
      createDataRequestSchema.safeParse({
        type: 'export',
        reason: 'Requesting personal academic records export',
      }).success,
      true
    );
    assert.equal(
      createProgressionPolicySchema.safeParse({ thresholdPercent: 105, operator: 'GT' }).success,
      false
    );
    assert.equal(
      createFacultyOverrideSchema.safeParse({
        studentId: '11111111-1111-4111-8111-111111111111',
        chapterId: '22222222-2222-4222-8222-222222222222',
        reasonCode: 'MEDICAL_EXEMPTION',
        writtenEvidence: 'Approved medical certificate verified by faculty.',
      }).success,
      true
    );
  });
});
