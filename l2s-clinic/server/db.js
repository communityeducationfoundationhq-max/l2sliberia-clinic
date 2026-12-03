// Database access. In production this uses Netlify Database (@netlify/database),
// which hands back a pg-compatible Pool that points at the right database branch
// for the current deploy. Tests inject their own pg.Pool with setPool().

let poolPromise = null;

export function setPool(pool) {
  poolPromise = Promise.resolve(pool);
}

export async function getPool() {
  if (!poolPromise) {
    poolPromise = (async () => {
      const { getDatabase } = await import('@netlify/database');
      return getDatabase().pool;
    })();
  }
  return poolPromise;
}

function wrap(runner) {
  const q = async (text, params = []) => (await runner.query(text, params)).rows;
  const one = async (text, params = []) => (await runner.query(text, params)).rows[0] || null;
  return { q, one };
}

export async function q(text, params = []) {
  const pool = await getPool();
  return (await pool.query(text, params)).rows;
}

export async function one(text, params = []) {
  const rows = await q(text, params);
  return rows[0] || null;
}

// Run several statements as one all-or-nothing transaction.
export async function tx(fn) {
  const pool = await getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(wrap(client));
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}
