import { Link } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { can } from '../auth/roles.js';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import { EmptyState, ErrorState, LoadingRows, PageHead, Signal, StationStatus, ago, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';

/** Live monitoring outside one station: choose the base station whose cameras to watch. */
export default function LiveIndex({ user, onLogout }) {
  setViewer(can(user, 'company'));
  const { scenario, link, stationLink } = useScope();
  const stations = useResource(`stations:${scenario}`, (options) => stationSource.listStations(options), POLL_MS);
  useWorkspaceReady(Boolean(stations.data || stations.error), !stations.error);
  const vision = (stations.data || []).filter((row) => row.products.includes('vision'));
  const online = vision.filter((row) => row.status === 'online').length;

  return <ConsoleShell user={user} onLogout={onLogout} page="live" crumbs={[['Dashboard', link('/')], ['Live monitoring']]}>
    <PageHead title="Live monitoring" sub="Choose a base station to watch its cameras. Live video stops by itself after 5 minutes without activity.">
      {stations.data && <span className={`bs-chip is-${online === vision.length ? 'ok' : 'warn'}`}>{online} of {vision.length} online</span>}</PageHead>
    {stations.data === null ? <section className="bs-panel bs-page-state">{stations.loading ? <LoadingRows rows={4}/> : <ErrorState error={stations.error} onRetry={stations.retry}/>}</section>
      : !vision.length ? <section className="bs-panel bs-page-state"><EmptyState title="No camera stations" hint="None of your base stations has Zovive Vision, so there is no video to watch."/></section>
      : <div className="bs-pick">{vision.map((row) => <article key={row.id} className="bs-panel">
        <header><span><b>{row.name || row.id}</b><small>{[row.id, row.forestName].filter(Boolean).join(' · ')}</small></span><StationStatus status={row.status}/></header>
        <div className="bs-foot"><span>Last update · <b>{ago(row.lastSyncAt) || '—'}</b></span><Signal level={row.signal} named/></div>
        <Link className={`bs-button ${row.status === 'online' ? 'is-primary' : ''}`} to={stationLink(row.id, {}, 'live')}><Icon name="play" size={17}/>{row.status === 'online' ? 'Watch cameras' : 'Open (offline)'}</Link>
      </article>)}</div>}
  </ConsoleShell>;
}
