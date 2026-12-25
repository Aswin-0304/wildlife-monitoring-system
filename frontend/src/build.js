// Which product this bundle is. `npm run dev` / `build` make the website; `dev:station` / `build:station` make the
// base station application (Tauri, src-tauri/), which only Forest Admins and Rangers may use. Vite replaces the value at
// build time, so pages the station application leaves out are not even in its bundle.
export const STATION_APP = import.meta.env.VITE_APP === 'station';
const STATION_ROLES = ['FOREST_ADMIN', 'RANGER', 'FOREST_OFFICER'];
/** True when this account may use this product. The website accepts every role. */
export const productAllows = (user) => !STATION_APP || STATION_ROLES.includes(user?.role);
