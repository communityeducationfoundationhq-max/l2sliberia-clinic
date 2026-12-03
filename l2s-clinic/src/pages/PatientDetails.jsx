import { useEffect, useState } from 'react';
import { get, patch } from '../api.js';
import { Alert, Check, Field, LABELS, fmtDateTime } from '../ui.jsx';
import { useCounties } from '../components/PatientFields.jsx';

export default function PatientDetails() {
  const counties = useCounties();
  const [p, setP] = useState(null);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState({ error: '', ok: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    get('/api/me/patient').then((r) => {
      setP(r.patient);
      if (r.patient) {
        const c = r.patient.emergency_contacts[0] || { full_name: '', relationship: '', phone: '', is_guardian: false };
        setForm({
          email: r.patient.email || '', county_id: r.patient.county_id || '', district: r.patient.district || '',
          community: r.patient.community || '', preferred_language: r.patient.preferred_language,
          preferred_contact: r.patient.preferred_contact, safe_to_leave_message: r.patient.safe_to_leave_message,
          emergency_contact: { full_name: c.full_name, relationship: c.relationship, phone: c.phone, is_guardian: c.is_guardian },
        });
      }
    }).catch((e) => setMsg({ error: e.message, ok: '' }));
  }, []);

  if (!p || !form) return <main className="page"><Alert>{msg.error}</Alert><p className="muted">Loading…</p></main>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setC = (k, v) => setForm({ ...form, emergency_contact: { ...form.emergency_contact, [k]: v } });
  const inLiberia = p.country.toLowerCase() === 'liberia';

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setMsg({ error: '', ok: '' });
    try {
      const body = { ...form, email: form.email || null, county_id: form.county_id === '' ? null : Number(form.county_id) };
      if (!inLiberia) delete body.county_id;
      const r = await patch('/api/me/patient', body);
      setP(r.patient);
      setMsg({ error: '', ok: 'Saved.' });
    } catch (err) {
      setMsg({ error: err.message, ok: '' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>My details</h1>
      <div className="card">
        <dl className="kv">
          <dt>Patient number</dt><dd className="mono">{p.patient_number}</dd>
          <dt>Name</dt><dd>{p.first_name} {p.last_name}</dd>
          <dt>Date of birth</dt><dd>{p.date_of_birth}</dd>
          <dt>Phone</dt><dd>{p.phone}</dd>
        </dl>
        <p className="small muted">To correct your name, date of birth or phone number, call the clinic on 0778901256.</p>
      </div>
      <form className="card" onSubmit={save}>
        <Alert>{msg.error}</Alert>
        <Alert kind="ok">{msg.ok}</Alert>
        <Field label="Email" hint="optional" id="em"><input id="em" type="email" value={form.email} onChange={set('email')} /></Field>
        {inLiberia && (
          <Field label="County" id="cty">
            <select id="cty" value={form.county_id} onChange={set('county_id')}>
              <option value="">Choose…</option>
              {counties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        <div className="row">
          <Field label="District" id="ds"><input id="ds" value={form.district} onChange={set('district')} /></Field>
          <Field label="Town or community" id="cm"><input id="cm" value={form.community} onChange={set('community')} /></Field>
        </div>
        <div className="row">
          <Field label="Best way to reach you" id="pc">
            <select id="pc" value={form.preferred_contact} onChange={set('preferred_contact')}>
              {['phone', 'sms', 'whatsapp', 'email'].map((k) => <option key={k} value={k}>{LABELS[k]}</option>)}
            </select>
          </Field>
          <Field label="Preferred language" id="pl"><input id="pl" value={form.preferred_language} onChange={set('preferred_language')} /></Field>
        </div>
        <Check id="sm" checked={form.safe_to_leave_message} onChange={(v) => setForm({ ...form, safe_to_leave_message: v })}>It is safe to leave a message on my phone.</Check>
        <h2>Emergency contact</h2>
        <div className="row">
          <Field label="Full name" id="cn"><input id="cn" value={form.emergency_contact.full_name} onChange={(e) => setC('full_name', e.target.value)} /></Field>
          <Field label="Relationship" id="cr"><input id="cr" value={form.emergency_contact.relationship} onChange={(e) => setC('relationship', e.target.value)} /></Field>
        </div>
        <Field label="Phone" id="cp"><input id="cp" type="tel" value={form.emergency_contact.phone} onChange={(e) => setC('phone', e.target.value)} /></Field>
        <Check id="cg" checked={form.emergency_contact.is_guardian} onChange={(v) => setC('is_guardian', v)}>This person is my parent or legal guardian.</Check>
        <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
      <div className="card">
        <h2>Consents you gave</h2>
        <ul className="small">
          {p.consents.map((c) => (
            <li key={c.consent_type + c.recorded_at}>{c.consent_type.replace(/_/g, ' ')}: {c.accepted ? 'accepted' : 'declined'} (version {c.version}, {fmtDateTime(c.recorded_at)})</li>
          ))}
        </ul>
      </div>
    </main>
  );
}
