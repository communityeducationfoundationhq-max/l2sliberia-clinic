import { useEffect, useState } from 'react';
import { post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, Field } from '../ui.jsx';

export function TwoStepSetup() {
  const auth = useAuth();
  const [setup, setSetup] = useState(null);
  const [qr, setQr] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    post('/api/auth/mfa/setup')
      .then(async (s) => {
        if (cancelled) return;
        setSetup(s);
        const QR = await import('qrcode');
        const url = await QR.toDataURL(s.otpauth_uri, { margin: 1, width: 220 });
        if (!cancelled) setQr(url);
      })
      .catch((e) => setError(e.message));
    return () => { cancelled = true; };
  }, []);

  async function enable(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await post('/api/auth/mfa/enable', { code: code.trim() });
      await auth.refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>Set up two-step sign-in</h1>
      <p className="muted">Staff accounts can see confidential patient information, so every sign-in needs a code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or similar). The apps are free.</p>
      <form className="card" onSubmit={enable}>
        <Alert>{error}</Alert>
        <ol>
          <li>Open your authenticator app and add a new account.</li>
          <li>Scan this code, or type the key below.</li>
          <li>Enter the 6-digit code the app shows.</li>
        </ol>
        {qr ? <img src={qr} alt="QR code for your authenticator app" width="220" height="220" /> : <p className="muted">Preparing code…</p>}
        {setup && <p className="small">Key: <span className="secret mono">{setup.secret}</span></p>}
        <Field label="6-digit code from the app" id="totp">
          <input id="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
        <button className="btn block" disabled={busy || !setup}>{busy ? 'Checking…' : 'Turn on two-step sign-in'}</button>
      </form>
      <button type="button" className="btn ghost small" onClick={auth.logout}>Sign out</button>
    </main>
  );
}

export function TwoStepVerify() {
  const auth = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function verify(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await post('/api/auth/mfa/verify', { code: code.trim() });
      await auth.refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>Enter your code</h1>
      <form className="card" onSubmit={verify}>
        <Alert>{error}</Alert>
        <p>Open your authenticator app and enter the 6-digit code for <strong>L2SLiberia Clinic</strong>.</p>
        <Field label="Code" id="totp">
          <input id="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
        <button className="btn block" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
        <p className="small muted" style={{ marginTop: 12 }}>Lost your phone? Ask an administrator to reset your two-step sign-in.</p>
      </form>
      <button type="button" className="btn ghost small" onClick={auth.logout}>Sign out</button>
    </main>
  );
}

export function PasswordForm({ onDone, title = 'Change password', intro }) {
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm: '' });
  const [msg, setMsg] = useState({ error: '', ok: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (form.new_password !== form.confirm) return setMsg({ error: 'The new passwords do not match.', ok: '' });
    setBusy(true);
    setMsg({ error: '', ok: '' });
    try {
      await post('/api/auth/password/change', { current_password: form.current_password, new_password: form.new_password });
      setForm({ current_password: '', new_password: '', confirm: '' });
      setMsg({ error: '', ok: 'Password changed. Other devices have been signed out.' });
      if (onDone) await onDone();
    } catch (err) {
      setMsg({ error: err.message, ok: '' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>{title}</h2>
      {intro && <p className="muted">{intro}</p>}
      <Alert>{msg.error}</Alert>
      <Alert kind="ok">{msg.ok}</Alert>
      <Field label="Current password" id="cur"><input id="cur" type="password" autoComplete="current-password" value={form.current_password} onChange={set('current_password')} /></Field>
      <Field label="New password" hint="at least 8 characters, with a letter and a number" id="np"><input id="np" type="password" autoComplete="new-password" value={form.new_password} onChange={set('new_password')} /></Field>
      <Field label="New password again" id="np2"><input id="np2" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} /></Field>
      <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
    </form>
  );
}

export function NewPassword() {
  const auth = useAuth();
  return (
    <main className="page narrow">
      <h1>Choose your own password</h1>
      <PasswordForm title="New password" intro="You signed in with a temporary password. Choose a new one that only you know." onDone={auth.refresh} />
    </main>
  );
}
