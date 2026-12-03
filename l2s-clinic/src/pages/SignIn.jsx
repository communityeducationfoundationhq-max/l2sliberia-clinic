import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { post } from '../api.js';
import { useAuth, gateFor, homeFor } from '../auth.jsx';
import { Alert, Field } from '../ui.jsx';

export default function SignIn() {
  const auth = useAuth();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!auth.loading && auth.user && !busy) {
    const gate = gateFor(auth);
    const from = location.state && location.state.from;
    return <Navigate to={gate || from || homeFor(auth)} replace />;
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await post('/api/auth/login', { identifier, password });
      await auth.refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>Sign in</h1>
      <form className="card" onSubmit={submit} noValidate>
        <Alert>{error}</Alert>
        <Field label="Phone number or email" id="identifier">
          <input id="identifier" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
        </Field>
        <Field label="Password" id="password">
          <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <button className="btn block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="small" style={{ marginTop: 12 }}>
          <Link to="/forgot-password">Forgot password?</Link> · New here? <Link to="/register">Register as a patient</Link>
        </p>
      </form>
      <p className="small muted">Staff: you will be asked for a code from your authenticator app after your password.</p>
    </main>
  );
}
