// Translates the data provider's JSON into the shapes the screens use. When the provider's real field names are known,
// this is the file to change: only the `raw.…` side. Missing values become null, and the screens show them as "—" or
// "Not available".
//
// Station    { id, name, forestId, forestName, products: ('vision'|'fence')[], status: 'online'|'offline'|'unknown',
//              signal: 0-3, lastSyncAt, location, system: { network: 'connected'|'weak'|'disconnected'|null, uploadMbps,
//              uptimeSeconds, storageUsedPercent, temperatureC } }
//              registration: { status: 'registered'|'pending'|'failed'|'retired'|'unknown', at,
//              certificate: { status: 'valid'|'expiring'|'expired'|'revoked'|'none'|'unknown', expiresAt } }
//              (Fleet provisioning. Only statuses and dates: never certificate contents, keys or tokens.)
// Camera     { id, name, status: 'online'|'offline'|'unknown', live (someone is already watching), snapshotUrl,
//              snapshotAt, snapshotBoxes: Box[], lastSeenAt, signal: 0-3, location }
// Box        { species, confidence: 0-100, box: { x, y, w, h } }: an animal the AI model found in a picture. x, y, w, h are
//              fractions of the picture's width and height (0 to 1), measured from its top left corner.
// Stream     { streamUrl, tracks: [{ species, confidence, frames: [{ t (seconds into the video), x, y, w, h }] }] }
//              tracks move the boxes with the video; an empty list means the video shows no boxes.
// Alert      { id, product, title, detail, severity: 'critical'|'warning', active, createdAt, stationId, forestName }
// Detections { todayCount, items: [{ id, species, confidence: 0-100, cameraId, detectedAt, imageUrl }] }
// Node       { id, product, status: 'ok'|'weak-signal'|'not-responding'|'unknown', lastHeartbeatAt, signal, location,
//              vision only: parts: { camera, computer, antenna, power: 'ok'|'warning'|'failed'|'unknown' },
//              batteryPercent, charging: true|false|null }
// Fence      { outgoingKv, returnKv, breakDistanceM (null when the wire is whole), line: [lat, lng][],
//              sectors: [{ id, name, status: 'ok'|'warning'|'fault'|'unknown' }] }
// Overview   { forests: [{ id, name }], openRepairs, activeUsers, storageUsedPercent,
//              cameras: { online, total }, nodes: { online, total } }
// Event      { id, product, stationId, forestName, at, species, confidence, breakDistanceM, title }
// Repair     { id, product, stationId, forestName, hardware: 'fence-node'|'camera-node'|null, unitId, title, severity: 'high'|'medium'|'low'|null,
//              status: 'open'|'dispatched'|'in-progress'|'resolved'|'unknown', technician, updatedAt }
// location is { lat, lng } in decimal degrees, or null.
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

const point = (raw) => {
  const lat = number(raw?.lat), lng = number(raw?.lng);
  return lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};
const percent = (value) => { const found = number(value); return found === null ? null : Math.min(100, Math.max(0, Math.round(found))); };
const tally = (raw) => ({ online: number(raw?.online), total: number(raw?.total) });

export const toStation = (raw) => ({
  id: id(raw),
  name: text(raw.name),
  forestId: text(raw.forestId),
  forestName: text(raw.forestName),
  products: Array.isArray(raw.products) ? ['vision', 'fence'].filter((p) => raw.products.some((value) => String(value).toLowerCase() === p)) : [],
  status: oneOf(raw.status, ['online', 'offline'], 'unknown'),
  signal: number(raw.signal),
  lastSyncAt: text(raw.lastSyncAt),
  registration: toRegistration(raw.registration),
  location: point(raw.location),
  system: {
    network: oneOf(raw.system?.network, ['connected', 'weak', 'disconnected'], null),
    uploadMbps: number(raw.system?.uploadMbps),
    uptimeSeconds: number(raw.system?.uptimeSeconds),
    storageUsedPercent: percent(raw.system?.storageUsedPercent),
    temperatureC: number(raw.system?.temperatureC),
  },
});

const fraction = (value) => { const found = number(value); return found !== null && found >= 0 && found <= 1 ? found : null; };
/** A box in fractions of the picture, or null if any side is missing or outside the picture. */
const toFrame = (raw) => {
  const x = fraction(raw?.x), y = fraction(raw?.y), w = fraction(raw?.w), h = fraction(raw?.h);
  return [x, y, w, h].includes(null) || w === 0 || h === 0 ? null : { x, y, w, h: Math.min(h, 1 - y), ...(raw.t !== undefined ? { t: number(raw.t) } : {}) };
};
const label = (raw) => ({ species: text(raw?.species) || 'Unknown species', confidence: number(raw?.confidence) });
const toBox = (raw) => { const box = toFrame(raw?.box); return box ? { ...label(raw), box } : null; };
const toTrack = (raw) => {
  const frames = Array.isArray(raw?.frames) ? raw.frames.map(toFrame).filter((frame) => frame && frame.t !== null).sort((a, b) => a.t - b.t) : [];
  return frames.length ? { ...label(raw), frames } : null;
};

export const toCamera = (raw) => ({
  id: id(raw),
  name: text(raw.name),
  status: oneOf(raw.status, ['online', 'offline'], 'unknown'),
  live: raw.live === true,
  snapshotUrl: url(raw.snapshotUrl),
  snapshotAt: text(raw.snapshotAt),
  snapshotBoxes: Array.isArray(raw.snapshotBoxes) ? raw.snapshotBoxes.map(toBox).filter(Boolean) : [],
  lastSeenAt: text(raw.lastSeenAt),
  signal: number(raw.signal),
  location: point(raw.location),
});

export const toAlert = (raw) => ({
  id: id(raw),
  product: oneOf(raw.product, ['vision', 'fence'], null),
  title: text(raw.title) || 'Alert',
  detail: text(raw.detail),
  severity: oneOf(raw.severity, ['critical', 'warning'], 'warning'),
  active: raw.active !== false,
  createdAt: text(raw.createdAt),
  stationId: text(raw.stationId),
  forestName: text(raw.forestName),
});

export const toDetection = (raw) => ({
  id: id(raw),
  species: text(raw.species) || 'Unknown species',
  confidence: number(raw.confidence),
  cameraId: text(raw.cameraId),
  detectedAt: text(raw.detectedAt),
  imageUrl: url(raw.imageUrl),
  review: toReview(raw.review),
});
/** FR-DET-007/008: a person's check of a detection. species is the corrected one for a Wrong Species. */
const toReview = (raw) => {
  const status = oneOf(raw?.status, ['confirmed', 'corrected'], null);
  return status ? { status, species: text(raw.species), by: text(raw.by), at: text(raw.at) } : null;
};

const PART = ['ok', 'warning', 'failed'];
export const toNode = (product) => (raw) => ({
  id: id(raw),
  product,
  status: oneOf(raw.status, ['ok', 'weak-signal', 'not-responding'], 'unknown'),
  lastHeartbeatAt: text(raw.lastHeartbeatAt),
  signal: number(raw.signal),
  location: point(raw.location),
  registry: oneOf(raw.registry, ['active', 'blocked'], 'active'),
  flagged: raw.flagged === true,
  ...(product === 'vision' && {
    parts: Object.fromEntries(['camera', 'computer', 'antenna', 'power'].map((name) => [name, oneOf(raw.parts?.[name], PART, 'unknown')])),
    batteryPercent: percent(raw.batteryPercent),
    charging: typeof raw.charging === 'boolean' ? raw.charging : null,
  }),
});

export const toFence = (raw) => {
  if (!raw || typeof raw !== 'object') throw new StationDataError('not-found', 'fence is missing');
  return {
    outgoingKv: number(raw.outgoingKv),
    returnKv: number(raw.returnKv),
    breakDistanceM: number(raw.breakDistanceM),
    line: (Array.isArray(raw.line) ? raw.line : []).map((pair) => point({ lat: pair?.[0], lng: pair?.[1] })).filter(Boolean).map(({ lat, lng }) => [lat, lng]),
    sectors: (Array.isArray(raw.sectors) ? raw.sectors : []).map((row) => ({ id: id(row), name: text(row.name), status: oneOf(row.status, ['ok', 'warning', 'fault'], 'unknown') })),
  };
};

export const toOverview = (raw) => ({
  forests: list(raw?.forests, 'forests').map((row) => ({ id: id(row), name: text(row.name) })),
  openRepairs: number(raw.openRepairs),
  activeUsers: number(raw.activeUsers),
  storageUsedPercent: percent(raw.storageUsedPercent),
  cameras: tally(raw.cameras),
  nodes: tally(raw.nodes),
});

export const toEvent = (raw) => ({
  id: id(raw),
  product: oneOf(raw.product, ['vision', 'fence'], null),
  stationId: text(raw.stationId),
  forestName: text(raw.forestName),
  at: text(raw.at),
  title: text(raw.title),
  species: text(raw.species),
  confidence: percent(raw.confidence),
  breakDistanceM: number(raw.breakDistanceM),
  // FR-DSH-009 to 011: what happened, where, and the photo of an animal sighting.
  kind: oneOf(raw.kind, ['sighting', 'fence-breach', 'fence-touch', 'voltage-drop'], raw.product === 'vision' ? 'sighting' : 'fence-touch'),
  cameraId: text(raw.cameraId),
  nodeId: text(raw.nodeId),
  imageUrl: url(raw.imageUrl),
  // A sighting can be confirmed or corrected (FR-DET-007, 008): its detection, what the camera reported, and the answer so far.
  detectionId: text(raw.detectionId),
  originalSpecies: text(raw.originalSpecies) || text(raw.species),
  review: toReview(raw.review),
});

const CERTIFICATE = ['valid', 'expiring', 'expired', 'revoked', 'suspended', 'pending', 'none'];
const toCertificate = (raw) => ({ status: oneOf(raw?.status, CERTIFICATE, 'unknown'), expiresAt: text(raw?.expiresAt) });
const toRegistration = (raw) => ({ status: oneOf(raw?.status, ['registered', 'pending', 'failed', 'retired'], 'unknown'), at: text(raw?.at), certificate: toCertificate(raw?.certificate) });
export const toStations = (raw) => list(raw, 'stations').map(toStation);
export const toCameras = (raw) => list(raw, 'cameras').map(toCamera);
export const toAlerts = (raw) => list(raw, 'alerts').map(toAlert);
export const toEvents = (raw) => list(raw, 'events').map(toEvent).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
export const toRepairs = (raw) => list(raw, 'repairs').map((row) => ({
  id: id(row), product: oneOf(row.product, ['vision', 'fence'], null), stationId: text(row.stationId), forestName: text(row.forestName),
  hardware: oneOf(row.hardware, ['fence-node', 'camera-node'], null), unitId: text(row.unitId), title: text(row.title) || 'Repair',
  severity: oneOf(row.severity, ['high', 'medium', 'low'], null), status: oneOf(row.status, ['open', 'dispatched', 'in-progress', 'resolved'], 'unknown'),
  technician: text(row.technician), technicianPhone: text(row.technicianPhone), technicianTeam: text(row.technicianTeam),
  notes: text(row.notes), source: oneOf(row.source, ['flag', 'manual'], 'manual'), createdAt: text(row.createdAt), createdBy: text(row.createdBy), updatedAt: text(row.updatedAt),
}));
export const toRepair = (raw) => toRepairs([raw])[0];
export const toForests = (raw) => list(raw, 'forests').map((row) => ({ id: id(row), name: text(row.name), region: text(row.region), stationCount: number(row.stationCount) }));
// Device  { key, id, product, stationId, forestId, registry: 'new'|'active'|'blocked'|'removed'|'replaced', registeredAt, certificate, replacedBy,
//           certificateStatus (one of CERTIFICATE), certificateExpiresAt, connection: 'connected'|'disconnected'|'unknown', lastSeenAt, serial }
export const toDevices = (raw) => list(raw, 'devices').map((row) => ({
  key: text(row.key) || id(row), id: id(row), product: oneOf(row.product, ['vision', 'fence'], null), stationId: text(row.stationId), forestId: text(row.forestId), forestName: text(row.forestName),
  registry: oneOf(row.registry, ['new', 'active', 'blocked', 'removed', 'replaced'], 'active'), registeredAt: text(row.registeredAt), certificate: text(row.certificate), replacedBy: text(row.replacedBy),
  certificateStatus: oneOf(row.certificateStatus, CERTIFICATE, 'unknown'), certificateExpiresAt: text(row.certificateExpiresAt),
  connection: oneOf(row.connection, ['connected', 'disconnected'], 'unknown'), lastSeenAt: text(row.lastSeenAt), serial: text(row.serial),
}));
// Local onboarding at a base station (station application): what the station's collector reports about nodes it found.
// Onboarding { collector: { reachable, checkedAt }, devices: [{ id, product, serial, discoveredAt, step:
//   'discovered'|'authenticating'|'awaiting-cloud'|'registered'|'failed', certificateStatus, connection, lastSeenAt,
//   failure: { step (the step that failed), code, message, hint, at } | null }] }
const STEPS = ['discovered', 'authenticating', 'awaiting-cloud', 'registered', 'failed'];
export const toOnboarding = (raw) => ({
  collector: { reachable: raw?.collector?.reachable === true, checkedAt: text(raw?.collector?.checkedAt) },
  devices: list(raw?.devices, 'devices').map((row) => ({
    id: id(row), product: oneOf(row.product, ['vision', 'fence'], null), serial: text(row.serial), discoveredAt: text(row.discoveredAt),
    step: oneOf(row.step, STEPS, 'discovered'), certificateStatus: oneOf(row.certificateStatus, CERTIFICATE, 'unknown'),
    connection: oneOf(row.connection, ['connected', 'disconnected'], 'unknown'), lastSeenAt: text(row.lastSeenAt),
    failure: row.failure ? { step: oneOf(row.failure.step, STEPS, 'discovered'), code: text(row.failure.code), message: text(row.failure.message), hint: text(row.failure.hint), at: text(row.failure.at) } : null,
  })),
});
// Site settings (FR-SET-013 to 020): the values in force, the values waiting to apply, and how the last change went.
export const SITE_DEFAULTS = Object.freeze({ detectionSensitivity: 85, streamTimeoutMinutes: 5, streamQuality: '1080p', fenceTargetKv: 8.0, wireCutTriggerV: 500, onScreenAlerts: true });
export const toSiteSettings = (raw) => ({
  values: { ...SITE_DEFAULTS, ...(raw?.values || {}) },
  pending: raw?.pending ? { ...SITE_DEFAULTS, ...raw.values, ...raw.pending } : null,
  // FR-SET-013: Pending Sync, Applied, Apply Failed / Timed Out, or Queued (Station Offline)
  status: oneOf(raw?.status, ['pending', 'applied', 'failed', 'queued'], 'applied'),
  message: text(raw?.message), updatedAt: text(raw?.updatedAt), updatedBy: text(raw?.updatedBy),
});
export const toNodes = (raw, product) => list(raw, 'nodes').map(toNode(product));
export const toDetections = (raw) => ({ todayCount: number(raw?.todayCount), items: list(raw?.items, 'detections').map(toDetection) });
export const toStream = (raw) => {
  const streamUrl = url(raw?.streamUrl);
  if (!streamUrl) throw new StationDataError('invalid', 'No stream address was returned');
  return { streamUrl, tracks: Array.isArray(raw?.tracks) ? raw.tracks.map(toTrack).filter(Boolean) : [] };
};
