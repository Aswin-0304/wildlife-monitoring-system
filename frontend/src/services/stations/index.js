// The only place that decides where dashboard data comes from. Screens import `stationSource` and never know whether it
// is mock or real. Switch with VITE_STATION_DATA_SOURCE=mock|api|none (see frontend/DATA_SOURCE.md).
import { can } from '../../auth/roles.js';
import { apiSource } from './apiSource.js';
import { StationDataError } from './errors.js';
import { mockSource, setMockViewer } from './mock/mockSource.js';

// For now the published site shows the sample data too, marked "Mock data". Before the real launch this must become
// "api", or "none" (says that the data is not connected): the SRS forbids sample values in the final product (FR-DSH-005).
const notConnected = Object.fromEntries(Object.keys(apiSource).map((name) => [name, () => Promise.reject(new StationDataError('not-connected'))]));
const SOURCES = { mock: mockSource, api: apiSource, none: notConnected };
const configured = (import.meta.env.VITE_STATION_DATA_SOURCE || 'mock').trim().toLowerCase();
if (!SOURCES[configured]) throw new Error(`VITE_STATION_DATA_SOURCE must be "mock", "api" or "none", not "${configured}".`);

export const stationSource = SOURCES[configured];
export const usingMockData = stationSource === mockSource;
/** Real data is limited to the signed-in account by the server; the mock data has to be told who is looking. */
export const setViewer = (user) => { if (usingMockData) setMockViewer(can(user, 'company') ? null : user?.forests || [], user?.username); };

const poll = Number(import.meta.env.VITE_STATION_POLL_MS ?? 30000);
export const POLL_MS = Number.isFinite(poll) && poll > 0 ? Math.max(poll, 5000) : 0; // 0 turns automatic refresh off
