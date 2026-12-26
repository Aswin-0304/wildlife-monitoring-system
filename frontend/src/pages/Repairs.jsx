import { useState } from 'react';
import { Link } from 'react-router-dom';
import { recordActivity } from '../api.js';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { allowed } from '../auth/roles.js';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import { EmptyState, PRODUCT_NAMES, PageHead, Resource, Status, ago, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { explain } from '../services/stations/errors.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';
import { formatDateTime } from '../settings/workspace.js';

const STAGES = { open: ['Open', 'bad'], dispatched: ['Dispatched', 'warn'], 'in-progress': ['In progress', 'warn'], resolved: ['Resolved', 'ok'], unknown: ['Not available', 'muted'] };
const ORDER = ['open', 'dispatched', 'in-progress', 'resolved'];
const SEVERITY = { high: 'High', medium: 'Medium', low: 'Low' };
const HARDWARE = { 'fence-node': 'Fence Node', 'camera-node': 'Camera Node' };
const NEW = { stationId: '', product: '', unitId: '', title: '', severity: 'medium', notes: '' };
const day = (value) => (value ? new Date(`${value}T00:00:00`).getTime() : null);

/**
 * One repair register for both products (SRS FR-DEV-017 to 030). Admins of the forest, and Rangers granted Manage
 * repairs, open and update work orders; only admins assign an external technician (FR-DEV-030). Repairs are never
 * opened automatically from an alert (FR-DEV-024).
 */
export default function Repairs({ user, onLogout }) {
  setViewer(user);
  const { scenario, link, stationLink } = useScope();
  const repairs = useResource(`repairs:${scenario}`, stationSource.getRepairs, POLL_MS);
  const stations = useResource(`repair-stations:${scenario}`, stationSource.listStations);
  useWorkspaceReady(Boolean(repairs.data || repairs.error), !repairs.error);
  const canManage = allowed(user, 'repairs'), canAssign = allowed(user, 'technician');
  const [words, setWords] = useState(''), [product, setProduct] = useState(''), [stage, setStage] = useState('unfinished'), [site, setSite] = useState(''), [component, setComponent] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [creating, setCreating] = useState(false), [form, setForm] = useState(NEW), [editing, setEditing] = useState(null), [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  const rows = repairs.data || [], text = words.trim().toLowerCase(), start = day(from), end = day(to);
  const shown = rows.filter((row) => (!text || [row.id, row.unitId, row.title, row.stationId, row.forestName, row.technician].join(' ').toLowerCase().includes(text))
    && (!product || row.product === product) && (!stage || (stage === 'unfinished' ? row.status !== 'resolved' : row.status === stage))
    && (!site || row.stationId === site) && (!component || row.hardware === component)
    && (start === null || Date.parse(row.updatedAt) >= start) && (end === null || Date.parse(row.updatedAt) < end + 86400000));
  const unfinished = rows.filter((row) => row.status !== 'resolved').length;
  const stationRows = stations.data || [], chosen = stationRows.find((row) => row.id === form.stationId);
  const forestOf = (stationId) => stationRows.find((row) => row.id === stationId)?.forestId || null;
  const filtered = words || product || stage !== 'unfinished' || site || component || from || to;

  const create = async (event) => {
    event.preventDefault();
    if (!form.stationId || !form.product || !form.title.trim()) return;
    setBusy(true); setMessage(null);
    try {
      const row = await stationSource.createRepair({ ...form, title: form.title.trim(), unitId: form.unitId.trim() || null, notes: form.notes.trim() || null });
      recordActivity({ action: 'REPAIR_CREATED', forest: forestOf(row.stationId), target: row.id, details: `Opened ${row.id} at ${row.stationId}: ${row.title}${row.unitId ? ` (${row.unitId})` : ''}, ${SEVERITY[row.severity] || ''} severity` });
      setMessage({ ok: true, text: `Repair ${row.id} opened.` }); setCreating(false); setForm(NEW); repairs.retry();
    } catch (error) { setMessage({ ok: false, text: explain(error) }); }
    finally { setBusy(false); }
  };

  return <ConsoleShell user={user} onLogout={onLogout} page="repairs" crumbs={[['Dashboard', link('/')], ['Repairs']]}>
    <PageHead title="Repairs" sub="Repair work for camera nodes and fence nodes, in both products.">{repairs.data && <span className={`bs-chip is-${unfinished ? 'warn' : 'ok'}`}>{unfinished ? `${unfinished} not finished` : 'Nothing to repair'}</span>}
      {canManage && <button type="button" className="bs-button is-primary" onClick={() => { setCreating(!creating); setMessage(null); }}>{creating ? 'Close' : 'New repair'}</button>}</PageHead>
    {message && <div className={`bs-feedback is-banner ${message.ok ? '' : 'is-error'}`} role={message.ok ? 'status' : 'alert'}>{message.text}</div>}
    {creating && <section className="bs-panel"><div className="bs-panel-head"><h2>New repair</h2></div>
      <form className="bs-form" onSubmit={create}>
        <label>Base station<select required value={form.stationId} onChange={(event) => { const next = stationRows.find((row) => row.id === event.target.value); setForm({ ...form, stationId: event.target.value, product: next?.products.length === 1 ? next.products[0] : '' }); }}><option value="">Choose…</option>{stationRows.map((row) => <option key={row.id} value={row.id}>{row.name || row.id}</option>)}</select></label>
        <label>Product<select required value={form.product} disabled={!chosen} onChange={(event) => setForm({ ...form, product: event.target.value })}><option value="">Choose…</option>{(chosen?.products || []).map((key) => <option key={key} value={key}>{PRODUCT_NAMES[key]}</option>)}</select></label>
        <label>Node or camera<input value={form.unitId} maxLength="32" onChange={(event) => setForm({ ...form, unitId: event.target.value })} placeholder={form.product === 'fence' ? 'e.g. FN-02' : 'e.g. VN-03'}/></label>
        <label>Severity<select value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}>{Object.entries(SEVERITY).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>
        <label className="is-wide">What needs doing<input required maxLength="120" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Replace the broken insulator"/></label>
        <label className="is-wide">Notes<textarea maxLength="500" rows="2" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Optional"/></label>
        <div className="bs-form-actions"><button type="submit" className="bs-button is-primary" aria-busy={Boolean(busy)} disabled={busy || !form.stationId || !form.product || !form.title.trim()}>{busy ? 'Saving…' : 'Open repair'}</button><button type="button" className="bs-button" onClick={() => { setCreating(false); setForm(NEW); }}>Cancel</button></div>
      </form></section>}
    <section className="bs-panel"><div className="bs-panel-head"><h2>Repair list</h2>{repairs.data && <span className="is-muted" role="status">Showing {shown.length} of {rows.length}</span>}</div>
    {rows.length > 0 && <div className="bs-filters bs-history-filters">
      <label>Search<input type="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Repair, node, station or technician"/></label>
      <label>Product<select value={product} onChange={(event) => setProduct(event.target.value)}><option value="">All products</option><option value="vision">Zovive Vision</option><option value="fence">Zovive Fence</option></select></label>
      <label>Site<select value={site} onChange={(event) => setSite(event.target.value)}><option value="">All sites</option>{stationRows.map((row) => <option key={row.id} value={row.id}>{row.name || row.id}</option>)}</select></label>
      <label>Component<select value={component} onChange={(event) => setComponent(event.target.value)}><option value="">All components</option>{Object.entries(HARDWARE).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>
      <label>Status<select value={stage} onChange={(event) => setStage(event.target.value)}><option value="unfinished">Not finished</option><option value="">All</option>{ORDER.map((key) => <option key={key} value={key}>{STAGES[key][0]}</option>)}</select></label>
      <label>Updated from<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)}/></label>
      <label>Updated to<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)}/></label>
      <button type="button" className="bs-button" disabled={!filtered} onClick={() => { setWords(''); setProduct(''); setStage('unfinished'); setSite(''); setComponent(''); setFrom(''); setTo(''); }}>Reset filters</button></div>}
    <Resource resource={repairs} guide what="Repairs" empty={{ title: 'No repairs yet', hint: 'Repair work for cameras and fences will appear here.' }}>{() => (shown.length ? <ul className="bs-station-list bs-repairs">{shown.map((row) => <li key={row.id} className={editing === row.id ? 'is-open' : ''}>
      <span><b>{row.id}</b><small>{SEVERITY[row.severity] ? `${SEVERITY[row.severity]} severity` : 'Severity not available'}</small></span>
      <span><b>{row.title}</b><small>{[HARDWARE[row.hardware], row.unitId, row.source === 'flag' && 'Flagged to site'].filter(Boolean).join(' · ')}</small></span>
      <span>{row.stationId ? <Link to={stationLink(row.stationId)}><b>{row.stationId}</b></Link> : 'Station not available'}<small>{row.forestName || 'Forest not available'}</small></span>
      <span>{PRODUCT_NAMES[row.product] || 'Product not available'}</span>
      <span><Status tone={STAGES[row.status][1]}>{STAGES[row.status][0]}</Status><small>Updated {ago(row.updatedAt) || 'time not available'}</small></span>
      <span>{row.technician ? <><b>{row.technician}</b><small>{[row.technicianPhone, row.technicianTeam].filter(Boolean).join(' · ')}</small></> : 'Unassigned / Pending Admin Dispatch'}
        {canManage && <button type="button" className="bs-button is-small" aria-expanded={editing === row.id} aria-label={`${editing === row.id ? 'Close' : 'Update'} ${row.id}`} onClick={() => { setEditing(editing === row.id ? null : row.id); setMessage(null); }}>{editing === row.id ? 'Close' : 'Update'}</button>}</span>
      {editing === row.id && <RepairEditor row={row} canAssign={canAssign} forest={forestOf(row.stationId)} onDone={(text) => { setEditing(null); setMessage({ ok: true, text }); repairs.retry(); }} onError={(text) => setMessage({ ok: false, text })}/>}
    </li>)}</ul>
      : <EmptyState title="No repair matches" hint="Change the search or the filters."/>)}</Resource>
  </section></ConsoleShell>;
}

/** Moves a work order through its stages (FR-DEV-025) and, for admins, assigns the technician (FR-DEV-027, 030). */
function RepairEditor({ row, canAssign, forest, onDone, onError }) {
  const [status, setStatus] = useState(row.status), [notes, setNotes] = useState(row.notes || ''), [busy, setBusy] = useState(false);
  const [tech, setTech] = useState({ technician: row.technician || '', technicianPhone: row.technicianPhone || '', technicianTeam: row.technicianTeam || '' });
  const technician = tech.technician.trim(), phoneBad = tech.technicianPhone && !/^\+?[0-9 ()-]{6,32}$/.test(tech.technicianPhone.trim());
  const needsTechnician = ['dispatched', 'in-progress'].includes(status) && !technician;
  const save = async (event) => {
    event.preventDefault();
    if (needsTechnician || phoneBad) return;
    const changes = {}, words = [];
    if (status !== row.status) { changes.status = status; words.push(`stage ${STAGES[row.status][0]} → ${STAGES[status][0]}`); }
    if (notes.trim() !== (row.notes || '')) { changes.notes = notes.trim() || null; words.push('notes changed'); }
    const techChanged = canAssign && (technician !== (row.technician || '') || tech.technicianPhone.trim() !== (row.technicianPhone || '') || tech.technicianTeam.trim() !== (row.technicianTeam || ''));
    if (techChanged) Object.assign(changes, { technician: technician || null, technicianPhone: tech.technicianPhone.trim() || null, technicianTeam: tech.technicianTeam.trim() || null });
    if (!words.length && !techChanged) { onDone('Nothing changed.'); return; }
    setBusy(true);
    try {
      await stationSource.updateRepair(row.id, changes);
      if (words.length) recordActivity({ action: 'REPAIR_UPDATED', forest, target: row.id, details: `${row.id}: ${words.join('; ')}` });
      if (techChanged) recordActivity({ action: 'TECHNICIAN_ASSIGNED', forest, target: row.id, details: technician ? `${row.id} assigned to ${technician}${tech.technicianTeam.trim() ? ` (${tech.technicianTeam.trim()})` : ''}` : `${row.id}: technician removed` });
      onDone(`Repair ${row.id} updated.`);
    } catch (error) { onError(explain(error)); }
    finally { setBusy(false); }
  };
  return <form className="bs-form bs-repair-edit" onSubmit={save}>
    <label>Stage<select value={status} onChange={(event) => setStatus(event.target.value)}>{ORDER.map((key) => <option key={key} value={key}>{STAGES[key][0]}</option>)}</select>
      {needsTechnician && <small className="is-bad" role="alert">{canAssign ? 'Assign a technician before dispatching.' : 'An admin must assign a technician before this stage.'}</small>}</label>
    {canAssign ? <>
      <label>Technician<input value={tech.technician} maxLength="80" onChange={(event) => setTech({ ...tech, technician: event.target.value })} placeholder="Name"/></label>
      <label>Contact number<input value={tech.technicianPhone} maxLength="32" onChange={(event) => setTech({ ...tech, technicianPhone: event.target.value })} aria-invalid={Boolean(phoneBad)} placeholder="+91 …"/>{phoneBad && <small className="is-bad" role="alert">Digits, spaces, brackets or dashes.</small>}</label>
      <label>Team<input value={tech.technicianTeam} maxLength="80" onChange={(event) => setTech({ ...tech, technicianTeam: event.target.value })} placeholder="Optional"/></label>
    </> : <p className="bs-settings-note">Only a Forest Admin or the Executive Admin can assign the technician.</p>}
    <label className="is-wide">Notes<textarea rows="2" maxLength="500" value={notes} onChange={(event) => setNotes(event.target.value)}/></label>
    <p className="bs-settings-note is-wide">Opened {formatDateTime(row.createdAt) || 'time not available'}{row.createdBy ? ` by ${row.createdBy}` : ''}.</p>
    <div className="bs-form-actions"><button type="submit" className="bs-button is-primary" aria-busy={Boolean(busy)} disabled={busy || needsTechnician || Boolean(phoneBad)}>{busy ? 'Saving…' : 'Save'}</button></div>
  </form>;
}
