import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { get } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, LABELS, fmtDate } from '../../ui.jsx';

export default function Patients() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const page = Number(params.get('page') || 1);
  const [term, setTerm] = useState(q);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    get(`/api/patients?q=${encodeURIComponent(q)}&page=${page}`).then(setData).catch((e) => setError(e.message));
  }, [q, page]);

  function search(e) {
    e.preventDefault();
    setParams(term.trim() ? { q: term.trim() } : {});
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  return (
    <main className="page">
      <div className="row" style={{ alignItems: 'center' }}>
        <h1 style={{ margin: 0 }}>Patients</h1>
        {can('patients.register') && <div style={{ flex: '0 0 auto' }}><Link className="btn gold small" to="/staff/patients/new">Register walk-in</Link></div>}
      </div>
      <form onSubmit={search} className="card" style={{ marginTop: 12 }}>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ flex: '3 1 260px', marginBottom: 0 }}>
            <label htmlFor="q">Search by name, patient number or phone</label>
            <input id="q" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="e.g. Kollie, L2S-2026-000012, 0770123456" />
          </div>
          <div style={{ flex: '0 0 auto' }}><button className="btn">Search</button></div>
        </div>
        <p className="small muted" style={{ margin: '8px 0 0' }}>Every search and every record you open is recorded in the audit log.</p>
      </form>
      <Alert>{error}</Alert>
      {!data ? <p className="muted">Loading…</p> : (
        <div className="card">
          <p className="small muted">{data.total} patient{data.total === 1 ? '' : 's'}{q ? ` matching "${q}"` : ''}</p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Patient no.</th><th>Name</th><th>Age</th><th>County</th><th>Registered</th><th>Via</th></tr></thead>
              <tbody>
                {data.patients.map((p) => (
                  <tr key={p.id} className="clickable" onClick={() => navigate(`/staff/patients/${p.id}`)}>
                    <td className="mono"><Link to={`/staff/patients/${p.id}`}>{p.patient_number}</Link></td>
                    <td>{p.first_name} {p.last_name}{p.preferred_name ? ` (${p.preferred_name})` : ''} {p.is_confidential && <span className="badge pink">restricted</span>}</td>
                    <td>{p.age}</td>
                    <td>{p.county_name || '—'}</td>
                    <td>{fmtDate(p.created_at)}</td>
                    <td><span className="badge">{LABELS[p.registration_channel]}</span></td>
                  </tr>
                ))}
                {!data.patients.length && <tr><td colSpan="6" className="muted">No patients found.</td></tr>}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="actions">
              <button className="btn small ghost" disabled={page <= 1} onClick={() => setParams({ ...(q ? { q } : {}), page: String(page - 1) })}>Previous</button>
              <span className="small muted" style={{ alignSelf: 'center' }}>Page {page} of {pages}</span>
              <button className="btn small ghost" disabled={page >= pages} onClick={() => setParams({ ...(q ? { q } : {}), page: String(page + 1) })}>Next</button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
