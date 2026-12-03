import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { Logo, OfflineBanner } from './ui.jsx';

function StaffNav() {
  const { can } = useAuth();
  const items = [
    can('dashboard.admin') && ['/staff/dashboard', 'Dashboard'],
    can('patients.view') && ['/staff/patients', 'Patients'],
    can('patients.register') && ['/staff/patients/new', 'Register patient'],
    can('staff.manage') && ['/staff/team', 'Staff'],
    can('roles.manage') && ['/staff/roles', 'Roles & permissions'],
    can('audit.view') && ['/staff/audit', 'Audit log'],
    ['/staff/account', 'My account'],
  ].filter(Boolean);
  return (
    <nav className="nav" aria-label="Staff menu">
      <div className="nav-inner">
        {items.map(([to, label]) => <NavLink key={to} to={to} end>{label}</NavLink>)}
      </div>
    </nav>
  );
}

function PatientNav() {
  return (
    <nav className="nav" aria-label="Patient menu">
      <div className="nav-inner">
        <NavLink to="/my" end>Home</NavLink>
        <NavLink to="/my/details">My details</NavLink>
        <NavLink to="/my/account">Password</NavLink>
        <NavLink to="/help">Get help now</NavLink>
      </div>
    </nav>
  );
}

export default function Layout() {
  const auth = useAuth();
  const { user, mfa } = auth;
  const fullySignedIn = user && (!user.is_staff || (mfa && mfa.enabled && mfa.passed)) && !user.must_change_password;
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">
            <Logo />
            <span>
              L2SLiberia Clinic
              <small>{user && user.is_staff ? 'Clinic Management System' : 'Digital Mental Health Clinic'}</small>
            </span>
          </Link>
          <span className="spacer" />
          {user ? (
            <button type="button" className="btn small ghost" style={{ color: '#fff', borderColor: '#555', whiteSpace: 'nowrap' }} onClick={auth.logout}>Sign out</button>
          ) : (
            <Link to="/sign-in" className="signin">Sign in</Link>
          )}
          <Link to="/help" className="help-btn">Help now · 9898</Link>
        </div>
        {fullySignedIn && (user.is_staff ? <StaffNav /> : <PatientNav />)}
      </header>
      <OfflineBanner />
      <Outlet />
      <footer className="footer">
        Letters to Strangers Liberia · Congo Town, Tubman Boulevard, Monrovia · 0778901256 · liberia@letterstostrangers.org
        <br />
        In an emergency call the free 9898 line or go to the nearest health facility.
      </footer>
    </>
  );
}
