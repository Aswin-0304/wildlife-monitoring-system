// The base station application's window (Tauri). In a browser none of this exists, and every function says so.
const tauri = () => (typeof window !== 'undefined' ? window.__TAURI__ : undefined);
const KEY = 'zovive.station.fullscreen';

export const inDesktopApp = () => Boolean(tauri()?.window);
export const prefersFullscreen = () => localStorage.getItem(KEY) === '1';

/** Turns full screen on or off now, and remembers the choice for the next start. */
export async function setFullscreen(on) {
  localStorage.setItem(KEY, on ? '1' : '0');
  await tauri()?.window.getCurrentWindow().setFullscreen(on);
}
/** Prints the page: through the application window when installed (its web view has no working window.print), else the browser. */
export async function printPage() {
  if (inDesktopApp()) await tauri().core.invoke('print_page');
  else window.print();
}

/**
 * Prints a report. Charts size themselves to the screen, so for a moment they are drawn at the width of a printed A4
 * column first (html.is-printing in station.css); then the page prints and the screen goes back to normal.
 */
export async function printReport() {
  const root = document.documentElement;
  root.classList.add('is-printing');
  await new Promise((done) => setTimeout(done, 400));
  try { await printPage(); } catch { window.print(); }
  finally { setTimeout(() => root.classList.remove('is-printing'), inDesktopApp() ? 1500 : 0); }
}
/** Called once at start: brings back the remembered choice (starting with --kiosk also opens full screen). */
export function restoreFullscreen() {
  if (inDesktopApp() && prefersFullscreen()) tauri().window.getCurrentWindow().setFullscreen(true).catch(() => {});
}

// Updates (installed application only). The application checks the signed latest.json in GitHub Releases
// (plugins.updater in src-tauri/tauri.conf.json); an update is installed only if its signature matches the public key.
let pending = null;
/** The installed version, or null in a browser. */
export const appVersion = async () => (inDesktopApp() ? tauri().app.getVersion() : null);
/** Looks for a newer version. Resolves to { version, notes } or null when this is the newest. */
export async function checkForUpdate() {
  if (!inDesktopApp()) return null;
  const { check } = await import('@tauri-apps/plugin-updater');
  pending = await check();
  return pending ? { version: pending.version, notes: pending.body || '' } : null;
}
/**
 * Small updates (only the last number grows: 0.2.0 → 0.2.1) install on their own where no system password is needed:
 * the AppImage, the Windows setup (.exe) and macOS. Larger updates, and system packages (.deb, .rpm, .msi, which
 * always ask for the password), are offered to the user instead.
 */
const QUIET_BUNDLES = ['appimage', 'nsis', 'app', null, undefined];   // app, null or undefined: macOS
const numbers = (version) => String(version).split(/[.+-]/).slice(0, 3).map(Number);
export const isSmallUpdate = (from, to) => { const [a, b, c] = numbers(from), [x, y, z] = numbers(to); return a === x && b === y && z > c; };
/**
 * Installs the pending small update without asking. Resolves to 'next-start' (installed; used from the next start),
 * 'on-close' (downloaded; Windows installs it when the window is closed, because installing closes the app),
 * or null when this update must be offered to the user instead.
 */
export async function installQuietly(current) {
  if (!pending || !isSmallUpdate(current, pending.version)) return null;
  let bundle = 'unknown';
  try { bundle = await tauri().app.getBundleType(); } catch { /* unknown: offer the update instead */ }
  if (!QUIET_BUNDLES.includes(bundle)) return null;
  if (bundle === 'nsis') {
    await pending.download();
    const update = pending;
    await tauri().window.getCurrentWindow().onCloseRequested(async () => { await update.install(); });
    return 'on-close';
  }
  await pending.downloadAndInstall();
  return 'next-start';
}
/** Restarts the application (after an update was installed). */
export async function restartApp() {
  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}

/** Downloads and installs the update found by checkForUpdate, then restarts the application. */
export async function installUpdate(onProgress = () => {}) {
  if (!pending) throw new Error('No update is waiting.');
  let total = 0, done = 0;
  await pending.downloadAndInstall((event) => {
    if (event.event === 'Started') total = event.data.contentLength || 0;
    if (event.event === 'Progress') { done += event.data.chunkLength; onProgress(total ? Math.round((done / total) * 100) : null); }
  });
  await restartApp();
}
