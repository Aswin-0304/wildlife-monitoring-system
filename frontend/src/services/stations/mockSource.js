// Sample data with the same functions and shapes as apiSource.js. Names are deliberately neutral ("Sample Forest A"), so
// nobody can mistake them for a real place. Totals are counted from the same records, so every screen agrees.
import { StationDataError } from './errors.js';
import { toAlerts, toCameras, toDetections, toEvents, toFence, toNodes, toForests, toOverview, toRepairs, toStation, toStations, toStream } from './mappers.js';

const OPENED = Date.now();
const minutes = (count) => count * 60000;
/** Always this long ago, for things that keep refreshing. */
const ago = (count) => new Date(Date.now() - minutes(count)).toISOString();
/** Happened this long before the page was opened, and gets older from there. */
const before = (count) => new Date(OPENED - minutes(count)).toISOString();
const IMG = '/images/mock';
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

const FORESTS = [{ id: 'F-A', name: 'Sample Forest A' }, { id: 'F-B', name: 'Sample Forest B' }, { id: 'F-C', name: 'Sample Forest C' }];
// null: every forest (the Executive Admin). Otherwise the forests assigned to the signed-in account.
let viewerForests = null;
export const setMockViewer = (forests) => { viewerForests = forests; };
const seesAll = () => viewerForests === null;

const STATIONS = [
  { id: 'SAMPLE-A1', name: 'Forest A, station 1', forestId: 'F-A', products: ['vision', 'fence'], signal: 3, at: [11.732, 76.421], cameras: 8, fenceNodes: 5, up: 2.6, days: 3.2, storage: 46, temp: 41 },
  { id: 'SAMPLE-A2', name: 'Forest A, station 2', forestId: 'F-A', products: ['vision'], signal: 2, at: [11.781, 76.497], cameras: 4, fenceNodes: 0, up: 1.1, days: 9.6, storage: 63, temp: 44 },
  { id: 'SAMPLE-B1', name: 'Forest B, station 1', forestId: 'F-B', products: ['fence'], signal: 3, at: [11.612, 76.283], cameras: 0, fenceNodes: 5, up: 0.4, days: 21.1, storage: 12, temp: 38 },
  { id: 'SAMPLE-B2', name: 'Forest B, station 2', forestId: 'F-B', products: ['vision', 'fence'], signal: 3, at: [11.566, 76.352], cameras: 5, fenceNodes: 4, up: 0.8, days: 1.5, storage: 71, temp: 39, offline: true },
  { id: 'SAMPLE-C1', name: 'Forest C, station 1', forestId: 'F-C', products: ['vision', 'fence'], signal: 2, at: [11.905, 76.31], cameras: 5, fenceNodes: 4, up: 1.9, days: 5.4, storage: 38, temp: 40 },
];
const forestName = (station) => FORESTS.find((forest) => forest.id === station.forestId).name;
const visible = () => STATIONS.filter((station) => seesAll() || viewerForests.includes(station.forestId));
const isOffline = (station, scenario) => (Boolean(station.offline) && scenario !== 'calm') || scenario === 'offline';

const rawStation = (station, scenario) => {
  const offline = isOffline(station, scenario), partial = scenario === 'partial';
  return {
    id: station.id, name: station.name, forestId: station.forestId, forestName: forestName(station), products: station.products,
    status: offline ? 'offline' : 'online', signal: offline ? 0 : partial ? null : station.signal, lastSyncAt: partial ? null : ago(offline ? 42 : 0),
    location: { lat: station.at[0], lng: station.at[1] },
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
const rawVisionNodes = (station, scenario) => rawCameras(station, scenario).map((camera, i) => {
  const base = { id: `VN-${two(i)}`, location: camera.location };
  if (scenario === 'partial') return base;
  if (isOffline(station, scenario)) return { ...base, status: 'not-responding', signal: 0, lastHeartbeatAt: ago(42) };
  const failed = deadCamera(station, i), low = i === 4, weak = camera.signal === 1;
  return {
    ...base, status: weak ? 'weak-signal' : 'ok', signal: failed ? 2 : camera.signal, lastHeartbeatAt: ago(0), batteryPercent: low ? 17 : 94 - i * 6, charging: !low && i !== 6,
    parts: { camera: failed ? 'failed' : 'ok', computer: 'ok', antenna: weak ? 'warning' : 'ok', power: low ? 'warning' : 'ok' },
  };
});
const cut = (station, scenario) => scenario === 'wire-cut' && station.id === 'SAMPLE-A1';
const rawFenceNodes = (station, scenario) => Array.from({ length: station.fenceNodes }, (_, i) => {
  const base = { id: `FN-${two(i)}`, location: around(station, i, station.fenceNodes, 0.02) };
  if (scenario === 'partial') return base;
  if (isOffline(station, scenario)) return { ...base, status: 'not-responding', signal: 0, lastHeartbeatAt: ago(42) };
  if (cut(station, scenario) && i === 1) return { ...base, status: 'not-responding', signal: 0, lastHeartbeatAt: before(3) };
  return { ...base, status: i === 2 ? 'weak-signal' : 'ok', signal: i === 2 ? 1 : 3, lastHeartbeatAt: ago(0) };
});
const rawFence = (station, scenario) => {
  const points = rawFenceNodes(station, scenario).map(({ location }) => [location.lat, location.lng]), line = [...points, points[0]];
  const names = ['North', 'East', 'South', 'West'];
  if (scenario === 'partial' || isOffline(station, scenario)) return { line, sectors: names.map((name, i) => ({ id: `S${i + 1}`, name: `${name} sector` })) };
  const broken = cut(station, scenario);
  return { outgoingKv: broken ? 6.2 : 8.1, returnKv: broken ? 0.9 : 7.5, breakDistanceM: broken ? 640 : null, line, sectors: names.map((name, i) => ({ id: `S${i + 1}`, name: `${name} sector`, status: i === 1 && broken ? 'fault' : i === 2 ? 'warning' : 'ok' })) };
};

const SIGHTINGS = [['Tiger', 93, 0, 2], ['Wild boar', 87, 2, 17], ['Sambar deer', 90, 1, 36], ['Elephant', 97, 5, 58], ['Sambar deer', 82, 4, 77], ['Gaur', 89, 6, 103]];
const rawDetections = (station, scenario) => {
  const items = SIGHTINGS.filter(([, , camera]) => camera < station.cameras).map(([species, confidence, camera, when], i) => ({
    id: `${station.id}-D${i + 1}`, species, confidence: scenario === 'partial' ? null : confidence, cameraId: `CAM-${two(camera)}`, detectedAt: scenario === 'partial' ? null : before(when + STATIONS.indexOf(station) * 11), imageUrl: i === 0 && scenario !== 'partial' ? `${IMG}/tiger.webp` : null,
  }));
  return { todayCount: scenario === 'partial' ? null : items.filter((item) => Date.parse(item.detectedAt) >= new Date().setHours(0, 0, 0, 0)).length, items };
};
const rawAlerts = (station, scenario) => {
  if (scenario === 'calm' || scenario === 'empty') return [];
  const from = { stationId: station.id, forestName: forestName(station), active: true }, rows = [];
  if (cut(station, scenario)) rows.push({ ...from, id: `${station.id}-cut`, product: 'fence', severity: 'critical', title: 'Fence wire cut', detail: 'East sector, 640 m from the station', createdAt: before(3) });
  if (isOffline(station, scenario)) rows.push({ ...from, id: `${station.id}-off`, product: null, severity: 'critical', title: 'Base station offline', detail: 'No data received', createdAt: before(42) });
  else {
    if (station.fenceNodes) rows.push({ ...from, id: `${station.id}-weak`, product: 'fence', severity: 'warning', title: 'Fence node has a weak signal', detail: 'FN-03', createdAt: before(19) });
    if (station.cameras > 4) rows.push({ ...from, id: `${station.id}-cam`, product: 'vision', severity: 'warning', title: 'Camera has failed', detail: 'CAM-04', createdAt: before(25) });
  }
  return rows;
};
const rawEvents = (scenario) => (scenario === 'empty' ? [] : visible().filter((station) => !isOffline(station, scenario)).flatMap((station) => {
  const from = { stationId: station.id, forestName: forestName(station) };
  return [
    ...rawDetections(station, scenario).items.map((row) => ({ ...from, id: `E-${row.id}`, product: 'vision', species: row.species, confidence: row.confidence, at: row.detectedAt })),
    ...(station.fenceNodes ? [{ ...from, id: `E-${station.id}-touch`, product: 'fence', title: 'Animal touched the fence', at: before(48 + STATIONS.indexOf(station) * 9) }] : []),
    ...(cut(station, scenario) ? [{ ...from, id: `E-${station.id}-cut`, product: 'fence', title: 'Wire cut', breakDistanceM: 640, at: before(3) }] : []),
  ];
}));

const repair = (id, at, product, unitId, title, severity, status, technician, when) => ({ id, stationId: at, forestName: forestName(STATIONS.find((station) => station.id === at)), product, hardware: product === 'fence' ? 'fence-node' : 'camera-node', unitId, title, severity, status, technician, updatedAt: before(when) });
const REPAIRS = [
  repair('R-001', 'SAMPLE-A1', 'vision', 'VN-04', 'Camera has failed', 'high', 'open', null, 24),
  repair('R-002', 'SAMPLE-B1', 'fence', 'FN-03', 'Weak signal, check the antenna', 'medium', 'dispatched', 'Sample technician 1', 190),
  repair('R-003', 'SAMPLE-C1', 'vision', 'VN-05', 'Battery does not charge', 'medium', 'in-progress', 'Sample technician 2', 1500),
  repair('R-004', 'SAMPLE-A1', 'fence', 'FN-01', 'Insulator replaced', 'low', 'resolved', 'Sample technician 1', 4400),
];

const wait = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new StationDataError('network', 'Cancelled')); });
});
async function respond(signal, build) {
  const scenario = currentScenario();
  await wait(300 + Math.random() * 300, signal);
  if (scenario === 'down') throw new StationDataError('network');
  return build(scenario);
}
const find = (id) => {
  const station = STATIONS.find((item) => item.id === id);
  if (!station) throw new StationDataError('not-found');
  if (!visible().includes(station)) throw new StationDataError('forbidden');
  return station;
};
const count = (rows, ok) => ({ online: rows.filter(ok).length, total: rows.length });

export const mockSource = {
  getOverview: ({ signal } = {}) => respond(signal, (scenario) => {
    if (!seesAll()) throw new StationDataError('forbidden');
    if (scenario === 'empty') return toOverview({ forests: [], openRepairs: 0, activeUsers: 1 });
    const nodes = STATIONS.flatMap((station) => [...rawVisionNodes(station, scenario), ...rawFenceNodes(station, scenario)]);
    const partial = scenario === 'partial';
    return toOverview({
      forests: FORESTS, openRepairs: partial ? null : REPAIRS.filter((row) => row.status !== 'resolved').length, activeUsers: partial ? null : 12, storageUsedPercent: partial ? null : STATIONS.reduce((sum, station) => sum + station.storage, 0) / STATIONS.length,
      cameras: count(STATIONS.flatMap((station) => rawCameras(station, scenario)), (row) => row.status === 'online'), nodes: partial ? null : count(nodes, (row) => row.status !== 'not-responding'),
    });
  }),
  getAllAlerts: ({ signal } = {}) => respond(signal, (scenario) => toAlerts(visible().flatMap((station) => rawAlerts(station, scenario)))),
  getEvents: ({ signal } = {}) => respond(signal, (scenario) => toEvents(rawEvents(scenario))),

  getRepairs: ({ signal } = {}) => respond(signal, (scenario) => toRepairs(scenario === 'empty' ? [] : REPAIRS.filter((row) => visible().some((station) => station.id === row.stationId)))),

  getForests: ({ signal } = {}) => respond(signal, () => toForests(FORESTS.filter((forest) => seesAll() || viewerForests.includes(forest.id)))),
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
};
