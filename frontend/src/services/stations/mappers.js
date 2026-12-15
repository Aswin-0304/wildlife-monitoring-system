// Translates the data provider's JSON into the shapes the screens use. When the provider's real field names are known,
// this is the file to change: only the `raw.…` side. Missing values become null, and the screens show them as "—" or
// "Not available".
//
// Station    { id, name, region, products: ('vision'|'fence')[], status: 'online'|'offline'|'unknown', lastSyncAt,
//              system: { vpn: 'connected'|'disconnected'|null, bandwidthMbps, lastUploadAt, uptimeSeconds } }
// Camera     { id, name, status: 'online'|'offline'|'unknown', live, tracking, streamUrl, snapshotUrl, snapshotAt, lastSeenAt, signal: 0-3 }
// Alert      { id, product, title, detail, severity: 'critical'|'warning', active, createdAt }
// Detections { todayCount, items: [{ id, species, confidence: 0-100, cameraId, detectedAt, imageUrl }] }
// Node       { id, product, status: 'ok'|'no-heartbeat'|'antenna-weak'|'unknown', lastHeartbeatAt, voltageKv }
// Times are ISO 8601 strings.
import { StationDataError } from './errors.js';

const text = (value) => (value === undefined || value === null || value === '' ? null : String(value));
const number = (value) => (value === undefined || value === null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
const oneOf = (value, allowed, fallback) => {
  const found = String(value ?? '').toLowerCase().replace(/[_\s]+/g, '-');
  return allowed.includes(found) ? found : fallback;
};
/** Only web URLs reach the page, never javascript: and the like. */
const url = (value) => {
  if (!text(value)) return null;
  try { return ['http:', 'https:'].includes(new URL(value, window.location.origin).protocol) ? String(value) : null; } catch { return null; }
};
const id = (raw) => {
  const value = text(raw?.id);
  if (!value) throw new StationDataError('invalid', 'A record has no id');
  return value;
};
const list = (raw, name) => {
  if (raw === null || raw === undefined) throw new StationDataError('not-found', `${name} is missing`);
  if (!Array.isArray(raw)) throw new StationDataError('invalid', `${name} is not a list`);
  return raw;
};

export const toStation = (raw) => ({
  id: id(raw),
  name: text(raw.name),
  region: text(raw.region),
  products: Array.isArray(raw.products) ? ['vision', 'fence'].filter((p) => raw.products.some((value) => String(value).toLowerCase() === p)) : [],
  status: oneOf(raw.status, ['online', 'offline'], 'unknown'),
  lastSyncAt: text(raw.lastSyncAt),
  system: {
    vpn: oneOf(raw.system?.vpn, ['connected', 'disconnected'], null),
    bandwidthMbps: number(raw.system?.bandwidthMbps),
    lastUploadAt: text(raw.system?.lastUploadAt),
    uptimeSeconds: number(raw.system?.uptimeSeconds),
  },
});

export const toCamera = (raw) => ({
  id: id(raw),
  name: text(raw.name),
  status: oneOf(raw.status, ['online', 'offline'], 'unknown'),
  live: raw.live === true,
  tracking: raw.tracking === true,
  streamUrl: url(raw.streamUrl),
  snapshotUrl: url(raw.snapshotUrl),
  snapshotAt: text(raw.snapshotAt),
  lastSeenAt: text(raw.lastSeenAt),
  signal: number(raw.signal),
});

export const toAlert = (raw) => ({
  id: id(raw),
  product: oneOf(raw.product, ['vision', 'fence'], null),
  title: text(raw.title) || 'Alert',
  detail: text(raw.detail),
  severity: oneOf(raw.severity, ['critical', 'warning'], 'warning'),
  active: raw.active !== false,
  createdAt: text(raw.createdAt),
});

export const toDetection = (raw) => ({
  id: id(raw),
  species: text(raw.species) || 'Unknown species',
  confidence: number(raw.confidence),
  cameraId: text(raw.cameraId),
  detectedAt: text(raw.detectedAt),
  imageUrl: url(raw.imageUrl),
});

export const toNode = (product) => (raw) => ({
  id: id(raw),
  product,
  status: oneOf(raw.status, ['ok', 'no-heartbeat', 'antenna-weak'], 'unknown'),
  lastHeartbeatAt: text(raw.lastHeartbeatAt),
  voltageKv: number(raw.voltageKv),
});

export const toStations = (raw) => list(raw, 'stations').map(toStation);
export const toCameras = (raw) => list(raw, 'cameras').map(toCamera);
export const toAlerts = (raw) => list(raw, 'alerts').map(toAlert);
export const toNodes = (raw, product) => list(raw, 'nodes').map(toNode(product));
export const toDetections = (raw) => ({ todayCount: number(raw?.todayCount), items: list(raw?.items, 'detections').map(toDetection) });
export const toStream = (raw) => {
  const streamUrl = url(raw?.streamUrl);
  if (!streamUrl) throw new StationDataError('invalid', 'No stream address was returned');
  return { streamUrl };
};
