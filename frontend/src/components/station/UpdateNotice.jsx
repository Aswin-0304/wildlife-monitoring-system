import { useEffect, useState } from 'react';
import { appVersion, checkForUpdate, inDesktopApp, installQuietly, installUpdate, restartApp } from '../../desktop.js';
import './station.css';

/**
 * Installed application only. At start it looks for a newer version. A small update installs by itself where it can
 * (see installQuietly) and only says so; a larger one is offered. It never restarts on its own, so a base station
 * screen is not interrupted mid-shift.
 */
export default function UpdateNotice() {
  const [state, setState] = useState(null);   // { step: 'offer' | 'installing' | 'error' | 'next-start' | 'on-close', version }
  useEffect(() => {
    if (!inDesktopApp()) return;
    (async () => {
      const found = await checkForUpdate(); if (!found) return;
      const current = await appVersion();
      const quiet = await installQuietly(current).catch(() => null);
      setState({ step: quiet || 'offer', version: found.version });
    })().catch(() => { /* no connection or no release yet: try again at the next start */ });
  }, []);
  if (!state) return null;
  const close = () => setState(null);
  const install = () => { setState({ ...state, step: 'installing' }); installUpdate().catch(() => setState({ ...state, step: 'error' })); };
  const text = {
    offer: `Version ${state.version} of ZOVIVE Station is available.`,
    installing: `Installing version ${state.version}… the application restarts when it is done.`,
    error: 'The update could not be installed.',
    'next-start': `ZOVIVE Station updated itself to version ${state.version}. It is used from the next start.`,
    'on-close': `Version ${state.version} is ready and installs when you close ZOVIVE Station.`,
  }[state.step];
  return <div className="bs-update-notice" role="status"><span>{text}</span>
    {state.step === 'offer' && <><button type="button" onClick={install}>Install and restart</button><button type="button" onClick={close}>Later</button></>}
    {state.step === 'error' && <><button type="button" onClick={install}>Try again</button><button type="button" onClick={close}>Later</button></>}
    {state.step === 'next-start' && <><button type="button" onClick={() => restartApp()}>Restart now</button><button type="button" onClick={close}>OK</button></>}
    {state.step === 'on-close' && <button type="button" onClick={close}>OK</button>}
  </div>;
}
