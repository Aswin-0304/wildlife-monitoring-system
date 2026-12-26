import { Link } from 'react-router-dom';
import { usersApi } from '../api.js';
import { useWorkspaceReady } from '../auth/entry.jsx';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import ForestManager from '../components/station/ForestManager.jsx';
import LiveMap from '../components/station/LiveMap.jsx';
import { managesForests } from '../auth/roles.js';
import { AlertRows, ErrorState, PageHead, Resource, Stat, Status, ago, newestAlerts, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, stationSource } from '../services/stations/index.js';

const SHOWN = 6;

/** Every forest in one place, for the Executive Admin (SRS FR-DSH-001 to 004, FR-ALR-002 to 004, FR-HQ-003 and 004). */
export default function CompanyDashboard({ user, onLogout, forestsOnly = false }) {
  const { scenario, link, stationLink } = useScope();
  const load = (name, fetcher) => useResource(`company-${name}:${scenario}`, fetcher, POLL_MS);
  const stations = load('stations', stationSource.listStations), overview = load('overview', stationSource.getOverview);
  const alerts = load('alerts', stationSource.getAllAlerts), events = load('events', stationSource.getEvents);
  // Accounts are real data from our own backend, not sample data: count the active ones the Executive Admin looks after.
  const people = useResource('company-users', () => usersApi.list(), POLL_MS);
  const all = [stations, overview, alerts, events];
  useWorkspaceReady(all.every((panel) => panel.data || panel.error), all.every((panel) => !panel.error));

  const rows = stations.data || [], critical = newestAlerts(alerts.data || []).filter((row) => row.severity === 'critical');
  const online = (list) => list.filter((row) => row.status === 'online').length;
  const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const searchItems = rows.map((row) => ({ key: row.id, title: row.name || row.id, detail: [row.id, row.forestName].filter(Boolean).join(' · '), to: stationLink(row.id) }));
  const product = (key) => rows.filter((row) => row.products.includes(key));
  const shell = { user, onLogout, page: forestsOnly ? 'forests' : 'overview', alerts, searchItems, jumps: forestsOnly ? [] : ['map', 'system'], crumbs: forestsOnly ? [['Dashboard', link('/')], ['Forests']] : [['All forests']] };

  // With nothing at all to show, one clear message is better than the same one in every panel.
  if (all.every((panel) => panel.error && !panel.data)) return <ConsoleShell {...shell} alerts={null} jumps={[]}><PageHead title={forestsOnly ? 'Forests' : 'All forests'}/><section className="bs-panel bs-page-state"><ErrorState guide error={stations.error} onRetry={() => all.forEach((panel) => panel.retry())}/></section></ConsoleShell>;

  const forestList = <section className="bs-panel" id="forests"><div className="bs-panel-head"><h2>Forests</h2></div><Resource resource={overview} what="Forests" isEmpty={(data) => !data.forests.length} empty={{ title: 'No forests yet', hint: 'Forests will appear here once they are created.' }}>{(data) => <ul className="bs-rows">{data.forests.map((forest) => {
        const own = rows.filter((row) => row.forestId === forest.id), down = own.length - online(own), open = alerts.data ? newestAlerts(alerts.data).filter((row) => own.some((item) => item.id === row.stationId)).length : null;
        return <li key={forest.id}><Link to={link('/stations', { forest: forest.id })}><span><b>{forest.name || forest.id}</b><small>{stations.data ? `${own.length} ${own.length === 1 ? 'station' : 'stations'}` : 'Stations not available'}{open === null ? '' : ` · ${open} active ${open === 1 ? 'alert' : 'alerts'}`}</small></span>{!stations.data || !own.length ? <Status tone="muted">{stations.data ? 'No stations' : 'Not available'}</Status> : down ? <Status tone="bad">{down} offline</Status> : <Status tone="ok">All online</Status>}</Link></li>; })}</ul>}</Resource></section>;
  const map = <LiveMap wide title="Map of base stations" markers={rows.map((row) => ({ id: row.id, type: 'station', title: row.name || row.id, status: { online: 'Online', offline: 'Offline', unknown: 'Status unknown' }[row.status], tone: { online: 'ok', offline: 'bad', unknown: 'muted' }[row.status], detail: row.forestName || '', location: row.location, to: stationLink(row.id) }))}/>;
  const updated = stations.loadedAt ? `Updated ${ago(new Date(stations.loadedAt).toISOString())}` : '';
  if (forestsOnly) return <ConsoleShell {...shell}><PageHead title="Forests" sub="Every forest and how its base stations are doing."><span>{updated}</span></PageHead>{forestList}{managesForests(user) && <ForestManager stations={stations} scenario={scenario} onChanged={() => { stations.retry(); overview.retry(); }}/>}{map}</ConsoleShell>;

  return <ConsoleShell {...shell}>
    <PageHead title="All forests" sub="Company dashboard for Zovive Vision and Zovive Fence."><span>{updated}</span><Link className="bs-button is-primary" to={link('/stations')}>All base stations<Icon name="arrow" size={16}/></Link></PageHead>
    {critical.length > 0 && <div className="bs-banner" role="alert"><Icon name="alert" size={28}/><div><b>{critical.length === 1 ? '1 critical alert needs attention' : `${critical.length} critical alerts need attention`}</b><span>{critical[0].title}{critical[0].forestName ? `, ${critical[0].forestName}` : ''}{critical.length > 1 ? `, and ${critical.length - 1} more` : ''}</span></div><button type="button" className="bs-button" onClick={() => jump('alerts')}>Review</button></div>}

    <div className="bs-product-cards">{[['vision', 'cameras', 'Zovive Vision', 'Wildlife cameras and animal detections'], ['fence', 'fence-nodes', 'Zovive Fence', 'Electric fence power and wire breaks']].map(([key, art, name, about]) => <Link key={key} to={link('/stations', { product: key })} className="bs-panel"><img src={`/images/dashboard/${art}.webp`} alt="" draggable="false"/><span><b>{name}</b><small>{about}</small></span><span className="bs-product-count">{stations.data ? <><b>{online(product(key))} of {product(key).length}</b><small>stations online</small></> : <small>{stations.loading ? 'Loading' : 'Not available'}</small>}</span><Icon name="right" size={20}/></Link>)}</div>

    <div className="bs-stats">
      <Stat to={link('/forests')} icon="forest" resource={overview} label="Forests" value={(data) => data.forests.length} note={() => 'Under your control'}/>
      <Stat to={link('/stations')} icon="station" resource={stations} label="Base stations online" value={(list) => `${online(list)} of ${list.length}`} tone={(list) => (online(list) === list.length ? 'ok' : 'warn')} note={(list) => (!list.length ? 'No stations yet' : online(list) === list.length ? 'All available' : `${list.length - online(list)} not available`)}/>
      <Stat to={link('/repairs')} icon="wrench" resource={overview} label="Open repairs" value={(data) => data.openRepairs} tone={(data, count) => (count ? 'warn' : 'ok')} note={(data, count) => (count ? 'Work to finish' : 'Nothing to repair')}/>
      <Stat to={link('/users')} icon="users" tone="info" resource={people} label="Active users" value={(data) => (data.users || []).filter((row) => row.status === 'ACTIVE').length} note={() => 'Across all forests'}/>
    </div>

    <div className="bs-grid-2">
      <section className="bs-panel" id="alerts"><div className="bs-panel-head"><h2>Recent alerts</h2></div><Resource resource={alerts} what="Alerts" isEmpty={(list) => !newestAlerts(list).length} empty={{ title: 'No active alerts', hint: 'Problems in any forest will appear here.' }}>{(list) => <AlertRows rows={newestAlerts(list).slice(0, Math.max(SHOWN, critical.length))} to={(row, body) => <Link to={stationLink(row.stationId)}>{body}</Link>}/>}</Resource></section>
      <section className="bs-panel" id="events"><div className="bs-panel-head"><h2>Recent events</h2></div><Resource resource={events} what="Events" isEmpty={(list) => !list.length} empty={{ title: 'No events yet', hint: 'Animal sightings and fence events will appear here.' }}>{(list) => <ul className="bs-rows">{list.slice(0, SHOWN).map((row) => <li key={row.id}><div><span><b>{row.species ? `${row.species}${row.confidence === null ? '' : ` · ${row.confidence}%`}` : `${row.title || 'Event'}${row.breakDistanceM === null ? '' : ` · ${row.breakDistanceM} m away`}`}</b><small>{[row.forestName, row.stationId, ago(row.at) || 'Time not available'].filter(Boolean).join(' · ')}</small></span><i className={`bs-badge is-${row.product}`}>{{ vision: 'Camera Node', fence: 'Fence Node' }[row.product] || 'Unknown source'}</i></div></li>)}</ul>}</Resource></section>
      {map}
      {forestList}
      <section className="bs-panel" id="system"><div className="bs-panel-head"><h2>System Health</h2></div><Resource resource={overview} what="System health" isEmpty={() => false}>{(data) => <div className="bs-meters">
        <Meter icon="station" name="Base stations" part={stations.data ? online(rows) : null} total={rows.length}/><Meter icon="camera" name="Cameras" part={data.cameras.online} total={data.cameras.total}/><Meter icon="nodes" name="Nodes" part={data.nodes.online} total={data.nodes.total}/>
        <Meter icon="database" name="Storage used" part={data.storageUsedPercent} total={100} percent/></div>}</Resource></section>
    </div>
  </ConsoleShell>;
}

/** Share of equipment online, or of storage used (where more is worse). */
function Meter({ icon, name, part, total, percent = false }) {
  const known = part !== null && total !== null && total > 0, share = known ? (part / total) * 100 : 0;
  const tone = !known ? 'muted' : percent ? (share >= 90 ? 'bad' : share >= 75 ? 'warn' : 'ok') : share === 100 ? 'ok' : share ? 'warn' : 'bad';
  const word = { ok: 'Normal', warn: 'Needs attention', bad: percent ? 'Almost full' : 'Offline', muted: 'Not available' }[tone];
  return <div className="bs-meter"><Icon name={icon} size={22}/><span>{name}</span><b>{known ? (percent ? `${part}%` : `${part} of ${total} online`) : '—'}</b><Status tone={tone}>{word}</Status><i aria-hidden="true"><u className={`is-${tone}`} style={{ width: `${share}%` }}/></i></div>;
}
