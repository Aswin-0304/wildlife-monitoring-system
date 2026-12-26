import { useState } from 'react';
import { Link } from 'react-router-dom';
import { recordActivity } from '../api.js';
import { useWorkspaceReady } from '../auth/entry.jsx';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import { useAsk } from '../components/station/dialog.jsx';
import { DataTable, EmptyState, PRODUCT_NAMES, PageHead, Resource, Status, ago, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { explain } from '../services/stations/errors.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';

const STATE = { new: ['New, needs a place', 'warn'], active: ['In service', 'ok'], blocked: ['Blocked', 'bad'], removed: ['Removed', 'muted'], replaced: ['Replaced', 'muted'] };
const WORDS = { blocked: 'Blocked', active: 'Unblocked', removed: 'Removed', replaced: 'Replaced' };
const AUDIT = { blocked: 'DEVICE_BLOCKED', active: 'DEVICE_UNBLOCKED', removed: 'DEVICE_REMOVED', replaced: 'DEVICE_REPLACED' };

/**
 * Field devices (FR-REG-001, 002): nodes register themselves through their base station and get a security certificate;
 * an admin places new ones in the station's forest and can block, unblock, remove or replace any device in their forests.
 */
export default function Devices({ user, onLogout }) {
  setViewer(user);
  const { scenario, link, stationLink } = useScope();
  const devices = useResource(`devices:${scenario}`, stationSource.listDevices, POLL_MS);
  useWorkspaceReady(Boolean(devices.data || devices.error), !devices.error);
  const [words, setWords] = useState(''), [state, setState] = useState(''), [product, setProduct] = useState(''), [busy, setBusy] = useState(null), [message, setMessage] = useState(null), [replacing, setReplacing] = useState(null), [newId, setNewId] = useState('');
  const rows = devices.data || [], text = words.trim().toLowerCase();
  const shown = rows.filter((row) => (!text || [row.id, row.stationId, row.forestName].join(' ').toLowerCase().includes(text)) && (!state || row.registry === state) && (!product || row.product === product));
  const fresh = rows.filter((row) => row.registry === 'new').length;

  const [ask, question] = useAsk();
  const act = async (row, kind, replacedBy) => {
    if (kind === 'removed' && !(await ask({ title: `Remove ${row.id}?`, text: `Remove ${row.id} from ${row.stationId}? It stops sending data and leaves the station's lists.`, confirm: 'Remove' }))) return;
    if (kind === 'blocked' && !(await ask({ title: `Block ${row.id}?`, text: `Block ${row.id} at ${row.stationId}? You can unblock it later on this page.`, confirm: 'Block' }))) return;
    setBusy(row.key); setMessage(null);
    try {
      if (kind === 'assign') {
        const placed = await stationSource.assignDevice(row.key);
        recordActivity({ action: 'DEVICE_ASSIGNED', forest: placed.forestId, target: row.id, details: `Placed new ${PRODUCT_NAMES[row.product] || ''} node ${row.id} in ${placed.forestName || placed.forestId} through ${row.stationId}` });
        setMessage({ ok: true, text: `${row.id} is now in service in ${placed.forestName || placed.forestId}.` });
      } else {
        await stationSource.setDevice(row.key, kind, replacedBy);
        recordActivity({ action: AUDIT[kind], forest: row.forestId, target: `${row.stationId}/${row.id}`, details: `${WORDS[kind]} ${row.id} at ${row.stationId}${replacedBy ? `, replaced by ${replacedBy}` : ''}` });
        setMessage({ ok: true, text: `${row.id} ${WORDS[kind].toLowerCase()}${replacedBy ? ` by ${replacedBy}. Place the new device in its forest below` : ''}.` });
      }
      setReplacing(null); setNewId(''); devices.retry();
    } catch (error) { setMessage({ ok: false, text: explain(error) }); }
    finally { setBusy(null); }
  };
  const idProblem = newId && !/^[A-Za-z0-9-]{3,24}$/.test(newId.trim()) ? 'Use 3 to 24 letters, numbers or dashes.' : rows.some((row) => row.id.toLowerCase() === newId.trim().toLowerCase()) ? 'That device already exists.' : null;

  return <ConsoleShell user={user} onLogout={onLogout} page="devices" crumbs={[['Dashboard', link('/')], ['Devices']]}>
    <PageHead title="Devices" sub="Camera and fence nodes in your forests. New nodes register themselves through their base station and receive a security certificate.">
      {devices.data && <span className={`bs-chip is-${fresh ? 'warn' : 'ok'}`}>{fresh ? `${fresh} new ${fresh === 1 ? 'device needs' : 'devices need'} a place` : 'Every device placed'}</span>}</PageHead>
    {question}{message && <div className={`bs-feedback is-banner ${message.ok ? '' : 'is-error'}`} role={message.ok ? 'status' : 'alert'}>{message.text}</div>}
    <section className="bs-panel"><div className="bs-panel-head"><h2>Device list</h2>{devices.data && <span className="is-muted" role="status">Showing {shown.length} of {rows.length}</span>}</div>
      {rows.length > 0 && <div className="bs-filters is-two">
        <label>Search<input type="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Device, station or forest"/></label>
        <label>Product<select value={product} onChange={(event) => setProduct(event.target.value)}><option value="">All products</option><option value="vision">Zovive Vision</option><option value="fence">Zovive Fence</option></select></label>
        <label>State<select value={state} onChange={(event) => setState(event.target.value)}><option value="">All states</option>{Object.entries(STATE).map(([key, [text]]) => <option key={key} value={key}>{text}</option>)}</select></label></div>}
      <Resource resource={devices} guide what="Devices" empty={{ title: 'No devices yet', hint: 'Nodes appear here when they first connect through a base station.' }}>{() => (shown.length ? <DataTable>
        <thead><tr><th>Device</th><th>Product</th><th>Base station</th><th>Forest</th><th>Certificate</th><th>State</th><th><span className="bs-sr">Actions</span></th></tr></thead>
        <tbody>{shown.map((row) => <tr key={row.key}>
          <td><b>{row.id}</b>{row.registeredAt && row.registry === 'new' && <small>Connected {ago(row.registeredAt)}</small>}</td>
          <td>{PRODUCT_NAMES[row.product] || '—'}</td>
          <td>{row.stationId ? <Link to={stationLink(row.stationId)}>{row.stationId}</Link> : '—'}</td>
          <td>{row.forestName || <span className="is-muted">Not placed yet</span>}</td>
          <td>{row.certificate || '—'}</td>
          <td><Status tone={STATE[row.registry][1]}>{STATE[row.registry][0]}</Status>{row.replacedBy && <small>By {row.replacedBy}</small>}</td>
          <td><span className="bs-row-actions">
            {row.registry === 'new' && <><button type="button" className="bs-button is-small is-primary" aria-label={`Place ${row.id} in forest, ${row.stationId}`} disabled={busy === row.key} onClick={() => act(row, 'assign')}>Place in forest</button><button type="button" className="bs-button is-small is-danger" aria-label={`Remove ${row.id}, ${row.stationId}`} disabled={busy === row.key} onClick={() => act(row, 'removed')}>Remove</button></>}
            {row.registry === 'active' && <><button type="button" className="bs-button is-small" aria-label={`Block ${row.id}, ${row.stationId}`} disabled={busy === row.key} onClick={() => act(row, 'blocked')}>Block</button><button type="button" className="bs-button is-small" aria-label={`Replace ${row.id}, ${row.stationId}`} disabled={busy === row.key} onClick={() => { setReplacing(replacing === row.key ? null : row.key); setNewId(''); }}>Replace</button><button type="button" className="bs-button is-small is-danger" aria-label={`Remove ${row.id}, ${row.stationId}`} disabled={busy === row.key} onClick={() => act(row, 'removed')}>Remove</button></>}
            {row.registry === 'blocked' && <><button type="button" className="bs-button is-small" aria-label={`Unblock ${row.id}, ${row.stationId}`} disabled={busy === row.key} onClick={() => act(row, 'active')}>Unblock</button><button type="button" className="bs-button is-small is-danger" aria-label={`Remove ${row.id}, ${row.stationId}`} disabled={busy === row.key} onClick={() => act(row, 'removed')}>Remove</button></>}
          </span>
          {replacing === row.key && <form className="bs-inline-form" onSubmit={(event) => { event.preventDefault(); if (newId.trim() && !idProblem) act(row, 'replaced', newId.trim()); }}>
            <label>New device ID<input value={newId} onChange={(event) => setNewId(event.target.value)} placeholder={row.product === 'fence' ? 'FN-…' : 'VN-…'} aria-invalid={Boolean(idProblem)} autoFocus/></label>
            {idProblem && <small className="is-bad" role="alert">{idProblem}</small>}
            <button type="submit" className="bs-button is-small is-primary" disabled={!newId.trim() || Boolean(idProblem) || busy === row.key}>Replace</button><button type="button" className="bs-button is-small" onClick={() => setReplacing(null)}>Cancel</button></form>}</td>
        </tr>)}</tbody></DataTable>
        : <EmptyState title="No device matches" hint="Change the search or the filters."/>)}</Resource>
    </section>
  </ConsoleShell>;
}
