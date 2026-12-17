import { Link, useLocation } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import { PRODUCT_NAMES, Resource, ago } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, stationSource } from '../services/stations/index.js';

export default function BaseStations({ user, onLogout }) {
  const { search } = useLocation();
  const stations = useResource(`stations${search}`, (options) => stationSource.listStations(options), POLL_MS);
  useWorkspaceReady(Boolean(stations.data || stations.error), !stations.error);
  const to = (id) => `/stations/${encodeURIComponent(id)}`;
  return <ConsoleShell user={user} onLogout={onLogout} searchItems={(stations.data || []).map((row) => ({ key: row.id, title: row.id, detail: row.name || row.region || '', to: to(row.id) }))}>
    <section className="bs-panel"><div className="bs-panel-head"><h1>All base stations</h1></div>
      <Resource resource={stations} what="Base stations" empty={{ title: 'No base stations yet', hint: 'Base stations you can access will appear here.' }}>{(rows) => <div className="bs-station-list">{rows.map((row) => <Link key={row.id} to={{ pathname: to(row.id), search }}>
        <span><b>{row.id}</b><small>{row.name || 'Name not available'}</small></span><span className="bs-products">{row.products.length ? row.products.map((key) => <i key={key}><Icon name={key === 'fence' ? 'fence' : 'eye'} size={16}/>{PRODUCT_NAMES[key]}</i>) : 'No products'}</span>
        <span><b className={`bs-dot-label is-${{ online: 'ok', offline: 'bad', unknown: 'muted' }[row.status]}`}>{{ online: 'Online', offline: 'Offline', unknown: 'Status unknown' }[row.status]}</b><small>Last sync: {ago(row.lastSyncAt) || 'not available'}</small></span><Icon name="right" size={18}/></Link>)}</div>}</Resource>
    </section>
  </ConsoleShell>;
}
