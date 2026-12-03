import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Check, Field, useDraft } from '../../ui.jsx';
import { PatientFields, ConsentFields, emptyPatient, toApiBody } from '../../components/PatientFields.jsx';

const initial = { ...emptyPatient, registration_channel: 'walk_in', consent_method: 'in_person_verbal' };

export default function PatientNew() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [form, setForm, clearDraft] = useDraft('l2s-staff-new-patient', initial);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedRestricted, setSavedRestricted] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await post('/api/patients', { ...toApiBody(form), confirm_not_duplicate: duplicate && form.confirm_not_duplicate });
      clearDraft();
      if (form.is_confidential && !can('patients.view_confidential')) {
        setSavedRestricted(r.patient_number);
        setForm(initial);
        setDuplicate(false);
      } else {
        navigate(`/staff/patients/${r.id}`, { replace: true, state: { created: r.patient_number } });
      }
    } catch (err) {
      setError(err.message);
      if (err.code === 'possible_duplicate') setDuplicate(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <p className="small"><Link to="/staff/patients">← Patients</Link></p>
      <h1>Register a patient</h1>
      <p className="muted">For walk-ins at the clinic, Mobile Clinic visits and 9898 callers. Search first to avoid creating the same person twice.</p>
      <Alert kind="ok">{savedRestricted && `Registered with patient number ${savedRestricted}. The record is restricted, so it will not appear in your searches.`}</Alert>
      <form className="card" onSubmit={submit} noValidate>
        <Alert>{error}</Alert>
        {duplicate && (
          <Check id="notdup" checked={form.confirm_not_duplicate} onChange={(v) => setForm({ ...form, confirm_not_duplicate: v })}>
            I have checked, and this is a different person.
          </Check>
        )}
        <div className="row">
          <Field label="Where are you registering them?" id="ch">
            <select id="ch" value={form.registration_channel} onChange={(e) => setForm({ ...form, registration_channel: e.target.value })}>
              <option value="walk_in">Walk-in at the clinic</option>
              <option value="mobile_clinic">Mobile Clinic</option>
              <option value="hotline">9898 hotline call</option>
            </select>
          </Field>
          <Field label="How was consent given?" id="cm">
            <select id="cm" value={form.consent_method} onChange={(e) => setForm({ ...form, consent_method: e.target.value })}>
              <option value="in_person_verbal">In person, verbal</option>
              <option value="in_person_signed">In person, signed form</option>
              <option value="guardian">By parent or guardian</option>
            </select>
          </Field>
        </div>
        <PatientFields value={form} onChange={setForm} mode="staff" showConfidential />
        {form.is_confidential && !can('patients.view_confidential') && (
          <p className="alert info small">After saving, you will not be able to open this record yourself. Only staff who can view confidential patients will see it.</p>
        )}
        <ConsentFields consents={form.consents} onChange={(c) => setForm({ ...form, consents: c })} channel={form.registration_channel} you={false} />
        <button className="btn gold block" disabled={busy}>{busy ? 'Saving…' : 'Register patient'}</button>
      </form>
    </main>
  );
}
