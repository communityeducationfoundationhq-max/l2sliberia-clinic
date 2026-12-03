import { useState } from 'react';
import { Link } from 'react-router-dom';
import { post } from '../api.js';
import { Alert, Field } from '../ui.jsx';

export default function ForgotPassword() {
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [devSms, setDevSms] = useState('');
  const [busy, setBusy] = useState(false);

  async function sendCode(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await post('/api/auth/otp', { phone, purpose: 'reset_password' });
      setDevSms(r.dev_sms || '');
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function reset(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await post('/api/auth/password/reset', { phone, code: code.trim(), new_password: password });
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>Reset your password</h1>
      {step === 1 && (
        <form className="card" onSubmit={sendCode}>
          <Alert>{error}</Alert>
          <p className="muted">Enter the phone number on your account. If it has an account, we will send a 6-digit code by SMS.</p>
          <Field label="Phone number" id="phone">
            <input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0770 123 456" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <button className="btn block" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
          <p className="small muted" style={{ marginTop: 12 }}>Staff who signed up with email only: ask your administrator to reset your password.</p>
        </form>
      )}
      {step === 2 && (
        <form className="card" onSubmit={reset}>
          <Alert>{error}</Alert>
          {devSms && <Alert kind="info">Development mode, SMS not sent. Message: {devSms}</Alert>}
          <Field label="6-digit code" id="code">
            <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Field label="New password" hint="at least 8 characters, with a letter and a number" id="pw">
            <input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Set new password'}</button>
        </form>
      )}
      {step === 3 && (
        <div className="card">
          <Alert kind="ok">Your password has been changed. You have been signed out on other devices.</Alert>
          <Link className="btn" to="/sign-in">Sign in</Link>
        </div>
      )}
    </main>
  );
}
