import { Link, useSearchParams } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { can } from '../auth/roles.js';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import { EmptyState, PageHead, Products, Resource, Signal, StationStatus, ago, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';

/** SRS FR-DEV-001 to 007: oversight only, so there are no controls for the equipment itself. */
export default function BaseStations({ user, onLogout }) {
  const company = can(user, 'company');
  setViewer(company);
  const { scenario, link, stationLink } = useScope(), [params, setParams] = useSearchParams();
  const stations = useResource(`stations:${scenario}`, stationSource.listStations, POLL_MS);
  useWorkspaceReady(Boolean(stations.data || stations.error), !stations.error);
  // The filters live in the address, so Back and shared links keep them.
  const filter = (name) => params.get(name) || '';
  const set = (name, value) => setParams((old) => { const next = new URLSearchParams(old); if (value) next.set(name, value); else next.delete(name); return next; }, { replace: true });
  const clear = () => setParams(scenario ? { scenario } : {}, { replace: true });
  const rows = stations.data || [], words = filter('q').trim().toLowerCase();
  const forests = [...new Map(rows.filter((row) => row.forestId).map((row) => [row.forestId, row.forestName || row.forestId]))];
  const shown = rows.filter((row) => (!words || [row.id, row.name, row.forestName].join(' ').toLowerCase().includes(words)) && (!filter('product') || row.products.includes(filter('product'))) && (!filter('forest') || row.forestId === filter('forest')) && (!filter('status') || row.status === filter('status')));

  const title = company ? 'All base stations' : 'My base stations', up = rows.filter((row) => row.status === 'online').length;
  return <ConsoleShell user={user} onLogout={onLogout} page="stations" crumbs={[['Dashboard', link('/')], [title]]} searchItems={rows.map((row) => ({ key: row.id, title: row.name || row.id, detail: [row.id, row.forestName].filter(Boolean).join(' · '), to: stationLink(row.id) }))}>
    <PageHead title={title} sub="Every base station you can see, with its products and connection.">{stations.data && <span className={`bs-chip is-${up === rows.length ? 'ok' : 'warn'}`}>{up} of {rows.length} online</span>}</PageHead>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Base stations</h2>{stations.data && <span className="is-muted" role="status">Showing {shown.length} of {rows.length}</span>}</div>
      {rows.length > 0 && <div className="bs-filters">
        <label>Search<input type="search" value={filter('q')} onChange={(event) => set('q', event.target.value)} placeholder="Name, ID or forest"/></label>
        <label>Product<select value={filter('product')} onChange={(event) => set('product', event.target.value)}><option value="">All products</option><option value="vision">Zovive Vision</option><option value="fence">Zovive Fence</option></select></label>
        <label>Forest<select value={filter('forest')} onChange={(event) => set('forest', event.target.value)}><option value="">All forests</option>{forests.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Status<select value={filter('status')} onChange={(event) => set('status', event.target.value)}><option value="">Any status</option><option value="online">Online</option><option value="offline">Offline</option><option value="unknown">Unknown</option></select></label>
      </div>}
      <Resource resource={stations} what="Base stations" empty={{ title: 'No base stations yet', hint: 'Base stations you can access will appear here.' }}>{() => (shown.length ? <ul className="bs-station-list">{shown.map((row) => <li key={row.id}>
        <span><Link to={stationLink(row.id)}><b>{row.name || row.id}</b></Link><small>{row.id}</small></span><span>{row.forestName || 'Forest not available'}</span>
        <span><StationStatus status={row.status}/><small>Last update: {ago(row.lastSyncAt) || 'not available'}</small></span><Signal level={row.signal} named/><Products products={row.products}/>
        <span className="bs-open">{row.products.includes('vision') && <Link className="bs-button" to={stationLink(row.id, { view: 'vision' })}><Icon name="eye" size={17}/>Open Vision</Link>}{row.products.includes('fence') && <Link className="bs-button" to={stationLink(row.id, { view: 'fence' })}><Icon name="fence" size={17}/>Open Fence</Link>}</span></li>)}</ul>
        : <div><EmptyState title="No station matches" hint="Change the search or the filters."/><div className="bs-state-actions bs-clear"><button type="button" className="bs-button" onClick={clear}>Clear filters</button></div></div>)}</Resource>
    </section>
  </ConsoleShell>;
}
