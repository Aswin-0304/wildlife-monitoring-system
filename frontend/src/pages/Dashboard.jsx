import { formatDateTime } from '../settings/workspace.js';
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { allowed, can } from '../auth/roles.js';
import { recordActivity } from '../api.js';
import SiteSettings from '../components/station/SiteSettings.jsx';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import LiveMap from '../components/station/LiveMap.jsx';
import { CameraTile, Ticker, recentByCamera, useStreams } from '../components/station/live.jsx';
import { explain } from '../services/stations/errors.js';
import { AlertRows, EmptyState, ErrorState, Flag, LoadingRows, PRODUCT_NAMES, PageHead, Resource, Signal, Stat, StationStatus, Status, ago, clock, newestAlerts, productsLabel, uptime, useNow, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';
import { describeError } from '../services/stations/errors.js';
import CompanyDashboard from './CompanyDashboard.jsx';

const CAMERAS_SHOWN = 4, ROWS_SHOWN = 4;
const OPTIMAL_KV = 7;             // FR-FEN-003: optimal above, not at, 7.0 kV

// Pages of one station: /stations/:id/cameras and so on. The last value is the product the station must have.
const PAGES = { cameras: ['Cameras', 'camera', 'vision'], live: ['Live video', 'play', 'vision'], detections: ['Detections', 'paw', 'vision'], fence: ['Electric fence', 'fence', 'fence'], alerts: ['Alerts', 'alert', null], settings: ['Site settings', 'settings', null] };

/** "/" is the company dashboard for an Executive Admin and the first assigned station for everyone else. */
export default function Dashboard({ user, onLogout, forests = false }) {
  const { stationId, section } = useParams(), company = can(user, 'company');
  setViewer(user);
  if (!can(user, 'forest-data')) return <NoForestData user={user} onLogout={onLogout}/>;
  if (stationId) return <Station id={stationId} section={section} user={user} onLogout={onLogout}/>;
  return company ? <CompanyDashboard forestsOnly={forests} user={user} onLogout={onLogout}/> : <FirstStation user={user} onLogout={onLogout}/>;
}

function Station({ id, ...rest }) {
  const { scenario } = useScope();
  return <StationDashboard key={`${id}:${scenario}`} id={id} scope={scenario} {...rest}/>;
}

function NoForestData({ user, onLogout }) {
  useWorkspaceReady(true);
  return <ConsoleShell user={user} onLogout={onLogout} crumbs={[['Dashboard']]}><PageHead title="Dashboard"/><section className="bs-panel bs-page-state"><EmptyState guide title="No forest data for this account" hint="Your role manages Executive Admin accounts only. Forests, cameras, fences and live video belong to the Executive Admin."/></section></ConsoleShell>;
}

function FirstStation({ user, onLogout }) {
  const { scenario } = useScope();
  const stations = useResource(`stations:${scenario}`, (options) => stationSource.listStations(options));
  const id = stations.data?.[0]?.id;
  useWorkspaceReady(!id && Boolean(stations.data || stations.error), !stations.error);
  if (id) return <Station id={id} home user={user} onLogout={onLogout}/>;
  return <ConsoleShell user={user} onLogout={onLogout} page="overview" crumbs={[['Dashboard']]}><PageHead title="Dashboard"/><section className="bs-panel bs-page-state">
    {stations.error ? <ErrorState guide error={stations.error} onRetry={stations.retry}/> : stations.data ? <EmptyState guide title="No base stations yet" hint="Base stations in your forests will appear here."/> : <LoadingRows rows={6}/>}
  </section></ConsoleShell>;
}

const NETWORK = { connected: ['Connected', 'ok', 'Network connected'], weak: ['Weak connection', 'warn', 'Weak network connection'], disconnected: ['Not connected', 'bad', 'Network not connected'] };
const missing = <em>Not available</em>;
const kv = (value) => (value === null ? null : `${value.toFixed(1)} kV`);

function StationDashboard({ id, section, scope, home, user, onLogout }) {
  const navigate = useNavigate(), location = useLocation(), { link, stationLink } = useScope(), now = useNow();
  const load = (name, wanted, fetcher) => useResource(wanted ? `${name}:${id}:${scope}` : null, fetcher, POLL_MS);
  const station = load('station', true, (options) => stationSource.getStation(id, options));
  const info = station.data, products = info?.products || [];
  // Data for a product the station does not have is never requested, so it can never be shown.
  const hasVision = products.includes('vision'), hasFence = products.includes('fence');
  const asked = new URLSearchParams(window.location.search).get('view'), view = (!section || section === 'alerts') && hasVision && hasFence && products.includes(asked) ? asked : 'all';
  const setView = (next) => navigate(home ? link('/', next === 'all' ? {} : { view: next }) : stationLink(id, next === 'all' ? {} : { view: next }, section));
  const open = (page) => stationLink(id, {}, page);
  useEffect(() => { window.scrollTo(0, 0); }, [section]);
  const cameras = load('cameras', hasVision, (options) => stationSource.getCameras(id, options));
  const detections = load('detections', hasVision, (options) => stationSource.getDetections(id, options));
  const visionNodes = load('vision-nodes', hasVision, (options) => stationSource.getNodes(id, 'vision', options));
  const fence = load('fence', hasFence, (options) => stationSource.getFence(id, options));
  const fenceNodes = load('fence-nodes', hasFence, (options) => stationSource.getNodes(id, 'fence', options));
  const alerts = load('alerts', products.length > 0, (options) => stationSource.getAlerts(id, options));
  const site = load('site', products.length > 0, (options) => stationSource.getSiteSettings(id, options));
  const offline = info?.status === 'offline';
  const streams = useStreams(id, offline, { forestOf: () => info?.forestId, timeoutOf: () => site.data?.values.streamTimeoutMinutes });
  const [focus, setFocus] = useState(null);
  const focusCamera = (cameraId) => { setFocus((old) => (old === cameraId ? null : cameraId)); streams.keep(cameraId); };
  // The first screen is ready when every panel has its data or its error.
  const panels = [hasVision && cameras, hasVision && detections, hasVision && visionNodes, hasFence && fence, hasFence && fenceNodes, products.length > 0 && alerts].filter(Boolean);
  useWorkspaceReady(info ? panels.every((panel) => panel.data || panel.error) : Boolean(station.error), !station.error && panels.every((panel) => !panel.error));

  const showVision = hasVision && view !== 'fence', showFence = hasFence && view !== 'vision';
  const shownAlerts = { ...alerts, data: alerts.data?.filter((alert) => !alert.product || (alert.product === 'vision' ? showVision : showFence)) ?? null };
  const latest = recentByCamera(detections.data?.items, now);
  const searchItems = [
    ...(showVision ? cameras.data || [] : []).map((camera) => ({ key: `c${camera.id}`, title: camera.id, detail: `Camera · ${camera.name || 'No name'}`, to: open('cameras') })),
    ...(showVision ? detections.data?.items || [] : []).map((item) => ({ key: `d${item.id}`, title: item.species, detail: `Detection · ${item.cameraId || 'Unknown camera'}`, to: open('detections') })),
    ...(showVision ? visionNodes.data || [] : []).map((node) => ({ key: `n${node.id}`, title: node.id, detail: 'Camera node', to: open('cameras') })),
    ...(showFence ? fenceNodes.data || [] : []).map((node) => ({ key: `n${node.id}`, title: node.id, detail: 'Fence node', to: open('fence') })),
  ];
  const available = products.length ? Object.keys(PAGES).filter((key) => !PAGES[key][2] || products.includes(PAGES[key][2])) : [];
  const crumbs = [['All base stations', link('/stations')], [info?.forestName || (info ? 'Forest not available' : null)], [info?.id || id, section ? open() : null], section && PAGES[section] && [PAGES[section][0]]].filter((crumb) => crumb && crumb[0]);
  const shell = { user, onLogout, page: section === 'settings' ? 'settings-site' : section || 'overview', station: info ? { id: info.id, products } : null, stationHome: home, products, alerts: products.length ? shownAlerts : null, searchItems, crumbs, jumps: products.length && !section ? ['nodes', 'map', 'system'] : [] };

  if (!info) return <ConsoleShell {...shell}><PageHead title={station.loading ? 'Base station' : 'Base station not available'}/><section className="bs-panel bs-page-state">
    {station.loading ? <LoadingRows rows={6}/> : <ErrorState guide error={station.error} title={station.error?.kind === 'not-found' ? `Base station ${id} was not found` : undefined} onRetry={station.retry}><Link className="bs-button" to={link('/stations')}>All base stations</Link></ErrorState>}
  </section></ConsoleShell>;

  // A page this base station or this account does not have says so. Right after signing in, or with no product at all, the station's own page opens.
  const barred = section === 'settings' && !allowed(user, 'site-settings');
  if (section && (!available.includes(section) || barred)) {
    if (!products.length || location.state?.afterSignIn) return <Navigate to={open()} replace/>;
    const [title, hint] = barred ? ['You do not have access to Site settings', 'Only an administrator, or a Ranger who was given the Site settings permission, can open them.']
      : PAGES[section] ? [`${info.name || info.id} has no ${PAGES[section][0].toLowerCase()} page`, `It does not use ${PRODUCT_NAMES[PAGES[section][2]]}.`]
        : ['Page not found', 'This address does not exist in ZOVIVE. It may have been typed wrongly, or the page has moved.'];
    return <ConsoleShell {...shell} page=""><PageHead title={PAGES[section] ? 'Page not available' : 'Page not found'} sub={[info.name || info.id, info.forestName].filter(Boolean).join(' · ')}/><section className="bs-panel bs-page-state">
      <EmptyState guide title={title} hint={hint}><Link className="bs-button is-primary" to={open()}>Back to the base station</Link></EmptyState></section></ConsoleShell>;
  }
  const nodeActions = { canFlag: allowed(user, 'flag'), station: info, onChanged: () => { visionNodes.retry(); fenceNodes.retry(); } };
  const { system } = info, [network, networkTone, networkLine] = NETWORK[system.network] || [];
  const markers = [
    { id: 'station', type: 'station', title: info.name || info.id, status: { online: 'Online', offline: 'Offline', unknown: 'Status unknown' }[info.status], tone: { online: 'ok', offline: 'bad', unknown: 'muted' }[info.status], location: info.location },
    ...(showVision ? cameras.data || [] : []).map((row) => ({ id: row.id, type: 'camera', title: `${row.id} · ${row.name || 'Camera'}`, status: { online: 'Online', offline: 'Offline', unknown: 'Status unknown' }[row.status], tone: { online: 'ok', offline: 'bad', unknown: 'muted' }[row.status], location: row.location, recent: Boolean(latest[row.id]), detail: latest[row.id] ? `${latest[row.id].species} seen ${ago(latest[row.id].detectedAt)}` : '' })),
    ...(showFence ? fenceNodes.data || [] : []).map((row) => ({ id: row.id, type: 'fence', title: row.id, status: NODE_STATUS[row.status][0], tone: NODE_STATUS[row.status][1], location: row.location, detail: ago(row.lastHeartbeatAt) ? `Last heard from ${ago(row.lastHeartbeatAt)}` : '' })),
  ];
  const wire = { line: showFence ? fence.data?.line : null, lineTone: fence.data?.breakDistanceM != null ? 'bad' : fence.data?.outgoingKv == null ? 'muted' : 'ok' };
  const activeCount = shownAlerts.data ? newestAlerts(shownAlerts.data).length : null;
  const summary = [
    showVision && cameras.data && ['ok', `${cameras.data.length} ${cameras.data.length === 1 ? 'camera' : 'cameras'}`],
    showFence && fenceNodes.data && ['info', `${fenceNodes.data.length} fence ${fenceNodes.data.length === 1 ? 'node' : 'nodes'}`],
    showVision && detections.data && ['warn', `${Object.keys(latest).length} recent ${Object.keys(latest).length === 1 ? 'detection' : 'detections'}`],
    activeCount !== null && ['bad', `${activeCount} active ${activeCount === 1 ? 'alert' : 'alerts'}`],
  ].filter(Boolean);
  const footer = <>
    <span className={`is-${networkTone || 'muted'}`}>● {networkLine || 'Network status not available'}</span>
    <span>Upload speed · <b>{system.uploadMbps !== null ? `${system.uploadMbps} Mbps` : '—'}</b></span>
    <span>Last update · <b>{ago(info.lastSyncAt) || '—'}</b></span>
    <span>Station uptime · <b>{uptime(system.uptimeSeconds) || '—'}</b></span>
  </>;
  const viewName = view === 'all' ? productsLabel(products) : productsLabel([view]);
  const health = <SystemHealth info={info} cameras={showVision ? cameras : null} nodes={visionNodes.data} fence={showFence ? fence : null} streaming={streams.count} network={network} networkTone={networkTone}/>;

  return <ConsoleShell {...shell} footer={footer}>
    <PageHead title={section ? PAGES[section][0] : `Dashboard ${viewName}`.trim()} sub={[info.name || info.id, info.forestName].filter(Boolean).join(' · ')}>
      <StationStatus status={info.status} chip/><span>Last sync {ago(info.lastSyncAt) || 'not available'}</span>
      {hasVision && hasFence && (!section || section === 'alerts') && <div className="bs-switch" role="group" aria-label="Show">{[['all', 'All'], ['vision', 'Vision'], ['fence', 'Fence']].map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>}
      {hasFence && section !== 'fence' && <Link className="bs-button" to={open('fence')}>Open in Fence<Icon name="arrow" size={16}/></Link>}
    </PageHead>
    {offline && <div className="bs-banner" role="alert"><Icon name="antenna" size={26}/><div><b>This base station is offline</b><span>Showing the last data it sent{ago(info.lastSyncAt) ? `, ${ago(info.lastSyncAt)}` : ''}. Live video is not available.</span></div></div>}
    {station.error && <div className="bs-stale" role="status">{describeError(station.error).title}. Station details may be out of date. <button type="button" onClick={station.retry}>Try again</button></div>}

    {!products.length ? <section className="bs-panel bs-page-state"><EmptyState guide title="No products on this base station" hint="It has neither Zovive Vision nor Zovive Fence, so there is nothing to show."/></section>
    : section === 'cameras' ? <><Cameras resource={cameras} streams={streams} offline={offline} latest={latest} full/><VisionNodes resource={visionNodes} {...nodeActions}/></>
    : section === 'live' ? <div className="bs-watch"><Cameras resource={cameras} streams={streams} offline={offline} latest={latest} full focus={focus} onFocus={focusCamera}/>
      <Ticker rows={detections.data?.items.map((item) => ({ ...item, stationId: info.id }))} resource={detections} user={user} forestOf={() => info.forestId} onFocus={(item) => item.cameraId && focusCamera(item.cameraId)}/></div>
    : section === 'settings' ? <SiteSettings station={info} resource={site} user={user}/>
    : section === 'detections' ? <Detections resource={detections} full/>
    : section === 'fence' ? <><Fence fence={fence} nodes={fenceNodes} {...nodeActions}/><LiveMap title="Fence map" markers={markers.filter((row) => row.type !== 'camera')} {...wire}/></>
    : section === 'alerts' ? <ActiveAlerts resource={shownAlerts}/> : <>
      <div className="bs-stats">
        {showVision && <Stat to={open('cameras')} art="cameras" resource={cameras} label="Cameras" value={(rows) => rows.length} tone={(rows) => (rows.every((row) => row.status === 'online') ? 'ok' : 'warn')}
          note={(rows) => { const up = rows.filter((row) => row.status === 'online').length; return !rows.length ? 'No cameras yet' : up === rows.length ? 'All online' : `${up} online · ${rows.length - up} offline`; }}/>}
        {showFence && <Stat to={open('fence')} art="fence-nodes" resource={fenceNodes} label="Fence nodes" value={(rows) => rows.length} tone={(rows) => (rows.some((row) => row.status === 'not-responding') ? 'bad' : rows.some((row) => row.status !== 'ok') ? 'warn' : 'ok')}
          note={(rows) => { const count = (status) => rows.filter((row) => row.status === status).length, ok = count('ok'), weak = count('weak-signal'), lost = count('not-responding'); return !rows.length ? 'No fence nodes yet' : [ok && `${ok} OK`, weak && `${weak} ${weak === 1 ? 'warning' : 'warnings'}`, lost && `${lost} not responding`].filter(Boolean).join(' · ') || 'Status not available'; }}/>}
        <Stat to={open('alerts')} art="active-alerts" resource={shownAlerts} label="Active alerts" value={(rows) => newestAlerts(rows).length} tone={(rows, count) => (!count ? 'ok' : newestAlerts(rows)[0].severity === 'critical' ? 'bad' : 'warn')} note={(rows, count) => (count ? 'Needs attention' : 'All clear')}/>
        {showVision && <Stat to={open('live')} art="live-streams" tone="info" resource={cameras} label="Live streams" value={(rows) => rows.filter((row) => row.status === 'online' && (row.live || streams.state[row.id]?.url)).length} note={(rows) => `Of ${rows.filter((row) => row.status === 'online').length} available`}/>}
        {showVision && <Stat to={open('detections')} art="detections-today" resource={detections} label="Detections today" value={(data) => data.todayCount} note={() => 'Since midnight'}/>}
      </div>
      <div className="bs-ops">
        {showVision ? <Cameras resource={cameras} streams={streams} offline={offline} latest={latest}/> : <Fence fence={fence}/>}
        <NodeHealth vision={showVision ? visionNodes : null} fence={showFence ? fenceNodes : null} power={showFence ? fence : null} open={open}/>
      </div>
      <div className="bs-grid-2 bs-stretch">
        {showVision ? <Detections resource={detections}/> : <ActiveAlerts resource={shownAlerts}/>}
        <LiveMap compact markers={markers} summary={summary} {...wire}/>
      </div>
      {showVision && <div className="bs-grid-2"><ActiveAlerts resource={shownAlerts}/>{showFence ? <Fence fence={fence}/> : health}</div>}
      {(!showVision || showFence) && health}
    </>}
    {/* FR-SET-020 / FR-ALR-005: the pop-up is the site's on-screen alert channel and follows its switch. */}
    {section !== 'alerts' && site.data?.values.onScreenAlerts !== false && <AlertPopup rows={shownAlerts.data} review={open('alerts')}/>}
  </ConsoleShell>;
}

function ActiveAlerts({ resource }) {
  return <section className="bs-panel" id="alerts"><div className="bs-panel-head"><h2>Active alerts</h2></div>
    <Resource resource={resource} what="Alerts" isEmpty={(rows) => !newestAlerts(rows).length} empty={{ title: 'No active alerts', hint: 'Problems that need attention will appear here.' }}>{(rows) => <AlertRows rows={newestAlerts(rows).map((row) => ({ ...row, stationId: null, forestName: null }))}/>}</Resource></section>;
}

/** On-screen pop-up for a critical alert (FR-ALR-005). Closing it keeps the alert in the list. */
function AlertPopup({ rows, review }) {
  const navigate = useNavigate();
  const [closed, setClosed] = useState([]);
  const alert = newestAlerts(rows || []).find((row) => row.severity === 'critical' && !closed.includes(row.id));
  if (!alert) return null;
  return <div className="bs-popup" role="alertdialog" aria-label="Critical alert"><Icon name="alert" size={26}/><div><b>{alert.title}</b><span>{[alert.detail, ago(alert.createdAt)].filter(Boolean).join(' · ')}</span>
    <button type="button" className="bs-button is-primary" onClick={() => { setClosed([...closed, alert.id]); navigate(review); }}>Review</button></div>
    <button type="button" className="bs-icon-button" aria-label="Close" onClick={() => setClosed([...closed, alert.id])}><Icon name="close"/></button></div>;
}

function Cameras({ resource, streams, offline, latest, full = false, focus = null, onFocus }) {
  const [all, setAll] = useState(false);
  const rows = resource.data || [], shown = all || full ? rows : rows.slice(0, CAMERAS_SHOWN);
  const canStart = offline ? [] : shown.filter((camera) => camera.status === 'online' && !streams.state[camera.id]?.url && !streams.state[camera.id]?.busy);
  const live = rows.filter((camera) => streams.state[camera.id]?.url);
  return <section className="bs-panel" id="cameras"><div className="bs-panel-head"><h2>Cameras</h2>
    {rows.length > 0 && <div className="bs-head-actions">{!full && rows.length > CAMERAS_SHOWN && <button type="button" className="bs-button" onClick={() => setAll(!all)}>{all ? 'Show less' : `+${rows.length - CAMERAS_SHOWN} more`}</button>}
      {live.length > 1 && <button type="button" className="bs-button" onClick={() => live.forEach((camera) => streams.stop(camera.id))}><Icon name="stop" size={18}/>Stop all</button>}
      <button type="button" className="bs-button is-primary" disabled={!canStart.length} title="Start every online camera shown below" onClick={() => canStart.forEach((camera) => streams.start(camera))}><Icon name="play" size={18}/>Go live all</button></div>}</div>
    <Resource resource={resource} what="Cameras" rows={4} empty={{ title: 'No cameras yet', hint: 'Cameras connected to this base station will appear here.' }}>{() => <div className={`bs-cameras ${full ? 'is-full' : ''} ${focus && shown.some((camera) => camera.id === focus) ? 'has-focus' : ''}`}>{shown.map((camera) => <CameraTile key={camera.id} camera={camera} stream={streams.state[camera.id]} streams={streams} offline={offline} detection={latest[camera.id]} focused={focus === camera.id} onFocus={onFocus}/>)}</div>}</Resource>
  </section>;
}

function Detections({ resource, full = false }) {
  const [all, setAll] = useState(false);
  const total = resource.data?.items.length || 0;
  return <section className="bs-panel" id="detections"><div className="bs-panel-head"><h2>Detections</h2>{!full && total > ROWS_SHOWN && <button type="button" className="bs-link" onClick={() => setAll(!all)}>{all ? 'Show less' : <>View all<Icon name="arrow" size={15}/></>}</button>}</div>
    <Resource resource={resource} what="Detections" isEmpty={(data) => !data.items.length} empty={{ title: 'No detections yet', hint: 'Animals seen by the cameras will appear here.' }}>{(data) => <div className="bs-detections">{data.items.slice(0, all || full ? undefined : ROWS_SHOWN).map((item) => <details key={item.id}>
      <summary><b>{item.species}</b><i className="bs-bar" aria-hidden="true"><u style={{ width: `${Math.max(0, Math.min(100, item.confidence ?? 0))}%` }}/></i><em>{item.confidence === null ? '—' : `${Math.round(item.confidence)}%`}</em><span>{item.cameraId || 'Unknown camera'}</span><time dateTime={item.detectedAt || undefined}>{clock(item.detectedAt) || '—'}</time><Icon name="right" size={16}/></summary>
      <div className="bs-detail"><Thumb url={item.imageUrl}/><dl><dt>Record</dt><dd>{item.id}</dd><dt>Detected</dt><dd>{item.detectedAt && ago(item.detectedAt) ? `${formatDateTime(item.detectedAt)} (${ago(item.detectedAt)})` : 'Not available'}</dd><dt>Confidence</dt><dd>{item.confidence === null ? 'Not available' : `${item.confidence}%`}</dd><dt>Camera</dt><dd>{item.cameraId || 'Not available'}</dd></dl></div></details>)}</div>}</Resource>
  </section>;
}

function Thumb({ url }) {
  const [bad, setBad] = useState(null);
  return <span className="bs-thumb">{url && url !== bad ? <img src={url} alt="" onError={() => setBad(url)}/> : <Icon name="paw" size={26}/>}</span>;
}

const NODE_STATUS = { ok: ['Working', 'ok'], 'weak-signal': ['Weak signal', 'warn'], 'not-responding': ['Not responding', 'bad'], unknown: ['Not available', 'muted'] };
const SECTOR_STATUS = { ok: ['Normal', 'ok'], warning: ['Needs attention', 'warn'], fault: ['Fault', 'bad'], unknown: ['Not available', 'muted'] };
const PART_STATUS = { ok: ['Working', 'ok'], warning: ['Needs attention', 'warn'], failed: ['Failed', 'bad'], unknown: ['Not available', 'muted'] };
const LOW_BATTERY = 20;
/** The one thing to say about a node, worst first. */
const nodeFlag = (node) => (node.status === 'not-responding' ? ['No heartbeat', 'bad'] : node.parts?.camera === 'failed' ? ['Camera failed', 'bad']
  : node.batteryPercent != null && node.batteryPercent <= LOW_BATTERY ? ['Battery low', 'warn'] : node.status === 'weak-signal' ? ['Weak signal', 'warn'] : node.status === 'unknown' ? ['Not available', 'muted'] : ['OK', 'ok']);

const NODES_SHOWN = 4, WORST = { bad: 0, warn: 1, muted: 2, ok: 3 };
/** Camera and fence nodes in one short list, the ones that need attention first. Every node is on the Cameras and Fence pages. */
function NodeHealth({ vision, fence, power, open }) {
  const reading = power?.data, powerNote = !reading ? null : reading.breakDistanceM !== null ? ['bad', 'Wire cut'] : reading.outgoingKv === null ? null : [reading.outgoingKv > OPTIMAL_KV ? 'ok' : 'warn', `${kv(reading.outgoingKv)} going out`];
  const list = (resource, what, detail, to) => <Resource resource={resource} what={what} rows={3} empty={{ title: `No ${what.toLowerCase()} yet`, hint: `${what} will appear here.` }}>{(rows) => {
    const sorted = rows.map((node) => [node, nodeFlag(node)]).sort((a, b) => WORST[a[1][1]] - WORST[b[1][1]]), rest = sorted.slice(NODES_SHOWN), fine = rest.filter(([, [, tone]]) => tone === 'ok').length;
    return <><ul className="bs-node-rows">{sorted.slice(0, NODES_SHOWN).map(([node, [label, tone]]) => <li key={node.id}><span>{node.id}</span><small>{detail(node)}</small><Flag tone={tone}>{label}</Flag></li>)}</ul>
      {rest.length > 0 && <Link className="bs-link bs-more" to={to}>{fine === rest.length ? `${rest.length} more, all OK` : `${rest.length} more`}<Icon name="arrow" size={15}/></Link>}</>; }}</Resource>;
  return <section className="bs-panel" id="nodes"><div className="bs-panel-head"><h2>Node health</h2></div><div className="bs-nodes">
    {vision && <div><h3 className="bs-kicker">Camera nodes</h3>{list(vision, 'Camera nodes', (node) => (node.batteryPercent === null ? '' : `Battery ${node.batteryPercent}%`), open('cameras'))}</div>}
    {fence && <div><h3 className="bs-kicker">Fence nodes{powerNote && <span className={`is-${powerNote[0]}`}>{powerNote[1]}</span>}</h3>{list(fence, 'Fence nodes', (node) => (ago(node.lastHeartbeatAt) ? `Heard ${ago(node.lastHeartbeatAt)}` : ''), open('fence'))}</div>}
  </div></section>;
}

function Fence({ fence, nodes, canFlag, station, onChanged }) {
  return <section className="bs-panel" id="fence"><div className="bs-panel-head"><h2>Electric fence</h2></div>
    <Resource resource={fence} what="Fence readings" isEmpty={(data) => data.outgoingKv === null && data.returnKv === null && !data.sectors.length} empty={{ title: 'No fence readings yet', hint: 'Power and sector status will appear here.' }}>{(data) => <>
      {data.breakDistanceM !== null && <div className="bs-banner" role="alert"><Icon name="alert" size={26}/><div><b>The fence wire is cut</b><span>{Math.round(data.breakDistanceM).toLocaleString()} m from the base station</span></div></div>}
      <div className="bs-readings">
        <div><span>Power going out</span><strong>{kv(data.outgoingKv) || '—'}</strong>{data.outgoingKv === null ? <Status tone="muted">Not available</Status> : data.outgoingKv > OPTIMAL_KV ? <Status tone="ok">Optimal</Status> : <Status tone="warn">Below optimal</Status>}</div>
        <div><span>Power coming back</span><strong>{kv(data.returnKv) || '—'}</strong>{data.returnKv === null && <Status tone="muted">Not available</Status>}</div>
        {data.sectors.map((row) => { const [label, tone] = SECTOR_STATUS[row.status]; return <div key={row.id} className={`is-sector is-${tone}`}><span>{row.name || row.id}</span><Status tone={tone}>{label}</Status></div>; })}
      </div></>}</Resource>
    {nodes && <><h3 className="bs-kicker bs-subhead">Fence nodes</h3>
      <Resource resource={nodes} what="Fence nodes" empty={{ title: 'No fence nodes yet', hint: 'Fence nodes will appear here.' }}>{(rows) => <ul className="bs-fence-nodes">{rows.map((node) => { const [label, tone] = NODE_STATUS[node.status]; return <li key={node.id}><span><b>{node.id}</b><small>{ago(node.lastHeartbeatAt) ? `Last heard from ${ago(node.lastHeartbeatAt)}` : 'Last contact not available'}</small></span><NodeMarks node={node}/><Status tone={tone}>{label}</Status>{canFlag && <FlagToSite node={node} station={station} onChanged={onChanged}/>}</li>; })}</ul>}</Resource></>}
  </section>;
}

function VisionNodes({ resource, canFlag, station, onChanged }) {
  return <section className="bs-panel" id="vision-nodes"><div className="bs-panel-head"><h2>Camera nodes</h2></div>
    <Resource resource={resource} what="Camera nodes" empty={{ title: 'No camera nodes yet', hint: 'Camera nodes will appear here.' }}>{(rows) => <div className="bs-node-cards">{rows.map((node) => {
      const low = node.batteryPercent !== null && node.batteryPercent <= LOW_BATTERY, failed = node.parts.camera === 'failed';
      const flags = [node.status === 'not-responding' && ['Not responding', 'bad'], failed && ['Camera failed', 'bad'], low && ['Battery low', 'warn'], node.status === 'weak-signal' && ['Weak signal', 'warn']].filter(Boolean);
      return <article key={node.id} className={flags.length ? `is-${flags[0][1]}` : ''}>
        <header><b>{node.id}</b><span>{flags.map(([label, tone]) => <i key={label} className={`is-${tone}`}>{label}</i>)}<NodeMarks node={node}/></span></header>
        <dl>{[['camera', 'Camera'], ['computer', 'Computer'], ['antenna', 'Antenna'], ['power', 'Solar and battery']].map(([part, name]) => { const [label, tone] = PART_STATUS[node.parts[part]]; return <div key={part}><dt>{name}</dt><dd><Status tone={tone}>{label}</Status></dd></div>; })}</dl>
        <footer><span className={low ? 'is-warn' : ''}><Icon name="battery" size={18}/>{node.batteryPercent === null ? 'Battery not available' : `${node.batteryPercent}%`}</span><span><Icon name="sun" size={16}/>{node.charging === null ? 'Not available' : node.charging ? 'Charging' : 'Not charging'}</span><Signal level={node.signal} named/></footer>
        {canFlag && <FlagToSite node={node} station={station} onChanged={onChanged}/>}
      </article>; })}</div>}</Resource>
  </section>;
}

const NodeMarks = ({ node }) => <>{node.registry === 'blocked' && <i className="is-bad">Blocked</i>}{node.flagged && <i className="is-info">Flagged to site</i>}</>;

/** FR-DEV-013: asks for a field inspection of the node; it appears in Repairs. */
function FlagToSite({ node, station, onChanged }) {
  const [busy, setBusy] = useState(false), [note, setNote] = useState(null);
  if (node.flagged) return null;
  const flag = async () => {
    setBusy(true); setNote(null);
    try {
      const repair = await stationSource.flagNode(station.id, node.id, node.product, null);
      recordActivity({ action: 'NODE_FLAGGED', forest: station.forestId, target: `${station.id}/${node.id}`, details: `Flagged ${node.id} at ${station.id} for a field inspection (repair ${repair.id})` });
      onChanged();
    } catch (error) { setNote(explain(error)); }
    finally { setBusy(false); }
  };
  return <span className="bs-flag-site"><button type="button" className="bs-button is-small" aria-busy={Boolean(busy)} disabled={busy} onClick={flag}><Icon name="wrench" size={14}/>{busy ? 'Flagging…' : 'Flag to site'}</button>{note && <small className="is-bad" role="alert">{note}</small>}</span>;
}

/** FR-DSH-024 to 027: station computer, fence, cameras and network. */
function SystemHealth({ info, cameras, nodes, fence, streaming, network, networkTone }) {
  const { storageUsedPercent: storage, temperatureC } = info.system, rows = cameras?.data, charge = nodes?.filter((node) => node.charging !== null) || [];
  return <section className="bs-panel" id="system"><div className="bs-panel-head"><h2>System Health</h2></div><div className="bs-health">
    <div><h3><Icon name="computer" size={19}/>Station computer</h3><dl><dt>Storage used</dt><dd>{storage === null ? missing : `${storage}%`}</dd><dt>Temperature</dt><dd>{temperatureC === null ? missing : `${temperatureC} °C`}</dd></dl></div>
    {fence && <div><h3><Icon name="fence" size={19}/>Electric fence</h3><dl><dt>Power going out</dt><dd>{kv(fence.data?.outgoingKv ?? null) || missing}</dd><dt>Power coming back</dt><dd>{kv(fence.data?.returnKv ?? null) || missing}</dd></dl></div>}
    {cameras && <div><h3><Icon name="camera" size={19}/>Wildlife cameras</h3><dl><dt>Online</dt><dd>{rows ? `${rows.filter((row) => row.status === 'online').length} of ${rows.length}` : missing}</dd><dt>You are watching</dt><dd>{streaming ? `${streaming} live` : 'None'}</dd><dt>Solar charging</dt><dd>{charge.length ? `${charge.filter((node) => node.charging).length} of ${charge.length}` : missing}</dd></dl></div>}
    <div><h3><Icon name="link" size={19}/>Network</h3><dl><dt>Status</dt><dd>{network ? <Status tone={networkTone}>{network}</Status> : missing}</dd><dt>Signal</dt><dd><Signal level={info.signal} named/></dd></dl></div>
  </div></section>;
}
