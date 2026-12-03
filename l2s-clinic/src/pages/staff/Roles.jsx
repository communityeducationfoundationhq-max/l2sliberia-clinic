import { useEffect, useState } from 'react';
import { get, put } from '../../api.js';
import { Alert } from '../../ui.jsx';

export default function Roles() {
  const [data, setData] = useState(null);
  const [grants, setGrants] = useState({});
  const [dirty, setDirty] = useState(new Set());
  const [msg, setMsg] = useState({ error: '', ok: '' });
  const [busy, setBusy] = useState(false);

  const load = () => get('/api/roles').then((d) => {
    setData(d);
    const g = {};
    for (const r of d.roles) g[r.key] = new Set();
    for (const x of d.grants) g[x.role_key].add(x.permission_key);
    setGrants(g);
    setDirty(new Set());
  }).catch((e) => setMsg({ error: e.message, ok: '' }));
  useEffect(() => { load(); }, []);

  function toggle(role, perm) {
    const next = { ...grants, [role]: new Set(grants[role]) };
    if (next[role].has(perm)) next[role].delete(perm); else next[role].add(perm);
    setGrants(next);
    setDirty(new Set(dirty).add(role));
  }

  async function save() {
    setBusy(true);
    setMsg({ error: '', ok: '' });
    try {
      for (const role of dirty) await put(`/api/roles/${role}/permissions`, { permissions: [...grants[role]] });
      setMsg({ error: '', ok: 'Permissions saved. They apply on each person\'s next action.' });
      await load();
    } catch (err) {
      setMsg({ error: err.message, ok: '' });
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <main className="page"><Alert>{msg.error}</Alert><p className="muted">Loading…</p></main>;
  const staffRoles = data.roles.filter((r) => r.is_staff);

  return (
    <main className="page">
      <h1>Roles & permissions</h1>
      <p className="muted">Tick what each role may do. Patients always see only their own record and cannot be given staff permissions. More permissions appear here as new modules are released.</p>
      <Alert>{msg.error}</Alert>
      <Alert kind="ok">{msg.ok}</Alert>
      <div className="card table-wrap">
        <table className="matrix">
          <thead>
            <tr><th>Permission</th>{staffRoles.map((r) => <th key={r.key} title={r.description}>{r.name}</th>)}</tr>
          </thead>
          <tbody>
            {data.permissions.map((p) => (
              <tr key={p.key}>
                <td><strong>{p.name}</strong><div className="small muted">{p.description}</div></td>
                {staffRoles.map((r) => (
                  <td key={r.key}>
                    <input type="checkbox" aria-label={`${r.name}: ${p.name}`} checked={grants[r.key] ? grants[r.key].has(p.key) : false} onChange={() => toggle(r.key, p.key)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <button className="btn" disabled={busy || !dirty.size} onClick={save}>{busy ? 'Saving…' : `Save changes${dirty.size ? ` (${dirty.size} role${dirty.size > 1 ? 's' : ''})` : ''}`}</button>
        {dirty.size > 0 && <button className="btn ghost" onClick={load}>Undo</button>}
      </div>
    </main>
  );
}
