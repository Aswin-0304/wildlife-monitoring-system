import { useCallback, useEffect, useRef, useState } from 'react';

const EMPTY = { data: null, error: null, loading: true, loadedAt: null };

/**
 * Loads one piece of data and keeps it fresh. Each panel has its own, so one failure never takes down the others.
 * If a refresh fails, the last good data stays and `error` is set too.
 * `key` identifies what is loaded; null means "do not load".
 */
export function useResource(key, load, pollMs = 0) {
  const [state, setState] = useState({ key, ...EMPTY });
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (key === null) return undefined;
    const controller = new AbortController();
    let timer = null, failed = false;
    setState((old) => (old.key === key ? { ...old, loading: true } : { key, ...EMPTY }));
    const schedule = () => { if (pollMs) timer = setTimeout(run, pollMs); };
    async function run() {
      if (document.hidden && pollMs && timer) { schedule(); return; }
      try {
        const data = await loadRef.current({ signal: controller.signal });
        if (controller.signal.aborted) return;
        failed = false;
        setState({ key, data, error: null, loading: false, loadedAt: Date.now() });
      } catch (error) {
        if (controller.signal.aborted) return;
        failed = true;
        setState((old) => ({ ...old, error, loading: false }));
      }
      schedule();
    }
    // What failed while the network was away loads again as soon as it is back.
    const online = () => { if (failed) setAttempt((value) => value + 1); };
    window.addEventListener('online', online);
    run();
    return () => { controller.abort(); clearTimeout(timer); window.removeEventListener('online', online); };
  }, [key, attempt, pollMs]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  // Until the effect has run for a new key, never hand out the previous key's data.
  return { ...(state.key === key ? state : EMPTY), retry };
}
