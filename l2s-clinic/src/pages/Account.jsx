import { useAuth } from '../auth.jsx';
import { PasswordForm } from './Gates.jsx';

export default function Account() {
  const { user, mfa, permissions } = useAuth();
  return (
    <main className="page narrow">
      <h1>My account</h1>
      <div className="card">
        <dl className="kv">
          <dt>Name</dt><dd>{user.full_name}</dd>
          {user.phone && <><dt>Phone</dt><dd>{user.phone}</dd></>}
          {user.email && <><dt>Email</dt><dd>{user.email}</dd></>}
          <dt>Role</dt><dd>{user.role_name}{user.job_title ? ` · ${user.job_title}` : ''}</dd>
          {user.is_staff && <><dt>Two-step sign-in</dt><dd>{mfa && mfa.enabled ? 'On' : 'Off'}</dd></>}
        </dl>
        {user.is_staff && (
          <>
            <h3 style={{ marginTop: 16 }}>What your role can do</h3>
            {permissions.length ? (
              <ul className="small">{permissions.map((p) => <li key={p} className="mono">{p}</li>)}</ul>
            ) : (
              <p className="small muted">Your role has no screens in this first release yet. Laboratory and finance features arrive in later phases.</p>
            )}
          </>
        )}
      </div>
      <PasswordForm />
    </main>
  );
}
