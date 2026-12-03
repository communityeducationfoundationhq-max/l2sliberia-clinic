export default function Help() {
  return (
    <main className="page narrow">
      <h1>Get help now</h1>
      <div className="crisis-box" style={{ marginBottom: 16 }}>
        <p><strong>If you or someone else is in immediate danger,</strong> go to the nearest hospital or health facility now, or ask someone nearby to take you.</p>
        <p>To talk to someone, call the free mental health line:</p>
        <div className="number"><a href="tel:9898">9898</a></div>
        <p className="small">Free to call from any network in Liberia.</p>
      </div>
      <div className="card">
        <h2>Letters to Strangers Liberia</h2>
        <p>Clinic office: <a href="tel:+231778901256">0778901256</a></p>
        <p>Email: <a href="mailto:liberia@letterstostrangers.org">liberia@letterstostrangers.org</a></p>
        <p className="muted">Congo Town, adjacent the new Chinese Embassy, Tubman Boulevard, Monrovia.</p>
      </div>
      <div className="card">
        <h2>While you wait</h2>
        <ul>
          <li>Stay with someone you trust, or let someone know how you are feeling.</li>
          <li>Move away from anything you could use to hurt yourself.</li>
          <li>Breathe slowly: in for 4 counts, hold for 4, out for 6. Repeat a few times.</li>
        </ul>
        <p className="muted small">This website is not an emergency service. It does not use chatbots or AI to respond to a crisis. A person always responds.</p>
      </div>
    </main>
  );
}
