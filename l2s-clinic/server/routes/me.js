import { one, tx } from '../db.js';
import { HttpError, json, readJson } from '../http.js';
import { requirePatientUser } from '../session.js';
import { audit } from '../audit.js';
import { bool } from '../validate.js';
import {
  parseDemographics, parseEmergencyContact, parseConsents, insertPatient, isMinor, loadPatientFull,
} from '../patients-service.js';

// GET /api/me/patient
export async function getMyPatient(ctx) {
  const user = requirePatientUser(ctx);
  const row = await one(`SELECT id FROM patients WHERE user_id = $1`, [user.id]);
  if (!row) return json(200, { patient: null });
  const patient = await tx((db) => loadPatientFull(db, row.id));
  return json(200, { patient });
}

// POST /api/me/patient  (registration step 2: the confidential patient form)
export async function createMyPatient(ctx) {
  const user = requirePatientUser(ctx);
  const body = await readJson(ctx.req);
  const created = await tx(async (db) => {
    const existing = await db.one(`SELECT id FROM patients WHERE user_id = $1`, [user.id]);
    if (existing) throw new HttpError(409, 'Your patient registration is already complete.');
    const demographics = await parseDemographics(db, { ...body, phone: body.phone || user.phone, email: body.email || user.email });
    const contact = parseEmergencyContact(body.emergency_contact, { requireGuardian: isMinor(demographics.date_of_birth) });
    const consents = parseConsents(body.consents, 'digital');
    return insertPatient(db, {
      demographics,
      contact,
      consents,
      channel: 'digital',
      consentMethod: 'online_self',
      isConfidential: bool(body.is_confidential),
      userId: user.id,
      actorId: user.id,
    });
  });
  await audit(ctx, 'patient.self_register', { entityType: 'patient', entityId: created.id, patientId: created.id });
  return json(201, { ok: true, patient_number: created.patient_number });
}

// PATCH /api/me/patient  (patients may update their own contact details)
export async function updateMyPatient(ctx) {
  const user = requirePatientUser(ctx);
  const body = await readJson(ctx.req);
  const allowed = ['email', 'county_id', 'district', 'community', 'preferred_language', 'preferred_contact', 'safe_to_leave_message'];
  const input = {};
  for (const k of allowed) if (Object.prototype.hasOwnProperty.call(body, k)) input[k] = body[k];
  const result = await tx(async (db) => {
    const row = await db.one(`SELECT id, country FROM patients WHERE user_id = $1`, [user.id]);
    if (!row) throw new HttpError(404, 'Complete your registration first.');
    const changes = await parseDemographics(db, input, { partial: true });
    if ('county_id' in changes && !changes.county_id && row.country.toLowerCase() === 'liberia') {
      throw new HttpError(400, 'Please choose a county.');
    }
    const fields = Object.keys(changes);
    if (fields.length) {
      const sets = fields.map((f, i) => `${f} = $${i + 2}`);
      await db.q(
        `UPDATE patients SET ${sets.join(', ')}, updated_at = now(), updated_by = $${fields.length + 2} WHERE id = $1`,
        [row.id, ...fields.map((f) => changes[f]), user.id],
      );
    }
    if (body.emergency_contact) {
      const minor = await db.one(`SELECT date_of_birth::text AS dob FROM patients WHERE id = $1`, [row.id]);
      const contact = parseEmergencyContact(body.emergency_contact, { requireGuardian: isMinor(minor.dob) });
      await db.q(`DELETE FROM emergency_contacts WHERE patient_id = $1`, [row.id]);
      await db.q(
        `INSERT INTO emergency_contacts (patient_id, full_name, relationship, phone, is_guardian) VALUES ($1,$2,$3,$4,$5)`,
        [row.id, contact.full_name, contact.relationship, contact.phone, contact.is_guardian],
      );
      fields.push('emergency_contact');
    }
    return { id: row.id, fields };
  });
  await audit(ctx, 'patient.self_update', { entityType: 'patient', entityId: result.id, patientId: result.id, details: { fields: result.fields } });
  const patient = await tx((db) => loadPatientFull(db, result.id));
  return json(200, { patient });
}
