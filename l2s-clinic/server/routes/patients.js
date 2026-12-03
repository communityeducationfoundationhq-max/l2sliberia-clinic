import { q, one, tx } from '../db.js';
import { HttpError, json, readJson } from '../http.js';
import { requirePerm, hasPerm } from '../session.js';
import { audit } from '../audit.js';
import { bool, oneOf, uuid, intParam } from '../validate.js';
import { normalizePhone } from '../security.js';
import {
  parseDemographics, parseEmergencyContact, parseConsents, insertPatient, isMinor, loadPatientFull,
  STAFF_CHANNELS, CONSENT_METHODS_STAFF,
} from '../patients-service.js';

const PAGE_SIZE = 25;

// GET /api/patients?q=&page=
export async function listPatients(ctx) {
  requirePerm(ctx, 'patients.view');
  const term = (ctx.url.searchParams.get('q') || '').trim().slice(0, 80);
  const page = intParam(ctx.url.searchParams.get('page'), { min: 1, max: 10000, fallback: 1 });
  const canSeeConfidential = hasPerm(ctx, 'patients.view_confidential');

  const where = [];
  const params = [];
  if (!canSeeConfidential) where.push('p.is_confidential = FALSE');
  if (term) {
    const phone = normalizePhone(term);
    params.push(`%${term.toLowerCase()}%`);
    const like = `$${params.length}`;
    let clause = `(lower(p.first_name || ' ' || p.last_name) LIKE ${like} OR lower(coalesce(p.preferred_name,'')) LIKE ${like} OR lower(p.patient_number) LIKE ${like}`;
    if (phone) {
      params.push(phone);
      clause += ` OR p.phone = $${params.length}`;
    }
    clause += ')';
    where.push(clause);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = await one(`SELECT count(*)::int AS n FROM patients p ${whereSql}`, params);
  params.push(PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const rows = await q(
    `SELECT p.id, p.patient_number, p.first_name, p.last_name, p.preferred_name, p.sex,
            date_part('year', age(p.date_of_birth))::int AS age, p.phone, c.name AS county_name,
            p.registration_channel, p.is_confidential, p.created_at
       FROM patients p LEFT JOIN counties c ON c.id = p.county_id
       ${whereSql}
      ORDER BY p.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  await audit(ctx, 'patient.search', { details: { query: term || null, page, results: rows.length } });
  return json(200, { patients: rows, total: total.n, page, page_size: PAGE_SIZE });
}

async function loadVisiblePatient(ctx, db, id) {
  const patient = await loadPatientFull(db, uuid(id));
  if (!patient) throw new HttpError(404, 'Patient not found.');
  if (patient.is_confidential && !hasPerm(ctx, 'patients.view_confidential')) {
    // Same response as "not found" so restricted records are not revealed.
    // Logged outside the transaction so the record survives the rollback.
    await audit(ctx, 'patient.view_denied', { entityType: 'patient', entityId: patient.id, patientId: patient.id });
    throw new HttpError(404, 'Patient not found.');
  }
  return patient;
}

// GET /api/patients/:id
export async function getPatient(ctx) {
  requirePerm(ctx, 'patients.view');
  const patient = await tx(async (db) => {
    const p = await loadVisiblePatient(ctx, db, ctx.params.id);
    await audit(ctx, 'patient.view', { entityType: 'patient', entityId: p.id, patientId: p.id }, db);
    return p;
  });
  return json(200, { patient });
}

// POST /api/patients  (walk-in, Mobile Clinic or hotline registration by staff)
export async function createPatient(ctx) {
  requirePerm(ctx, 'patients.register');
  const body = await readJson(ctx.req);
  const created = await tx(async (db) => {
    const channel = oneOf(body.registration_channel, 'Registration channel', STAFF_CHANNELS, { required: false, fallback: 'walk_in' });
    const consentMethod = oneOf(body.consent_method, 'How consent was given', CONSENT_METHODS_STAFF);
    const demographics = await parseDemographics(db, body);
    const minor = isMinor(demographics.date_of_birth);
    const contact = parseEmergencyContact(body.emergency_contact, { requireGuardian: minor });
    const consents = parseConsents(body.consents, channel);
    const wantsConfidential = bool(body.is_confidential);
    if (demographics.phone) {
      const dup = await db.one(
        `SELECT patient_number FROM patients WHERE phone = $1 AND lower(last_name) = lower($2) AND date_of_birth = $3`,
        [demographics.phone, demographics.last_name, demographics.date_of_birth],
      );
      if (dup && !bool(body.confirm_not_duplicate)) {
        throw new HttpError(409, `This looks like an existing patient (${dup.patient_number}). Search for them first, or confirm this is a different person.`, { code: 'possible_duplicate' });
      }
    }
    const p = await insertPatient(db, {
      demographics, contact, consents, channel, consentMethod,
      isConfidential: wantsConfidential, userId: null, actorId: ctx.user.id,
    });
    await audit(ctx, 'patient.register', { entityType: 'patient', entityId: p.id, patientId: p.id, details: { channel } }, db);
    return p;
  });
  return json(201, { ok: true, id: created.id, patient_number: created.patient_number });
}

// PATCH /api/patients/:id
export async function updatePatient(ctx) {
  requirePerm(ctx, 'patients.update');
  const body = await readJson(ctx.req);
  const patient = await tx(async (db) => {
    const current = await loadVisiblePatient(ctx, db, ctx.params.id);
    const editable = ['first_name', 'last_name', 'preferred_name', 'date_of_birth', 'sex', 'phone', 'email', 'country',
      'county_id', 'district', 'community', 'preferred_language', 'preferred_contact', 'safe_to_leave_message'];
    const input = {};
    for (const k of editable) if (Object.prototype.hasOwnProperty.call(body, k)) input[k] = body[k];
    if (input.country !== undefined && input.county_id === undefined) input.county_id = current.county_id;
    const changes = await parseDemographics(db, input, { partial: true });
    const country = (changes.country || current.country || '').toLowerCase();
    if ('county_id' in changes && !changes.county_id && country === 'liberia') {
      throw new HttpError(400, 'Please choose a county.');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'is_confidential')) {
      const next = bool(body.is_confidential);
      if (next !== current.is_confidential) {
        if (!hasPerm(ctx, 'patients.view_confidential')) {
          throw new HttpError(403, 'Only staff who can view confidential patients can change this setting.');
        }
        changes.is_confidential = next;
      }
    }
    if (Object.prototype.hasOwnProperty.call(body, 'status')) {
      changes.status = oneOf(body.status, 'Status', ['active', 'inactive', 'deceased']);
    }
    const fields = Object.keys(changes);
    if (fields.length) {
      const sets = fields.map((f, i) => `${f} = $${i + 2}`);
      await db.q(
        `UPDATE patients SET ${sets.join(', ')}, updated_at = now(), updated_by = $${fields.length + 2} WHERE id = $1`,
        [current.id, ...fields.map((f) => changes[f]), ctx.user.id],
      );
    }
    if (body.emergency_contact) {
      const dob = changes.date_of_birth || current.date_of_birth;
      const contact = parseEmergencyContact(body.emergency_contact, { requireGuardian: isMinor(dob) });
      await db.q(`DELETE FROM emergency_contacts WHERE patient_id = $1`, [current.id]);
      await db.q(
        `INSERT INTO emergency_contacts (patient_id, full_name, relationship, phone, is_guardian) VALUES ($1,$2,$3,$4,$5)`,
        [current.id, contact.full_name, contact.relationship, contact.phone, contact.is_guardian],
      );
      fields.push('emergency_contact');
    }
    if (!fields.length) throw new HttpError(400, 'Nothing to update.');
    await audit(ctx, 'patient.update', { entityType: 'patient', entityId: current.id, patientId: current.id, details: { fields } }, db);
    return loadPatientFull(db, current.id);
  });
  return json(200, { patient });
}
