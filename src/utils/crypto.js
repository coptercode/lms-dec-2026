const crypto = require('crypto');
const env = require('../config/env');
const { AppError } = require('./errors');

const ALGORITHM = 'aes-256-gcm';
const HEX_PATTERN = /^[0-9a-fA-F]+$/;

function getKey() {
  if (!env.encryptionKey || env.encryptionKey.length !== 64) {
    throw new Error('ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
  }
  return Buffer.from(env.encryptionKey, 'hex');
}

/**
 * Encrypts a plaintext string using AES-256-GCM.
 * Returns "iv:authTag:ciphertext" in hex, or null if input is null/undefined.
 */
function encryptField(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') {
    return plaintext ?? null;
  }
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(String(plaintext), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypts a value produced by encryptField.
 * Returns original string if not in encrypted format.
 */
function decryptField(value) {
  if (value === null || value === undefined || value === '') {
    return value ?? null;
  }
  const parts = String(value).split(':');
  if (parts.length !== 3) {
    return value;
  }
  const [ivHex, authTagHex, ciphertext] = parts;
  if (
    ivHex.length !== 24 ||
    authTagHex.length !== 32 ||
    !HEX_PATTERN.test(ivHex) ||
    !HEX_PATTERN.test(authTagHex) ||
    (ciphertext.length > 0 && (ciphertext.length % 2 !== 0 || !HEX_PATTERN.test(ciphertext)))
  ) {
    throw new AppError(500, 'Malformed encrypted field format');
  }
  try {
    const key = getKey();
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
    let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    throw new AppError(500, 'Failed to decrypt sensitive field');
  }
}

module.exports = { encryptField, decryptField };
