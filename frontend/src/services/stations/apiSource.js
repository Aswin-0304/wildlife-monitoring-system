// Real data. The paths below are placeholders until the data provider shares theirs; field names are translated in
// mappers.js. Never put a provider API key in this project: everything in the frontend is public. If a key is needed,
// call our own backend and let it add the key.
import { StationDataError, kindForStatus } from './errors.js';
import { toAlerts, toCameras, toDetections, toDevices, toEvents, toFence, toNodes, toForests, toOverview, toRepair, toRepairs, toSiteSettings, toStation, toStations, toStream } from './mappers.js';

const BASE = (import.meta.env.VITE_STATION_API_URL || '').replace(/\/+$/, '');
// The login cookie is sent only when the station data comes through our own backend, never to another company's server.
const OWN_BACKEND = new URL(import.meta.env.VITE_API_URL || 'http://localhost:8080', window.location.origin).origin;
const credentials = BASE && new URL(BASE, window.location.origin).origin === OWN_BACKEND ? 'include' : 'omit';
const TIMEOUT_MS = 12000;

// Separate from api.js on purpose: a 401 from the data provider must not sign the user out of ZOVIVE.
async function request(path, { signal, method = 'GET', body } = {}) {
  if (!BASE) throw new StationDataError('network', 'VITE_STATION_API_URL is not set');
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, TIMEOUT_MS);
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel);
  try {
    const response = await fetch(`${BASE}${path}`, { method, headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), credentials, cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new StationDataError(kindForStatus(response.status), `${method} ${path}: ${response.status}`);
    if (response.status === 204) return null;
    const body = await response.text();
    try { return JSON.parse(body); } catch { throw new StationDataError('invalid', `${path} did not return JSON`); }
  } catch (error) {
    if (error instanceof StationDataError) throw error;
    throw new StationDataError(timedOut ? 'timeout' : 'network', error.message);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

const station = (id) => `/stations/${encodeURIComponent(id)}`;
// A malformed record (null in a list, for example) is a data problem, not a crash.
const read = async (path, map, options) => {
  const raw = await request(path, options);
  try { return map(raw); } catch (error) { throw error instanceof StationDataError ? error : new StationDataError('invalid', error.message); }
};

export const apiSource = {
  // Whole company (Executive Admin)
  getOverview: (options) => read('/overview', toOverview, options),
  getAllAlerts: (options) => read('/alerts', toAlerts, options),
  getEvents: (options) => read('/events', toEvents, options),
  // Repairs in the forests this account may see
  getRepairs: (options) => read('/repairs', toRepairs, options),
  // Forests this account may see, for choosing assignments
  getForests: (options) => read('/forests', toForests, options),
  // Base stations
  listStations: (options) => read('/stations', toStations, options),
  getStation: (id, options) => read(station(id), toStation, options),
  getCameras: (id, options) => read(`${station(id)}/cameras`, toCameras, options),
  getAlerts: (id, options) => read(`${station(id)}/alerts`, toAlerts, options),
  getDetections: (id, options) => read(`${station(id)}/detections`, toDetections, options),
  getFence: (id, options) => read(`${station(id)}/fence`, toFence, options),
  getNodes: (id, product, options) => read(`${station(id)}/nodes?product=${product}`, (raw) => toNodes(raw, product), options),
  startStream: (id, cameraId, options) => read(`${station(id)}/cameras/${encodeURIComponent(cameraId)}/stream`, toStream, { ...options, method: 'POST' }),
  stopStream: (id, cameraId, options) => request(`${station(id)}/cameras/${encodeURIComponent(cameraId)}/stream`, { ...options, method: 'DELETE' }),

  // Changes (placeholder paths, like the ones above, until the provider shares theirs)
  reviewDetection: (id, detectionId, review, options) => read(`${station(id)}/detections/${encodeURIComponent(detectionId)}/review`, (raw) => toDetections({ items: [raw] }).items[0], { ...options, method: 'POST', body: review }),
  createRepair: (fields, options) => read('/repairs', toRepair, { ...options, method: 'POST', body: fields }),
  updateRepair: (repairId, fields, options) => read(`/repairs/${encodeURIComponent(repairId)}`, toRepair, { ...options, method: 'PATCH', body: fields }),
  flagNode: (id, nodeId, product, note, options) => read(`${station(id)}/nodes/${encodeURIComponent(nodeId)}/flag`, toRepair, { ...options, method: 'POST', body: { product, note } }),
  listDevices: (options) => read('/devices', toDevices, options),
  // Local onboarding at a base station: there is no contract yet for the station application's link to the collector, and
  // the fleet service (GET /api/v1/devices) gives no registration progress. Not invented here: the page says it is missing.
  getOnboarding: () => Promise.reject(new StationDataError('not-connected', 'The base station onboarding API has not been defined yet')),
  assignDevice: (key, options) => request(`/devices/${encodeURIComponent(key)}/assign`, { ...options, method: 'POST', body: {} }),
  setDevice: (key, registry, replacedBy, options) => request(`/devices/${encodeURIComponent(key)}`, { ...options, method: 'PATCH', body: { registry, replacedBy } }),
  createForest: (fields, options) => request('/forests', { ...options, method: 'POST', body: fields }),
  updateForest: (forestId, fields, options) => request(`/forests/${encodeURIComponent(forestId)}`, { ...options, method: 'PATCH', body: fields }),
  moveStation: (id, forestId, options) => read(station(id), toStation, { ...options, method: 'PATCH', body: { forestId } }),
  getSiteSettings: (id, options) => read(`${station(id)}/settings`, toSiteSettings, options),
  saveSiteSettings: (id, values, options) => read(`${station(id)}/settings`, toSiteSettings, { ...options, method: 'PUT', body: values }),
};
