import * as OTPAuth from 'otpauth';
import { one, q, tx } from '../db.js';
import { HttpError, json, readJson, clearSessionCookie } from '../http.js';
import {
  hashPassword, verifyPassword, burnPasswordCheck, validatePasswordStrength, randomDigits, sha256,
  requirePhone, normalizePhone, normalizeEmail, encryptSecret, decryptSecret,
} from '../security.js';
import { hit } from '../ratelimit.js';
import { sendSms, devEchoAllowed } from '../sms.js';
import { audit } from '../audit.js';
import { createSession, destroySession, requireUser } from '../session.js';
import { str, oneOf } from '../validate.js';

const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;

// ---------------------------------------------------------------------------
// Who am I
// ---------------------------------------------------------------------------
export async function me(ctx) {
  if (!ctx.user) return json(200, { user: null });
  const u = ctx.user;
  let patient = null;
  if (u.role_key === 'patient') {
    patient = await one(`SELECT id, patient_number FROM patients WHERE user_id = $1`, [u.id]);
  }
  return json(200, {
    user: {
      id: u.id,
      full_name: u.full_name,
      phone: u.phone,
      email: u.email,
      role_key: u.role_key,
      role_name: u.role_name,
      is_staff: u.is_staff,
      job_title: u.job_title,
      must_change_password: u.must_change_password,
    },
    mfa: { required: u.is_staff, enabled: u.mfa_enabled, passed: Boolean(ctx.session && ctx.session.mfa_passed) },
    permissions: [...ctx.permissions].sort(),
    patient,
  });
}

// ---------------------------------------------------------------------------
// One-time codes by SMS
// ---------------------------------------------------------------------------
async function issueOtp(phone, purpose) {
  const code = randomDigits(6);
  await q(
    `INSERT INTO otp_codes (phone, purpose, code_hash, expires_at) VALUES ($1, $2, $3, now() + ($4 || ' minutes')::interval)`,
    [phone, purpose, sha256(`${phone}:${purpose}:${code}`), String(OTP_TTL_MINUTES)],
  );
  return code;
}

async function consumeOtp(db, phone, purpose, code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw new HttpError(400, 'Enter the 6-digit code from the SMS.');
  const row = await db.one(
    `SELECT id, code_hash, attempts FROM otp_codes
      WHERE phone = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now()
      ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
    [phone, purpose],
  );
  if (!row || row.attempts >= OTP_MAX_ATTEMPTS) throw new HttpError(400, 'That code has expired. Please request a new one.');
  if (row.code_hash !== sha256(`${phone}:${purpose}:${code}`)) {
    await db.q(`UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1`, [row.id]);
    throw new HttpError(400, 'That code is not correct.');
  }
  await db.q(`UPDATE otp_codes SET consumed_at = now() WHERE id = $1`, [row.id]);
}

// POST /api/auth/otp  { phone, purpose: 'verify_phone' | 'reset_password' }
// The response is the same whether or not the number already has an account,
// so nobody can use this to find out who is registered at the clinic.
export async function sendOtp(ctx) {
  const body = await readJson(ctx.req);
  const phone = requirePhone(body.phone);
  const purpose = oneOf(body.purpose, 'Purpose', ['verify_phone', 'reset_password']);
  await hit(`sms:${phone}`, 3, 15, 'Too many codes requested for this number. Please wait 15 minutes.');
  await hit(`sms-ip:${ctx.ip || 'unknown'}`, 20, 60);

  const existing = await one(`SELECT id, status FROM users WHERE phone = $1`, [phone]);
  let message = null;
  let code = null;
  if (purpose === 'verify_phone') {
    if (existing) {
      message = 'L2S Liberia: this number already has an account. Sign in, or use "Forgot password" to reset it.';
    } else {
      code = await issueOtp(phone, purpose);
      message = `L2S Liberia: your verification code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes. Do not share it.`;
    }
  } else if (existing && existing.status === 'active') {
    code = await issueOtp(phone, purpose);
    message = `L2S Liberia: your password reset code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes. Do not share it.`;
  }

  const response = { ok: true, message: 'If the number can receive SMS, a code is on its way.' };
  if (message) {
    const result = await sendSms(phone, message, { deployContext: ctx.deployContext });
    if (result.devEcho && devEchoAllowed(ctx.deployContext)) response.dev_sms = result.devEcho;
  } else if (devEchoAllowed(ctx.deployContext)) {
    response.dev_sms = '(no SMS sent)';
  }
  return json(200, response);
}

// ---------------------------------------------------------------------------
// Patient self-registration, step 1: create the login after verifying the phone
// POST /api/auth/register { full_name, phone, code, password, email? }
// ---------------------------------------------------------------------------
export async function register(ctx) {
  const body = await readJson(ctx.req);
  const fullName = str(body.full_name, 'Full name', { max: 120 });
  const phone = requirePhone(body.phone);
  validatePasswordStrength(body.password);
  let email = null;
  if (body.email) {
    email = normalizeEmail(body.email);
    if (!email) throw new HttpError(400, 'Email address is not valid.');
  }
  await hit(`register:${phone}`, 10, 60);

  const passwordHash = await hashPassword(body.password);
  const user = await tx(async (db) => {
    await consumeOtp(db, phone, 'verify_phone', String(body.code || ''));
    const clash = await db.one(`SELECT id FROM users WHERE phone = $1 OR ($2::text IS NOT NULL AND email = $2)`, [phone, email]);
    if (clash) throw new HttpError(409, 'An account with this phone number or email already exists. Please sign in.');
    return db.one(
      `INSERT INTO users (role_key, full_name, phone, email, password_hash, phone_verified_at)
       VALUES ('patient', $1, $2, $3, $4, now()) RETURNING id, role_key`,
      [fullName, phone, email, passwordHash],
    );
  });
  ctx.user = { id: user.id, role_key: 'patient' };
  await audit(ctx, 'auth.register', { entityType: 'user', entityId: user.id });
  const cookie = await createSession(ctx, user, { mfaPassed: true, isStaff: false });
  return json(201, { ok: true, next: 'complete_profile' }, { 'Set-Cookie': cookie });
}

// ---------------------------------------------------------------------------
// Sign in  POST /api/auth/login { identifier, password }
// ---------------------------------------------------------------------------
export async function login(ctx) {
  const body = await readJson(ctx.req);
  const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!identifier || !password) throw new HttpError(400, 'Enter your phone number or email, and your password.');

  const phone = normalizePhone(identifier);
  const email = normalizeEmail(identifier);
  const key = phone || email || identifier.toLowerCase();
  await hit(`login:${key}`, 8, 15, 'Too many sign-in attempts. Please wait 15 minutes and try again.');
  await hit(`login-ip:${ctx.ip || 'unknown'}`, 40, 15, 'Too many sign-in attempts. Please wait 15 minutes and try again.');

  const user = await one(
    `SELECT u.id, u.role_key, u.password_hash, u.status, u.mfa_enabled, r.is_staff
       FROM users u JOIN roles r ON r.key = u.role_key
      WHERE ($1::text IS NOT NULL AND u.phone = $1) OR ($2::text IS NOT NULL AND u.email = $2)`,
    [phone, email],
  );
  if (!user) {
    await burnPasswordCheck(password);
    throw new HttpError(401, 'Phone/email or password is not correct.');
  }
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok || user.status !== 'active') {
    ctx.user = { id: user.id, role_key: user.role_key };
    await audit(ctx, 'auth.login_failed', { entityType: 'user', entityId: user.id, details: { reason: ok ? 'deactivated' : 'password' } });
    throw new HttpError(401, ok ? 'This account has been deactivated. Please contact the clinic.' : 'Phone/email or password is not correct.');
  }
  ctx.user = { id: user.id, role_key: user.role_key };
  await audit(ctx, 'auth.login', { entityType: 'user', entityId: user.id });
  const cookie = await createSession(ctx, user, { mfaPassed: !user.is_staff, isStaff: user.is_staff });
  let next = 'done';
  if (user.is_staff) next = user.mfa_enabled ? 'mfa_verify' : 'mfa_setup';
  return json(200, { ok: true, next }, { 'Set-Cookie': cookie });
}

export async function logout(ctx) {
  if (ctx.user) await audit(ctx, 'auth.logout', { entityType: 'user', entityId: ctx.user.id });
  await destroySession(ctx);
  return json(200, { ok: true }, { 'Set-Cookie': clearSessionCookie(ctx.req) });
}

// ---------------------------------------------------------------------------
// Two-step sign-in (TOTP authenticator app) for staff
// ---------------------------------------------------------------------------
function totpFor(user, secretBase32) {
  return new OTPAuth.TOTP({
    issuer: 'L2SLiberia Clinic',
    label: user.email || user.phone || user.full_name,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}

function checkTotp(user, secretBase32, code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) return false;
  return totpFor(user, secretBase32).validate({ token: code.trim(), window: 1 }) !== null;
}

// POST /api/auth/mfa/setup  -> creates a new secret (only while two-step is not yet on)
export async function mfaSetup(ctx) {
  const user = requireUser(ctx, { allowPendingMfa: true, allowPasswordChange: true });
  if (!user.is_staff) throw new HttpError(400, 'Two-step sign-in is for staff accounts.');
  if (user.mfa_enabled) throw new HttpError(400, 'Two-step sign-in is already on. Ask an administrator to reset it if you changed phone.');
  const secret = new OTPAuth.Secret({ size: 20 }).base32;
  await q(`UPDATE users SET mfa_secret = $1 WHERE id = $2`, [encryptSecret(secret), user.id]);
  const uri = totpFor(user, secret).toString();
  return json(200, { secret, otpauth_uri: uri });
}

// POST /api/auth/mfa/enable { code }
export async function mfaEnable(ctx) {
  const user = requireUser(ctx, { allowPendingMfa: true, allowPasswordChange: true });
  const body = await readJson(ctx.req);
  await hit(`mfa:${user.id}`, 10, 15);
  const row = await one(`SELECT mfa_secret, mfa_enabled FROM users WHERE id = $1`, [user.id]);
  if (!row.mfa_secret || row.mfa_enabled) throw new HttpError(400, 'Start the setup again.');
  if (!checkTotp(user, decryptSecret(row.mfa_secret), String(body.code || ''))) {
    throw new HttpError(400, 'That code is not correct. Check the time on your phone and try the newest code.');
  }
  await q(`UPDATE users SET mfa_enabled = TRUE WHERE id = $1`, [user.id]);
  await q(`UPDATE sessions SET mfa_passed = TRUE WHERE token_hash = $1`, [ctx.session.token_hash]);
  await audit(ctx, 'auth.mfa_enabled', { entityType: 'user', entityId: user.id });
  return json(200, { ok: true });
}

// POST /api/auth/mfa/verify { code }
export async function mfaVerify(ctx) {
  const user = requireUser(ctx, { allowPendingMfa: true, allowPasswordChange: true });
  const body = await readJson(ctx.req);
  await hit(`mfa:${user.id}`, 10, 15, 'Too many attempts. Please wait 15 minutes.');
  const row = await one(`SELECT mfa_secret, mfa_enabled FROM users WHERE id = $1`, [user.id]);
  if (!row.mfa_enabled || !row.mfa_secret) throw new HttpError(400, 'Two-step sign-in is not set up yet.');
  if (!checkTotp(user, decryptSecret(row.mfa_secret), String(body.code || ''))) {
    await audit(ctx, 'auth.mfa_failed', { entityType: 'user', entityId: user.id });
    throw new HttpError(400, 'That code is not correct.');
  }
  await q(`UPDATE sessions SET mfa_passed = TRUE WHERE token_hash = $1`, [ctx.session.token_hash]);
  return json(200, { ok: true });
}

// ---------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------
// POST /api/auth/password/change { current_password, new_password }
export async function changePassword(ctx) {
  const user = requireUser(ctx, { allowPasswordChange: true });
  const body = await readJson(ctx.req);
  await hit(`pwchange:${user.id}`, 10, 15);
  const row = await one(`SELECT password_hash FROM users WHERE id = $1`, [user.id]);
  if (!(await verifyPassword(String(body.current_password || ''), row.password_hash))) {
    throw new HttpError(400, 'Current password is not correct.');
  }
  validatePasswordStrength(body.new_password);
  if (body.new_password === body.current_password) throw new HttpError(400, 'Choose a password you have not used here before.');
  const hash = await hashPassword(body.new_password);
  await q(`UPDATE users SET password_hash = $1, must_change_password = FALSE WHERE id = $2`, [hash, user.id]);
  // Sign out other devices.
  await q(`DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`, [user.id, ctx.session.token_hash]);
  await audit(ctx, 'auth.password_changed', { entityType: 'user', entityId: user.id });
  return json(200, { ok: true });
}

// POST /api/auth/password/reset { phone, code, new_password }  (by SMS code)
export async function resetPassword(ctx) {
  const body = await readJson(ctx.req);
  const phone = requirePhone(body.phone);
  validatePasswordStrength(body.new_password);
  await hit(`reset:${phone}`, 10, 60);
  const hash = await hashPassword(body.new_password);
  const userId = await tx(async (db) => {
    await consumeOtp(db, phone, 'reset_password', String(body.code || ''));
    const u = await db.one(`SELECT id, role_key FROM users WHERE phone = $1 AND status = 'active'`, [phone]);
    if (!u) throw new HttpError(400, 'That code has expired. Please request a new one.');
    await db.q(`UPDATE users SET password_hash = $1, must_change_password = FALSE WHERE id = $2`, [hash, u.id]);
    await db.q(`DELETE FROM sessions WHERE user_id = $1`, [u.id]);
    return u;
  });
  ctx.user = { id: userId.id, role_key: userId.role_key };
  await audit(ctx, 'auth.password_reset', { entityType: 'user', entityId: userId.id });
  return json(200, { ok: true });
}
