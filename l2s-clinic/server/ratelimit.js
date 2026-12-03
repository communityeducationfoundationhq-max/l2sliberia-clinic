import { one, q } from './db.js';
import { HttpError } from './http.js';

// Fixed-window counter stored in Postgres (works across serverless instances).
export async function hit(bucket, limit, windowMinutes, message) {
  const windowMs = windowMinutes * 60 * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const row = await one(
    `INSERT INTO rate_limits (bucket, window_start, count) VALUES ($1, $2, 1)
     ON CONFLICT (bucket, window_start) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    [bucket, windowStart],
  );
  if (row.count > limit) {
    throw new HttpError(429, message || 'Too many attempts. Please wait a few minutes and try again.');
  }
  // Light housekeeping: occasionally clear old windows.
  if (Math.random() < 0.02) {
    await q(`DELETE FROM rate_limits WHERE window_start < now() - interval '2 days'`);
  }
}
