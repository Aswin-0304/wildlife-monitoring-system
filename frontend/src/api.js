import { kindForStatus } from './services/stations/errors.js';

export const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080';
let csrfToken = '';

class ApiError extends Error {
  constructor(message, status, { problems = null, reference = null, kind = kindForStatus(status) } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.kind = kind;             // selects the message of services/stations/errors.js
    this.reference = reference;   // where the server's log describes an unexpected error
    this.problems = problems;   // field → message, when the server says which values are wrong
  }
}

// The server sleeps when nobody uses it and can need about a minute to start, so the first calls wait longer than that.
const WAKE_TIMEOUT_MS = 90000;

async function send(url, options, timeoutMs) {
  const controller = timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, { ...options, credentials: 'include', cache: 'no-store', signal: controller?.signal });
  } catch (error) {
    const late = error?.name === 'AbortError';
    throw new ApiError(late ? 'The server took too long to respond.' : 'The server could not be reached.', 0, { kind: late ? 'timeout' : 'network' });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let csrfRequest = null;
/** Fetches a fresh CSRF token. Calls made while one is already on its way share it, so the header always matches the cookie. */
export function refreshCsrf() {
  if (!csrfRequest) {
    csrfRequest = (async () => {
      const response = await send(`${BASE}/api/auth/csrf`, {}, WAKE_TIMEOUT_MS);
      if (!response.ok) throw new ApiError('The server is not ready yet.', response.status, { reference: (await response.json().catch(() => null))?.reference });
      const body = await response.json();
      csrfToken = body.token || '';
      return csrfToken;
    })().finally(() => { csrfRequest = null; });
  }
  return csrfRequest;
}

/** Forget the cached CSRF token so the next state-changing request fetches a fresh one. */
export function resetCsrf() {
  csrfToken = '';
}

async function request(path, options = {}) {
  const { timeoutMs, csrfRetried, ...fetchOptions } = options;
  const method = (fetchOptions.method || 'GET').toUpperCase();
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const headers = new Headers(fetchOptions.headers || {});
  if (fetchOptions.body != null && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (mutating) {
    if (!csrfToken) await refreshCsrf();
    headers.set('X-XSRF-TOKEN', csrfToken);
  }
  const response = await send(`${BASE}${path}`, { ...fetchOptions, method, headers }, timeoutMs);
  // A 403 on a state-changing call is usually a stale cached CSRF token: refresh it once and retry
  // (a rejected request was never executed, so repeating it is safe).
  if (response.status === 403 && mutating && !csrfRetried) {
    await refreshCsrf();
    return request(path, { ...options, csrfRetried: true });
  }
  if (!response.ok) {
    let message = 'The request could not be completed. Try again in a moment.', problems = null, reference = null;
    try { const body = await response.json(); if (body.message) message = body.message; if (body.problems) problems = body.problems; if (body.reference) reference = body.reference; } catch { /* Non-JSON security errors are expected. */ }
    if (response.status === 401 && !['/api/auth/login', '/api/auth/me', '/api/auth/csrf', '/api/auth/logout'].includes(path)) {
      window.dispatchEvent(new Event('zovive:unauthorized'));
    }
    throw new ApiError(message, response.status, { problems, reference });
  }
  return response.status === 204 ? null : response.json();
}

export const authApi = {
  me: () => request('/api/auth/me', { timeoutMs: WAKE_TIMEOUT_MS }),
  login: (identifier, password, rememberMe) => request('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ identifier, password, rememberMe }), timeoutMs: WAKE_TIMEOUT_MS,
  }),
  logout: () => request('/api/auth/logout', { method: 'POST', timeoutMs: 8000 }),
  // FR-USR-006: asks the person's administrator for a new password. The answer is the same for any name.
  passwordReset: (identifier) => request('/api/auth/password-reset', { method: 'POST', body: JSON.stringify({ identifier }), timeoutMs: WAKE_TIMEOUT_MS }),
};

/** The Audit Log (SRS FR-AUD). The server scopes what each role reads and checks every reported action. */
export const auditApi = {
  list: ({ q = '', action = '', forest = '', from = '', to = '', page = 0, size = 25 } = {}) => {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (q) params.set('q', q);
    if (action) params.set('action', action);
    if (forest) params.set('forest', forest);
    if (from) params.set('from', new Date(`${from}T00:00:00`).toISOString());
    if (to) params.set('to', new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString());
    return request(`/api/audit?${params}`);
  },
  record: (entry) => request('/api/audit/activity', { method: 'POST', body: JSON.stringify(entry) }),
};
/** Records an operational action; a failure to record never undoes or blocks the action itself. */
export const recordActivity = (entry) => auditApi.record(entry).catch(() => null);

/**
 * Live video views. The server keeps who watched which camera and for how long (SRS FR-AUD-012); a view that is never
 * ended here is ended there when its time runs out.
 */
const openViews = new Set();
export const liveApi = {
  start: async (stationId, cameraId, minutes) => {
    const view = await request('/api/live-views', { method: 'POST', body: JSON.stringify({ stationId, cameraId, minutes }) });
    openViews.add(view.id);
    return view;
  },
  keep: (id) => request(`/api/live-views/${encodeURIComponent(id)}`, { method: 'PUT' }),
  // `closing`: the page is going away, so the browser is asked to finish the request without it.
  end: (id, reason, closing = false) => (openViews.delete(id)
    ? request(`/api/live-views/${encodeURIComponent(id)}?reason=${reason}`, { method: 'DELETE', keepalive: closing, ...(!closing && { timeoutMs: 5000 }) }).catch(() => null) : Promise.resolve(null)),
  /** Before signing out: afterwards the server no longer accepts them. */
  endAll: () => Promise.all([...openViews].map((id) => liveApi.end(id, 'closed'))),
};

/** Accounts. The server decides what each role may see and change (SRS section 2.2); these only send the request. */
export const usersApi = {
  list: () => request('/api/users'),
  create: (account) => request('/api/users', { method: 'POST', body: JSON.stringify(account) }),
  update: (id, changes) => request(`/api/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  remove: (id, reason) => request(`/api/users/${encodeURIComponent(id)}${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`, { method: 'DELETE' }),
  assignForestAdmin: (identifier, forests, reason) => request('/api/users/forest-admin-assignments', { method: 'POST', body: JSON.stringify({ identifier, forests, reason }) }),
  history: () => request('/api/users/audit'),
  changeOwnPassword: (current, next) => request('/api/users/me/password', { method: 'PUT', body: JSON.stringify({ current, next }) }),
};

/** Global Admin Settings (SRS FR-SET-001 to 012): read and saved by an Executive Admin; the workspace part is for every role. */
export const settingsApi = {
  get: () => request('/api/settings'),
  save: (values) => request('/api/settings', { method: 'PUT', body: JSON.stringify(values) }),
  workspace: () => request('/api/settings/workspace'),
  renameRole: (role, title) => request(`/api/settings/role-names/${role}`, { method: 'PUT', body: JSON.stringify({ title }) }),
  renameForestRanger: (forestId, title) => request(`/api/settings/forest-role-names/${encodeURIComponent(forestId)}`, { method: 'PUT', body: JSON.stringify({ title }) }),
};

/**
 * Forests, base station moves, device lifecycle and detection reviews, saved on the server so every user sees them
 * (SRS FR-FOR-001, FR-USR-020, FR-REG-002, FR-DET-007, 008). The server checks every change and writes the Audit Log.
 */
const PUT = (body) => ({ method: 'PUT', body: JSON.stringify(body) });
export const fleetApi = {
  forests: () => request('/api/fleet/forests'),
  createForest: (fields) => request('/api/fleet/forests', { method: 'POST', body: JSON.stringify(fields) }),
  updateForest: (forestId, fields) => request(`/api/fleet/forests/${encodeURIComponent(forestId)}`, { method: 'PATCH', body: JSON.stringify(fields) }),
  placements: () => request('/api/fleet/stations/forests'),
  moveStation: (stationId, forestId, fromForestId) => request(`/api/fleet/stations/${encodeURIComponent(stationId)}/forest`, PUT({ forestId, fromForestId })),
  devices: () => request('/api/fleet/devices'),
  setDevice: (change) => request('/api/fleet/devices', PUT(change)),
  reviews: () => request('/api/fleet/reviews'),
  review: (detectionId, body) => request(`/api/fleet/reviews/${encodeURIComponent(detectionId)}`, PUT(body)),
};

export const api = {
  stats:() => request('/api/dashboard/stats'),
  detections: ({ species = '', from = '', to = '' } = {}) => {
    const params = new URLSearchParams();
    if (species) params.set('species', species);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return request(`/api/detections?${params.toString()}`);
  },
  updateDetection: (id, detection) => request(`/api/detections/${id}`, { method: 'PUT', body: JSON.stringify(detection) }),
  deleteDetection: (id) => request(`/api/detections/${id}`, { method: 'DELETE' }),
  alerts: () => request('/api/alerts'),
  updateAlertStatus: (id, status) => request(`/api/alerts/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
  cameras: () => request('/api/cameras'),
  addCamera: (camera) => request('/api/cameras', { method: 'POST', body: JSON.stringify(camera) }),
  updateCamera: (id, camera) => request(`/api/cameras/${id}`, { method: 'PUT', body: JSON.stringify(camera) }),
  deleteCamera: (id) => request(`/api/cameras/${id}`, { method: 'DELETE' }),
};
