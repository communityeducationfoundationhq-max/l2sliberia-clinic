import { useEffect, useState } from 'react';
import { get } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, BarList, WeeklyBars, LABELS, fmtDateTime } from '../../ui.jsx';

export default function Dashboard() {
  const { can } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { get('/api/dashboard').then(setD).catch((e) => setError(e.message)); }, []);

  if (error) return <main className="page"><Alert>{error}</Alert></main>;
  if (!d) return <main className="page"><p className="muted">Loading…</p></main>;

  return (
    <main className="page">
      <div className="row" style={{ alignItems: 'center', marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Clinic dashboard</h1>
        <div style={{ flex: '0 0 auto' }}>
          {can('reports.download') && <a className="btn small ghost" href="/api/reports/registrations.csv">Download report (CSV)</a>}
        </div>
      </div>
      <p className="small muted">Updated {fmtDateTime(d.generated_at)}. Groups with fewer than {d.small_group_threshold} patients are shown as "&lt;5" to protect privacy.</p>

      <div className="grid four" style={{ marginBottom: 16 }}>
        <div className="stat gold"><div className="label">Registered patients</div><div className="value">{d.totals.total}</div></div>
        <div className="stat"><div className="label">New in last 7 days</div><div className="value">{d.totals.last_7_days}</div></div>
        <div className="stat"><div className="label">New in last 30 days</div><div className="value">{d.totals.last_30_days}</div></div>
        <div className="stat"><div className="label">Active patients</div><div className="value">{d.totals.active}</div></div>
      </div>

      <div className="grid two">
        <div className="card">
          <h2>New registrations per week</h2>
          <WeeklyBars rows={d.weekly_registrations} />
        </div>
        <div className="card">
          <h2>Online vs in person</h2>
          <BarList rows={d.by_channel} labels={LABELS} />
        </div>
        <div className="card">
          <h2>Patients by county</h2>
          <BarList rows={d.by_county} />
        </div>
        <div className="card">
          <h2>Age and sex</h2>
          <BarList rows={d.by_age} />
          <div style={{ height: 14 }} />
          <BarList rows={d.by_sex} labels={LABELS} />
        </div>
        <div className="card">
          <h2>Active staff by role</h2>
          <BarList rows={d.active_staff} />
        </div>
      </div>
    </main>
  );
}
