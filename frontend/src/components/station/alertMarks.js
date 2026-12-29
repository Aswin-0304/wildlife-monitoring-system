import { useCallback, useEffect, useSyncExternalStore } from 'react';

// Which alerts this account has read on this device. The bell and the Alerts page share the marks, so both always agree,
// and other open tabs follow. Closed pop-ups are remembered the same way, but only until the browser tab is closed.
const KEPT = 1000, known = new Map(), listeners = new Set();
const announce = () => listeners.forEach((tell) => tell());
const subscribe = (tell) => { listeners.add(tell); return () => listeners.delete(tell); };
const place = (name) => (name === 'closed' ? sessionStorage : localStorage);
function marksOf(name, key) {
  if (!known.has(key)) { let saved = []; try { saved = JSON.parse(place(name).getItem(key)) || []; } catch { /* storage unavailable */ } known.set(key, new Set(Array.isArray(saved) ? saved : [])); }
  return known.get(key);
}
const fromOtherTab = (event) => { if (event.key && known.has(event.key)) { known.delete(event.key); announce(); } };

/** name: 'read' or 'closed'. Returns the marked alert ids and mark(ids, on). */
export function useAlertMarks(name, username) {
  const key = `zovive.${name}-alerts.${username}`;
  const marks = useSyncExternalStore(subscribe, () => marksOf(name, key));
  useEffect(() => { window.addEventListener('storage', fromOtherTab); return () => window.removeEventListener('storage', fromOtherTab); }, []);
  const mark = useCallback((ids, on = true) => {
    const next = new Set(marksOf(name, key));
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    const kept = [...next].slice(-KEPT);   // the newest marks only, so the list cannot grow for ever
    known.set(key, new Set(kept));
    try { place(name).setItem(key, JSON.stringify(kept)); } catch { /* storage unavailable: the marks last until the page is reloaded */ }
    announce();
  }, [name, key]);
  return [marks, mark];
}
