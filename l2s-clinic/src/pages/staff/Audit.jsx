import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { get } from '../../api.js';
import { Alert, fmtDateTime } from '../../ui.jsx';

const ACTIONS = {
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in',
  'auth.logout': 'Signed out',
  'auth.register': 'Created patient account',
  'auth.mfa_enabled': 'Turned on two-step sign-in',
  'auth.mfa_failed': 'Wrong two-step code',
  'auth.password_changed': 'Changed password',
  'auth.password_reset': 'Reset password by SMS',
  'patient.self_register': 'Patient completed registration',
  'patient.self_update': 'Patient updated own details',
  'patient.register': 'Registered patient',
  'patient.view': 'Opened patient record',
  'patient.view_denied': 'Tried to open a restricted record',
  'patient.update': 'Changed patient details',
  'patient.search': 'Searched patients',
  'staff.create': 'Created staff account',
  'staff.update': 'Changed staff account',
  'staff.reset_password': 'Reset staff password',
  'staff.reset_mfa': 'Reset staff two-step sign-in',
  'roles.update': 'Changed role permissions',
  'report.download': 'Downloaded report',
  'setup.super_admin_created': 'First-time setup',
};

function describe(e) {
  const d = e.details || {};
  if (d.fields) return `Fields: ${d.fields.join(', ')}`;
  if (e.action === 'patient.search') return d.query ? `"${d.query}" (${d.results} shown)` : `browsed list (${d.results} shown)`;
  if (d.added || d.removed) return `${e.entity_id}: +${(d.added || []).join(', ') || 'none'} / -${(d.removed || []).join(', ') || 'none'}`;
  if (d.role) return `Role: ${d.role}`;
  if (d.channel) return `Channel: ${d.channel}`;
  if (d.reason) return `Reason: ${d.reason}`;
  return '';
}

export default function Audit() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') || 1);
  const patientId = params.get('patient_id') || '';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    const qs = new URLSearchParams({ page: String(page) });
    if (patientId) qs.set('patient_id', patientId);
    get(`/api/audit?${qs}`).then(setData).catch((e) => setError(e.message));
  }, [page, patientId]);

  return (
    <main className="page">
      <h1>Audit log</h1>
      <p className="muted">Every sign-in, every patient record opened or changed, and every permission change. Entries can never be edited or deleted.</p>
      {patientId && <p><span className="badge gold">Showing one patient</span> <Link to="/staff/audit">Show everything</Link></p>}
      <Alert>{error}</Alert>
      {!data ? <p className="muted">Loading…</p> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Patient</th><th>Detail</th></tr></thead>
            <tbody>
              {data.entries.map((e) => (
                <tr key={e.id}>
                  <td className="small">{fmtDateTime(e.at)}</td>
                  <td>{e.actor_name || '—'}<div className="small muted">{e.actor_role || ''}</div></td>
                  <td>{ACTIONS[e.action] || e.action}</td>
                  <td className="mono small">{e.patient_number || ''}</td>
                  <td className="small">{describe(e)}</td>
                </tr>
              ))}
              {!data.entries.length && <tr><td colSpan="5" className="muted">No entries.</td></tr>}
            </tbody>
          </table>
          <div className="actions">
            <button className="btn small ghost" disabled={page <= 1} onClick={() => setParams({ ...(patientId ? { patient_id: patientId } : {}), page: String(page - 1) })}>Newer</button>
            <button className="btn small ghost" disabled={data.entries.length < data.page_size} onClick={() => setParams({ ...(patientId ? { patient_id: patientId } : {}), page: String(page + 1) })}>Older</button>
          </div>
        </div>
      )}
    </main>
  );
}
