const PATHS = {
  user: <><circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 19.6c.9-3.8 3.8-5.8 7.2-5.8s6.3 2 7.2 5.8"/></>,
  lock: <><rect x="5" y="10.6" width="14" height="9.4" rx="2.4"/><path d="M8.2 10.6V7.9a3.8 3.8 0 0 1 7.6 0v2.7M12 14.4v2"/></>,
  leaf: <><path d="M19.6 4.4C10.3 4 5 8.2 5 13.6c0 3.3 2.3 5.6 5.5 5.6 6 0 9.3-6 9.1-14.8Z"/><path d="M4.2 20.4c2.4-5.2 5.7-8.4 10-10.4"/></>,
  arrow: <path d="M5 12h13.5M13 6.5l5.5 5.5-5.5 5.5"/>,
  check: <path className="auth-check" d="m5.5 12.6 4.2 4.2 8.8-9.6" pathLength="1"/>,
};

/** Line icons for the sign-in card (decorative: the text next to them says the same). */
export default function AuthIcon({ name, size = 18 }) {
  return <svg className={`auth-icon auth-icon-${name}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;
}
