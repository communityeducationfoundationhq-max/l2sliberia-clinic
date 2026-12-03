import { one, q } from './db.js';
import { HttpError, getCookie, sessionCookie } from './http.js';
import { randomToken, sha256 } from './security.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Staff: 12 hours maximum, signed out after 60 minutes without activity.
// Patients: 30 days maximum, signed out after 7 days without activity.
const LIMITS = {
  staff: { absolute: 12 * HOUR, idle: 60 * 60 * 1000 },
  patient: { absolute: 30 * DAY, idle: 7 * DAY },
};

function limitsFor(isStaff) {
  return isStaff ? LIMITS.staff : LIMITS.patient;
}

export async function createSession(ctx, user, { mfaPassed = false, isStaff }) {
  const token = randomToken(32);
  const lim = limitsFor(isStaff);
  const expires = new Date(Date.now() + lim.absolute);
  await q(
    `INSERT INTO sessions (token_hash, user_id, mfa_passed, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [sha256(token), user.id, mfaPassed, expires, ctx.ip || null, (ctx.req.headers.get('user-agent') || '').slice(0, 300)],
  );
  await q(`UPDATE users SET last_login_at = now() WHERE id = $1`, [user.id]);
  return sessionCookie(ctx.req, token, Math.floor(lim.absolute / 1000));
}

export async function destroySession(ctx) {
  if (ctx.session) await q(`DELETE FROM sessions WHERE token_hash = $1`, [ctx.session.token_hash]);
}

export async function loadSession(ctx) {
  const token = getCookie(ctx.req, 'l2s_session');
  if (!token) return;
  const tokenHash = sha256(token);
  const row = await one(
    `SELECT s.token_hash, s.mfa_passed, s.last_seen_at, s.expires_at,
            u.id, u.role_key, u.full_name, u.phone, u.email, u.status, u.mfa_enabled,
            u.must_change_password, u.job_title, u.phone_verified_at,
            r.name AS role_name, r.is_staff
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.key = u.role_key
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  if (!row) return;
  const lim = limitsFor(row.is_staff);
  const idleFor = Date.now() - new Date(row.last_seen_at).getTime();
  if (row.status !== 'active' || idleFor > lim.idle) {
    await q(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
    return;
  }
  if (idleFor > 5 * 60 * 1000) {
    await q(`UPDATE sessions SET last_seen_at = now() WHERE token_hash = $1`, [tokenHash]);
  }
  const perms = await q(`SELECT permission_key FROM role_permissions WHERE role_key = $1`, [row.role_key]);
  ctx.session = { token_hash: row.token_hash, mfa_passed: row.mfa_passed };
  ctx.user = {
    id: row.id,
    role_key: row.role_key,
    role_name: row.role_name,
    is_staff: row.is_staff,
    full_name: row.full_name,
    phone: row.phone,
    email: row.email,
    mfa_enabled: row.mfa_enabled,
    must_change_password: row.must_change_password,
    job_title: row.job_title,
    phone_verified: Boolean(row.phone_verified_at),
  };
  ctx.permissions = new Set(perms.map((p) => p.permission_key));
}

// Guards -------------------------------------------------------------------

export function requireUser(ctx, { allowPendingMfa = false, allowPasswordChange = false } = {}) {
  if (!ctx.user) throw new HttpError(401, 'Please sign in.', { code: 'not_signed_in' });
  if (ctx.user.is_staff && !allowPendingMfa) {
    if (!ctx.user.mfa_enabled) throw new HttpError(403, 'Set up two-step sign-in first.', { code: 'mfa_setup_required' });
    if (!ctx.session.mfa_passed) throw new HttpError(403, 'Enter your two-step sign-in code.', { code: 'mfa_required' });
  }
  if (ctx.user.must_change_password && !allowPasswordChange) {
    throw new HttpError(403, 'Please choose a new password.', { code: 'password_change_required' });
  }
  return ctx.user;
}

export function requirePerm(ctx, permission) {
  requireUser(ctx);
  if (!ctx.permissions.has(permission)) {
    throw new HttpError(403, 'You do not have permission to do this.', { code: 'forbidden' });
  }
  return ctx.user;
}

export function hasPerm(ctx, permission) {
  return Boolean(ctx.permissions && ctx.permissions.has(permission));
}

export function requirePatientUser(ctx) {
  requireUser(ctx);
  if (ctx.user.role_key !== 'patient') throw new HttpError(403, 'This page is for patients.', { code: 'forbidden' });
  return ctx.user;
}
