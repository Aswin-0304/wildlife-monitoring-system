import { useEffect, useState } from 'react';
import { consoleTheme } from '../auth/entry.jsx';

/** A line over the console while the device has no network, and for a moment when it is back (the lists then reload). */
export default function OfflineNotice() {
  const [state, setState] = useState(navigator.onLine === false ? 'offline' : '');
  useEffect(() => {
    const off = () => setState('offline'), on = () => setState((old) => (old === 'offline' ? 'back' : old));
    window.addEventListener('offline', off); window.addEventListener('online', on);
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); };
  }, []);
  useEffect(() => {
    if (state !== 'back') return undefined;
    const timer = setTimeout(() => setState(''), 4000);
    return () => clearTimeout(timer);
  }, [state]);
  return <div className={`offline-notice ${state ? `is-${state}` : ''}`} data-theme={consoleTheme()} role="status">{state === 'offline' ? <><b>You are offline.</b> What you see may be out of date, and changes cannot be saved.</> : state === 'back' ? 'You are back online.' : ''}</div>;
}
