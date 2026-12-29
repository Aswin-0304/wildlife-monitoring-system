import { useCallback, useEffect, useRef, useState } from 'react';
import { Opened } from '../auth/entry.jsx';
import ErrorScreen from './ErrorScreen.jsx';

const AGAIN_MS = 15000;

/** Shown to someone who was signed in when the server cannot be asked about it. Keeps trying, and stays on the same address. */
export default function ServiceProblem({ error, onRetry }) {
  const [busy, setBusy] = useState(false), working = useRef(false);
  const [online, setOnline] = useState(navigator.onLine !== false);
  const retry = useCallback(async () => {
    if (working.current) return;
    working.current = true; setBusy(true);
    try { await onRetry(); } finally { working.current = false; setBusy(false); }
  }, [onRetry]);
  useEffect(() => {
    const change = () => { setOnline(navigator.onLine !== false); if (navigator.onLine !== false) retry(); };
    const timer = setInterval(() => { if (!document.hidden && navigator.onLine !== false) retry(); }, AGAIN_MS);
    window.addEventListener('online', change); window.addEventListener('offline', change);
    return () => { clearInterval(timer); window.removeEventListener('online', change); window.removeEventListener('offline', change); };
  }, [retry]);
  return <><Opened/><ErrorScreen kind={online ? error.kind : 'offline'} reference={error.reference}
    actions={<button type="button" onClick={retry} aria-busy={busy} disabled={busy}>{busy ? 'Connecting…' : 'Try again'}</button>}/></>;
}
