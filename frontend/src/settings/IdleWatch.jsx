import { useEffect } from 'react';
import { loadWorkspace, useWorkspace } from './workspace.js';

const ACTIVITY_KEY = 'zovive.last-activity';
const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'mousemove'];

/**
 * Loads the workspace settings after sign-in and signs out after the configured session timeout without any input
 * (SRS NFR-SEC-003). The server ends idle sessions too; this side is needed because screens refresh on their own.
 * Input in any tab of the same browser counts as activity.
 */
export default function IdleWatch({ user, onIdle }) {
  const { sessionTimeoutMinutes, organisationName } = useWorkspace();
  useEffect(() => { if (user) loadWorkspace(); }, [user?.username]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.title = organisationName && organisationName !== 'ZOVIVE' ? `${organisationName} · ZOVIVE` : 'ZOVIVE'; }, [organisationName]);
  useEffect(() => {
    if (!user) return undefined;
    let last = Date.now(), written = 0, pinged = Date.now();
    const seen = () => {
      last = Date.now();
      // The server ends sessions that send nothing for the timeout; while someone is working, tell it every few
      // minutes, as pages with sample data may not call it at all. This also picks up changed settings.
      if (last - pinged > Math.min(4, sessionTimeoutMinutes / 2) * 60_000) { pinged = last; loadWorkspace(); }
      if (last - written > 5000) { written = last; try { localStorage.setItem(ACTIVITY_KEY, String(last)); } catch { /* storage unavailable */ } }
    };
    seen();
    EVENTS.forEach((name) => window.addEventListener(name, seen, { passive: true }));
    const timer = setInterval(() => {
      let shared = 0; try { shared = Number(localStorage.getItem(ACTIVITY_KEY)) || 0; } catch { /* storage unavailable */ }
      if (Date.now() - Math.max(last, shared) > sessionTimeoutMinutes * 60_000) { clearInterval(timer); onIdle(); }   // once only
    }, 15_000);
    return () => { clearInterval(timer); EVENTS.forEach((name) => window.removeEventListener(name, seen)); };
  }, [user?.username, sessionTimeoutMinutes, onIdle]);   // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
