import { useEffect, useState } from 'react';
import { get } from '../api.js';
import { Check, Field } from '../ui.jsx';
import { CONSENTS } from '../../shared/consents.js';

let metaCache = null;
export function useCounties() {
  const [counties, setCounties] = useState(metaCache ? metaCache.counties : []);
  useEffect(() => {
    if (metaCache) return;
    get('/api/meta').then((m) => { metaCache = m; setCounties(m.counties); }).catch(() => {});
  }, []);
  return counties;
}

export function ageFrom(dob) {
  if (!dob) return null;
  const d = new Date(dob + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let a = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) a--;
  return a;
}

export const emptyPatient = {
  first_name: '', last_name: '', preferred_name: '', date_of_birth: '', sex: '',
  phone: '', email: '', country: 'Liberia', county_id: '', district: '', community: '',
  preferred_language: 'English', preferred_contact: 'phone', safe_to_leave_message: false,
  is_confidential: false,
  emergency_contact: { full_name: '', relationship: '', phone: '', is_guardian: false },
  consents: { privacy_policy: false, informed_consent_care: false, digital_care: false, sms_contact: false },
};

// Demographics, location, contact preferences, emergency contact.
// mode: 'self' (patient filling it in) or 'staff' (registering someone else).
export function PatientFields({ value, onChange, mode = 'self', showConfidential = true }) {
  const counties = useCounties();
  const set = (k) => (e) => onChange({ ...value, [k]: e && e.target ? e.target.value : e });
  const setContact = (k, v) => onChange({ ...value, emergency_contact: { ...value.emergency_contact, [k]: v } });
  const inLiberia = (value.country || '').trim().toLowerCase() === 'liberia';
  const age = ageFrom(value.date_of_birth);
  const minor = age !== null && age < 18;
  const you = mode === 'self';

  return (
    <>
      <h2>{you ? 'About you' : 'About the patient'}</h2>
      <div className="row">
        <Field label="First name" id="fn"><input id="fn" autoComplete={you ? 'given-name' : 'off'} value={value.first_name} onChange={set('first_name')} /></Field>
        <Field label="Last name" id="ln"><input id="ln" autoComplete={you ? 'family-name' : 'off'} value={value.last_name} onChange={set('last_name')} /></Field>
      </div>
      <Field label="Name you like to be called" hint="optional" id="pn"><input id="pn" value={value.preferred_name} onChange={set('preferred_name')} /></Field>
      <div className="row">
        <Field label="Date of birth" id="dob"><input id="dob" type="date" value={value.date_of_birth} onChange={set('date_of_birth')} /></Field>
        <Field label="Sex" id="sex">
          <select id="sex" value={value.sex} onChange={set('sex')}>
            <option value="">Choose…</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="intersex">Intersex</option>
            <option value="prefer_not_to_say">Prefer not to say</option>
          </select>
        </Field>
      </div>

      <h2>{you ? 'Where you live' : 'Where they live'}</h2>
      <Field label="Country" id="country">
        <select id="country" value={inLiberia ? 'Liberia' : 'Other'} onChange={(e) => onChange({ ...value, country: e.target.value === 'Liberia' ? 'Liberia' : '', county_id: '' })}>
          <option value="Liberia">Liberia</option>
          <option value="Other">Another country</option>
        </select>
      </Field>
      {!inLiberia && (
        <Field label="Which country?" id="country-other"><input id="country-other" value={value.country} onChange={set('country')} /></Field>
      )}
      {inLiberia && (
        <Field label="County" id="county">
          <select id="county" value={value.county_id} onChange={set('county_id')}>
            <option value="">Choose…</option>
            {counties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      )}
      <div className="row">
        <Field label="District" hint="optional" id="district"><input id="district" value={value.district} onChange={set('district')} /></Field>
        <Field label="Town or community" hint="optional" id="community"><input id="community" value={value.community} onChange={set('community')} /></Field>
      </div>

      <h2>Contact</h2>
      {mode === 'staff' && (
        <div className="row">
          <Field label="Phone" hint="optional" id="pphone"><input id="pphone" type="tel" inputMode="tel" value={value.phone} onChange={set('phone')} /></Field>
          <Field label="Email" hint="optional" id="pemail"><input id="pemail" type="email" value={value.email} onChange={set('email')} /></Field>
        </div>
      )}
      <div className="row">
        <Field label="Best way to reach you" id="pc">
          <select id="pc" value={value.preferred_contact} onChange={set('preferred_contact')}>
            <option value="phone">Phone call</option>
            <option value="sms">SMS</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
          </select>
        </Field>
        <Field label="Preferred language" id="lang"><input id="lang" value={value.preferred_language} onChange={set('preferred_language')} /></Field>
      </div>
      <Check id="safe" checked={value.safe_to_leave_message} onChange={(v) => onChange({ ...value, safe_to_leave_message: v })}>
        It is safe to leave a message on this phone (someone else might see or hear it).
      </Check>

      <h2>{minor ? 'Parent or guardian' : 'Emergency contact'}</h2>
      {minor && <p className="alert info">{you ? 'Because you are under 18,' : 'Because the patient is under 18,'} this must be a parent or guardian.</p>}
      <div className="row">
        <Field label="Full name" id="ecn"><input id="ecn" value={value.emergency_contact.full_name} onChange={(e) => setContact('full_name', e.target.value)} /></Field>
        <Field label="Relationship" hint="e.g. mother, friend" id="ecr"><input id="ecr" value={value.emergency_contact.relationship} onChange={(e) => setContact('relationship', e.target.value)} /></Field>
      </div>
      <Field label="Phone number" id="ecp"><input id="ecp" type="tel" inputMode="tel" value={value.emergency_contact.phone} onChange={(e) => setContact('phone', e.target.value)} /></Field>
      <Check id="ecg" checked={value.emergency_contact.is_guardian} onChange={(v) => setContact('is_guardian', v)}>This person is {you ? 'my' : 'their'} parent or legal guardian.</Check>

      {showConfidential && (
        <>
          <h2>Extra privacy</h2>
          <Check id="conf" checked={value.is_confidential} onChange={(v) => onChange({ ...value, is_confidential: v })}>
            {you
              ? 'I want extra privacy. Only senior clinical staff should be able to find my record (for example, if I know someone who works at the clinic).'
              : 'Restrict this record: only staff with permission to view confidential patients can find it.'}
          </Check>
        </>
      )}
    </>
  );
}

export function ConsentFields({ consents, onChange, channel = 'digital', you = true }) {
  return (
    <>
      <h2>Consent</h2>
      {Object.entries(CONSENTS).map(([key, c]) => {
        if (key === 'digital_care' && channel !== 'digital') return null;
        return (
          <div className="card" key={key} style={{ background: 'var(--bg)' }}>
            <h3>{c.title} {!c.required && <span className="badge">optional</span>}</h3>
            <ul className="small">{c.points.map((p) => <li key={p}>{p}</li>)}</ul>
            <Check id={`consent-${key}`} checked={consents[key]} onChange={(v) => onChange({ ...consents, [key]: v })}>
              {you ? 'I agree' : 'The patient (or guardian) agrees'}{c.required ? '' : ' (optional)'}
            </Check>
          </div>
        );
      })}
    </>
  );
}

// Turn form state into the API body.
export function toApiBody(v) {
  return {
    ...v,
    county_id: v.county_id === '' ? null : Number(v.county_id),
    preferred_name: v.preferred_name || null,
    phone: v.phone || null,
    email: v.email || null,
    district: v.district || null,
    community: v.community || null,
  };
}
