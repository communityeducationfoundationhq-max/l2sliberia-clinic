import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { post } from '../api.js';
import { useAuth, homeFor } from '../auth.jsx';
import { Alert, Field } from '../ui.jsx';

// Step 1-2: create the login (phone verified by SMS code).
// Step 3 (the confidential patient form) happens on /my after sign-in,
// so it can be resumed later if the connection drops.
export default function Register() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ full_name: '', phone: '', email: '', password: '', confirm: '' });
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [devSms, setDevSms] = useState('');
  const [busy, setBusy] = useState(false);

  if (!auth.loading && auth.user && step !== 3) return <Navigate to={homeFor(auth)} replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function sendCode(e) {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) return setError('The two passwords do not match.');
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      return setError('Password must be at least 8 characters, with a letter and a number.');
    }
    if (!form.full_name.trim()) return setError('Please enter your name.');
    setBusy(true);
    try {
      const r = await post('/api/auth/otp', { phone: form.phone, purpose: 'verify_phone' });
      setDevSms(r.dev_sms || '');
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await post('/api/auth/register', { full_name: form.full_name, phone: form.phone, email: form.email || undefined, password: form.password, code: code.trim() });
      setStep(3);
      await auth.refresh();
      navigate('/my', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>Register as a patient</h1>
      <div className="steps" aria-label={`Step ${step} of 3`}>
        <span className="done" /><span className={step >= 2 ? 'done' : ''} /><span className={step >= 3 ? 'done' : ''} />
      </div>
      {step === 1 && (
        <form className="card" onSubmit={sendCode} noValidate>
          <Alert>{error}</Alert>
          <Field label="Your name" id="name"><input id="name" autoComplete="name" value={form.full_name} onChange={set('full_name')} /></Field>
          <Field label="Mobile number" hint="we will send a code by SMS" id="phone">
            <input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0770 123 456" value={form.phone} onChange={set('phone')} />
          </Field>
          <Field label="Email" hint="optional" id="email"><input id="email" type="email" autoComplete="email" value={form.email} onChange={set('email')} /></Field>
          <Field label="Choose a password" hint="at least 8 characters, with a letter and a number" id="pw">
            <input id="pw" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
          </Field>
          <Field label="Type the password again" id="pw2"><input id="pw2" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} /></Field>
          <button className="btn block" disabled={busy}>{busy ? 'Sending code…' : 'Send me a code'}</button>
          <p className="small" style={{ marginTop: 12 }}>Already registered? <Link to="/sign-in">Sign in</Link></p>
        </form>
      )}
      {step === 2 && (
        <form className="card" onSubmit={verify}>
          <Alert>{error}</Alert>
          {devSms && <Alert kind="info">Development mode, SMS not sent. Message: {devSms}</Alert>}
          <p>We sent a 6-digit code to <strong>{form.phone}</strong>. It expires in 10 minutes.</p>
          <p className="small muted">If this number already has an account, the SMS will say so instead. Sign in or reset your password.</p>
          <Field label="Code" id="code">
            <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <button className="btn block" disabled={busy}>{busy ? 'Checking…' : 'Confirm and create account'}</button>
          <div className="actions">
            <button type="button" className="btn ghost small" onClick={() => { setStep(1); setCode(''); }}>Change number</button>
            <button type="button" className="btn ghost small" disabled={busy} onClick={sendCode}>Send a new code</button>
          </div>
        </form>
      )}
    </main>
  );
}
