import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { can } from '../auth/roles.js';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import { EmptyState, PRODUCT_NAMES, PageHead, Resource, Status, ago, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';

const STAGES = { open: ['Open', 'bad'], dispatched: ['Dispatched', 'warn'], 'in-progress': ['In progress', 'warn'], resolved: ['Resolved', 'ok'], unknown: ['Not available', 'muted'] };
const SEVERITY = { high: 'High', medium: 'Medium', low: 'Low' };
const HARDWARE = { 'fence-node': 'Fence Node', 'camera-node': 'Camera Node' };

/** One list for both products (SRS FR-DEV-017 to 021, 025 to 028). Reading only: changes need the backend. */
export default function Repairs({ user, onLogout }) {
  setViewer(can(user, 'company'));
  const { scenario, link, stationLink } = useScope();
  const repairs = useResource(`repairs:${scenario}`, stationSource.getRepairs, POLL_MS);
  useWorkspaceReady(Boolean(repairs.data || repairs.error), !repairs.error);
  const [words, setWords] = useState(''), [product, setProduct] = useState(''), [stage, setStage] = useState('unfinished');
  const rows = repairs.data || [], text = words.trim().toLowerCase();
  const shown = rows.filter((row) => (!text || [row.id, row.unitId, row.title, row.stationId, row.forestName, row.technician].join(' ').toLowerCase().includes(text)) && (!product || row.product === product) && (!stage || (stage === 'unfinished' ? row.status !== 'resolved' : row.status === stage)));
  const unfinished = rows.filter((row) => row.status !== 'resolved').length;
  return <ConsoleShell user={user} onLogout={onLogout} page="repairs" crumbs={[['Dashboard', link('/')], ['Repairs']]}>
    <PageHead title="Repairs" sub="Repair work for camera nodes and fence nodes, in both products.">{repairs.data && <span className={`bs-chip is-${unfinished ? 'warn' : 'ok'}`}>{unfinished ? `${unfinished} not finished` : 'Nothing to repair'}</span>}</PageHead>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Repair list</h2>{repairs.data && <span className="is-muted" role="status">Showing {shown.length} of {rows.length}</span>}</div>
    {rows.length > 0 && <div className="bs-filters is-two">
      <label>Search<input type="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Repair, node, station or technician"/></label>
      <label>Product<select value={product} onChange={(event) => setProduct(event.target.value)}><option value="">All products</option><option value="vision">Zovive Vision</option><option value="fence">Zovive Fence</option></select></label>
      <label>Status<select value={stage} onChange={(event) => setStage(event.target.value)}><option value="unfinished">Not finished</option><option value="">All</option>{['open', 'dispatched', 'in-progress', 'resolved'].map((key) => <option key={key} value={key}>{STAGES[key][0]}</option>)}</select></label></div>}
    <Resource resource={repairs} what="Repairs" empty={{ title: 'No repairs yet', hint: 'Repair work for cameras and fences will appear here.' }}>{() => (shown.length ? <ul className="bs-station-list bs-repairs">{shown.map((row) => <li key={row.id}>
      <span><b>{row.id}</b><small>{SEVERITY[row.severity] ? `${SEVERITY[row.severity]} severity` : 'Severity not available'}</small></span>
      <span><b>{row.title}</b><small>{[HARDWARE[row.hardware], row.unitId].filter(Boolean).join(' · ')}</small></span>
      <span>{row.stationId ? <Link to={stationLink(row.stationId)}><b>{row.stationId}</b></Link> : 'Station not available'}<small>{row.forestName || 'Forest not available'}</small></span>
      <span>{PRODUCT_NAMES[row.product] || 'Product not available'}</span>
      <span><Status tone={STAGES[row.status][1]}>{STAGES[row.status][0]}</Status><small>Updated {ago(row.updatedAt) || 'time not available'}</small></span>
      <span>{row.technician || 'Unassigned / Pending Admin Dispatch'}</span></li>)}</ul>
      : <EmptyState title="No repair matches" hint="Change the search or the filters."/>)}</Resource>
  </section></ConsoleShell>;
}
