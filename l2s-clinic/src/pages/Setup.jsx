import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../api.js';
import { Alert, Field } from '../ui.jsx';

export default function Setup() {
  const [status, setStatus] = useState(null);
  const [form, setForm] = useState({ setup_token: '', full_name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { get('/api/setup').then(setStatus).catch((e) => setError(e.message)); }, []);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await post('/api/setup', form);
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!status) return <main className="page narrow"><Alert>{error}</Alert><p className="muted">Checking…</p></main>;
  if (done || !status.needed) {
    return (
      <main className="page narrow">
        <h1>Setup complete</h1>
        <div className="card">
          <p>The Super Administrator account exists. Sign in with it to set up two-step sign-in and add staff.</p>
          <Link to="/sign-in" className="btn">Sign in</Link>
        </div>
      </main>
    );
  }
  return (
    <main className="page narrow">
      <h1>First-time setup</h1>
      <p className="muted">Create the first Super Administrator. This page only works once, and only with the SETUP_TOKEN set in Netlify.</p>
      {!status.token_configured && <Alert>SETUP_TOKEN is not set in Netlify environment variables yet. Add it, redeploy, then return here.</Alert>}
      <form className="card" onSubmit={submit}>
        <Alert>{error}</Alert>
        <Field label="Setup token" id="t"><input id="t" type="password" value={form.setup_token} onChange={set('setup_token')} /></Field>
        <Field label="Full name" id="n"><input id="n" value={form.full_name} onChange={set('full_name')} /></Field>
        <Field label="Email" id="e"><input id="e" type="email" autoComplete="username" value={form.email} onChange={set('email')} /></Field>
        <Field label="Phone" hint="optional" id="p"><input id="p" type="tel" value={form.phone} onChange={set('phone')} /></Field>
        <Field label="Password" hint="at least 8 characters, with a letter and a number" id="pw"><input id="pw" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} /></Field>
        <button className="btn block" disabled={busy}>{busy ? 'Creating…' : 'Create Super Administrator'}</button>
      </form>
    </main>
  );
}
