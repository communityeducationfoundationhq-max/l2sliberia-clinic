import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, Client, totp, codeFromSms, signInStaff, patientBody } from './helpers.mjs';

let pool;
before(async () => { pool = await startDb(); });
after(async () => { await stopDb(); });

const admin = new Client();
const ADMIN_PW = 'Admin-pass-2026';
let adminSecret;

async function registerPatientAccount(client, phone, name = 'Musu Kollie') {
  const otp = await client.post('/api/auth/otp', { phone, purpose: 'verify_phone' });
  assert.equal(otp.status, 200, JSON.stringify(otp.data));
  const code = codeFromSms(otp.data.dev_sms);
  assert.ok(code, 'dev SMS should contain a code');
  const reg = await client.post('/api/auth/register', { full_name: name, phone, code, password: 'Patient-pass-1' });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  return reg;
}

test('migrations seed 11 roles, 9 permissions and 15 counties', async () => {
  const r = await pool.query(`SELECT (SELECT count(*) FROM roles)::int AS roles, (SELECT count(*) FROM permissions)::int AS perms, (SELECT count(*) FROM counties)::int AS counties`);
  assert.deepEqual(r.rows[0], { roles: 11, perms: 9, counties: 15 });
});

test('mutating requests without the app header are blocked', async () => {
  const res = await new Client().call('POST', '/api/auth/login', { identifier: 'x', password: 'y' }, { csrf: false });
  assert.equal(res.status, 403);
});

test('first-time setup creates exactly one Super Administrator', async () => {
  const c = new Client();
  assert.equal((await c.get('/api/setup')).data.needed, true);
  const bad = await c.post('/api/setup', { setup_token: 'wrong', full_name: 'Admin', email: 'admin@l2s.test', password: ADMIN_PW });
  assert.equal(bad.status, 403);
  const ok = await c.post('/api/setup', { setup_token: process.env.SETUP_TOKEN, full_name: 'Reuben Admin', email: 'admin@l2s.test', password: ADMIN_PW });
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  const again = await c.post('/api/setup', { setup_token: process.env.SETUP_TOKEN, full_name: 'X', email: 'x@l2s.test', password: ADMIN_PW });
  assert.equal(again.status, 409);
  assert.equal((await c.get('/api/setup')).data.needed, false);
});

test('staff must set up two-step sign-in before seeing anything', async () => {
  const login = await admin.post('/api/auth/login', { identifier: 'ADMIN@l2s.test', password: ADMIN_PW });
  assert.equal(login.status, 200);
  assert.equal(login.data.next, 'mfa_setup');
  const blocked = await admin.get('/api/dashboard');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'mfa_setup_required');
  const setup = await admin.post('/api/auth/mfa/setup');
  adminSecret = setup.data.secret;
  assert.match(setup.data.otpauth_uri, /^otpauth:\/\/totp\//);
  const wrong = await admin.post('/api/auth/mfa/enable', { code: '000000' });
  assert.equal(wrong.status, 400);
  const en = await admin.post('/api/auth/mfa/enable', { code: totp(adminSecret) });
  assert.equal(en.status, 200);
  const dash = await admin.get('/api/dashboard');
  assert.equal(dash.status, 200);
  // The secret is stored encrypted, not in plain text.
  const row = await pool.query(`SELECT mfa_secret FROM users WHERE email = 'admin@l2s.test'`);
  assert.ok(row.rows[0].mfa_secret.startsWith('v1:'));
  assert.ok(!row.rows[0].mfa_secret.includes(adminSecret));
});

test('a new sign-in asks for the two-step code', async () => {
  const c = new Client();
  const login = await c.post('/api/auth/login', { identifier: 'admin@l2s.test', password: ADMIN_PW });
  assert.equal(login.data.next, 'mfa_verify');
  assert.equal((await c.get('/api/patients')).data.code, 'mfa_required');
  assert.equal((await c.post('/api/auth/mfa/verify', { code: totp(adminSecret) })).status, 200);
  assert.equal((await c.get('/api/patients')).status, 200);
});

test('wrong passwords are rejected and rate limited', async () => {
  const c = new Client();
  for (let i = 0; i < 8; i++) {
    const r = await c.post('/api/auth/login', { identifier: '0770999999', password: 'Wrong-pass-1' });
    assert.equal(r.status, 401);
  }
  const limited = await c.post('/api/auth/login', { identifier: '0770999999', password: 'Wrong-pass-1' });
  assert.equal(limited.status, 429);
});

let patientClient;
test('a patient registers online: phone code, account, then confidential form', async () => {
  patientClient = new Client();
  await registerPatientAccount(patientClient, '0770123456');
  const me = await patientClient.get('/api/auth/me');
  assert.equal(me.data.user.role_key, 'patient');
  assert.equal(me.data.user.phone, '+231770123456');
  assert.equal(me.data.patient, null);

  const missingConsent = await patientClient.post('/api/me/patient', patientBody({ consents: { privacy_policy: true } }));
  assert.equal(missingConsent.status, 400);

  const created = await patientClient.post('/api/me/patient', patientBody());
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.match(created.data.patient_number, /^L2S-\d{4}-000001$/);

  const mine = await patientClient.get('/api/me/patient');
  assert.equal(mine.data.patient.county_name, 'Grand Kru');
  assert.equal(mine.data.patient.registration_channel, 'digital');
  assert.equal(mine.data.patient.consents.length, 4);
  assert.equal(mine.data.patient.date_of_birth, '2001-05-14');

  // Patients cannot reach staff data.
  assert.equal((await patientClient.get('/api/patients')).status, 403);
  assert.equal((await patientClient.get('/api/dashboard')).status, 403);

  const upd = await patientClient.patch('/api/me/patient', { district: 'Buah', safe_to_leave_message: true });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.patient.district, 'Buah');
});

test('asking for a code for an already-registered number reveals nothing', async () => {
  const c = new Client();
  const res = await c.post('/api/auth/otp', { phone: '+231770123456', purpose: 'verify_phone' });
  assert.equal(res.status, 200);
  assert.equal(codeFromSms(res.data.dev_sms), null, 'no verification code is issued');
  assert.equal(res.data.message, 'If the number can receive SMS, a code is on its way.');
});

test('under-18 patients need a parent or guardian as emergency contact', async () => {
  const c = new Client();
  await registerPatientAccount(c, '0880555111', 'Teen Patient');
  const dob = `${new Date().getUTCFullYear() - 16}-01-01`;
  const r = await c.post('/api/me/patient', patientBody({ date_of_birth: dob }));
  assert.equal(r.status, 400);
  assert.match(r.data.error, /guardian/);
  const ok = await c.post('/api/me/patient', patientBody({
    date_of_birth: dob,
    emergency_contact: { full_name: 'Mother', relationship: 'Mother', phone: '0886000111', is_guardian: true },
  }));
  assert.equal(ok.status, 201);
});

test('password reset by SMS code', async () => {
  const c = new Client();
  const otp = await c.post('/api/auth/otp', { phone: '0770123456', purpose: 'reset_password' });
  const code = codeFromSms(otp.data.dev_sms);
  assert.ok(code);
  const bad = await c.post('/api/auth/password/reset', { phone: '0770123456', code: '111111', new_password: 'New-pass-2026' });
  assert.equal(bad.status, 400);
  const ok = await c.post('/api/auth/password/reset', { phone: '0770123456', code, new_password: 'New-pass-2026' });
  assert.equal(ok.status, 200);
  const login = await c.post('/api/auth/login', { identifier: '0770123456', password: 'New-pass-2026' });
  assert.equal(login.data.next, 'done');
  // The old session was signed out by the reset.
  assert.equal((await patientClient.get('/api/me/patient')).status, 401);
});

const reception = new Client();
test('admin creates a receptionist who must change password and set up two-step', async () => {
  const created = await admin.post('/api/staff', { full_name: 'Esther Doe', role_key: 'receptionist', email: 'esther@l2s.test', job_title: 'Front desk' });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const temp = created.data.temporary_password;
  const login = await reception.post('/api/auth/login', { identifier: 'esther@l2s.test', password: temp });
  assert.equal(login.data.next, 'mfa_setup');
  const setup = await reception.post('/api/auth/mfa/setup');
  await reception.post('/api/auth/mfa/enable', { code: totp(setup.data.secret) });
  const blocked = await reception.get('/api/patients');
  assert.equal(blocked.data.code, 'password_change_required');
  const ch = await reception.post('/api/auth/password/change', { current_password: temp, new_password: 'Esther-pass-26' });
  assert.equal(ch.status, 200);
  assert.equal((await reception.get('/api/patients')).status, 200);
  // Receptionist cannot manage staff or see the dashboard.
  assert.equal((await reception.get('/api/staff')).status, 403);
  assert.equal((await reception.get('/api/dashboard')).status, 403);
});

let walkInId;
test('receptionist registers a walk-in patient; duplicates are caught', async () => {
  const body = patientBody({
    first_name: 'Joseph', last_name: 'Flomo', sex: 'male', phone: '0555111222', county_id: 11,
    registration_channel: 'walk_in', consent_method: 'in_person_signed',
    consents: { privacy_policy: true, informed_consent_care: true },
  });
  const r = await reception.post('/api/patients', body);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  walkInId = r.data.id;
  const dup = await reception.post('/api/patients', body);
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'possible_duplicate');
  const search = await reception.get('/api/patients?q=flomo');
  assert.equal(search.data.total, 1);
  const byPhone = await reception.get('/api/patients?q=0555111222');
  assert.equal(byPhone.data.total, 1);
});

test('confidential patients are hidden from staff without that permission', async () => {
  const r = await admin.post('/api/patients', patientBody({
    first_name: 'Private', last_name: 'Person', phone: '0777000333', is_confidential: true,
    consent_method: 'in_person_verbal', consents: { privacy_policy: true, informed_consent_care: true },
  }));
  assert.equal(r.status, 201);
  const hidden = await reception.get(`/api/patients/${r.data.id}`);
  assert.equal(hidden.status, 404);
  const list = await reception.get('/api/patients?q=private');
  assert.equal(list.data.total, 0);
  const visible = await admin.get(`/api/patients/${r.data.id}`);
  assert.equal(visible.status, 200);
  assert.equal(visible.data.patient.is_confidential, true);
  // Receptionist cannot lift the confidential flag on a visible patient either.
  const lift = await reception.patch(`/api/patients/${walkInId}`, { is_confidential: true });
  assert.equal(lift.status, 403);
});

test('staff edits are saved and audited', async () => {
  const r = await reception.patch(`/api/patients/${walkInId}`, { community: 'Sinkor', preferred_contact: 'phone' });
  assert.equal(r.status, 200);
  assert.equal(r.data.patient.community, 'Sinkor');
  const log = await admin.get(`/api/audit?patient_id=${walkInId}`);
  const actions = log.data.entries.map((e) => e.action);
  assert.ok(actions.includes('patient.register'));
  assert.ok(actions.includes('patient.update'));
  const upd = log.data.entries.find((e) => e.action === 'patient.update');
  assert.deepEqual(upd.details.fields.sort(), ['community', 'preferred_contact']);
});

test('the audit log cannot be altered or deleted', async () => {
  await assert.rejects(pool.query(`UPDATE audit_log SET action = 'x'`), /append-only/);
  await assert.rejects(pool.query(`DELETE FROM audit_log`), /append-only/);
});

test('role permissions can be changed, with lock-out protection', async () => {
  const roles = await admin.get('/api/roles');
  assert.equal(roles.status, 200);
  assert.equal(roles.data.roles.length, 11);
  const lockout = await admin.put('/api/roles/super_admin/permissions', { permissions: ['audit.view'] });
  assert.equal(lockout.status, 400);
  const patientGrant = await admin.put('/api/roles/patient/permissions', { permissions: ['patients.view'] });
  assert.equal(patientGrant.status, 400);
  const ok = await admin.put('/api/roles/receptionist/permissions', { permissions: ['patients.register', 'patients.view', 'patients.update', 'dashboard.admin'] });
  assert.equal(ok.status, 200);
  assert.equal((await reception.get('/api/dashboard')).status, 200);
  await admin.put('/api/roles/receptionist/permissions', { permissions: ['patients.register', 'patients.view', 'patients.update'] });
  assert.equal((await reception.get('/api/dashboard')).status, 403);
});

test('clinic admin cannot create a Super Administrator', async () => {
  const c = await admin.post('/api/staff', { full_name: 'Clinic Admin', role_key: 'clinic_admin', email: 'ca@l2s.test' });
  const ca = new Client();
  await signInStaff(ca, 'ca@l2s.test', c.data.temporary_password, { newPassword: 'Clinic-admin-26' });
  const r = await ca.post('/api/staff', { full_name: 'Sneaky', role_key: 'super_admin', email: 'sneaky@l2s.test' });
  assert.equal(r.status, 403);
  const ok = await ca.post('/api/staff', { full_name: 'New Counselor', role_key: 'counselor', phone: '0886777888' });
  assert.equal(ok.status, 201);
});

test('dashboard hides groups smaller than 5 and the CSV report downloads', async () => {
  const d = await admin.get('/api/dashboard');
  assert.equal(d.status, 200);
  assert.equal(d.data.totals.total, 4);
  for (const row of d.data.by_county) assert.equal(row.n, '<5');
  assert.equal(d.data.weekly_registrations.length, 12);
  const csv = await admin.get('/api/reports/registrations.csv');
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.data, /All registered patients,4/);
  assert.ok(!csv.data.includes('Flomo'), 'no names in reports');
});

test('deactivating a staff member signs them out immediately', async () => {
  const staff = await admin.get('/api/staff');
  const esther = staff.data.staff.find((s) => s.email === 'esther@l2s.test');
  const r = await admin.patch(`/api/staff/${esther.id}`, { status: 'deactivated' });
  assert.equal(r.status, 200);
  assert.equal((await reception.get('/api/patients')).status, 401);
  const login = await new Client().post('/api/auth/login', { identifier: 'esther@l2s.test', password: 'Esther-pass-26' });
  assert.equal(login.status, 401);
});

test('the last Super Administrator cannot be deactivated', async () => {
  const me = await admin.get('/api/auth/me');
  const r = await admin.patch(`/api/staff/${me.data.user.id}`, { status: 'deactivated' });
  assert.equal(r.status, 400);
});
