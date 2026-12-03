// Test harness: starts a real, throwaway Postgres, applies the same migrations
// Netlify applies on deploy, and calls the API router exactly as the Netlify
// Function does.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import EmbeddedPostgres from 'embedded-postgres';
import * as OTPAuth from 'otpauth';
import { setPool } from '../server/db.js';
import { handle } from '../server/router.js';

process.env.APP_SECRET = 'test-app-secret-that-is-long-enough-1234567890';
process.env.SETUP_TOKEN = 'test-setup-token-1234567890';
process.env.SMS_DEV_ECHO = 'true';

let server;
let pool;

export async function startDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l2s-pg-'));
  fs.chmodSync(dir, 0o777);
  const port = 55000 + Math.floor(Math.random() * 5000);
  server = new EmbeddedPostgres({ databaseDir: path.join(dir, 'data'), user: 'postgres', password: 'pw', port, persistent: false, onLog: () => {}, onError: () => {} });
  await server.initialise();
  await server.start();
  await server.createDatabase('clinic');
  pool = new pg.Pool({ connectionString: `postgres://postgres:pw@localhost:${port}/clinic`, max: 5 });
  const migDir = new URL('../netlify/database/migrations/', import.meta.url);
  const files = fs.readdirSync(migDir).filter((f) => /^\d+_[a-z0-9_-]+\.sql$/.test(f)).sort();
  for (const f of files) await pool.query(fs.readFileSync(new URL(f, migDir), 'utf8'));
  setPool(pool);
  return pool;
}

export async function stopDb() {
  if (pool) await pool.end();
  if (server) await server.stop();
}

export class Client {
  constructor() { this.cookie = null; }
  async call(method, urlPath, body, { csrf = true } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (csrf) headers['x-requested-with'] = 'l2s';
    if (this.cookie) headers.cookie = this.cookie;
    const req = new Request(`http://localhost${urlPath}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const res = await handle(req, { ip: '10.0.0.1' });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      this.cookie = pair.endsWith('=') ? null : pair;
    }
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  }
  get(p) { return this.call('GET', p); }
  post(p, b = {}) { return this.call('POST', p, b); }
  patch(p, b = {}) { return this.call('PATCH', p, b); }
  put(p, b = {}) { return this.call('PUT', p, b); }
}

export function totp(secret) {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) }).generate();
}

export function codeFromSms(text) {
  const m = /(\d{6})/.exec(text || '');
  return m ? m[1] : null;
}

// Signs a staff client all the way in: password, (change password), two-step.
export async function signInStaff(client, identifier, password, { newPassword } = {}) {
  const login = await client.post('/api/auth/login', { identifier, password });
  if (login.status !== 200) throw new Error('login failed: ' + JSON.stringify(login.data));
  let secret = null;
  if (login.data.next === 'mfa_setup') {
    const setup = await client.post('/api/auth/mfa/setup');
    secret = setup.data.secret;
    const en = await client.post('/api/auth/mfa/enable', { code: totp(secret) });
    if (en.status !== 200) throw new Error('mfa enable failed: ' + JSON.stringify(en.data));
  }
  if (newPassword) {
    const ch = await client.post('/api/auth/password/change', { current_password: password, new_password: newPassword });
    if (ch.status !== 200) throw new Error('password change failed: ' + JSON.stringify(ch.data));
  }
  return { secret };
}

export function patientBody(overrides = {}) {
  return {
    first_name: 'Musu',
    last_name: 'Kollie',
    date_of_birth: '2001-05-14',
    sex: 'female',
    country: 'Liberia',
    county_id: 7,
    district: 'Barclayville',
    community: 'Picnicess',
    preferred_contact: 'sms',
    emergency_contact: { full_name: 'Comfort Kollie', relationship: 'Sister', phone: '0886123456', is_guardian: false },
    consents: { privacy_policy: true, informed_consent_care: true, digital_care: true, sms_contact: true },
    ...overrides,
  };
}
