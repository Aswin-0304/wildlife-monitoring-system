// Which product this bundle is. `npm run dev` / `build` make the website; `dev:station` / `build:station` make the
// base station application (Tauri, src-tauri/). Every role may sign in to both. Vite replaces the value at build time.
export const STATION_APP = import.meta.env.VITE_APP === 'station';
