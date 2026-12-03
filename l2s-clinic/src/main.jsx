import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './styles.css';
import { AuthProvider, useAuth, gateFor, homeFor } from './auth.jsx';
import Layout from './Layout.jsx';
import Landing from './pages/Landing.jsx';
import Help from './pages/Help.jsx';
import SignIn from './pages/SignIn.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Register from './pages/Register.jsx';
import Setup from './pages/Setup.jsx';
import Privacy from './pages/Privacy.jsx';
import { TwoStepSetup, TwoStepVerify, NewPassword } from './pages/Gates.jsx';
import PatientHome from './pages/PatientHome.jsx';
import PatientDetails from './pages/PatientDetails.jsx';
import Account from './pages/Account.jsx';
const Dashboard = lazy(() => import('./pages/staff/Dashboard.jsx'));
const Patients = lazy(() => import('./pages/staff/Patients.jsx'));
const PatientNew = lazy(() => import('./pages/staff/PatientNew.jsx'));
const PatientView = lazy(() => import('./pages/staff/PatientView.jsx'));
const Team = lazy(() => import('./pages/staff/Team.jsx'));
const Roles = lazy(() => import('./pages/staff/Roles.jsx'));
const Audit = lazy(() => import('./pages/staff/Audit.jsx'));

function Loading() {
  return <main className="page"><p className="muted">Loading…</p></main>;
}

// Wraps pages that need a signed-in person of a given kind.
function Protected({ kind, perm, children }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) return <Loading />;
  if (!auth.user) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  const gate = gateFor(auth);
  if (gate && gate !== location.pathname) return <Navigate to={gate} replace />;
  if (kind === 'patient' && auth.user.is_staff) return <Navigate to={homeFor(auth)} replace />;
  if (kind === 'staff' && !auth.user.is_staff) return <Navigate to="/my" replace />;
  if (perm && !auth.can(perm)) return <Navigate to={homeFor(auth)} replace />;
  return children;
}

// Only reachable while a gate applies (two-step, new password).
function GateOnly({ path, children }) {
  const auth = useAuth();
  if (auth.loading) return <Loading />;
  if (!auth.user) return <Navigate to="/sign-in" replace />;
  const gate = gateFor(auth);
  if (gate !== path) return <Navigate to={gate || homeFor(auth)} replace />;
  return children;
}

function App() {
  return (
    <Suspense fallback={<Loading />}>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/help" element={<Help />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/register" element={<Register />} />
        <Route path="/setup" element={<Setup />} />

        <Route path="/staff/two-step-setup" element={<GateOnly path="/staff/two-step-setup"><TwoStepSetup /></GateOnly>} />
        <Route path="/staff/two-step" element={<GateOnly path="/staff/two-step"><TwoStepVerify /></GateOnly>} />
        <Route path="/account/new-password" element={<GateOnly path="/account/new-password"><NewPassword /></GateOnly>} />

        <Route path="/my" element={<Protected kind="patient"><PatientHome /></Protected>} />
        <Route path="/my/details" element={<Protected kind="patient"><PatientDetails /></Protected>} />
        <Route path="/my/account" element={<Protected kind="patient"><Account /></Protected>} />

        <Route path="/staff/dashboard" element={<Protected kind="staff" perm="dashboard.admin"><Dashboard /></Protected>} />
        <Route path="/staff/patients" element={<Protected kind="staff" perm="patients.view"><Patients /></Protected>} />
        <Route path="/staff/patients/new" element={<Protected kind="staff" perm="patients.register"><PatientNew /></Protected>} />
        <Route path="/staff/patients/:id" element={<Protected kind="staff" perm="patients.view"><PatientView /></Protected>} />
        <Route path="/staff/team" element={<Protected kind="staff" perm="staff.manage"><Team /></Protected>} />
        <Route path="/staff/roles" element={<Protected kind="staff" perm="roles.manage"><Roles /></Protected>} />
        <Route path="/staff/audit" element={<Protected kind="staff" perm="audit.view"><Audit /></Protected>} />
        <Route path="/staff/account" element={<Protected kind="staff"><Account /></Protected>} />

        <Route path="*" element={<main className="page"><h1>Page not found</h1><p><a href="/">Go to the home page</a></p></main>} />
      </Route>
    </Routes>
    </Suspense>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
