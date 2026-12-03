import { Link, Navigate } from 'react-router-dom';
import { useAuth, homeFor, gateFor } from '../auth.jsx';

export default function Landing() {
  const auth = useAuth();
  if (!auth.loading && auth.user) return <Navigate to={gateFor(auth) || homeFor(auth)} replace />;
  return (
    <main className="page">
      <section className="hero">
        <h1>Mental health support, <span className="accent">wherever you are in Liberia.</span></h1>
        <p>
          The Letters to Strangers Liberia digital clinic lets you register with our clinic from your phone,
          in any of the 15 counties, without travelling to Monrovia. It is confidential, and it is the same clinic
          as our physical clinic in Congo Town.
        </p>
        <div className="actions">
          <Link to="/register" className="btn gold">Register as a patient</Link>
          <Link to="/sign-in" className="btn ghost" style={{ color: '#fff', borderColor: '#fff' }}>Sign in</Link>
        </div>
      </section>

      <div className="grid three">
        <div className="card">
          <h3>1. Create your account</h3>
          <p className="muted">Use your phone number. We send a 6-digit code by SMS to confirm it is yours.</p>
        </div>
        <div className="card">
          <h3>2. Fill in your confidential form</h3>
          <p className="muted">Tell us where you are, how to reach you safely, and who to contact in an emergency.</p>
        </div>
        <div className="card">
          <h3>3. Get your patient number</h3>
          <p className="muted">One number for both the digital clinic and the physical clinic, so your care follows you.</p>
        </div>
      </div>

      <div className="crisis-box">
        <h2>Need help right now?</h2>
        <p>Call the free 9898 mental health line. If someone is in immediate danger, go to the nearest health facility.</p>
        <div className="number">9898</div>
        <p className="small"><Link to="/help">More ways to get help</Link> · <Link to="/privacy">How we protect your privacy</Link></p>
      </div>
    </main>
  );
}
