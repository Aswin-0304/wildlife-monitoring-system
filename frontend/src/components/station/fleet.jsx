import { useEffect, useRef, useState } from 'react';
import { recordActivity } from '../../api.js';
import { allowed } from '../../auth/roles.js';
import { useResource } from '../../hooks/useResource.js';
import { explain } from '../../services/stations/errors.js';
import { POLL_MS, stationSource, usingMockData } from '../../services/stations/index.js';
import { formatDate, formatDateTime } from '../../settings/workspace.js';
import Icon from './Icon.jsx';
import { EmptyState, PRODUCT_NAMES, Resource, Signal, StationStatus, Status, ago, uptime } from './parts.jsx';

/*
 * Fleet provisioning, as seen from the screens (Base Stations page and the station application). The screens show the
 * registration and certificate status the cloud reports, and send the device lifecycle actions the fleet service offers
 * (block, unblock, remove, replace). They never create, hold or show certificates, keys or enrolment tokens: base stations
 * register through the cloud workflow, and the cloud issues every certificate.
 */

export const REGISTRATION = { registered: ['Registered', 'ok'], pending: ['Pending registration', 'warn'], failed: ['Registration failed', 'bad'], retired: ['Retired', 'muted'], unknown: ['Not known', 'muted'] };
const CERTIFICATE = {
  valid: ['Valid', 'ok'], expiring: ['Expires soon', 'warn'], expired: ['Expired', 'bad'], revoked: ['Revoked', 'muted'], suspended: ['Suspended (blocked)', 'bad'],
  pending: ['Requested from the cloud', 'warn'], none: ['Not issued yet', 'muted'], unknown: ['Not known', 'muted'],
};
export const DEVICE_STATE = { new: ['New, needs a place', 'warn'], active: ['In service', 'ok'], blocked: ['Blocked', 'bad'], removed: ['Removed', 'muted'], replaced: ['Replaced', 'muted'] };
const CONNECTION = { connected: ['Connected', 'ok'], disconnected: ['Disconnected', 'bad'], unknown: ['Not known', 'muted'] };
const DONE = { blocked: 'Blocked', active: 'Unblocked', removed: 'Removed', replaced: 'Replaced' };
const AUDIT = { blocked: 'DEVICE_BLOCKED', active: 'DEVICE_UNBLOCKED', removed: 'DEVICE_REMOVED', replaced: 'DEVICE_REPLACED' };

const day = (iso) => formatDate(iso);
export const RegistrationStatus = ({ status }) => { const [word, tone] = REGISTRATION[status] || REGISTRATION.unknown; return <Status tone={tone}>{word}</Status>; };
export function CertificateStatus({ status, expiresAt }) {
  const [word, tone] = CERTIFICATE[status] || CERTIFICATE.unknown;
  return <><Status tone={tone}>{word}</Status>{expiresAt && ['valid', 'expiring', 'expired'].includes(status) && <small>{status === 'expired' ? 'Expired' : 'Until'} {day(expiresAt)}</small>}</>;
}
const Connection = ({ value }) => { const [word, tone] = CONNECTION[value] || CONNECTION.unknown; return <Status tone={tone}>{word}</Status>; };
/** Marks a panel whose figures are sample data, so nobody mistakes them for the field. */
export const SampleChip = ({ always = false, why }) => ((always || usingMockData) ? <span className="bs-chip is-mock" title={why}>Sample data</span> : null);

/** A confirmation dialog for destructive or security-sensitive actions. */
export function ConfirmDialog({ title, confirmLabel, danger = true, busy, error, onConfirm, onClose, children, disabled = false }) {
  const box = useRef(null);
  useEffect(() => {
    const dialog = box.current, opener = document.activeElement;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); opener?.focus?.(); };
  }, []);
  return <dialog ref={box} className="bs-modal" aria-label={title} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2>{title}</h2><button type="button" className="bs-icon-button" aria-label="Close" onClick={onClose} disabled={busy}><Icon name="close" size={18}/></button></header>
    <form className="bs-confirm" onSubmit={(event) => { event.preventDefault(); onConfirm(); }}>{children}
      {error && <div className="bs-feedback is-error" role="alert">{error}</div>}
      <footer><button type="button" className="bs-button" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className={`bs-button ${danger ? 'is-danger' : 'is-primary'}`} disabled={busy || disabled}>{busy ? 'Working…' : confirmLabel}</button></footer></form>
  </dialog>;
}

const ACTIONS = {
  blocked: { label: 'Block', title: (row) => `Block ${row.id}?`, confirm: 'Block device',
    text: 'The device is quarantined: its certificate is suspended and the cloud refuses its data until it is unblocked. It stays in the station\'s lists, marked as blocked.' },
  active: { label: 'Unblock', title: (row) => `Unblock ${row.id}?`, confirm: 'Unblock device', danger: false,
    text: 'The device\'s certificate is restored and its data is accepted again. Only unblock a device you have checked.' },
  removed: { label: 'Remove', title: (row) => `Remove ${row.id}?`, confirm: 'Remove device',
    text: 'The device is decommissioned and its certificate is revoked by the cloud. It stops sending data and leaves the station\'s lists. This cannot be undone: the device would have to register again.' },
  replaced: { label: 'Replace', title: (row) => `Replace ${row.id}?`, confirm: 'Replace device',
    text: 'The old device\'s certificate is revoked and the new device takes its place. The new device then registers through the base station and the cloud issues its certificate.' },
};

/** The devices connected to one base station, with a details panel and the lifecycle actions the account may use. */
export function DeviceInventory({ user, stationId, devices }) {
  const canManage = allowed(user, 'devices');
  const [words, setWords] = useState(''), [product, setProduct] = useState(''), [state, setState] = useState(''), [open, setOpen] = useState(null);
  const [asking, setAsking] = useState(null), [newId, setNewId] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState(null);
  const all = (devices.data || []).filter((row) => row.stationId === stationId), text = words.trim().toLowerCase();
  const shown = all.filter((row) => (!text || [row.id, row.serial].join(' ').toLowerCase().includes(text)) && (!product || row.product === product) && (!state || row.registry === state));
  const chosen = all.find((row) => row.key === open);
  const idProblem = newId && !/^[A-Za-z0-9-]{3,24}$/.test(newId.trim()) ? 'Use 3 to 24 letters, numbers or dashes.'
    : (devices.data || []).some((row) => row.id.toLowerCase() === newId.trim().toLowerCase() && row.stationId === stationId) ? 'That device already exists at this station.' : null;

  const ask = (row, kind) => { setAsking({ row, kind }); setNewId(''); setError(''); setMessage(null); };
  const run = async () => {
    const { row, kind } = asking, replacedBy = kind === 'replaced' ? newId.trim() : undefined;
    if (kind === 'replaced' && (!replacedBy || idProblem)) return;
    setBusy(true); setError('');
    try {
      await stationSource.setDevice(row.key, kind, replacedBy);
      recordActivity({ action: AUDIT[kind], forest: row.forestId, target: `${row.stationId}/${row.id}`, details: `${DONE[kind]} ${row.id} at ${row.stationId}${replacedBy ? `, replaced by ${replacedBy}` : ''}` });
      setMessage({ ok: true, text: `${row.id} ${DONE[kind].toLowerCase()}${replacedBy ? ` by ${replacedBy}. The new device registers through the base station` : ''}.` });
      setAsking(null); if (kind === 'removed' || kind === 'replaced') setOpen(null); devices.retry();
    } catch (failure) { setError(explain(failure)); }
    finally { setBusy(false); }
  };
  const actionsFor = (row) => (!canManage ? [] : row.registry === 'active' ? ['blocked', 'replaced', 'removed'] : row.registry === 'blocked' ? ['active', 'replaced', 'removed'] : row.registry === 'new' ? ['removed'] : []);

  return <section className="bs-panel"><div className="bs-panel-head"><h2>Connected devices</h2><SampleChip/>{devices.data && <span className="is-muted" role="status">Showing {shown.length} of {all.length}</span>}</div>
    {message && <div className={`bs-feedback is-banner ${message.ok ? '' : 'is-error'}`} role="status">{message.text}</div>}
    {all.length > 0 && <div className="bs-filters">
      <label>Search<input type="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Device ID or serial number"/></label>
      <label>Product<select value={product} onChange={(event) => setProduct(event.target.value)}><option value="">All nodes</option><option value="vision">Vision Nodes</option><option value="fence">Fence Nodes</option></select></label>
      <label>State<select value={state} onChange={(event) => setState(event.target.value)}><option value="">All states</option>{Object.entries(DEVICE_STATE).map(([key, [word]]) => <option key={key} value={key}>{word}</option>)}</select></label>
    </div>}
    <Resource resource={devices} what="Devices" rows={4} isEmpty={() => !all.length} empty={{ title: 'No devices at this station', hint: 'Vision and Fence Nodes appear here once they register through this base station.' }}>{() => (shown.length
      ? <div className="bs-table-wrap"><table className="bs-table bs-fleet-table">
        <thead><tr><th>Device</th><th>Type</th><th>Registration</th><th>Certificate</th><th>Connection</th><th>Last seen</th><th aria-label="Details"/></tr></thead>
        <tbody>{shown.map((row) => { const [word, tone] = DEVICE_STATE[row.registry] || DEVICE_STATE.active; return <tr key={row.key} className={open === row.key ? 'is-open' : ''}>
          <td><b>{row.id}</b>{row.serial && <small>Serial {row.serial}</small>}</td>
          <td>{row.product === 'fence' ? 'Fence Node' : row.product === 'vision' ? 'Vision Node' : '—'}</td>
          <td><Status tone={tone}>{word}</Status>{row.replacedBy && <small>By {row.replacedBy}</small>}</td>
          <td><CertificateStatus status={row.certificateStatus} expiresAt={row.certificateExpiresAt}/></td>
          <td><Connection value={row.connection}/></td>
          <td>{ago(row.lastSeenAt) || '—'}</td>
          <td><button type="button" className="bs-button is-small" aria-expanded={open === row.key} onClick={() => setOpen(open === row.key ? null : row.key)}>{open === row.key ? 'Close' : 'Details'}</button></td>
        </tr>; })}</tbody></table></div>
      : <EmptyState title="No device matches" hint="Change the search or the filters."/>)}</Resource>

    {chosen && <aside className="bs-device-panel" aria-label={`Device ${chosen.id}`}>
      <div className="bs-panel-head"><h3>{chosen.id} · {chosen.product === 'fence' ? 'Fence Node' : 'Vision Node'}</h3><button type="button" className="bs-icon-button" aria-label="Close details" onClick={() => setOpen(null)}><Icon name="close" size={18}/></button></div>
      <dl className="bs-fact-grid">
        <div><dt>Serial number</dt><dd>{chosen.serial || '—'}</dd></div><div><dt>Product</dt><dd>{PRODUCT_NAMES[chosen.product] || '—'}</dd></div>
        <div><dt>Base station</dt><dd>{chosen.stationId}</dd></div><div><dt>Forest</dt><dd>{chosen.forestName || 'Not placed yet'}</dd></div>
        <div><dt>State</dt><dd><Status tone={(DEVICE_STATE[chosen.registry] || DEVICE_STATE.active)[1]}>{(DEVICE_STATE[chosen.registry] || DEVICE_STATE.active)[0]}</Status></dd></div>
        <div><dt>Registered</dt><dd>{chosen.registeredAt ? formatDateTime(chosen.registeredAt) : '—'}</dd></div>
        <div><dt>Certificate</dt><dd><CertificateStatus status={chosen.certificateStatus} expiresAt={chosen.certificateExpiresAt}/></dd></div>
        <div><dt>Connection</dt><dd><Connection value={chosen.connection}/>{chosen.lastSeenAt && <small>Last seen {ago(chosen.lastSeenAt)}</small>}</dd></div>
      </dl>
      <p className="bs-settings-note">Certificates are issued and revoked by the ZOVIVE cloud. Their contents and keys are never shown here.</p>
      {canManage ? (actionsFor(chosen).length > 0 && <div className="bs-row-actions bs-device-actions">{actionsFor(chosen).map((kind) => <button key={kind} type="button"
        className={`bs-button is-small ${kind === 'removed' ? 'is-danger' : ''}`} onClick={() => ask(chosen, kind)}>{ACTIONS[kind].label}</button>)}</div>)
        : <p className="bs-settings-note">Only Forest Admins and the Executive Admin can block, unblock, remove or replace devices.</p>}
    </aside>}

    {asking && <ConfirmDialog title={ACTIONS[asking.kind].title(asking.row)} confirmLabel={ACTIONS[asking.kind].confirm} danger={ACTIONS[asking.kind].danger !== false}
      busy={busy} error={error} onConfirm={run} onClose={() => setAsking(null)} disabled={asking.kind === 'replaced' && (!newId.trim() || Boolean(idProblem))}>
      <p><b>{asking.row.id}</b> at {asking.row.stationId}{asking.row.serial ? `, serial ${asking.row.serial}` : ''}</p><p>{ACTIONS[asking.kind].text}</p>
      {asking.kind === 'replaced' && <label>New device ID<input value={newId} onChange={(event) => setNewId(event.target.value)} placeholder={asking.row.product === 'fence' ? 'FN-…' : 'VN-…'} aria-invalid={Boolean(idProblem)} autoFocus disabled={busy}/>
        {idProblem && <small className="is-bad" role="alert">{idProblem}</small>}</label>}
    </ConfirmDialog>}
  </section>;
}

/** Station information, registration, connectivity and health, and the device inventory of one base station. */
export function StationDetails({ user, station, devices, onBack, children }) {
  const reg = station.registration || { status: 'unknown', certificate: { status: 'unknown' } }, system = station.system || {};
  const mine = (devices.data || []).filter((row) => row.stationId === station.id && ['active', 'blocked', 'new'].includes(row.registry));
  const tally = (product) => mine.filter((row) => row.product === product), connected = (rows) => rows.filter((row) => row.connection === 'connected').length;
  const vision = tally('vision'), fence = tally('fence');
  return <>
    <div className="bs-details-back"><button type="button" className="bs-button" onClick={onBack}><Icon name="back" size={16}/>All base stations</button></div>
    {reg.status === 'pending' && <div className="bs-banner is-warn" role="status">This base station is waiting to complete registration with the cloud. It sends no data until the cloud has registered it and issued its certificate.</div>}
    {reg.status === 'failed' && <div className="bs-banner is-bad" role="alert">Registration with the cloud failed. The base station retries on its own; check its internet connection and its enrolment with your administrator.</div>}
    <div className="bs-grid-2">
      <section className="bs-panel"><div className="bs-panel-head"><h2>Station information</h2><SampleChip/></div>
        <dl className="bs-fact-grid">
          <div><dt>Name</dt><dd>{station.name || '—'}</dd></div><div><dt>Station ID</dt><dd>{station.id}</dd></div>
          <div><dt>Assigned forest</dt><dd>{station.forestName || station.forestId || 'Not assigned'}</dd></div>
          <div><dt>Products</dt><dd>{station.products.map((key) => PRODUCT_NAMES[key]).join(', ') || '—'}</dd></div>
          <div><dt>Registration</dt><dd><RegistrationStatus status={reg.status}/>{reg.at && <small>{reg.status === 'pending' ? 'Requested' : 'Since'} {day(reg.at)}</small>}</dd></div>
          <div><dt>Station certificate</dt><dd><CertificateStatus status={reg.certificate.status} expiresAt={reg.certificate.expiresAt}/></dd></div>
        </dl></section>
      <section className="bs-panel"><div className="bs-panel-head"><h2>Connectivity and health</h2><SampleChip/></div>
        <dl className="bs-fact-grid">
          <div><dt>Status</dt><dd><StationStatus status={station.status}/></dd></div><div><dt>Last seen</dt><dd>{ago(station.lastSyncAt) || 'Not available'}</dd></div>
          <div><dt>Signal</dt><dd><Signal level={station.signal} named/></dd></div><div><dt>Network</dt><dd>{{ connected: 'Connected', weak: 'Weak', disconnected: 'Disconnected' }[system.network] || '—'}</dd></div>
          <div><dt>Uptime</dt><dd>{uptime(system.uptimeSeconds ?? null) || '—'}</dd></div><div><dt>Storage used</dt><dd>{system.storageUsedPercent == null ? '—' : `${system.storageUsedPercent}%`}</dd></div>
          <div><dt>Vision Nodes</dt><dd>{devices.data ? `${connected(vision)} of ${vision.length} connected` : '…'}</dd></div><div><dt>Fence Nodes</dt><dd>{devices.data ? `${connected(fence)} of ${fence.length} connected` : '…'}</dd></div>
        </dl></section>
    </div>
    {children}
    <DeviceInventory user={user} stationId={station.id} devices={devices}/>
  </>;
}

const STEPS = [['discovered', 'Discovered'], ['authenticating', 'Authenticating'], ['awaiting-cloud', 'Waiting for the cloud'], ['registered', 'Registered']];
/**
 * Station application only: what the station's collector reports about nodes it found nearby and is registering.
 * The base station asks the cloud to register each node; the cloud issues the certificate. Nothing here can do either.
 */
export function OnboardingPanel({ stationId }) {
  const onboarding = useResource(`onboarding:${stationId}`, (options) => stationSource.getOnboarding(stationId, options), POLL_MS);
  const rows = onboarding.data?.devices || [], working = rows.filter((row) => row.step !== 'registered'), settled = rows.filter((row) => row.step === 'registered');
  return <section className="bs-panel"><div className="bs-panel-head"><h2>Device onboarding</h2>
      <SampleChip always why="The local onboarding API between the station application and the collector has not been defined yet."/>
      {onboarding.data && <span className={`bs-chip is-${onboarding.data.collector.reachable ? 'ok' : 'bad'}`}>{onboarding.data.collector.reachable ? 'Collector reachable' : 'Collector not reachable'}</span>}</div>
    <p className="bs-settings-note">Nodes found near this base station register automatically: the base station asks the ZOVIVE cloud, and the cloud checks the node and issues its certificate. This screen only shows the progress.</p>
    <Resource resource={onboarding} what="Onboarding" rows={4} isEmpty={(data) => !data.devices.length} empty={{ title: 'No devices found yet', hint: 'Nodes appear here as soon as the base station discovers them.' }}>{() => <>
      <h3 className="bs-sub-title">Registering now {working.length > 0 && <span className="is-muted">({working.length})</span>}</h3>
      {working.length ? <ul className="bs-onboard-list">{working.map((row) => <li key={row.id} className={row.step === 'failed' ? 'is-failed' : ''}>
        <div className="bs-onboard-head"><span><b>{row.id}</b><small>{row.product === 'fence' ? 'Fence Node' : 'Vision Node'}{row.serial ? ` · Serial ${row.serial}` : ''} · found {ago(row.discoveredAt) || '—'}</small></span>
          <span><Connection value={row.connection}/><CertificateStatus status={row.certificateStatus}/></span></div>
        <ol className="bs-steps" aria-label={`Registration progress for ${row.id}`}>{STEPS.map(([key, label], index) => {
          const at = STEPS.findIndex(([step]) => step === row.step), failedAt = row.step === 'failed' ? Math.max(0, STEPS.findIndex(([step]) => step === row.failure?.step)) : -1;
          const state = row.step === 'failed' ? (index < failedAt ? 'done' : index === failedAt ? 'failed' : 'todo') : index < at ? 'done' : index === at ? 'now' : 'todo';
          return <li key={key} className={`is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>{label}</li>; })}</ol>
        {row.failure && <div className="bs-diagnostic" role="alert"><b>{row.failure.message}</b>{row.failure.code && <code>{row.failure.code}</code>}
          {row.failure.hint && <p>{row.failure.hint}</p>}{row.failure.at && <small>{formatDateTime(row.failure.at)}</small>}</div>}
      </li>)}</ul> : <p className="bs-settings-note">No device is registering at the moment.</p>}
      <h3 className="bs-sub-title">Registered devices <span className="is-muted">({settled.length})</span></h3>
      {settled.length > 0 && <div className="bs-table-wrap"><table className="bs-table bs-fleet-table"><thead><tr><th>Device</th><th>Type</th><th>Certificate</th><th>Connection</th><th>Last seen</th></tr></thead>
        <tbody>{settled.map((row) => <tr key={row.id}><td><b>{row.id}</b>{row.serial && <small>Serial {row.serial}</small>}</td><td>{row.product === 'fence' ? 'Fence Node' : 'Vision Node'}</td>
          <td><CertificateStatus status={row.certificateStatus}/></td><td><Connection value={row.connection}/></td><td>{ago(row.lastSeenAt) || '—'}</td></tr>)}</tbody></table></div>}
    </>}</Resource>
  </section>;
}
