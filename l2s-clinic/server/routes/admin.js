import { q, one, tx } from '../db.js';
import { HttpError, json, readJson, text } from '../http.js';
import { requirePerm } from '../session.js';
import { audit } from '../audit.js';
import { intParam, uuid, str } from '../validate.js';
import { hashPassword, validatePasswordStrength, normalizeEmail, normalizePhone, timingSafeEqualStrings } from '../security.js';
import { hit } from '../ratelimit.js';

// ---------------------------------------------------------------------------
// Roles & permissions
// ---------------------------------------------------------------------------
export async function getRoles(ctx) {
  requirePerm(ctx, 'roles.manage');
  const roles = await q(`SELECT key, name, description, is_staff FROM roles ORDER BY sort_order`);
  const permissions = await q(`SELECT key, name, description, category, phase FROM permissions ORDER BY sort_order`);
  const grants = await q(`SELECT role_key, permission_key FROM role_permissions`);
  return json(200, { roles, permissions, grants });
}

// PUT /api/roles/:key/permissions { permissions: [...] }
export async function setRolePermissions(ctx) {
  requirePerm(ctx, 'roles.manage');
  const body = await readJson(ctx.req);
  const roleKey = String(ctx.params.key || '');
  const role = await one(`SELECT key, is_staff FROM roles WHERE key = $1`, [roleKey]);
  if (!role) throw new HttpError(404, 'Role not found.');
  if (!Array.isArray(body.permissions)) throw new HttpError(400, 'permissions must be a list.');
  const known = new Set((await q(`SELECT key FROM permissions`)).map((r) => r.key));
  const wanted = [...new Set(body.permissions.map(String))];
  for (const p of wanted) if (!known.has(p)) throw new HttpError(400, `Unknown permission: ${p}`);
  if (!role.is_staff && wanted.length) throw new HttpError(400, 'Patients cannot be given staff permissions.');
  if (roleKey === 'super_admin' && !wanted.includes('roles.manage')) {
    throw new HttpError(400, 'The Super Administrator must keep "Edit role permissions", or nobody could change permissions again.');
  }
  const before = (await q(`SELECT permission_key FROM role_permissions WHERE role_key = $1`, [roleKey])).map((r) => r.permission_key);
  await tx(async (db) => {
    await db.q(`DELETE FROM role_permissions WHERE role_key = $1`, [roleKey]);
    for (const p of wanted) await db.q(`INSERT INTO role_permissions (role_key, permission_key) VALUES ($1, $2)`, [roleKey, p]);
    await audit(ctx, 'roles.update', {
      entityType: 'role', entityId: roleKey,
      details: { added: wanted.filter((p) => !before.includes(p)), removed: before.filter((p) => !wanted.includes(p)) },
    }, db);
  });
  return json(200, { ok: true });
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------
export async function listAudit(ctx) {
  requirePerm(ctx, 'audit.view');
  const sp = ctx.url.searchParams;
  const page = intParam(sp.get('page'), { min: 1, max: 100000, fallback: 1 });
  const where = [];
  const params = [];
  if (sp.get('patient_id')) { params.push(uuid(sp.get('patient_id'))); where.push(`a.patient_id = $${params.length}`); }
  if (sp.get('actor_id')) { params.push(uuid(sp.get('actor_id'))); where.push(`a.actor_user_id = $${params.length}`); }
  if (sp.get('action')) { params.push(String(sp.get('action')).slice(0, 60) + '%'); where.push(`a.action LIKE $${params.length}`); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  params.push(50, (page - 1) * 50);
  const rows = await q(
    `SELECT a.id, a.at, a.action, a.entity_type, a.entity_id, a.ip, a.details, a.actor_role,
            u.full_name AS actor_name, p.patient_number
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.actor_user_id
       LEFT JOIN patients p ON p.id = a.patient_id
       ${whereSql}
      ORDER BY a.at DESC, a.id DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return json(200, { entries: rows, page, page_size: 50 });
}

// ---------------------------------------------------------------------------
// Admin dashboard (aggregates only; groups smaller than 5 shown as "<5")
// ---------------------------------------------------------------------------
const MIN_CELL = 5;
const suppress = (n) => (n > 0 && n < MIN_CELL ? '<5' : n);

async function buildStats() {
  const totals = await one(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS last_7_days,
            count(*) FILTER (WHERE created_at >= now() - interval '30 days')::int AS last_30_days,
            count(*) FILTER (WHERE status = 'active')::int AS active
       FROM patients`,
  );
  const byChannel = await q(`SELECT registration_channel AS key, count(*)::int AS n FROM patients GROUP BY 1 ORDER BY 2 DESC`);
  const byCounty = await q(
    `SELECT coalesce(c.name, CASE WHEN lower(p.country) = 'liberia' THEN 'County not given' ELSE 'Outside Liberia' END) AS key,
            count(*)::int AS n
       FROM patients p LEFT JOIN counties c ON c.id = p.county_id GROUP BY 1 ORDER BY 2 DESC, 1`,
  );
  const bySex = await q(`SELECT sex AS key, count(*)::int AS n FROM patients GROUP BY 1 ORDER BY 2 DESC`);
  const byAge = await q(
    `SELECT CASE
              WHEN a < 15 THEN 'Under 15'
              WHEN a < 18 THEN '15-17'
              WHEN a < 25 THEN '18-24'
              WHEN a < 35 THEN '25-34'
              WHEN a < 50 THEN '35-49'
              ELSE '50+' END AS key,
            count(*)::int AS n,
            min(a) AS sort
       FROM (SELECT date_part('year', age(date_of_birth))::int AS a FROM patients) t
      GROUP BY 1 ORDER BY 3`,
  );
  const weekly = await q(
    `SELECT to_char(w, 'YYYY-MM-DD') AS week, coalesce(n, 0)::int AS n
       FROM generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') AS w
       LEFT JOIN (SELECT date_trunc('week', created_at) AS wk, count(*) AS n FROM patients GROUP BY 1) x ON x.wk = w
      ORDER BY w`,
  );
  const staff = await q(
    `SELECT r.name AS key, count(u.id)::int AS n
       FROM roles r LEFT JOIN users u ON u.role_key = r.key AND u.status = 'active'
      WHERE r.is_staff = TRUE GROUP BY r.name, r.sort_order ORDER BY r.sort_order`,
  );
  const strip = (rows) => rows.map((r) => ({ key: r.key, n: suppress(r.n) }));
  return {
    generated_at: new Date().toISOString(),
    totals,
    by_channel: strip(byChannel),
    by_county: strip(byCounty),
    by_sex: strip(bySex),
    by_age: strip(byAge),
    weekly_registrations: weekly,
    active_staff: staff,
    small_group_threshold: MIN_CELL,
  };
}

export async function dashboard(ctx) {
  requirePerm(ctx, 'dashboard.admin');
  return json(200, await buildStats());
}

// GET /api/reports/registrations.csv
export async function registrationsCsv(ctx) {
  requirePerm(ctx, 'reports.download');
  const s = await buildStats();
  const lines = [['Section', 'Group', 'Patients']];
  lines.push(['Totals', 'All registered patients', s.totals.total]);
  lines.push(['Totals', 'Registered in last 7 days', s.totals.last_7_days]);
  lines.push(['Totals', 'Registered in last 30 days', s.totals.last_30_days]);
  for (const r of s.by_channel) lines.push(['Registration channel', r.key, r.n]);
  for (const r of s.by_county) lines.push(['County', r.key, r.n]);
  for (const r of s.by_sex) lines.push(['Sex', r.key, r.n]);
  for (const r of s.by_age) lines.push(['Age group', r.key, r.n]);
  for (const r of s.weekly_registrations) lines.push(['Week starting', r.week, r.n]);
  const esc = (v) => {
    const t = String(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const csv = '﻿' + lines.map((l) => l.map(esc).join(',')).join('\r\n') + '\r\n';
  await audit(ctx, 'report.download', { details: { report: 'registrations' } });
  const day = new Date().toISOString().slice(0, 10);
  return text(200, csv, 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="L2SLiberia-registrations-${day}.csv"` });
}

// ---------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------
export async function meta() {
  const counties = await q(`SELECT id, name FROM counties ORDER BY name`);
  return json(200, { counties }, { 'Cache-Control': 'public, max-age=3600' });
}

// ---------------------------------------------------------------------------
// First-time setup: create the first Super Administrator.
// Works only while no active Super Administrator exists AND the request carries
// the SETUP_TOKEN set in Netlify environment variables.
// ---------------------------------------------------------------------------
export async function setupStatus() {
  const row = await one(`SELECT count(*)::int AS n FROM users WHERE role_key = 'super_admin' AND status = 'active'`);
  return json(200, { needed: row.n === 0, token_configured: Boolean(process.env.SETUP_TOKEN) });
}

export async function setup(ctx) {
  await hit(`setup:${ctx.ip || 'unknown'}`, 10, 60);
  const body = await readJson(ctx.req);
  const expected = process.env.SETUP_TOKEN;
  if (!expected || expected.length < 16) throw new HttpError(403, 'Set a SETUP_TOKEN (at least 16 characters) in Netlify environment variables first.');
  if (!timingSafeEqualStrings(String(body.setup_token || ''), expected)) throw new HttpError(403, 'Setup token is not correct.');
  const fullName = str(body.full_name, 'Full name', { max: 120 });
  const email = normalizeEmail(body.email);
  if (!email) throw new HttpError(400, 'A valid email address is required.');
  const phone = body.phone ? normalizePhone(body.phone) : null;
  if (body.phone && !phone) throw new HttpError(400, 'Phone number is not valid.');
  validatePasswordStrength(body.password);
  const hash = await hashPassword(body.password);
  const created = await tx(async (db) => {
    await db.q(`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`);
    const existing = await db.one(`SELECT count(*)::int AS n FROM users WHERE role_key = 'super_admin' AND status = 'active'`);
    if (existing.n > 0) throw new HttpError(409, 'Setup is already complete. Sign in instead.');
    const clash = await db.one(`SELECT id FROM users WHERE email = $1 OR ($2::text IS NOT NULL AND phone = $2)`, [email, phone]);
    if (clash) throw new HttpError(409, 'This email or phone number is already in use.');
    return db.one(
      `INSERT INTO users (role_key, full_name, email, phone, password_hash, job_title)
       VALUES ('super_admin', $1, $2, $3, $4, 'Super Administrator') RETURNING id`,
      [fullName, email, phone, hash],
    );
  });
  ctx.user = { id: created.id, role_key: 'super_admin' };
  await audit(ctx, 'setup.super_admin_created', { entityType: 'user', entityId: created.id });
  return json(201, { ok: true });
}
