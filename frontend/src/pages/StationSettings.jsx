import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BASE, usersApi } from '../api.js';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { allowed, can, roleLabel } from '../auth/roles.js';
import { RecordPage } from '../components/station/records.jsx';
import { DataTable, Resource, Status, productsLabel, useScope } from '../components/station/parts.jsx';
import { appVersion, checkForUpdate, inDesktopApp, installUpdate, prefersFullscreen, setFullscreen } from '../desktop.js';
import { useResource } from '../hooks/useResource.js';
import { explain } from '../services/stations/errors.js';
import { setViewer, stationSource, usingMockData } from '../services/stations/index.js';

const STATUS = { online: ['Online', 'ok'], offline: ['Offline', 'bad'], unknown: ['Not known', 'muted'] };

/**
 * Settings of the base station application, for every role with forest data. Only what belongs to this person and their
 * own base stations: company-wide settings stay with the Executive Admin on the website.
 */
export default function StationSettings({ user, onLogout }) {
  setViewer(user);
  const { scenario, stationLink } = useScope();
  const stations = useResource(`settings-stations:${scenario}`, stationSource.listStations);
  useWorkspaceReady(Boolean(stations.data || stations.error), !stations.error);
  const canEditSites = allowed(user, 'site-settings');
  return <RecordPage user={user} onLogout={onLogout} page="station-settings" title="Settings" sub="Your account, your base stations, and this application.">
    <Account user={user} onLogout={onLogout}/>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Base station settings</h2></div>
      {!canEditSites && <p className="bs-settings-note">Your Forest Admin has not given you the Site settings permission, so you can see your base stations but not change their settings.</p>}
      <Resource resource={stations} what="Base stations" rows={3} empty={{ title: 'No base stations', text: 'None of your forests has a base station yet.' }}>
        {(rows) => <DataTable><thead><tr><th>Base station</th><th>Forest</th><th>Products</th><th>Status</th><th aria-label="Open"/></tr></thead>
          <tbody>{rows.map((row) => { const [label, tone] = STATUS[row.status] || STATUS.unknown; return <tr key={row.id}>
            <td><b>{row.name || row.id}</b></td><td>{row.forestName || row.forestId || '—'}</td><td>{productsLabel(row.products) || '—'}</td><td><Status tone={tone}>{label}</Status></td>
            <td>{canEditSites ? <Link className="bs-button is-small" to={stationLink(row.id, {}, 'settings')}>Site settings</Link> : <Link className="bs-button is-small" to={stationLink(row.id, {})}>Open</Link>}</td>
          </tr>; })}</tbody></DataTable>}
      </Resource>
    </section>
    <AppPreferences/>
  </RecordPage>;
}

function Account({ user, onLogout }) {
  const empty = { current: '', next: '', again: '' };
  const [form, setForm] = useState(empty), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  const field = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });
  const save = async (event) => {
    event.preventDefault(); setMessage(null);
    if (form.next.length < 16) return setMessage({ ok: false, text: 'The new password must be at least 16 characters.' });
    if (form.next !== form.again) return setMessage({ ok: false, text: 'The two new passwords are not the same.' });
    setBusy(true);
    try {
      await usersApi.changeOwnPassword(form.current, form.next);
      setForm(empty); setMessage({ ok: true, text: 'Password changed. Signing you out so you can sign in with the new password…' });
      setTimeout(() => onLogout(), 1800);
    } catch (error) { setMessage({ ok: false, text: error?.message || explain(error) }); }
    finally { setBusy(false); }
  };
  return <section className="bs-panel"><div className="bs-panel-head"><h2>My account</h2>
      <button type="button" className="bs-button is-small" onClick={() => { setOpen(!open); setMessage(null); setForm(empty); }}>{open ? 'Cancel' : 'Change password'}</button></div>
    <dl className="bs-settings-facts">
      <div><dt>Name</dt><dd>{user.fullName || '—'}</dd></div><div><dt>Username</dt><dd>{user.username}</dd></div>
      <div><dt>Email</dt><dd>{user.email || '—'}</dd></div><div><dt>Role</dt><dd>{roleLabel(user.role, user.forests)}</dd></div>
      <div><dt>Forests</dt><dd>{can(user, 'company') ? 'All forests' : (user.forests || []).join(', ') || '—'}</dd></div>
    </dl>
    <p className="bs-settings-note">Your name, email and forests are changed by your administrator.</p>
    {message && <div className={`bs-feedback is-banner ${message.ok ? '' : 'is-error'}`} role={message.ok ? 'status' : 'alert'}>{message.text}</div>}
    {open && <form className="bs-form" onSubmit={save}>
      <label>Current password<input type="password" autoComplete="current-password" required {...field('current')}/></label>
      <label>New password<input type="password" autoComplete="new-password" minLength="16" required {...field('next')}/></label>
      <label>New password again<input type="password" autoComplete="new-password" minLength="16" required {...field('again')}/></label>
      <div className="bs-form-actions"><button type="submit" className="bs-button is-primary" aria-busy={Boolean(busy)} disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button></div>
    </form>}
  </section>;
}

function AppPreferences() {
  const desktop = inDesktopApp(), [full, setFull] = useState(prefersFullscreen()), [error, setError] = useState('');
  const toggle = async () => { setError(''); try { await setFullscreen(!full); setFull(!full); } catch { setError('Full screen could not be changed.'); } };
  return <section className="bs-panel"><div className="bs-panel-head"><h2>This application</h2></div>
    <dl className="bs-settings-facts">
      <div><dt>Full screen</dt><dd>{desktop
        ? <label className="bs-settings-toggle"><input type="checkbox" checked={full} onChange={toggle}/> {full ? 'On' : 'Off'}, kept for the next start</label>
        : 'Available in the installed application'}</dd></div>
      <div><dt>Connected to</dt><dd>{new URL(BASE, window.location.origin).host}</dd></div>
      <div><dt>Station data</dt><dd>{usingMockData ? 'Sample data (development)' : 'Live data'}</dd></div>
      <div><dt>Version</dt><dd>{desktop ? <Updates/> : 'Website (always the newest version)'}</dd></div>
    </dl>
    {error && <div className="bs-feedback is-banner is-error" role="alert">{error}</div>}
  </section>;
}

/** Version and updates of the installed application. It checks once when Settings opens; installing restarts it. */
function Updates() {
  const [version, setVersion] = useState(''), [state, setState] = useState({ step: 'checking' });
  const check = () => { setState({ step: 'checking' }); checkForUpdate().then((found) => setState(found ? { step: 'found', ...found } : { step: 'newest' }), () => setState({ step: 'error' })); };
  useEffect(() => { appVersion().then(setVersion, () => {}); check(); }, []);
  const install = () => { setState((old) => ({ ...old, step: 'installing', percent: null })); installUpdate((percent) => setState((old) => ({ ...old, percent }))).catch(() => setState({ step: 'error' })); };
  return <>ZOVIVE Station {version}{' · '}
    {state.step === 'checking' && 'Checking for updates…'}
    {state.step === 'newest' && <>This is the newest version. <button type="button" className="bs-button is-small" onClick={check}>Check again</button></>}
    {state.step === 'error' && <>Updates could not be checked. <button type="button" className="bs-button is-small" onClick={check}>Try again</button></>}
    {state.step === 'found' && <>Version {state.version} is available. <button type="button" className="bs-button is-small is-primary" onClick={install}>Install and restart</button></>}
    {state.step === 'installing' && `Installing version ${state.version}${state.percent == null ? '…' : ` (${state.percent}%)`}. The application restarts when it is done.`}
  </>;
}
