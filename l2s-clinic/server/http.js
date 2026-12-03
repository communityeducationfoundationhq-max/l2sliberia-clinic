export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

export function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...headers },
  });
}

export function text(status, body, contentType, headers = {}) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': contentType, ...SECURITY_HEADERS, ...headers },
  });
}

const MAX_BODY_BYTES = 64 * 1024;

export async function readJson(req) {
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) throw new HttpError(413, 'Request is too large.');
  if (!raw) return {};
  try {
    const data = JSON.parse(raw);
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('not an object');
    return data;
  } catch {
    throw new HttpError(400, 'Request body must be a JSON object.');
  }
}

export function getCookie(req, name) {
  const header = req.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export function isSecureRequest(req) {
  const url = new URL(req.url);
  const host = url.hostname;
  if (host === 'localhost' || host === '127.0.0.1') return url.protocol === 'https:';
  return true; // Netlify always serves deployed sites over HTTPS
}

export function sessionCookie(req, token, maxAgeSeconds) {
  const parts = [
    `l2s_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie(req) {
  return sessionCookie(req, '', 0);
}

export function clientIp(req, context) {
  return (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || null;
}
