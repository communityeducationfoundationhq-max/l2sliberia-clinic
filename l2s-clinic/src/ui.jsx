import { useEffect, useState } from 'react';
import { onConnectivity, isOnline } from './api.js';

export function Logo({ className = 'brand-mark' }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#000" stroke="#333" />
      <path d="M14 46h9v-8h9v-8h9v-8h9" fill="none" stroke="#EAB930" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="46" cy="16" r="5" fill="#EAB930" />
    </svg>
  );
}

export function Alert({ kind = 'error', children }) {
  if (!children) return null;
  return <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Field({ label, hint, children, id }) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label} {hint && <span className="hint">{hint}</span>}
      </label>
      {children}
    </div>
  );
}

export function Check({ checked, onChange, children, id }) {
  return (
    <label className="check" htmlFor={id}>
      <input id={id} type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function useOnline() {
  const [online, setOnline] = useState(isOnline());
  useEffect(() => onConnectivity(setOnline), []);
  return online;
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return <div className="offline-banner" role="status">No connection. What you have typed stays on this page. We will continue when your signal is back.</div>;
}

export function BarList({ rows, labels = {} }) {
  const numeric = rows.map((r) => (typeof r.n === 'number' ? r.n : 0));
  const max = Math.max(1, ...numeric);
  if (!rows.length) return <p className="muted small">No registrations yet.</p>;
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.key}>
          <span>{labels[r.key] || r.key}</span>
          <div className="bar-track" aria-hidden="true">
            <div className="bar-fill" style={{ width: `${typeof r.n === 'number' ? (r.n / max) * 100 : 4}%` }} />
          </div>
          <span className="n">{r.n}</span>
        </div>
      ))}
    </div>
  );
}

export function WeeklyBars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div>
      <div className="spark" role="img" aria-label={`Registrations per week: ${rows.map((r) => `${r.week} ${r.n}`).join(', ')}`}>
        {rows.map((r) => <div key={r.week} title={`Week of ${r.week}: ${r.n}`} style={{ height: `${(r.n / max) * 100}%` }} />)}
      </div>
      <div className="spark-labels"><span>{rows[0] && rows[0].week}</span><span>this week</span></div>
    </div>
  );
}

export const LABELS = {
  digital: 'Online',
  walk_in: 'Walk-in',
  mobile_clinic: 'Mobile Clinic',
  hotline: '9898 hotline',
  female: 'Female',
  male: 'Male',
  intersex: 'Intersex',
  prefer_not_to_say: 'Prefer not to say',
  phone: 'Phone call',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  email: 'Email',
  in_person_verbal: 'In person (verbal)',
  in_person_signed: 'In person (signed form)',
  guardian: 'By parent or guardian',
  online_self: 'Online, by the patient',
};

export function fmtDate(v) {
  if (!v) return '';
  const d = new Date(v);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtDateTime(v) {
  if (!v) return '';
  const d = new Date(v);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// Keeps form answers in this browser tab so a dropped connection or reload
// does not lose them. sessionStorage (not localStorage) so nothing is left on a
// shared phone once the tab is closed.
export function useDraft(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const saved = window.sessionStorage.getItem(key);
      return saved ? { ...initial, ...JSON.parse(saved) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { window.sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
  }, [key, value]);
  const clear = () => { try { window.sessionStorage.removeItem(key); } catch { /* ignore */ } };
  return [value, setValue, clear];
}
