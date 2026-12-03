import { HttpError, json, clientIp } from './http.js';
import { loadSession } from './session.js';
import * as auth from './routes/auth.js';
import * as me from './routes/me.js';
import * as patients from './routes/patients.js';
import * as staff from './routes/staff.js';
import * as admin from './routes/admin.js';

const routes = [
  ['GET', '/api/health', async () => json(200, { ok: true })],
  ['GET', '/api/meta', admin.meta],
  ['GET', '/api/setup', admin.setupStatus],
  ['POST', '/api/setup', admin.setup],

  ['GET', '/api/auth/me', auth.me],
  ['POST', '/api/auth/otp', auth.sendOtp],
  ['POST', '/api/auth/register', auth.register],
  ['POST', '/api/auth/login', auth.login],
  ['POST', '/api/auth/logout', auth.logout],
  ['POST', '/api/auth/mfa/setup', auth.mfaSetup],
  ['POST', '/api/auth/mfa/enable', auth.mfaEnable],
  ['POST', '/api/auth/mfa/verify', auth.mfaVerify],
  ['POST', '/api/auth/password/change', auth.changePassword],
  ['POST', '/api/auth/password/reset', auth.resetPassword],

  ['GET', '/api/me/patient', me.getMyPatient],
  ['POST', '/api/me/patient', me.createMyPatient],
  ['PATCH', '/api/me/patient', me.updateMyPatient],

  ['GET', '/api/patients', patients.listPatients],
  ['POST', '/api/patients', patients.createPatient],
  ['GET', '/api/patients/:id', patients.getPatient],
  ['PATCH', '/api/patients/:id', patients.updatePatient],

  ['GET', '/api/staff', staff.listStaff],
  ['POST', '/api/staff', staff.createStaff],
  ['PATCH', '/api/staff/:id', staff.updateStaff],
  ['POST', '/api/staff/:id/reset-password', staff.resetStaffPassword],
  ['POST', '/api/staff/:id/reset-mfa', staff.resetStaffMfa],

  ['GET', '/api/roles', admin.getRoles],
  ['PUT', '/api/roles/:key/permissions', admin.setRolePermissions],
  ['GET', '/api/audit', admin.listAudit],
  ['GET', '/api/dashboard', admin.dashboard],
  ['GET', '/api/reports/registrations.csv', admin.registrationsCsv],
].map(([method, pattern, handler]) => {
  const keys = [];
  const regex = new RegExp('^' + pattern.replace(/:([a-z_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  return { method, regex, keys, handler };
});

function match(method, pathname) {
  let pathMatched = false;
  for (const r of routes) {
    const m = r.regex.exec(pathname);
    if (!m) continue;
    pathMatched = true;
    if (r.method !== method) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    return { route: r, params };
  }
  return { route: null, pathMatched };
}

export async function handle(req, context = {}) {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  try {
    // Mutating requests must come from our own pages (custom header cannot be
    // set cross-site without CORS, which we never allow).
    if (method !== 'GET' && method !== 'HEAD' && req.headers.get('x-requested-with') !== 'l2s') {
      throw new HttpError(403, 'Request blocked.');
    }
    const { route, params, pathMatched } = match(method, url.pathname);
    if (!route) throw new HttpError(pathMatched ? 405 : 404, pathMatched ? 'Method not allowed.' : 'Not found.');
    const ctx = {
      req,
      url,
      params,
      ip: clientIp(req, context),
      // Only a request to localhost counts as local development; anything we
      // cannot identify is treated as production (no SMS code echo).
      deployContext: ['localhost', '127.0.0.1'].includes(url.hostname)
        ? 'dev'
        : (context.deploy && context.deploy.context) || 'production',
      user: null,
      session: null,
      permissions: new Set(),
    };
    await loadSession(ctx);
    return await route.handler(ctx);
  } catch (err) {
    if (err instanceof HttpError) {
      return json(err.status, { error: err.message, ...err.extra });
    }
    console.error('Unhandled API error', err);
    return json(500, { error: 'Something went wrong on our side. Please try again.' });
  }
}
