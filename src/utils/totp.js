const crypto = require('crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(str) {
  const cleaned = String(str || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateSecret(byteLength = 20) {
  return base32Encode(crypto.randomBytes(byteLength));
}

function computeHotp(secretBase32, counter, digits = 6) {
  const key = base32Decode(secretBase32);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, '0');
}

function getCurrentStep(timestampMs = Date.now(), periodSeconds = 30) {
  return Math.floor(timestampMs / 1000 / periodSeconds);
}

/**
 * Verifies a 6-digit RFC 6238 TOTP code using timing-safe comparison.
 * Returns { valid: true, step } on success, or { valid: false, step: null }.
 * When lastTotpStep is supplied, rejects replayed codes from step <= lastTotpStep.
 */
function verifyTotpCode(secretBase32, code, { window = 1, lastTotpStep = null, timestampMs = Date.now(), periodSeconds = 30 } = {}) {
  const normalized = String(code || '').trim();
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false, step: null };
  }
  const currentStep = getCurrentStep(timestampMs, periodSeconds);
  const providedBuf = Buffer.from(normalized, 'utf8');

  for (let delta = -window; delta <= window; delta++) {
    const step = currentStep + delta;
    if (step < 0) continue;
    if (typeof lastTotpStep === 'number' && step <= lastTotpStep) continue;
    const expected = computeHotp(secretBase32, step, 6);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      return { valid: true, step };
    }
  }
  return { valid: false, step: null };
}

function buildOtpauthUri({ secret, accountName, issuer = 'LMS Platform' }) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

function hashRecoveryCode(code) {
  return crypto.createHash('sha256').update(String(code || '').trim().toUpperCase()).digest('hex');
}

function generateRecoveryCodes(count = 8) {
  const plainCodes = [];
  const hashes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5)}`;
    plainCodes.push(formatted);
    hashes.push(hashRecoveryCode(formatted));
  }
  return { plainCodes, hashes };
}

module.exports = {
  base32Encode,
  base32Decode,
  generateSecret,
  computeHotp,
  getCurrentStep,
  verifyTotpCode,
  buildOtpauthUri,
  hashRecoveryCode,
  generateRecoveryCodes,
};
