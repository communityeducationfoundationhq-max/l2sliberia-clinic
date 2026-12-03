import { HttpError } from './http.js';
import { CONSENTS } from '../shared/consents.js';
import { str, oneOf, bool, dateOfBirth, ageOn } from './validate.js';
import { normalizePhone, normalizeEmail } from './security.js';

export const SEXES = ['female', 'male', 'intersex', 'prefer_not_to_say'];
export const CONTACT_METHODS = ['phone', 'sms', 'whatsapp', 'email'];
export const CHANNELS = ['digital', 'walk_in', 'mobile_clinic', 'hotline'];
export const STAFF_CHANNELS = ['walk_in', 'mobile_clinic', 'hotline'];
export const CONSENT_METHODS_STAFF = ['in_person_verbal', 'in_person_signed', 'guardian'];

async function validCounty(db, countyId) {
  if (countyId === undefined || countyId === null || countyId === '') return null;
  const id = Number.parseInt(countyId, 10);
  if (!Number.isFinite(id)) throw new HttpError(400, 'County is not valid.');
  const row = await db.one(`SELECT id FROM counties WHERE id = $1`, [id]);
  if (!row) throw new HttpError(400, 'County is not valid.');
  return id;
}

export async function parseDemographics(db, body, { partial = false } = {}) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  const need = (k) => !partial || has(k);

  if (need('first_name')) out.first_name = str(body.first_name, 'First name', { max: 80 });
  if (need('last_name')) out.last_name = str(body.last_name, 'Last name', { max: 80 });
  if (has('preferred_name')) out.preferred_name = str(body.preferred_name, 'Preferred name', { required: false, max: 80 });
  if (need('date_of_birth')) out.date_of_birth = dateOfBirth(body.date_of_birth);
  if (need('sex')) out.sex = oneOf(body.sex, 'Sex', SEXES);
  if (has('phone')) {
    if (body.phone === '' || body.phone === null) out.phone = null;
    else {
      out.phone = normalizePhone(body.phone);
      if (!out.phone) throw new HttpError(400, 'Phone number is not valid.');
    }
  }
  if (has('email')) {
    if (body.email === '' || body.email === null) out.email = null;
    else {
      out.email = normalizeEmail(body.email);
      if (!out.email) throw new HttpError(400, 'Email address is not valid.');
    }
  }
  if (need('country')) out.country = str(body.country || 'Liberia', 'Country', { max: 80 });
  if (has('county_id') || need('country')) out.county_id = await validCounty(db, body.county_id);
  if (need('country') && out.country.toLowerCase() === 'liberia' && !out.county_id) {
    throw new HttpError(400, 'Please choose a county.');
  }
  if (has('district')) out.district = str(body.district, 'District', { required: false, max: 100 });
  if (has('community')) out.community = str(body.community, 'Community or town', { required: false, max: 100 });
  if (has('preferred_language')) out.preferred_language = str(body.preferred_language, 'Preferred language', { required: false, max: 60 }) || 'English';
  if (has('preferred_contact')) out.preferred_contact = oneOf(body.preferred_contact, 'Preferred contact', CONTACT_METHODS, { required: false, fallback: 'phone' });
  if (has('safe_to_leave_message')) out.safe_to_leave_message = bool(body.safe_to_leave_message);
  return out;
}

export function parseEmergencyContact(input, { requireGuardian }) {
  if (!input || typeof input !== 'object') throw new HttpError(400, 'Emergency contact is required.');
  const contact = {
    full_name: str(input.full_name, 'Emergency contact name', { max: 120 }),
    relationship: str(input.relationship, 'Emergency contact relationship', { max: 60 }),
    phone: normalizePhone(input.phone || ''),
    is_guardian: bool(input.is_guardian),
  };
  if (!contact.phone) throw new HttpError(400, 'Emergency contact phone number is not valid.');
  if (requireGuardian && !contact.is_guardian) {
    throw new HttpError(400, 'For anyone under 18, the emergency contact must be a parent or guardian.');
  }
  return contact;
}

export function parseConsents(input, channel) {
  const given = input && typeof input === 'object' ? input : {};
  const out = [];
  for (const [type, def] of Object.entries(CONSENTS)) {
    const required = def.required && (type !== 'digital_care' || channel === 'digital');
    const accepted = given[type] === true;
    if (required && !accepted) throw new HttpError(400, `"${def.title}" must be accepted to register.`);
    if (type === 'digital_care' && channel !== 'digital' && !accepted) continue;
    out.push({ type, version: def.version, accepted });
  }
  return out;
}

export async function nextPatientNumber(db) {
  const row = await db.one(`SELECT nextval('patient_number_seq') AS n`);
  const year = new Date().getUTCFullYear();
  return `L2S-${year}-${String(row.n).padStart(6, '0')}`;
}

// Creates a patient, its emergency contact and consent records inside the given transaction.
export async function insertPatient(db, { demographics, contact, consents, channel, consentMethod, isConfidential, userId, actorId }) {
  const patientNumber = await nextPatientNumber(db);
  const p = await db.one(
    `INSERT INTO patients (patient_number, user_id, first_name, last_name, preferred_name, date_of_birth, sex,
                           phone, email, country, county_id, district, community, preferred_language,
                           preferred_contact, safe_to_leave_message, registration_channel, is_confidential,
                           created_by, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$19)
     RETURNING id, patient_number`,
    [
      patientNumber, userId || null, demographics.first_name, demographics.last_name, demographics.preferred_name || null,
      demographics.date_of_birth, demographics.sex, demographics.phone || null, demographics.email || null,
      demographics.country, demographics.county_id, demographics.district || null, demographics.community || null,
      demographics.preferred_language || 'English', demographics.preferred_contact || 'phone',
      Boolean(demographics.safe_to_leave_message), channel, Boolean(isConfidential), actorId || null,
    ],
  );
  await db.q(
    `INSERT INTO emergency_contacts (patient_id, full_name, relationship, phone, is_guardian) VALUES ($1,$2,$3,$4,$5)`,
    [p.id, contact.full_name, contact.relationship, contact.phone, contact.is_guardian],
  );
  for (const c of consents) {
    await db.q(
      `INSERT INTO consent_records (patient_id, consent_type, version, accepted, method, recorded_by) VALUES ($1,$2,$3,$4,$5,$6)`,
      [p.id, c.type, c.version, c.accepted, consentMethod, actorId || null],
    );
  }
  return p;
}

export function isMinor(dob) {
  return ageOn(dob) < 18;
}

export async function loadPatientFull(db, patientId) {
  const p = await db.one(
    `SELECT p.*, p.date_of_birth::text AS dob_text, c.name AS county_name
       FROM patients p LEFT JOIN counties c ON c.id = p.county_id
      WHERE p.id = $1`,
    [patientId],
  );
  if (!p) return null;
  const contacts = await db.q(
    `SELECT id, full_name, relationship, phone, is_guardian FROM emergency_contacts WHERE patient_id = $1 ORDER BY created_at`,
    [patientId],
  );
  const consents = await db.q(
    `SELECT consent_type, version, accepted, method, recorded_at FROM consent_records WHERE patient_id = $1 ORDER BY recorded_at`,
    [patientId],
  );
  return {
    id: p.id,
    patient_number: p.patient_number,
    has_login: Boolean(p.user_id),
    first_name: p.first_name,
    last_name: p.last_name,
    preferred_name: p.preferred_name,
    date_of_birth: p.dob_text,
    age: ageOn(p.dob_text),
    sex: p.sex,
    phone: p.phone,
    email: p.email,
    country: p.country,
    county_id: p.county_id,
    county_name: p.county_name,
    district: p.district,
    community: p.community,
    preferred_language: p.preferred_language,
    preferred_contact: p.preferred_contact,
    safe_to_leave_message: p.safe_to_leave_message,
    registration_channel: p.registration_channel,
    is_confidential: p.is_confidential,
    status: p.status,
    created_at: p.created_at,
    updated_at: p.updated_at,
    emergency_contacts: contacts,
    consents,
  };
}
