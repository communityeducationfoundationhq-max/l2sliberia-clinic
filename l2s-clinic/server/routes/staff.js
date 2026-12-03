import { q, one } from '../db.js';
import { HttpError, json, readJson } from '../http.js';
import { requirePerm } from '../session.js';
import { audit } from '../audit.js';
import { str, oneOf, uuid } from '../validate.js';
import { hashPassword, temporaryPassword, normalizeEmail, normalizePhone } from '../security.js';

async function staffRoleKeys() {
  return (await q(`SELECT key FROM roles WHERE is_staff = TRUE`)).map((r) => r.key);
}

function guardSuperAdmin(ctx, targetRole) {
  if (targetRole === 'super_admin' && ctx.user.role_key !== 'super_admin') {
    throw new HttpError(403, 'Only a Super Administrator can create or change a Super Administrator.');
  }
}

// GET /api/staff
export async function listStaff(ctx) {
  requirePerm(ctx, 'staff.manage');
  const rows = await q(
    `SELECT u.id, u.full_name, u.phone, u.email, u.role_key, r.name AS role_name, u.job_title, u.status,
            u.mfa_enabled, u.must_change_password, u.created_at, u.last_login_at
       FROM users u JOIN roles r ON r.key = u.role_key
      WHERE r.is_staff = TRUE
      ORDER BY u.status, r.sort_order, u.full_name`,
  );
  const roles = await q(`SELECT key, name FROM roles WHERE is_staff = TRUE ORDER BY sort_order`);
  return json(200, { staff: rows, roles });
}

// POST /api/staff { full_name, role_key, email?, phone?, job_title? }
export async function createStaff(ctx) {
  requirePerm(ctx, 'staff.manage');
  const body = await readJson(ctx.req);
  const fullName = str(body.full_name, 'Full name', { max: 120 });
  const roleKey = oneOf(body.role_key, 'Role', await staffRoleKeys());
  guardSuperAdmin(ctx, roleKey);
  const email = body.email ? normalizeEmail(body.email) : null;
  if (body.email && !email) throw new HttpError(400, 'Email address is not valid.');
  const phone = body.phone ? normalizePhone(body.phone) : null;
  if (body.phone && !phone) throw new HttpError(400, 'Phone number is not valid.');
  if (!email && !phone) throw new HttpError(400, 'Give an email address or phone number for signing in.');
  const jobTitle = str(body.job_title, 'Job title', { required: false, max: 120 });

  const clash = await one(`SELECT id FROM users WHERE ($1::text IS NOT NULL AND email = $1) OR ($2::text IS NOT NULL AND phone = $2)`, [email, phone]);
  if (clash) throw new HttpError(409, 'Someone already uses this email or phone number.');

  const tempPassword = temporaryPassword();
  const created = await one(
    `INSERT INTO users (role_key, full_name, email, phone, password_hash, must_change_password, job_title, created_by)
     VALUES ($1,$2,$3,$4,$5,TRUE,$6,$7) RETURNING id`,
    [roleKey, fullName, email, phone, await hashPassword(tempPassword), jobTitle, ctx.user.id],
  );
  await audit(ctx, 'staff.create', { entityType: 'user', entityId: created.id, details: { role: roleKey } });
  return json(201, { ok: true, id: created.id, temporary_password: tempPassword });
}

async function loadTarget(ctx) {
  const target = await one(
    `SELECT u.id, u.role_key, u.status, r.is_staff FROM users u JOIN roles r ON r.key = u.role_key WHERE u.id = $1`,
    [uuid(ctx.params.id)],
  );
  if (!target || !target.is_staff) throw new HttpError(404, 'Staff member not found.');
  guardSuperAdmin(ctx, target.role_key);
  return target;
}

// PATCH /api/staff/:id { full_name?, role_key?, job_title?, status? }
export async function updateStaff(ctx) {
  requirePerm(ctx, 'staff.manage');
  const target = await loadTarget(ctx);
  const body = await readJson(ctx.req);
  const changes = {};
  if (body.full_name !== undefined) changes.full_name = str(body.full_name, 'Full name', { max: 120 });
  if (body.job_title !== undefined) changes.job_title = str(body.job_title, 'Job title', { required: false, max: 120 });
  if (body.role_key !== undefined) {
    changes.role_key = oneOf(body.role_key, 'Role', await staffRoleKeys());
    guardSuperAdmin(ctx, changes.role_key);
  }
  if (body.status !== undefined) changes.status = oneOf(body.status, 'Status', ['active', 'deactivated']);
  if (target.id === ctx.user.id && (changes.status === 'deactivated' || (changes.role_key && changes.role_key !== target.role_key))) {
    throw new HttpError(400, 'You cannot deactivate yourself or change your own role.');
  }
  if (target.role_key === 'super_admin' && (changes.status === 'deactivated' || (changes.role_key && changes.role_key !== 'super_admin'))) {
    const others = await one(`SELECT count(*)::int AS n FROM users WHERE role_key = 'super_admin' AND status = 'active' AND id <> $1`, [target.id]);
    if (others.n === 0) throw new HttpError(400, 'There must always be at least one active Super Administrator.');
  }
  const fields = Object.keys(changes);
  if (!fields.length) throw new HttpError(400, 'Nothing to update.');
  const sets = fields.map((f, i) => `${f} = $${i + 2}`);
  await q(`UPDATE users SET ${sets.join(', ')} WHERE id = $1`, [target.id, ...fields.map((f) => changes[f])]);
  if (changes.status === 'deactivated' || changes.role_key) {
    await q(`DELETE FROM sessions WHERE user_id = $1`, [target.id]);
  }
  await audit(ctx, 'staff.update', { entityType: 'user', entityId: target.id, details: changes });
  return json(200, { ok: true });
}

// POST /api/staff/:id/reset-password
export async function resetStaffPassword(ctx) {
  requirePerm(ctx, 'staff.manage');
  const target = await loadTarget(ctx);
  const tempPassword = temporaryPassword();
  await q(`UPDATE users SET password_hash = $1, must_change_password = TRUE WHERE id = $2`, [await hashPassword(tempPassword), target.id]);
  await q(`DELETE FROM sessions WHERE user_id = $1`, [target.id]);
  await audit(ctx, 'staff.reset_password', { entityType: 'user', entityId: target.id });
  return json(200, { ok: true, temporary_password: tempPassword });
}

// POST /api/staff/:id/reset-mfa  (lost or changed phone)
export async function resetStaffMfa(ctx) {
  requirePerm(ctx, 'staff.manage');
  const target = await loadTarget(ctx);
  if (target.id === ctx.user.id) throw new HttpError(400, 'Ask another administrator to reset your own two-step sign-in.');
  await q(`UPDATE users SET mfa_enabled = FALSE, mfa_secret = NULL WHERE id = $1`, [target.id]);
  await q(`DELETE FROM sessions WHERE user_id = $1`, [target.id]);
  await audit(ctx, 'staff.reset_mfa', { entityType: 'user', entityId: target.id });
  return json(200, { ok: true });
}
