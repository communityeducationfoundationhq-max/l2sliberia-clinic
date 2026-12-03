// Small fetch wrapper: JSON in/out, app header for write requests,
// and a shared online/offline signal for the connectivity banner.

const listeners = new Set();
let online = typeof navigator === 'undefined' ? true : navigator.onLine;

function setOnline(v) {
  if (v === online) return;
  online = v;
  listeners.forEach((fn) => fn(v));
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => setOnline(true));
  window.addEventListener('offline', () => setOnline(false));
}
export function onConnectivity(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function isOnline() {
  return online;
}

export class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.code = data && data.code;
    this.data = data;
  }
}

export async function api(method, path, body) {
  const init = { method, headers: {}, credentials: 'same-origin' };
  if (method !== 'GET') init.headers['X-Requested-With'] = 'l2s';
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, init);
    setOnline(true);
  } catch {
    setOnline(false);
    throw new ApiError(0, 'You seem to be offline. Your answers are kept on this page; try again when you have signal.');
  }
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = (data && data.error) || 'Something went wrong. Please try again.';
    throw new ApiError(res.status, msg, data);
  }
  return data;
}

export const get = (p) => api('GET', p);
export const post = (p, b = {}) => api('POST', p, b);
export const patch = (p, b = {}) => api('PATCH', p, b);
export const put = (p, b = {}) => api('PUT', p, b);
