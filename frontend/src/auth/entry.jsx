import { Component, createContext, useContext, useEffect, useState } from 'react';

/** Length of the fade from the login forest (or the loading screen) into the workspace. */
export const REVEAL_MS = 480;
/** Wait this long for the first screen's data; after that the page is shown with its own loading or error messages. */
export const MAX_WAIT_MS = 3000;

const EntryContext = createContext({ report: () => {}, settled: true });
export const EntryProvider = EntryContext.Provider;

/** A page calls this with true once its first screen has its data, or the message that says why it has none. */
export function useWorkspaceReady(ready, complete = true) {
  const { report } = useContext(EntryContext);
  useEffect(() => { if (ready) report(complete ? 'ready' : 'partial'); }, [ready, complete, report]);
}

/** True once the way in has finished. Heavy work that is not needed for the first screen (the map) waits for it. */
export const useEntrySettled = () => useContext(EntryContext).settled;

/** Put inside a Suspense boundary: reports the page as open once its code has loaded. */
export function Opened() {
  useWorkspaceReady(true);
  return null;
}

/**
 * A full-screen layer (the login page, the loading screen). It stays mounted after `shown` turns false until what is
 * behind it can be seen (`clear`), then for the length of its fade, so there is never a frame with nothing on screen.
 * phase: 'hold' | 'leave' | null. run changes each time the layer comes back, to start it afresh.
 */
export function useLayer(shown, clear, exitMs) {
  const [state, setState] = useState({ phase: shown ? 'hold' : null, shown, run: 0 });
  const phase = shown ? 'hold' : state.phase === 'hold' && clear ? 'leave' : state.phase;
  const run = shown && !state.shown ? state.run + 1 : state.run;
  if (phase !== state.phase || shown !== state.shown) setState({ phase, shown, run });
  useEffect(() => {
    if (phase !== 'leave') return undefined;
    const timer = setTimeout(() => setState((old) => (old.phase === 'leave' ? { ...old, phase: null } : old)), exitMs);
    return () => clearTimeout(timer);
  }, [phase, exitMs]);
  return { phase, run };
}

/**
 * True once the browser draws steadily again after `active` turned true. The workspace is first painted behind the login
 * layer; in a browser that has never shown it, that takes the graphics card a moment, and a fade started during it would
 * jump. Costs CALM_MS otherwise, and never more than `limit` ms.
 */
const CALM_MS = 100;
export function useSteadyFrames(active, limit = 900) {
  const [steady, setSteady] = useState(false);
  if (!active && steady) setSteady(false);
  useEffect(() => {
    if (!active) return undefined;
    let raf = 0, last = 0, since = 0;
    const done = () => { cancelAnimationFrame(raf); clearTimeout(timer); setSteady(true); };
    const tick = (now) => {
      if (!last || now - last > 40) since = now;
      last = now;
      if (now - since >= CALM_MS) done(); else raf = requestAnimationFrame(tick);
    };
    const timer = setTimeout(done, limit);
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [active, limit]);
  return steady;
}

/** The theme chosen in the console, for the few messages shown without its frame. */
export const consoleTheme = () => { try { return localStorage.getItem('zovive.theme') === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };

/** A page whose code cannot be downloaded (connection lost, or a new version was published) gets a message, not a blank screen. */
export class PageBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="page-opening is-failed" data-theme={consoleTheme()} role="alert"><Opened/><div><b>This page could not be opened</b><span>Check your internet connection, then reload.</span><button type="button" onClick={() => window.location.reload()}>Reload</button></div></main>;
  }
}
