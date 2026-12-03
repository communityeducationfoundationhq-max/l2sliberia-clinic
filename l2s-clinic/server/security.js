import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { HttpError } from './http.js';

const BCRYPT_ROUNDS = 11;

export async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password, hash) {
  if (!hash) return false;
  return bcrypt.compare(password, hash);
}

// A fixed hash used to spend the same time when an account does not exist,
// so response timing does not reveal who is registered.
let dummyHash = null;
export async function burnPasswordCheck(password) {
  if (!dummyHash) dummyHash = await bcrypt.hash('not-a-real-password', BCRYPT_ROUNDS);
  await bcrypt.compare(password || 'x', dummyHash);
}

export function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters.');
  }
  if (password.length > 128) throw new HttpError(400, 'Password is too long.');
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new HttpError(400, 'Password must contain at least one letter and one number.');
  }
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function randomDigits(length = 6) {
  let out = '';
  for (let i = 0; i < length; i++) out += crypto.randomInt(0, 10).toString();
  return out;
}

export function temporaryPassword() {
  // 12 characters, letters and digits, avoiding look-alike characters.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i++) out += alphabet[crypto.randomInt(0, alphabet.length)];
  return out + crypto.randomInt(10, 100).toString();
}

export function timingSafeEqualStrings(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

// ---------------------------------------------------------------------------
// Encryption for secrets stored in the database (TOTP secrets).
// Key is derived from the APP_SECRET environment variable.
// ---------------------------------------------------------------------------
function key() {
  const secret = process.env.APP_SECRET;
  if (!secret || secret.length < 32) {
    throw new HttpError(500, 'Server is not configured: APP_SECRET must be set (at least 32 characters).');
  }
  return crypto.createHash('sha256').update(`l2s-field-key:${secret}`).digest();
}

export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${enc.toString('base64url')}`;
}

export function decryptSecret(stored) {
  const [version, ivB, tagB, encB] = String(stored).split(':');
  if (version !== 'v1') throw new Error('Unknown secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encB, 'base64url')), decipher.final()]).toString('utf8');
}

// ---------------------------------------------------------------------------
// Phone numbers
// ---------------------------------------------------------------------------
// Accepts Liberian local numbers (0770123456, 0880123456, 0555123456),
// numbers with +231, and any other international number written with "+".
export function normalizePhone(input) {
  if (typeof input !== 'string') return null;
  let v = input.replace(/[\s\-().]/g, '');
  if (v.startsWith('00')) v = '+' + v.slice(2);
  if (/^0\d{9}$/.test(v)) v = '+231' + v.slice(1);
  else if (/^231\d{8,9}$/.test(v)) v = '+' + v;
  if (!/^\+[1-9]\d{7,14}$/.test(v)) return null;
  return v;
}

export function requirePhone(input, label = 'Phone number') {
  const phone = normalizePhone(input);
  if (!phone) throw new HttpError(400, `${label} is not valid. Use a Liberian number like 0770123456 or an international number starting with +.`);
  return phone;
}

export function normalizeEmail(input) {
  if (input === undefined || input === null || input === '') return null;
  if (typeof input !== 'string') return null;
  const v = input.trim().toLowerCase();
  if (v.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return null;
  return v;
}
