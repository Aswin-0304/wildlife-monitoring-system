import { useEffect, useRef } from 'react';
import { consoleTheme } from '../auth/entry.jsx';

// The full-page messages for when the console itself cannot be shown. A page that does not exist or is not allowed keeps
// the console around it (pages/NotAvailable.jsx), and a list that cannot load says so in its own place (station/parts.jsx).
const CLOUD = 'M7 18a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 9.2 4.4 4.4 0 0 1 17 18';
const SCREENS = {
  crashed: ['Something went wrong', 'An unexpected problem stopped this page. Reload it, or go back to the dashboard.', 'M12 8v5M12 16.5v.01M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z'],
  outdated: ['This page could not be loaded', 'ZOVIVE may have been updated, or the connection was interrupted. Reload to continue.', 'M20 11A8 8 0 0 0 5.6 6.6L4 8M4 4v4h4M4 13a8 8 0 0 0 14.4 4.4L20 16M20 20v-4h-4'],
  offline: ['You are offline', 'This device has no network connection. ZOVIVE opens by itself when the connection is back.', 'M3 3l18 18M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 4-2.4M2 8.5a15 15 0 0 1 4.2-2.7M19 12a10 10 0 0 0-3.6-2.3M22 8.5A15 15 0 0 0 11 5.1M12 19v.01'],
  network: ['ZOVIVE cannot be reached', 'The server did not answer. Check your internet connection. We keep trying to connect.', `${CLOUD}M10 18l4 4M14 18l-4 4`],
  timeout: ['This is taking too long', 'The server did not answer in time. It may be busy. We keep trying to connect.', 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'],
  unavailable: ['ZOVIVE is temporarily unavailable', 'The service is being updated or restarted. It will be back shortly, and this page opens by itself.', 'M14.7 6.3a4 4 0 0 0-5.4 5.1L3 17.7 6.3 21l6.3-6.3a4 4 0 0 0 5.1-5.4l-2.6 2.6-2.4-.6-.6-2.4Z'],
  busy: ['Too many requests', 'ZOVIVE received too many requests from this device. Wait a moment. We keep trying to connect.', 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'],
  server: ['Something went wrong on our side', 'The server could not open ZOVIVE. We keep trying. If this goes on, contact your administrator.', `${CLOUD}M12 13v4M12 20.5v.01`],
};

/** kind: a key of SCREENS. `actions` are buttons; `reference` finds the error in the server's log. */
export default function ErrorScreen({ kind, reference, actions }) {
  const [title, hint, icon] = SCREENS[kind] || SCREENS.server, heading = useRef(null);
  useEffect(() => { const before = document.title; document.title = `${title} · ZOVIVE`; heading.current?.focus({ preventScroll: true }); return () => { document.title = before; }; }, [title]);
  return <main className="page-opening is-failed error-screen" data-theme={consoleTheme()} data-kind={kind} role="alert">
    <p className="error-brand"><span aria-hidden="true">Z</span>ZOVIVE</p>
    <div><svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg>
      <h1 ref={heading} tabIndex={-1}>{title}</h1><span>{hint}</span>{reference && <small>Reference: {reference}</small>}
      <div className="error-actions">{actions}</div></div>
  </main>;
}
