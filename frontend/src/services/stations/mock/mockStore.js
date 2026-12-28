// What people change in the sample data (repairs, site settings) is kept in this browser, so the sample site behaves like
// a real one across reloads. Forests, station moves, devices and detection reviews are kept on the server (mockSource.js). "Reset sample changes" in the Mock data menu clears it.
const KEY = 'zovive.mock-changes.v1';

const minutesAgo = (count) => new Date(Date.now() - count * 60000).toISOString();

const seed = () => ({
  forests: [
    { id: 'F-A', name: 'Sample Forest A', region: 'North range' },
    { id: 'F-B', name: 'Sample Forest B', region: 'South range' },
    { id: 'F-C', name: 'Sample Forest C', region: 'West range' },
  ],
  stationForest: {},           // stationId → forestId, when a station was moved to another forest
  reviews: {},                 // detectionId → { status, species, by, at }
  repairs: [
    { id: 'R-001', stationId: 'SAMPLE-A1', product: 'vision', hardware: 'camera-node', unitId: 'VN-04', title: 'Camera has failed', severity: 'high', status: 'open', technician: null, createdAt: minutesAgo(30), updatedAt: minutesAgo(24) },
    { id: 'R-002', stationId: 'SAMPLE-B1', product: 'fence', hardware: 'fence-node', unitId: 'FN-03', title: 'Weak signal, check the antenna', severity: 'medium', status: 'dispatched', technician: 'Sample technician 1', technicianPhone: '+91 90000 00001', technicianTeam: 'South field team', createdAt: minutesAgo(400), updatedAt: minutesAgo(190) },
    { id: 'R-003', stationId: 'SAMPLE-C1', product: 'vision', hardware: 'camera-node', unitId: 'VN-05', title: 'Battery does not charge', severity: 'medium', status: 'in-progress', technician: 'Sample technician 2', technicianPhone: '+91 90000 00002', technicianTeam: 'West field team', createdAt: minutesAgo(3000), updatedAt: minutesAgo(1500) },
    { id: 'R-004', stationId: 'SAMPLE-A1', product: 'fence', hardware: 'fence-node', unitId: 'FN-01', title: 'Insulator replaced', severity: 'low', status: 'resolved', technician: 'Sample technician 1', technicianPhone: '+91 90000 00001', technicianTeam: 'North field team', createdAt: minutesAgo(9000), updatedAt: minutesAgo(4400) },
  ],
  devices: {},                 // "stationId/nodeId" → { registry: 'blocked'|'removed'|'replaced', replacedBy }
  // FR-REG-001: field nodes that connected through a base station for the first time and still need a place.
  newDevices: [
    { id: 'VN-NEW-01', product: 'vision', stationId: 'SAMPLE-A1', registeredAt: minutesAgo(55) },
    { id: 'FN-NEW-01', product: 'fence', stationId: 'SAMPLE-C1', registeredAt: minutesAgo(130) },
  ],
  siteSettings: {},            // stationId → { values, pending, status, message, requestedAt, updatedAt, updatedBy }
  nextRepair: 5,
  nextForest: 1,
});

let state = null;
const load = () => {
  if (state) return state;
  try { const saved = JSON.parse(localStorage.getItem(KEY)); state = saved && Array.isArray(saved.forests) ? { ...seed(), ...saved } : seed(); }
  catch { state = seed(); }
  return state;
};
export const store = () => load();
/** The new devices the sample site starts with (the server keeps what happens to them). */
export const seedNewDevices = () => seed().newDevices;
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* storage unavailable: changes last until reload */ } };
export const resetStore = () => { state = seed(); try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
export const hasChanges = () => { try { return localStorage.getItem(KEY) !== null; } catch { return false; } };
