import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { get, patch } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Field, LABELS, fmtDate, fmtDateTime } from '../../ui.jsx';
import { PatientFields } from '../../components/PatientFields.jsx';

function toForm(p) {
  const c = p.emergency_contacts[0] || { full_name: '', relationship: '', phone: '', is_guardian: false };
  return {
    first_name: p.first_name, last_name: p.last_name, preferred_name: p.preferred_name || '',
    date_of_birth: p.date_of_birth, sex: p.sex, phone: p.phone || '', email: p.email || '',
    country: p.country, county_id: p.county_id || '', district: p.district || '', community: p.community || '',
    preferred_language: p.preferred_language, preferred_contact: p.preferred_contact,
    safe_to_leave_message: p.safe_to_leave_message, is_confidential: p.is_confidential, status: p.status,
    emergency_contact: { full_name: c.full_name, relationship: c.relationship, phone: c.phone, is_guardian: c.is_guardian },
  };
}

export default function PatientView() {
  const { id } = useParams();
  const location = useLocation();
  const { can } = useAuth();
  const [p, setP] = useState(null);
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState({ error: '', ok: (location.state && location.state.created) ? `Registered. Patient number ${location.state.created}.` : '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    get(`/api/patients/${id}`).then((r) => { setP(r.patient); setForm(toForm(r.patient)); }).catch((e) => setMsg({ error: e.message, ok: '' }));
  }, [id]);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setMsg({ error: '', ok: '' });
    try {
      const body = {
        ...form,
        county_id: form.county_id === '' ? null : Number(form.county_id),
        preferred_name: form.preferred_name || null, phone: form.phone || null, email: form.email || null,
        district: form.district || null, community: form.community || null,
      };
      if (!can('patients.view_confidential')) delete body.is_confidential;
      const r = await patch(`/api/patients/${id}`, body);
      setP(r.patient);
      setForm(toForm(r.patient));
      setEditing(false);
      setMsg({ error: '', ok: 'Changes saved.' });
    } catch (err) {
      setMsg({ error: err.message, ok: '' });
    } finally {
      setBusy(false);
    }
  }

  if (!p) return <main className="page"><p className="small"><Link to="/staff/patients">← Patients</Link></p><Alert>{msg.error}</Alert>{!msg.error && <p className="muted">Loading…</p>}</main>;

  return (
    <main className="page">
      <p className="small"><Link to="/staff/patients">← Patients</Link></p>
      <Alert kind="ok">{msg.ok}</Alert>
      <Alert>{msg.error}</Alert>
      <div className="row" style={{ alignItems: 'center' }}>
        <h1 style={{ margin: 0 }}>{p.first_name} {p.last_name}</h1>
        <div style={{ flex: '0 0 auto' }} className="actions">
          {can('patients.update') && !editing && <button className="btn small" onClick={() => setEditing(true)}>Edit details</button>}
          {can('audit.view') && <Link className="btn small ghost" to={`/staff/audit?patient_id=${p.id}`}>Who has opened this record</Link>}
        </div>
      </div>
      <p>
        <span className="mono badge gold">{p.patient_number}</span>{' '}
        <span className="badge">{LABELS[p.registration_channel]}</span>{' '}
        {p.is_confidential && <span className="badge pink">restricted record</span>}{' '}
        {p.status !== 'active' && <span className="badge off">{p.status}</span>}{' '}
        {p.has_login && <span className="badge ok">uses the digital clinic</span>}
      </p>

      {editing ? (
        <form className="card" onSubmit={save} noValidate>
          <PatientFields value={form} onChange={setForm} mode="staff" showConfidential={can('patients.view_confidential')} />
          <Field label="Record status" id="st">
            <select id="st" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="deceased">Deceased</option>
            </select>
          </Field>
          <div className="actions">
            <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            <button type="button" className="btn ghost" onClick={() => { setEditing(false); setForm(toForm(p)); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="grid two">
          <div className="card">
            <h2>Details</h2>
            <dl className="kv">
              {p.preferred_name && <><dt>Likes to be called</dt><dd>{p.preferred_name}</dd></>}
              <dt>Date of birth</dt><dd>{fmtDate(p.date_of_birth + 'T00:00:00')} (age {p.age})</dd>
              <dt>Sex</dt><dd>{LABELS[p.sex]}</dd>
              <dt>Phone</dt><dd>{p.phone || '—'}</dd>
              <dt>Email</dt><dd>{p.email || '—'}</dd>
              <dt>Location</dt><dd>{[p.community, p.district, p.county_name, p.country].filter(Boolean).join(', ')}</dd>
              <dt>Contact by</dt><dd>{LABELS[p.preferred_contact]} · {p.safe_to_leave_message ? 'messages OK' : 'do not leave messages'}</dd>
              <dt>Language</dt><dd>{p.preferred_language}</dd>
              <dt>Registered</dt><dd>{fmtDateTime(p.created_at)}</dd>
            </dl>
          </div>
          <div>
            <div className="card">
              <h2>{p.age < 18 ? 'Parent or guardian' : 'Emergency contact'}</h2>
              {p.emergency_contacts.map((c) => (
                <p key={c.id}><strong>{c.full_name}</strong> ({c.relationship}{c.is_guardian ? ', guardian' : ''})<br /><a href={`tel:${c.phone}`}>{c.phone}</a></p>
              ))}
            </div>
            <div className="card">
              <h2>Consents</h2>
              <ul className="small">
                {p.consents.map((c) => (
                  <li key={c.consent_type + c.recorded_at}>
                    {c.consent_type.replace(/_/g, ' ')}: <strong>{c.accepted ? 'yes' : 'no'}</strong>, {LABELS[c.method] || c.method}, v{c.version}, {fmtDate(c.recorded_at)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
      <p className="small muted">Screenings, appointments, clinical notes and referrals will appear on this page as those modules are released.</p>
    </main>
  );
}
