// The only place that decides where base-station data comes from. Screens import `stationSource` and never know
// whether it is mock or real. Switch with VITE_STATION_DATA_SOURCE=mock|api (see frontend/DATA_SOURCE.md).
import { apiSource } from './apiSource.js';
import { mockSource } from './mockSource.js';

const SOURCES = { mock: mockSource, api: apiSource };
const configured = (import.meta.env.VITE_STATION_DATA_SOURCE || 'mock').trim().toLowerCase();
// A typo must not silently show sample data as if it were real.
if (!SOURCES[configured]) throw new Error(`VITE_STATION_DATA_SOURCE must be "mock" or "api", not "${configured}".`);

export const stationSource = SOURCES[configured];
export const usingMockData = stationSource === mockSource;

const poll = Number(import.meta.env.VITE_STATION_POLL_MS ?? 30000);
export const POLL_MS = Number.isFinite(poll) && poll > 0 ? Math.max(poll, 5000) : 0; // 0 turns automatic refresh off
