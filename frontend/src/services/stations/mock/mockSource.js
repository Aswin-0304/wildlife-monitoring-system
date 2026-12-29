// Sample data with the same functions and shapes as apiSource.js. Names are deliberately neutral ("Sample Forest A"), so
// nobody can mistake them for a real place. Totals are counted from the same records, so every screen agrees.
import { StationDataError, kindForStatus } from '../errors.js';
import { SITE_DEFAULTS, toAlerts, toCameras, toDetections, toDevices, toEvents, toFence, toNodes, toForests, toOnboarding, toOverview, toRepair, toRepairs, toSiteSettings, toStation, toStations, toStream } from '../mappers.js';
import { fleetApi } from '../../../api.js';
import { resetStore, save, seedNewDevices, store } from './mockStore.js';

export { hasChanges as hasMockChanges } from './mockStore.js';
export const resetMockChanges = resetStore;

const OPENED = Date.now();
const minutes = (count) => count * 60000;
/** Always this long ago, for things that keep refreshing. */
const ago = (count) => new Date(Date.now() - minutes(count)).toISOString();
/** Happened this long before the page was opened, and gets older from there. */
const before = (count) => new Date(OPENED - minutes(count)).toISOString();
const IMG = '/images/wildlife';
const CLIP = '/videos/tiger-forest-prototype.mp4';

/** Situations that can be previewed from the "Mock data" menu or with ?scenario=… in the address. */
export const SCENARIOS = [
  ['normal', 'Everyday situation'],
  ['wire-cut', 'Fence wire cut'],
  ['calm', 'No active alerts'],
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

const forestList = () => store().forests;
// null: every forest (the Executive Admin). Otherwise the forests assigned to the signed-in account.
let viewerForests = null, viewerName = 'you';
export const setMockViewer = (forests, name) => {
  viewerForests = forests; if (name) viewerName = name;
  if (name && fleet.user !== name) { fleet = { user: name, at: 0, loading: null }; syncFleet().catch(() => { /* reported by the next read */ }); }
};
const seesAll = () => viewerForests === null;

// Forests, station moves, device lifecycle and detection reviews are saved on the server, so every user sees the same
// records; the stations' readings stay sample data. They are loaded once per account and again when older than 15 s.
let fleet = { user: null, at: 0, loading: null };
const toStationError = (error) => error instanceof StationDataError ? error
  : new StationDataError([400, 409].includes(error?.status) ? 'invalid' : error?.kind || (error?.status ? kindForStatus(error.status) : 'network'), error?.message);
function applyFleet({ forests, placements, devices, reviews }) {
  const state = store();
  state.forests = forests.map(({ id, name, region }) => ({ id, name, region: region || null }));
  state.stationForest = { ...placements };
  state.devices = {};
  const fresh = new Map(seedNewDevices().map((row) => [row.id, { ...row, forestId: null }]));
  for (const row of devices) {
    if (row.key.startsWith('new/')) {
      if (row.registry === 'removed') fresh.delete(row.deviceId);
      else fresh.set(row.deviceId, { id: row.deviceId, product: row.product || fresh.get(row.deviceId)?.product || 'vision', stationId: row.stationId,
        registry: row.registry, replacedBy: row.replacedBy || null, forestId: row.registry === 'new' ? null : row.forestId, registeredAt: fresh.get(row.deviceId)?.registeredAt || row.updatedAt });
    } else if (row.registry !== 'active') state.devices[row.key] = { registry: row.registry, replacedBy: row.replacedBy || null, at: row.updatedAt };
  }
  state.newDevices = [...fresh.values()];
  state.reviews = Object.fromEntries(reviews.map((row) => [row.detectionId, { status: row.status, species: row.species, by: row.reviewedBy, at: row.reviewedAt }]));
}
async function syncFleet(force = false) {
  const own = fleet;   // replaced when another account signs in; an answer for the old one is then dropped
  if (!own.user) return;
  if (!force && Date.now() - own.at < 15000) { await own.loading; return; }
  // A load that began before a save may miss that save: after a save, wait for it and load again.
  if (force && own.loading) await own.loading.catch(() => { /* loaded again below */ });
  if (own.loading) { await own.loading; return; }
  own.loading = Promise.all([fleetApi.forests(), fleetApi.placements(), fleetApi.devices(), fleetApi.reviews()])
    .then(([forests, placements, devices, reviews]) => { if (fleet === own) { applyFleet({ forests, placements, devices, reviews }); own.at = Date.now(); } })
    .catch((error) => { if (!own.at) throw toStationError(error); if (force) own.at = 1; })   // keep the last records when a refresh fails; after a save, try again at the next read
    .finally(() => { own.loading = null; });
  await own.loading;
}
/** Sends one change to the server, then reloads the shared records so this screen shows what was saved. */
async function saveOnServer(send) {
  try { const saved = await send(); await syncFleet(true); return saved; }
  catch (error) { throw toStationError(error); }
}

const STATIONS = [
  { id: 'SAMPLE-A1', name: 'Forest A, station 1', forestId: 'F-A', products: ['vision', 'fence'], signal: 3, at: [11.732, 76.421], cameras: 8, fenceNodes: 5, up: 2.6, days: 3.2, storage: 46, temp: 41 },
  { id: 'SAMPLE-A2', name: 'Forest A, station 2', forestId: 'F-A', products: ['vision'], signal: 2, at: [11.781, 76.497], cameras: 4, fenceNodes: 0, up: 1.1, days: 9.6, storage: 63, temp: 44 },
  { id: 'SAMPLE-B1', name: 'Forest B, station 1', forestId: 'F-B', products: ['fence'], signal: 3, at: [11.612, 76.283], cameras: 0, fenceNodes: 5, up: 0.4, days: 21.1, storage: 12, temp: 38 },
  { id: 'SAMPLE-B2', name: 'Forest B, station 2', forestId: 'F-B', products: ['vision', 'fence'], signal: 3, at: [11.566, 76.352], cameras: 5, fenceNodes: 4, up: 0.8, days: 1.5, storage: 71, temp: 39, offline: true },
  { id: 'SAMPLE-C1', name: 'Forest C, station 1', forestId: 'F-C', products: ['vision', 'fence'], signal: 2, at: [11.905, 76.31], cameras: 5, fenceNodes: 4, up: 1.9, days: 5.4, storage: 38, temp: 40 },
  // Installed but not registered with the cloud yet: it has no certificate and sends no data (fleet provisioning).
  { id: 'SAMPLE-C2', name: 'Forest C, station 2', forestId: 'F-C', products: ['vision'], signal: 0, at: [11.948, 76.362], cameras: 0, fenceNodes: 0, up: 0, days: 0, storage: 0, temp: 0, pending: true },
];
const days = (count) => new Date(OPENED + count * 86400000).toISOString();
// Registration with the cloud and the station's certificate: status and dates only, never certificate contents.
const REGISTRATION = {
  'SAMPLE-A1': { status: 'registered', at: before(60 * 24 * 120), certificate: { status: 'valid', expiresAt: days(245) } },
  'SAMPLE-A2': { status: 'registered', at: before(60 * 24 * 353), certificate: { status: 'expiring', expiresAt: days(12) } },
  'SAMPLE-B1': { status: 'registered', at: before(60 * 24 * 65), certificate: { status: 'valid', expiresAt: days(300) } },
  'SAMPLE-B2': { status: 'registered', at: before(60 * 24 * 185), certificate: { status: 'valid', expiresAt: days(180) } },
  'SAMPLE-C1': { status: 'registered', at: before(60 * 24 * 90), certificate: { status: 'valid', expiresAt: days(275) } },
  'SAMPLE-C2': { status: 'pending', at: before(95), certificate: { status: 'none', expiresAt: null } },
};
// The server names only the stations of this person's forests: one it leaves out was moved away, or was never theirs.
const forestOf = (station) => store().stationForest[station.id] || (seesAll() ? station.forestId : null);
const forestName = (station) => forestList().find((forest) => forest.id === forestOf(station))?.name || forestOf(station);
const visible = () => STATIONS.filter((station) => seesAll() || viewerForests.includes(forestOf(station)));
const siteValues = (station) => ({ ...SITE_DEFAULTS, ...(store().siteSettings[station.id]?.values || {}) });
const isOffline = (station, scenario) => (Boolean(station.offline) && scenario !== 'calm') || scenario === 'offline';

const rawStation = (station, scenario) => {
  if (station.pending) return { id: station.id, name: station.name, forestId: forestOf(station), forestName: forestName(station), products: station.products, status: 'unknown',
    signal: null, lastSyncAt: null, location: { lat: station.at[0], lng: station.at[1] }, registration: REGISTRATION[station.id], system: {} };
  const offline = isOffline(station, scenario), partial = scenario === 'partial';
  return {
    id: station.id, name: station.name, forestId: forestOf(station), forestName: forestName(station), products: station.products,
    status: offline ? 'offline' : 'online', signal: offline ? 0 : partial ? null : station.signal, lastSyncAt: partial ? null : ago(offline ? 42 : 0),
    location: { lat: station.at[0], lng: station.at[1] }, registration: REGISTRATION[station.id],
    system: {
      network: offline ? 'disconnected' : station.signal < 3 ? 'weak' : 'connected', uploadMbps: offline || partial ? null : station.up,
      uptimeSeconds: offline || partial ? null : station.days * 86400, storageUsedPercent: partial ? null : station.storage, temperatureC: offline || partial ? null : station.temp,
    },
  };
};

/** Spots spread around a station, about 1 to 2 km out. */
const around = (station, index, count, radius) => {
  const turn = (index / count) * 2 * Math.PI + 0.4, reach = radius * (0.82 + 0.18 * Math.cos(index * 2.3));
  return { lat: station.at[0] + reach * Math.sin(turn), lng: station.at[1] + reach * 1.15 * Math.cos(turn) };
};
const two = (value) => String(value + 1).padStart(2, '0');
const PICTURES = ['tiger', 'north-trail', 'river-side', null, 'river-side', 'north-trail', 'river-side', 'north-trail'];
// Where the animals are in the sample pictures, as the AI model would report them.
const PICTURE_BOXES = {
  tiger: [{ species: 'Tiger', confidence: 93, box: { x: 0.39, y: 0.12, w: 0.57, h: 0.88 } }],
  'river-side': [{ species: 'Tiger', confidence: 78, box: { x: 0.135, y: 0.59, w: 0.09, h: 0.055 } }],
};
// The tiger in the sample clip, every 2 seconds: [seconds, x, y, w, h]. The page moves the box smoothly in between.
const CLIP_TIGER = [[0, 0.47, 0.34, 0.09, 0.15], [2, 0.47, 0.40, 0.07, 0.17], [4, 0.40, 0.48, 0.10, 0.21], [6, 0.41, 0.47, 0.18, 0.31],
  [8, 0.41, 0.49, 0.22, 0.26], [10, 0.38, 0.46, 0.22, 0.21], [12, 0.16, 0.45, 0.28, 0.28], [14, 0.12, 0.46, 0.30, 0.29], [16, 0.27, 0.38, 0.33, 0.37],
  [18, 0.30, 0.31, 0.35, 0.40], [20, 0.20, 0.36, 0.27, 0.37], [22, 0.29, 0.40, 0.24, 0.39], [24, 0.21, 0.30, 0.36, 0.45], [26, 0.21, 0.34, 0.46, 0.64],
  [28, 0.07, 0.28, 0.59, 0.63], [30, 0.12, 0.22, 0.70, 0.61], [32, 0.30, 0.21, 0.50, 0.60], [34, 0.38, 0.09, 0.55, 0.60]];
const CLIP_TRACKS = [{ species: 'Tiger', confidence: 91, frames: CLIP_TIGER.map(([t, x, y, w, h]) => ({ t, x, y, w, h })) }];
const deadCamera = (station, index) => station.cameras > 4 && index === 3;

const rawCameras = (station, scenario) => Array.from({ length: station.cameras }, (_, i) => {
  const down = isOffline(station, scenario) || deadCamera(station, i), picture = scenario === 'partial' ? null : PICTURES[i];
  return {
    id: `CAM-${two(i)}`, name: `Sample spot ${i + 1}`, status: down ? 'offline' : 'online', live: false, location: around(station, i, station.cameras, 0.011),
    signal: down ? 0 : scenario === 'partial' ? null : [3, 2, 3, 0, 1, 3, 2, 3][i], snapshotUrl: down || !picture ? null : `${IMG}/${picture}.webp`, snapshotAt: down || !picture ? null : ago(i + 1), snapshotBoxes: down || !picture ? [] : PICTURE_BOXES[picture] || [], lastSeenAt: down ? ago(isOffline(station, scenario) ? 42 : 25) : null,
  };
});
/** Removed and replaced devices leave the station; blocked ones stay, marked (FR-REG-002). Open flags show on the node (FR-DEV-013). */
const overlay = (station, nodes) => nodes.filter((node) => !['removed', 'replaced'].includes(store().devices[`${station.id}/${node.id}`]?.registry))
  .map((node) => ({ ...node, registry: store().devices[`${station.id}/${node.id}`]?.registry === 'blocked' ? 'blocked' : 'active',
    flagged: store().repairs.some((row) => row.stationId === station.id && row.unitId === node.id && row.source === 'flag' && row.status !== 'resolved') }));
const rawVisionNodes = (station, scenario) => overlay(station, rawCameras(station, scenario).map((camera, i) => {
  const base = { id: `VN-${two(i)}`, location: camera.location };
  if (scenario === 'partial') return base;
  if (isOffline(station, scenario)) return { ...base, status: 'not-responding', signal: 0, lastHeartbeatAt: ago(42) };
  const failed = deadCamera(station, i), low = i === 4, weak = camera.signal === 1;
  return {
    ...base, status: weak ? 'weak-signal' : 'ok', signal: failed ? 2 : camera.signal, lastHeartbeatAt: ago(0), batteryPercent: low ? 17 : 94 - i * 6, charging: !low && i !== 6,
    parts: { camera: failed ? 'failed' : 'ok', computer: 'ok', antenna: weak ? 'warning' : 'ok', power: low ? 'warning' : 'ok' },
  };
}));
const cut = (station, scenario) => scenario === 'wire-cut' && station.id === 'SAMPLE-A1';
const rawFenceNodes = (station, scenario) => overlay(station, rawFenceNodesBare(station, scenario));
const rawFenceNodesBare = (station, scenario) => Array.from({ length: station.fenceNodes }, (_, i) => {
  const base = { id: `FN-${two(i)}`, location: around(station, i, station.fenceNodes, 0.02) };
  if (scenario === 'partial') return base;
  if (isOffline(station, scenario)) return { ...base, status: 'not-responding', signal: 0, lastHeartbeatAt: ago(42) };
  if (cut(station, scenario) && i === 1) return { ...base, status: 'not-responding', signal: 0, lastHeartbeatAt: before(3) };
  return { ...base, status: i === 2 ? 'weak-signal' : 'ok', signal: i === 2 ? 1 : 3, lastHeartbeatAt: ago(0) };
});
const rawFence = (station, scenario) => {
  const points = rawFenceNodesBare(station, scenario).map(({ location }) => [location.lat, location.lng]), line = [...points, points[0]];
  const names = ['North', 'East', 'South', 'West'];
  if (scenario === 'partial' || isOffline(station, scenario)) return { line, sectors: names.map((name, i) => ({ id: `S${i + 1}`, name: `${name} sector` })) };
  const broken = cut(station, scenario);
  return { outgoingKv: broken ? 6.2 : 8.1, returnKv: broken ? 0.9 : 7.8, breakDistanceM: broken ? 640 : null, line, sectors: names.map((name, i) => ({ id: `S${i + 1}`, name: `${name} sector`, status: i === 1 && broken ? 'fault' : i === 2 ? 'warning' : 'ok' })) };
};

const SIGHTINGS = [['Tiger', 93, 0, 2], ['Wild boar', 87, 2, 17], ['Sambar deer', 90, 1, 36], ['Elephant', 97, 5, 58], ['Sambar deer', 82, 4, 77], ['Gaur', 89, 6, 103]];
const rawDetections = (station, scenario) => {
  const items = SIGHTINGS.filter(([, , camera]) => camera < station.cameras).map(([species, confidence, camera, when], i) => ({
    id: `${station.id}-D${i + 1}`, species, confidence: scenario === 'partial' ? null : confidence, cameraId: `CAM-${two(camera)}`, detectedAt: scenario === 'partial' ? null : before(when + STATIONS.indexOf(station) * 11), imageUrl: scenario === 'partial' ? null : `${IMG}/${PICTURES[camera] || 'tiger'}.webp`, review: store().reviews[`${station.id}-D${i + 1}`] || null,
  }));
  return { todayCount: scenario === 'partial' ? null : items.filter((item) => Date.parse(item.detectedAt) >= new Date().setHours(0, 0, 0, 0)).length, items };
};
const rawAlerts = (station, scenario) => {
  if (scenario === 'calm' || scenario === 'empty') return [];
  const from = { stationId: station.id, forestName: forestName(station), active: true }, rows = [];
  if (cut(station, scenario)) rows.push({ ...from, id: `${station.id}-cut`, product: 'fence', severity: 'critical', title: 'Fence wire cut', detail: 'East sector, 640 m from the station', createdAt: before(3) });
  if (isOffline(station, scenario)) rows.push({ ...from, id: `${station.id}-off`, product: null, severity: 'critical', title: 'Base station offline', detail: 'No data received', createdAt: before(42) });
  else {
    const fence = station.fenceNodes && !cut(station, scenario) && scenario !== 'partial' ? rawFence(station, scenario) : null, drop = fence ? Math.round((fence.outgoingKv - fence.returnKv) * 1000) : 0;
    if (fence && drop >= siteValues(station).wireCutTriggerV) rows.push({ ...from, id: `${station.id}-drop`, product: 'fence', severity: 'critical', title: 'Fence voltage dropped', detail: `${drop} V drop, at or above the ${siteValues(station).wireCutTriggerV} V trigger`, createdAt: before(1) });
    if (station.fenceNodes) rows.push({ ...from, id: `${station.id}-weak`, product: 'fence', severity: 'warning', title: 'Fence node has a weak signal', detail: 'FN-03', createdAt: before(19) });
    if (station.cameras > 4) rows.push({ ...from, id: `${station.id}-cam`, product: 'vision', severity: 'warning', title: 'Camera has failed', detail: 'CAM-04', createdAt: before(25) });
  }
  return rows;
};
// FR-DSH-008 to 011 and FR-HIS-001: two weeks of history, camera sightings with their photo and fence events with distance.
const HISTORY_SPECIES = ['Elephant', 'Sambar deer', 'Wild boar', 'Gaur', 'Tiger', 'Leopard', 'Spotted deer', 'Sloth bear'];
const pastDetections = (station) => {
  const n = STATIONS.indexOf(station);
  return station.cameras ? Array.from({ length: 14 }, (_, day) => [0, 1].slice(0, 1 + ((day + n) % 2)).map((k) => {
    const camera = (day * 3 + k + n) % station.cameras, id = `${station.id}-H${day}-${k}`;
    return { id, species: HISTORY_SPECIES[(day * 2 + k + n) % HISTORY_SPECIES.length], confidence: 78 + ((day * 7 + k * 5 + n) % 20), cameraId: `CAM-${two(camera)}`,
      imageUrl: `${IMG}/${PICTURES[camera] || 'tiger'}.webp`, detectedAt: before((day + 1) * 1440 + k * 310 + n * 47), review: store().reviews[id] || null };
  })).flat() : [];
};
const rawEvents = (scenario) => (scenario === 'empty' ? [] : visible().filter((station) => !isOffline(station, scenario)).flatMap((station) => {
  const from = { stationId: station.id, forestName: forestName(station) }, n = STATIONS.indexOf(station);
  const fencePast = station.fenceNodes ? Array.from({ length: 5 }, (_, i) => (i % 2
    ? { ...from, id: `E-${station.id}-F${i}`, product: 'fence', kind: 'fence-breach', title: 'Wire break found', breakDistanceM: 180 + i * 95 + n * 30, nodeId: `FN-${two(i % station.fenceNodes)}`, at: before((i * 3 + 2) * 1440 + n * 60) }
    : { ...from, id: `E-${station.id}-F${i}`, product: 'fence', kind: 'fence-touch', title: 'Animal touched the fence', nodeId: `FN-${two(i % station.fenceNodes)}`, at: before((i * 3 + 1) * 1440 + n * 90) })) : [];
  return [
    ...[...rawDetections(station, scenario).items, ...pastDetections(station)].map((row) => ({ ...from, id: `E-${row.id}`, detectionId: row.id, product: 'vision', kind: 'sighting', species: row.review?.status === 'corrected' ? row.review.species : row.species, originalSpecies: row.species, review: row.review, confidence: row.confidence, cameraId: row.cameraId, imageUrl: row.imageUrl, at: row.detectedAt })),
    ...(station.fenceNodes ? [{ ...from, id: `E-${station.id}-touch`, product: 'fence', kind: 'fence-touch', title: 'Animal touched the fence', nodeId: 'FN-02', at: before(48 + n * 9) }] : []),
    ...(cut(station, scenario) ? [{ ...from, id: `E-${station.id}-cut`, product: 'fence', kind: 'fence-breach', title: 'Wire cut', breakDistanceM: 640, nodeId: 'FN-02', at: before(3) }] : []),
    ...fencePast,
  ];
}));

const withForest = (row) => { const station = STATIONS.find((item) => item.id === row.stationId); return { ...row, forestName: station ? forestName(station) : null }; };
const repairsInView = () => store().repairs.filter((row) => visible().some((station) => station.id === row.stationId));

const wait = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new StationDataError('network', 'Cancelled')); });
});
async function respond(signal, build) {
  const scenario = currentScenario();
  await Promise.all([wait(300 + Math.random() * 300, signal), syncFleet()]);
  if (scenario === 'down') throw new StationDataError('network');
  return build(scenario);
}
const find = (id) => {
  const station = STATIONS.find((item) => item.id === id);
  if (!station) throw new StationDataError('not-found');
  if (!visible().includes(station)) throw new StationDataError('forbidden');
  return station;
};
/** A neutral, made-up hardware serial number (printed on the device label; not a secret). */
const serialOf = (deviceId, station) => `${deviceId.startsWith('FN-') ? 'ZF-N1' : 'ZV-N2'}-${String((STATIONS.indexOf(station) + 1) * 1000 + [...deviceId].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 997).padStart(5, '0')}`;
/** Connection and certificate of a known device, as the cloud sees them. */
const deviceHealth = (station, node, mark, scenario) => {
  const gone = ['removed', 'replaced'].includes(mark?.registry), offline = isOffline(station, scenario);
  return { serial: serialOf(node.id, station), certificateStatus: gone ? 'revoked' : mark?.registry === 'blocked' ? 'suspended' : station.id === 'SAMPLE-A2' && node.id === 'VN-01' ? 'expiring' : 'valid',
    certificateExpiresAt: gone ? null : days(station.id === 'SAMPLE-A2' && node.id === 'VN-01' ? 9 : 200), connection: gone || offline ? 'disconnected' : 'connected', lastSeenAt: gone ? mark.at : ago(offline ? 42 : 0) };
};
const count = (rows, ok) => ({ online: rows.filter(ok).length, total: rows.length });

export const mockSource = {
  getOverview: ({ signal } = {}) => respond(signal, (scenario) => {
    if (!seesAll()) throw new StationDataError('forbidden');
    if (scenario === 'empty') return toOverview({ forests: [], openRepairs: 0, activeUsers: 1 });
    const nodes = STATIONS.flatMap((station) => [...rawVisionNodes(station, scenario), ...rawFenceNodes(station, scenario)]);
    const partial = scenario === 'partial';
    return toOverview({
      forests: forestList(), openRepairs: partial ? null : store().repairs.filter((row) => row.status !== 'resolved').length, activeUsers: partial ? null : 12, storageUsedPercent: partial ? null : STATIONS.reduce((sum, station) => sum + station.storage, 0) / STATIONS.length,
      cameras: count(STATIONS.flatMap((station) => rawCameras(station, scenario)), (row) => row.status === 'online'), nodes: partial ? null : count(nodes, (row) => row.status !== 'not-responding'),
    });
  }),
  getAllAlerts: ({ signal } = {}) => respond(signal, (scenario) => toAlerts(visible().flatMap((station) => rawAlerts(station, scenario)))),
  getEvents: ({ signal } = {}) => respond(signal, (scenario) => toEvents(rawEvents(scenario))),

  getRepairs: ({ signal } = {}) => respond(signal, (scenario) => toRepairs(scenario === 'empty' ? [] : repairsInView().map(withForest))),

  getForests: ({ signal } = {}) => respond(signal, () => toForests(forestList().filter((forest) => seesAll() || viewerForests.includes(forest.id)).map((forest) => ({ ...forest, stationCount: STATIONS.filter((station) => forestOf(station) === forest.id).length })))),
  listStations: ({ signal } = {}) => respond(signal, (scenario) => toStations(scenario === 'empty' ? [] : visible().map((station) => rawStation(station, scenario)))),
  getStation: (id, { signal } = {}) => respond(signal, (scenario) => toStation(rawStation(find(id), scenario))),
  getCameras: (id, { signal } = {}) => respond(signal, (scenario) => {
    if (scenario === 'cameras-down') throw new StationDataError('server');
    return toCameras(scenario === 'empty' ? [] : rawCameras(find(id), scenario));
  }),
  getAlerts: (id, { signal } = {}) => respond(signal, (scenario) => toAlerts(rawAlerts(find(id), scenario))),
  getDetections: (id, { signal } = {}) => respond(signal, (scenario) => {
    if (scenario === 'cameras-down') throw new StationDataError('timeout');
    return toDetections(scenario === 'empty' ? { todayCount: 0, items: [] } : rawDetections(find(id), scenario));
  }),
  getFence: (id, { signal } = {}) => respond(signal, (scenario) => {
    if (scenario === 'fence-down') throw new StationDataError('server');
    return toFence(scenario === 'empty' ? {} : rawFence(find(id), scenario));
  }),
  getNodes: (id, product, { signal } = {}) => respond(signal, (scenario) => {
    if (scenario === (product === 'fence' ? 'fence-down' : 'cameras-down')) throw new StationDataError('server');
    if (scenario === 'empty') return [];
    return toNodes((product === 'fence' ? rawFenceNodes : rawVisionNodes)(find(id), scenario), product);
  }),

  // CAM-05 always fails, so the "stream could not start" state can be seen.
  startStream: (id, cameraId, { signal } = {}) => respond(signal, () => {
    if (cameraId === 'CAM-05') throw new StationDataError('timeout');
    return toStream({ streamUrl: CLIP, tracks: CLIP_TRACKS });
  }),
  stopStream: () => Promise.resolve(null),

  // ---- Changes. Each returns the changed record; the screens report them to the Audit Log. ----

  // FR-DET-007/008: Confirm or Wrong Species, recorded on the server against the detection (Executive Admin only).
  reviewDetection: async (id, detectionId, { action, species }, { signal } = {}) => {
    await syncFleet();
    const station = find(id), item = [...rawDetections(station, 'normal').items, ...pastDetections(station)].find((row) => row.id === detectionId);
    if (!item) throw new StationDataError('not-found');
    await wait(150, signal);
    await saveOnServer(() => fleetApi.review(detectionId, { stationId: station.id, forestId: forestOf(station), action: action === 'confirm' ? 'confirm' : 'correct',
      species: action === 'confirm' ? undefined : String(species || '').trim(), originalSpecies: item.species }));
    return toDetections({ todayCount: null, items: [{ ...item, review: store().reviews[detectionId] || null }] }).items[0];
  },

  // Repairs (FR-DEV-017 to 030)
  createRepair: (fields, { signal } = {}) => change(signal, () => {
    const station = find(fields.stationId), now = new Date().toISOString();
    const row = { id: `R-${String(store().nextRepair++).padStart(3, '0')}`, stationId: station.id, product: fields.product, hardware: fields.product === 'fence' ? 'fence-node' : 'camera-node',
      unitId: fields.unitId || null, title: fields.title, severity: fields.severity, status: 'open', technician: null, notes: fields.notes || null, source: fields.source || 'manual', createdAt: now, createdBy: viewerName, updatedAt: now };
    store().repairs.unshift(row); save();
    return toRepair(withForest(row));
  }),
  updateRepair: (repairId, fields, { signal } = {}) => change(signal, () => {
    const row = repairsInView().find((item) => item.id === repairId);
    if (!row) throw new StationDataError('not-found');
    Object.assign(row, fields, { updatedAt: new Date().toISOString() }); save();
    return toRepair(withForest(row));
  }),
  // FR-DEV-013: Flag to Site makes an inspection request for the node.
  flagNode: (id, nodeId, product, note, { signal } = {}) => change(signal, () => {
    const station = find(id), now = new Date().toISOString();
    if (store().repairs.some((row) => row.stationId === id && row.unitId === nodeId && row.source === 'flag' && row.status !== 'resolved')) throw new StationDataError('invalid', 'This node is already flagged');
    const row = { id: `R-${String(store().nextRepair++).padStart(3, '0')}`, stationId: station.id, product, hardware: product === 'fence' ? 'fence-node' : 'camera-node', unitId: nodeId,
      title: 'Field inspection requested', severity: 'medium', status: 'open', technician: null, notes: note || null, source: 'flag', createdAt: now, createdBy: viewerName, updatedAt: now };
    store().repairs.unshift(row); save();
    return toRepair(withForest(row));
  }),

  // Devices (FR-REG-001, 002)
  listDevices: ({ signal } = {}) => respond(signal, (scenario) => {
    const known = visible().flatMap((station) => [...rawCameras(station, scenario).map((_, i) => ({ id: `VN-${two(i)}`, product: 'vision' })), ...Array.from({ length: station.fenceNodes }, (_, i) => ({ id: `FN-${two(i)}`, product: 'fence' }))]
      .map((node) => { const mark = store().devices[`${station.id}/${node.id}`]; return { ...node, key: `${station.id}/${node.id}`, stationId: station.id, forestId: forestOf(station), forestName: forestName(station), registry: mark?.registry || 'active', replacedBy: mark?.replacedBy || null, certificate: 'Issued', registeredAt: before(60 * 24 * 40), ...deviceHealth(station, node, mark, scenario) }; }));
    const fresh = store().newDevices.filter((row) => visible().some((station) => station.id === row.stationId)).map((row) => { const station = STATIONS.find((item) => item.id === row.stationId);
      return { ...row, key: `new/${row.id}`, forestId: row.forestId || null, forestName: row.forestId ? forestName(station) : null, registry: row.registry || 'new', replacedBy: row.replacedBy || null, certificate: 'Issued',
        certificateStatus: 'valid', certificateExpiresAt: days(365), connection: isOffline(station, scenario) ? 'disconnected' : 'connected', lastSeenAt: ago(isOffline(station, scenario) ? 42 : 1), serial: serialOf(row.id, station) }; });
    return toDevices([...fresh, ...known]);
  }),
  // What the station's collector reports about nodes it found and is registering (station application). Sample only:
  // the local onboarding API between the station application and the collector has not been defined yet.
  getOnboarding: (id, { signal } = {}) => respond(signal, (scenario) => {
    const station = find(id), offline = isOffline(station, scenario) || station.pending;
    const settled = [...rawVisionNodes(station, scenario), ...rawFenceNodes(station, scenario)].map((node) => ({ id: node.id, product: node.id.startsWith('FN-') ? 'fence' : 'vision',
      serial: serialOf(node.id, station), discoveredAt: before(60 * 24 * 40), step: 'registered', certificateStatus: node.registry === 'blocked' ? 'suspended' : 'valid',
      connection: node.status === 'not-responding' || offline ? 'disconnected' : 'connected', lastSeenAt: node.lastHeartbeatAt || null }));
    const next = (product) => `${product === 'fence' ? 'FN' : 'VN'}-${two(product === 'fence' ? station.fenceNodes : station.cameras)}`;
    const found = scenario === 'empty' ? [] : station.products.flatMap((product) => product === 'vision' ? [
      { id: next('vision'), product, serial: serialOf(next('vision'), station), discoveredAt: ago(2), step: 'authenticating', certificateStatus: 'none', connection: 'connected', lastSeenAt: ago(0) },
      { id: `VN-${two(station.cameras + 1)}`, product, serial: 'ZV-N2-77310', discoveredAt: ago(38), step: 'failed', certificateStatus: 'none', connection: 'connected', lastSeenAt: ago(1),
        failure: { step: 'awaiting-cloud', code: 'CLOUD_REJECTED', message: 'The cloud did not accept the registration request.', hint: 'This serial number is not on the list of devices expected at this station. Check the label on the device, then ask an administrator to add it in the cloud.', at: ago(36) } },
    ] : [
      { id: next('fence'), product, serial: serialOf(next('fence'), station), discoveredAt: ago(6), step: 'awaiting-cloud', certificateStatus: 'pending', connection: 'connected', lastSeenAt: ago(0) },
      { id: `FN-${two(station.fenceNodes + 1)}`, product, serial: 'ZF-N1-20551', discoveredAt: ago(55), step: 'failed', certificateStatus: 'none', connection: 'disconnected', lastSeenAt: ago(51),
        failure: { step: 'authenticating', code: 'AUTH_TIMEOUT', message: 'The node did not answer the authentication check within 30 seconds.', hint: 'Check that the node is powered and within radio range of the base station, then restart it. Registration starts again on its own.', at: ago(50) } },
    ]);
    return toOnboarding({ collector: { reachable: !offline, checkedAt: ago(offline ? 42 : 0) }, devices: offline ? settled : [...found, ...settled] });
  }),
  // A new node is placed in the forest of the station it connected through.
  assignDevice: async (key, { signal } = {}) => {
    await syncFleet();
    const row = store().newDevices.find((item) => `new/${item.id}` === key);
    if (!row) throw new StationDataError('not-found');
    const station = find(row.stationId);
    await wait(150, signal);
    await saveOnServer(() => fleetApi.setDevice({ key, stationId: station.id, forestId: forestOf(station), product: row.product, registry: 'active' }));
    return { ...row, forestId: forestOf(station), forestName: forestName(station) };
  },
  setDevice: async (key, registry, replacedBy, { signal } = {}) => {
    await syncFleet();
    const fresh = key.startsWith('new/') ? store().newDevices.find((item) => `new/${item.id}` === key) : null;
    if (key.startsWith('new/') && !fresh) throw new StationDataError('not-found');
    if (fresh && !fresh.forestId && registry !== 'removed') throw new StationDataError('invalid', 'Place the new device in a forest first');
    const station = find(fresh ? fresh.stationId : key.split('/')[0]);
    await wait(150, signal);
    await saveOnServer(() => fleetApi.setDevice({ key, stationId: station.id, forestId: forestOf(station), product: fresh?.product || (key.includes('/FN-') ? 'fence' : 'vision'),
      registry, replacedBy: replacedBy || undefined }));
    return { key, registry };
  },

  // Forests (FR-FOR-001, FR-USR-020): the Executive Admin creates and edits them and moves stations between them. Saved on
  // the server, which checks the role and writes the Audit Log.
  createForest: async ({ name, region }, { signal } = {}) => {
    if (!seesAll()) throw new StationDataError('forbidden');
    if (!String(name || '').trim()) throw new StationDataError('invalid', 'Enter a forest name');
    await wait(150, signal);
    return saveOnServer(() => fleetApi.createForest({ name: String(name).trim(), region: String(region || '').trim() || null }));
  },
  updateForest: async (forestId, { name, region }, { signal } = {}) => {
    if (!seesAll()) throw new StationDataError('forbidden');
    if (!String(name || '').trim()) throw new StationDataError('invalid', 'Enter a forest name');
    await wait(150, signal);
    return saveOnServer(() => fleetApi.updateForest(forestId, { name: String(name).trim(), region: String(region || '').trim() || null }));
  },
  moveStation: async (stationId, forestId, { signal } = {}) => {
    if (!seesAll()) throw new StationDataError('forbidden');
    await syncFleet();
    const station = find(stationId);
    if (!forestList().some((forest) => forest.id === forestId)) throw new StationDataError('not-found');
    await wait(150, signal);
    await saveOnServer(() => fleetApi.moveStation(stationId, forestId, forestOf(station)));
    return toStation(rawStation(station, 'normal'));
  },

  // Site settings (FR-SET-013 to 020). A change waits for the station; an offline station queues it.
  getSiteSettings: (id, { signal } = {}) => respond(signal, (scenario) => toSiteSettings(settle(find(id), scenario))),
  saveSiteSettings: (id, values, { signal } = {}) => change(signal, (scenario) => {
    const station = find(id), entry = store().siteSettings[id] || { values: {} };
    const pending = { ...values };
    store().siteSettings[id] = { ...entry, pending, status: isOffline(station, scenario) ? 'queued' : 'pending', message: null, requestedAt: Date.now(), updatedAt: new Date().toISOString(), updatedBy: viewerName };
    save();
    return toSiteSettings(store().siteSettings[id]);
  }),
};

const APPLY_MS = 2500;
/** A pending change applies after a moment; above 9.5 kV the sample station cannot reach the power, so it fails. */
function settle(station, scenario) {
  const entry = store().siteSettings[station.id];
  if (!entry) return { values: {}, status: 'applied' };
  if (entry.status === 'queued' && !isOffline(station, scenario)) Object.assign(entry, { status: 'pending', requestedAt: Date.now() });
  if (entry.status === 'pending' && isOffline(station, scenario)) entry.status = 'queued';
  if (entry.status === 'pending' && Date.now() - entry.requestedAt >= APPLY_MS) {
    if (Number(entry.pending?.fenceTargetKv) > 9.5) Object.assign(entry, { status: 'failed', message: 'The station could not reach the requested fence power, so nothing was changed.', pending: null });
    else Object.assign(entry, { status: 'applied', values: { ...entry.values, ...entry.pending }, pending: null });
    save();
  }
  return entry;
}

async function change(signal, apply) {
  const scenario = currentScenario();
  await wait(250 + Math.random() * 250, signal);
  if (scenario === 'down') throw new StationDataError('network');
  return apply(scenario);
}
