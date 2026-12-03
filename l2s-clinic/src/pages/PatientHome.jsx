import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, LABELS, fmtDate, useDraft } from '../ui.jsx';
import { PatientFields, ConsentFields, emptyPatient, toApiBody } from '../components/PatientFields.jsx';

function CompleteRegistration({ onDone }) {
  const auth = useAuth();
  const [form, setForm, clearDraft] = useDraft('l2s-register-draft', emptyPatient);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await post('/api/me/patient', toApiBody(form));
      clearDraft();
      await auth.refresh();
      onDone(r.patient_number);
    } catch (err) {
      setError(err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <div className="steps" aria-label="Step 3 of 3"><span className="done" /><span className="done" /><span className="done" /></div>
      <h1>Your confidential patient form</h1>
      <p className="muted">Only clinic staff who need it for your care can see this. Your answers are kept on this page if your connection drops.</p>
      <form className="card" onSubmit={submit} noValidate>
        <Alert>{error}</Alert>
        <PatientFields value={form} onChange={setForm} mode="self" />
        <ConsentFields consents={form.consents} onChange={(c) => setForm({ ...form, consents: c })} channel="digital" />
        <button className="btn gold block" disabled={busy}>{busy ? 'Saving…' : 'Complete registration'}</button>
      </form>
    </main>
  );
}

export default function PatientHome() {
  const auth = useAuth();
  const [state, setState] = useState({ loading: true, patient: null, error: '' });
  const [justRegistered, setJustRegistered] = useState(null);

  const load = () => get('/api/me/patient')
    .then((r) => setState({ loading: false, patient: r.patient, error: '' }))
    .catch((e) => setState({ loading: false, patient: null, error: e.message }));
  useEffect(() => { load(); }, []);

  if (state.loading) return <main className="page"><p className="muted">Loading…</p></main>;
  if (state.error) return <main className="page"><Alert>{state.error}</Alert></main>;
  if (!state.patient) return <CompleteRegistration onDone={(n) => { setJustRegistered(n); load(); }} />;

  const p = state.patient;
  return (
    <main className="page">
      {justRegistered && <Alert kind="ok">You are registered. Your patient number is {justRegistered}.</Alert>}
      <h1>Hello, {p.preferred_name || p.first_name}</h1>
      <div className="grid two">
        <div className="stat gold">
          <div className="label">Your patient number</div>
          <div className="value mono">{p.patient_number}</div>
          <p className="small muted">Use this number at the digital clinic, at our clinic in Congo Town, or when you call us.</p>
        </div>
        <div className="crisis-box">
          <h3>Need help now?</h3>
          <p className="small">Call the free mental health line, or go to the nearest health facility if you are in danger.</p>
          <div className="number"><a href="tel:9898">9898</a></div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>What happens next</h2>
        <p>Your registration is in the clinic's system, and our team can see it. To book a session now, call the clinic on <a href="tel:+231778901256">0778901256</a> and give your patient number.</p>
        <p className="muted small">Online screening, booking and video sessions are being added to the digital clinic next. They will appear here when they are ready.</p>
      </div>

      <div className="card">
        <h2>Your registration</h2>
        <dl className="kv">
          <dt>Registered</dt><dd>{fmtDate(p.created_at)}</dd>
          <dt>Location</dt><dd>{[p.community, p.district, p.county_name, p.country].filter(Boolean).join(', ')}</dd>
          <dt>We contact you by</dt><dd>{LABELS[p.preferred_contact]}{p.safe_to_leave_message ? ' (messages OK)' : ' (no messages)'}</dd>
          <dt>Emergency contact</dt><dd>{p.emergency_contacts.map((c) => `${c.full_name} (${c.relationship})`).join(', ')}</dd>
          <dt>Extra privacy</dt><dd>{p.is_confidential ? 'On' : 'Off'}</dd>
        </dl>
        <div className="actions"><Link to="/my/details" className="btn ghost small">Update my details</Link></div>
      </div>
    </main>
  );
}
