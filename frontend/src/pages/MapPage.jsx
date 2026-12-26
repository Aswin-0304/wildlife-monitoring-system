import { useState } from 'react';
import { useWorkspaceReady } from '../auth/entry.jsx';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import LiveMap from '../components/station/LiveMap.jsx';
import { ErrorState, PageHead, ago, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';

const STATUS = { online: ['Online', 'ok'], offline: ['Offline', 'bad'], unknown: ['Status unknown', 'muted'] };

/** The map on its own page: every base station the signed-in person may see, by forest and product. */
export default function MapPage({ user, onLogout }) {
  setViewer(user);
  const { scenario, link, stationLink } = useScope();
  const stations = useResource(`map-stations:${scenario}`, stationSource.listStations, POLL_MS);
  const alerts = useResource(`map-alerts:${scenario}`, stationSource.getAllAlerts, POLL_MS);
  useWorkspaceReady(Boolean(stations.data || stations.error), !stations.error);
  const [forest, setForest] = useState(''), [product, setProduct] = useState(''), [status, setStatus] = useState('');

  const rows = stations.data || [];
  const forests = [...new Map(rows.filter((row) => row.forestId).map((row) => [row.forestId, row.forestName || row.forestId])).entries()];
  const shown = rows.filter((row) => (!forest || row.forestId === forest) && (!product || row.products.includes(product)) && (!status || row.status === status));
  const markers = shown.map((row) => { const [word, tone] = STATUS[row.status] || STATUS.unknown; return { id: row.id, type: 'station', title: row.name || row.id, status: word, tone, detail: [row.forestName, row.products.map((key) => (key === 'vision' ? 'Vision' : 'Fence')).join(' + ')].filter(Boolean).join(' · '), location: row.location, to: stationLink(row.id) }; });
  const searchItems = rows.map((row) => ({ key: row.id, title: row.name || row.id, detail: [row.id, row.forestName].filter(Boolean).join(' · '), to: stationLink(row.id) }));
  const filtered = forest || product || status;

  return <ConsoleShell user={user} onLogout={onLogout} page="map-page" alerts={alerts} searchItems={searchItems} crumbs={[['Dashboard', link('/')], ['Map']]}>
    <PageHead title="Map" sub="Where every base station is and how it is doing. Open a station from its pin.">{stations.loadedAt && <span>Updated {ago(new Date(stations.loadedAt).toISOString())}</span>}</PageHead>
    {stations.data === null && !stations.loading ? <section className="bs-panel bs-page-state"><ErrorState guide error={stations.error} title="Stations not available" onRetry={stations.retry}/></section> : <>
      {rows.length > 0 && <div className="bs-map-filters">
        {forests.length > 1 && <label>Forest<select value={forest} onChange={(event) => setForest(event.target.value)}><option value="">All forests</option>{forests.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <label>Product<select value={product} onChange={(event) => setProduct(event.target.value)}><option value="">All</option><option value="vision">Vision</option><option value="fence">Fence</option></select></label>
        <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Any status</option><option value="online">Online</option><option value="offline">Offline</option><option value="unknown">Status unknown</option></select></label>
        {filtered && <button type="button" className="bs-link bs-reset" onClick={() => { setForest(''); setProduct(''); setStatus(''); }}>Reset filters</button>}
        <span className="is-muted" role="status">{shown.length} of {rows.length} stations</span>
      </div>}
      <LiveMap tall title={forest ? `Base stations in ${forests.find(([id]) => id === forest)?.[1]}` : 'Base stations'} markers={markers}/>
    </>}
  </ConsoleShell>;
}
