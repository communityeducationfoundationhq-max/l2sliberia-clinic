// Optional: run the whole clinic on your own computer WITHOUT a Netlify account.
// Starts a private Postgres in ./.localdb, applies the migrations, and serves
// the built site (dist/) plus the API on http://localhost:8888
//
//   npm run build
//   npm run local
//
// Normal development uses `npm run dev` (Vite + Netlify plugin) instead.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import EmbeddedPostgres from 'embedded-postgres';
import { setPool } from '../server/db.js';
import { handle } from '../server/router.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = Number(process.env.PORT || 8888);
const DB_PORT = Number(process.env.LOCAL_DB_PORT || 5439);

process.env.APP_SECRET ||= 'local-development-secret-change-me-0123456789';
process.env.SETUP_TOKEN ||= 'local-setup-token-123456';
process.env.SMS_DEV_ECHO ||= 'true';

const dataDir = path.join(root, '.localdb');
const firstRun = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));
const server = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'local', port: DB_PORT, persistent: true, onLog: () => {} });
if (firstRun) await server.initialise();
await server.start();
if (firstRun) await server.createDatabase('clinic');

const pool = new pg.Pool({ connectionString: `postgres://postgres:local@localhost:${DB_PORT}/clinic` });
await pool.query(`CREATE TABLE IF NOT EXISTS _local_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT now())`);
const migDir = path.join(root, 'netlify/database/migrations');
for (const f of fs.readdirSync(migDir).filter((n) => n.endsWith('.sql')).sort()) {
  const done = await pool.query(`SELECT 1 FROM _local_migrations WHERE name = $1`, [f]);
  if (done.rowCount) continue;
  await pool.query(fs.readFileSync(path.join(migDir, f), 'utf8'));
  await pool.query(`INSERT INTO _local_migrations (name) VALUES ($1)`, [f]);
  console.log('Applied migration', f);
}
setPool(pool);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const dist = path.join(root, 'dist');

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname.startsWith('/api/')) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
    const response = await handle(request, { ip: req.socket.remoteAddress });
    const headers = {};
    response.headers.forEach((v, k) => { headers[k] = v; });
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  let file = path.join(dist, decodeURIComponent(url.pathname));
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => {
  console.log(`Clinic running at http://localhost:${PORT}`);
  console.log(`First-time setup: http://localhost:${PORT}/setup  (setup token: ${process.env.SETUP_TOKEN})`);
});

const stop = async () => { await pool.end(); await server.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
