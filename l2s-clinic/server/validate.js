import { HttpError } from './http.js';

export function str(value, label, { required = true, min = 1, max = 200 } = {}) {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    if (required) throw new HttpError(400, `${label} is required.`);
    return null;
  }
  if (typeof value !== 'string') throw new HttpError(400, `${label} must be text.`);
  const v = value.trim();
  if (v.length < min) throw new HttpError(400, `${label} is too short.`);
  if (v.length > max) throw new HttpError(400, `${label} must be at most ${max} characters.`);
  return v;
}

export function oneOf(value, label, allowed, { required = true, fallback = null } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `${label} is required.`);
    return fallback;
  }
  if (!allowed.includes(value)) throw new HttpError(400, `${label} is not a valid choice.`);
  return value;
}

export function bool(value, fallback = false) {
  if (value === undefined || value === null) return fallback;
  return value === true || value === 'true';
}

export function dateOfBirth(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, 'Date of birth must be a date (YYYY-MM-DD).');
  }
  const d = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'Date of birth is not a real date.');
  }
  const now = new Date();
  if (d > now) throw new HttpError(400, 'Date of birth cannot be in the future.');
  if (now.getUTCFullYear() - d.getUTCFullYear() > 120) throw new HttpError(400, 'Date of birth is not valid.');
  return value;
}

export function ageOn(dob, at = new Date()) {
  const d = new Date(dob + 'T00:00:00Z');
  let age = at.getUTCFullYear() - d.getUTCFullYear();
  const m = at.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

export function uuid(value, label = 'id') {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(404, `Not found.`);
  }
  return value;
}

export function intParam(value, { min = 1, max = 1000, fallback }) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
