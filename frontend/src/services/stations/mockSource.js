// Sample data with the same functions and shapes as apiSource.js. Times are relative to now, so the demo never looks old.
import { StationDataError } from './errors.js';
import { toAlerts, toCameras, toDetections, toNodes, toStation, toStations, toStream } from './mappers.js';

const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const IMG = '/images/mock';
const CLIP = '/videos/tiger-forest-prototype.mp4';

/** Situations that can be previewed from the "Mock data" menu or with ?scenario=… in the address. */
export const SCENARIOS = [
  ['normal', 'Everything working'],
  ['partial', 'Some values missing'],
  ['empty', 'No records yet'],
  ['cameras-down', 'Camera data failing'],
  ['fence-down', 'Fence data failing'],
  ['offline', 'Base station offline'],
  ['down', 'Data service unreachable'],
];
export const currentScenario = () => {
  const value = new URLSearchParams(window.location.search).get('scenario');
  return SCENARIOS.some(([key]) => key === value) ? value : 'normal';
};

const system = { vpn: 'connected', bandwidthMbps: 1.4, lastUploadAt: ago(2), uptimeSeconds: 6 * 86400 + 11 * 3600 };
const stations = () => [
  { id: 'BS-PER-01', name: 'Periyar South 01', region: 'Periyar South', products: ['vision', 'fence'], status: 'online', lastSyncAt: ago(0), system: { ...system, lastUploadAt: ago(2) } },
  { id: 'BS-PER-02', name: 'Periyar North 02', region: 'Periyar North', products: ['vision'], status: 'online', lastSyncAt: ago(1), system: { ...system, lastUploadAt: ago(4), bandwidthMbps: 0.9 } },
  { id: 'BS-PER-03', name: 'Periyar East 03', region: 'Periyar East', products: ['fence'], status: 'online', lastSyncAt: ago(1), system: { ...system, lastUploadAt: ago(7), bandwidthMbps: 0.2 } },
  { id: 'BS-PER-04', name: 'Periyar West 04', region: 'Periyar West', products: ['vision', 'fence'], status: 'offline', lastSyncAt: ago(42), system: { vpn: 'disconnected', bandwidthMbps: null, lastUploadAt: ago(44), uptimeSeconds: null } },
];

const cameras = () => [
  { id: 'CAM-01', name: 'Waterhole Zone', status: 'online', live: true, tracking: true, streamUrl: CLIP, snapshotUrl: `${IMG}/tiger.webp`, snapshotAt: ago(1), signal: 3 },
  { id: 'CAM-02', name: 'North Trail', status: 'online', snapshotUrl: `${IMG}/north-trail.webp`, snapshotAt: ago(2), signal: 2 },
  { id: 'CAM-04', name: 'River Side', status: 'online', live: true, snapshotUrl: `${IMG}/river-side.webp`, snapshotAt: ago(1), signal: 3 },
  { id: 'CAM-07', name: 'Ridge Path', status: 'offline', lastSeenAt: ago(12), signal: 0 },
  { id: 'CAM-03', name: 'Salt Lick', status: 'online', snapshotUrl: `${IMG}/river-side.webp`, snapshotAt: ago(5), signal: 2 },
  { id: 'CAM-05', name: 'Bamboo Grove', status: 'online', snapshotAt: null, signal: 1 },
  { id: 'CAM-06', name: 'East Gate', status: 'online', snapshotUrl: `${IMG}/north-trail.webp`, snapshotAt: ago(3), signal: 3 },
  { id: 'CAM-08', name: 'Old Bridge', status: 'online', snapshotUrl: `${IMG}/river-side.webp`, snapshotAt: ago(8), signal: 2 },
  { id: 'CAM-09', name: 'Watchtower', status: 'online', snapshotUrl: `${IMG}/north-trail.webp`, snapshotAt: ago(6), signal: 3 },
  { id: 'CAM-10', name: 'South Clearing', status: 'online', snapshotUrl: `${IMG}/river-side.webp`, snapshotAt: ago(4), signal: 2 },
];
const detections = () => ({
  todayCount: 18,
  items: [
    { id: 'D-118', species: 'Tiger', confidence: 94, cameraId: 'CAM-01', detectedAt: ago(6), imageUrl: `${IMG}/tiger.webp` },
    { id: 'D-117', species: 'Wild boar', confidence: 88, cameraId: 'CAM-04', detectedAt: ago(20), imageUrl: null },
    { id: 'D-116', species: 'Deer', confidence: 91, cameraId: 'CAM-02', detectedAt: ago(39), imageUrl: null },
    { id: 'D-115', species: 'Elephant', confidence: 96, cameraId: 'CAM-08', detectedAt: ago(64), imageUrl: null },
    { id: 'D-114', species: 'Deer', confidence: 83, cameraId: 'CAM-06', detectedAt: ago(81), imageUrl: null },
  ],
});
const nodes = {
  vision: () => [
    { id: 'NODE-001', status: 'ok', lastHeartbeatAt: ago(0) },
    { id: 'NODE-002', status: 'ok', lastHeartbeatAt: ago(0) },
    { id: 'NODE-007', status: 'no-heartbeat', lastHeartbeatAt: ago(12) },
  ],
  fence: () => [
    { id: 'FENCE-001', status: 'ok', lastHeartbeatAt: ago(0), voltageKv: 7.8 },
    { id: 'FENCE-002', status: 'ok', lastHeartbeatAt: ago(0), voltageKv: 7.6 },
    { id: 'FENCE-004', status: 'antenna-weak', lastHeartbeatAt: ago(1), voltageKv: 7.1 },
    { id: 'FENCE-006', status: 'ok', lastHeartbeatAt: ago(0), voltageKv: 7.7 },
  ],
};
const alerts = () => [
  { id: 'A-31', product: 'vision', title: 'Tiger near waterhole', detail: 'CAM-01 · Waterhole Zone', severity: 'critical', active: true, createdAt: ago(6) },
  { id: 'A-30', product: 'fence', title: 'Fence antenna weak', detail: 'FENCE-004', severity: 'warning', active: true, createdAt: ago(18) },
];

const wait = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new StationDataError('network', 'Cancelled')); });
});

async function respond(signal, build) {
  const scenario = currentScenario();
  await wait(350 + Math.random() * 350, signal);
  if (scenario === 'down') throw new StationDataError('network');
  return build(scenario);
}
const find = (id) => {
  const raw = stations().find((item) => item.id === id);
  if (!raw) throw new StationDataError('not-found');
  return raw;
};
const isOffline = (id, scenario) => scenario === 'offline' || find(id).status === 'offline';

export const mockSource = {
  listStations: ({ signal } = {}) => respond(signal, () => toStations(stations())),

  getStation: (id, { signal } = {}) => respond(signal, (scenario) => {
    const raw = find(id);
    if (scenario === 'offline') Object.assign(raw, { status: 'offline', lastSyncAt: ago(42), system: { vpn: 'disconnected', lastUploadAt: ago(44) } });
    if (scenario === 'partial') Object.assign(raw, { lastSyncAt: null, system: { vpn: 'connected' } });
    return toStation(raw);
  }),

  getCameras: (id, { signal } = {}) => respond(signal, (scenario) => {
    if (scenario === 'cameras-down') throw new StationDataError('server');
    if (scenario === 'empty') return [];
    const rows = cameras().slice(0, id === 'BS-PER-02' ? 4 : 10);
    if (isOffline(id, scenario)) return toCameras(rows.map((row) => ({ ...row, status: 'offline', live: false, tracking: false, streamUrl: null, lastSeenAt: ago(42), signal: 0 })));
    if (scenario === 'partial') return toCameras(rows.map((row) => ({ ...row, snapshotUrl: null, snapshotAt: null, signal: null })));
    return toCameras(rows);
  }),

  getAlerts: (id, { signal } = {}) => respond(signal, (scenario) => toAlerts(scenario === 'empty' ? [] : alerts().filter((alert) => find(id).products.includes(alert.product)))),

  getDetections: (id, { signal } = {}) => respond(signal, (scenario) => {
    if (scenario === 'cameras-down') throw new StationDataError('timeout');
    if (scenario === 'empty') return { todayCount: 0, items: [] };
    const raw = detections();
    if (id === 'BS-PER-02') { raw.todayCount = 3; raw.items = raw.items.slice(0, 3); }
    if (scenario === 'partial') { raw.todayCount = null; raw.items = raw.items.map((row) => ({ ...row, confidence: null, detectedAt: null, imageUrl: null })); }
    return toDetections(raw);
  }),

  getNodes: (id, product, { signal } = {}) => respond(signal, (scenario) => {
    if (scenario === `${product}-down`) throw new StationDataError('server');
    if (scenario === 'empty') return [];
    const rows = nodes[product]();
    if (isOffline(id, scenario)) return toNodes(rows.map((row) => ({ ...row, status: 'no-heartbeat', lastHeartbeatAt: ago(42), voltageKv: null })), product);
    if (scenario === 'partial') return toNodes(rows.map((row) => ({ id: row.id })), product);
    return toNodes(rows, product);
  }),

  // CAM-05 always fails, so the "stream could not start" state can be seen.
  startStream: (id, cameraId, { signal } = {}) => respond(signal, () => {
    if (cameraId === 'CAM-05') throw new StationDataError('timeout');
    return toStream({ streamUrl: CLIP });
  }),
};
