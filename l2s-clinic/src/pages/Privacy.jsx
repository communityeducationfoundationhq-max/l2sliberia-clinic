import { CONSENTS } from '../../shared/consents.js';

export default function Privacy() {
  return (
    <main className="page narrow">
      <h1>Privacy and consent</h1>
      <p className="muted">These are the notices every patient accepts when registering. Each one has a version, and we record which version you accepted and when.</p>
      {Object.entries(CONSENTS).map(([key, c]) => (
        <div className="card" key={key}>
          <h2>{c.title}</h2>
          <ul>{c.points.map((p) => <li key={p}>{p}</li>)}</ul>
          <p className="small muted">Version {c.version}{c.required ? '' : ' · optional'}</p>
        </div>
      ))}
    </main>
  );
}
