import { useEffect, useState } from 'react';
import { get, patch, post } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Field, fmtDateTime } from '../../ui.jsx';

function TempPassword({ value, name, onClose }) {
  if (!value) return null;
  return (
    <div className="alert info">
      <p><strong>Temporary password for {name}:</strong> <span className="mono secret">{value}</span></p>
      <p className="small">Give it to them in person or by phone. It is shown only once. They must choose their own password and set up two-step sign-in when they first sign in.</p>
      <button className="btn small ghost" onClick={onClose}>Done</button>
    </div>
  );
}

export default function Team() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ full_name: '', role_key: 'counselor', email: '', phone: '', job_title: '' });
  const [temp, setTemp] = useState({ value: '', name: '' });
  const [busy, setBusy] = useState(false);

  const load = () => get('/api/staff').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function create(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await post('/api/staff', { ...form, email: form.email || undefined, phone: form.phone || undefined });
      setTemp({ value: r.temporary_password, name: form.full_name });
      setForm({ full_name: '', role_key: form.role_key, email: '', phone: '', job_title: '' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function act(fn, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setError('');
    try { await fn(); await load(); } catch (err) { setError(err.message); }
  }

  if (!data) return <main className="page"><Alert>{error}</Alert><p className="muted">Loading…</p></main>;
  const roles = user.role_key === 'super_admin' ? data.roles : data.roles.filter((r) => r.key !== 'super_admin');

  return (
    <main className="page">
      <h1>Staff accounts</h1>
      <Alert>{error}</Alert>
      <TempPassword value={temp.value} name={temp.name} onClose={() => setTemp({ value: '', name: '' })} />
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Role</th><th>Sign-in</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
            <tbody>
              {data.staff.map((s) => {
                const locked = s.role_key === 'super_admin' && user.role_key !== 'super_admin';
                const self = s.id === user.id;
                return (
                  <tr key={s.id}>
                    <td><strong>{s.full_name}</strong>{s.job_title && <div className="small muted">{s.job_title}</div>}</td>
                    <td>
                      {locked || self ? s.role_name : (
                        <select aria-label={`Role for ${s.full_name}`} value={s.role_key} onChange={(e) => act(() => patch(`/api/staff/${s.id}`, { role_key: e.target.value }), `Change ${s.full_name}'s role? They will be signed out.`)}>
                          {roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="small">{s.email || s.phone}<br />{s.mfa_enabled ? <span className="badge ok">two-step on</span> : <span className="badge">two-step not set</span>}</td>
                    <td>{s.status === 'active' ? <span className="badge ok">active</span> : <span className="badge off">deactivated</span>}</td>
                    <td className="small">{s.last_login_at ? fmtDateTime(s.last_login_at) : 'never'}</td>
                    <td>
                      {!locked && !self && (
                        <div className="actions" style={{ marginTop: 0 }}>
                          <button className="btn small ghost" onClick={() => act(async () => { const r = await post(`/api/staff/${s.id}/reset-password`); setTemp({ value: r.temporary_password, name: s.full_name }); }, `Reset ${s.full_name}'s password?`)}>Reset password</button>
                          {s.mfa_enabled && <button className="btn small ghost" onClick={() => act(() => post(`/api/staff/${s.id}/reset-mfa`), `Reset two-step sign-in for ${s.full_name}? Use this if they lost their phone.`)}>Reset two-step</button>}
                          {s.status === 'active'
                            ? <button className="btn small danger" onClick={() => act(() => patch(`/api/staff/${s.id}`, { status: 'deactivated' }), `Deactivate ${s.full_name}? They will be signed out immediately.`)}>Deactivate</button>
                            : <button className="btn small" onClick={() => act(() => patch(`/api/staff/${s.id}`, { status: 'active' }))}>Reactivate</button>}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <form className="card" onSubmit={create}>
        <h2>Add a staff member</h2>
        <div className="row">
          <Field label="Full name" id="sn"><input id="sn" value={form.full_name} onChange={set('full_name')} /></Field>
          <Field label="Role" id="sr">
            <select id="sr" value={form.role_key} onChange={set('role_key')}>
              {roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="row">
          <Field label="Email" hint="email or phone needed" id="se"><input id="se" type="email" value={form.email} onChange={set('email')} /></Field>
          <Field label="Phone" id="sp"><input id="sp" type="tel" value={form.phone} onChange={set('phone')} /></Field>
        </div>
        <Field label="Job title" hint="optional" id="sj"><input id="sj" value={form.job_title} onChange={set('job_title')} /></Field>
        <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
    </main>
  );
}
