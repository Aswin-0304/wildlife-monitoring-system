import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { can } from '../auth/roles.js';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import LiveMap from '../components/station/LiveMap.jsx';
import { AlertRows, EmptyState, ErrorState, LoadingRows, PRODUCT_NAMES, Resource, Signal, Stat, StationStatus, Status, ago, clock, newestAlerts, uptime, useNow, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';
import { describeError } from '../services/stations/errors.js';
import CompanyDashboard from './CompanyDashboard.jsx';

const CAMERAS_SHOWN = 4, ROWS_SHOWN = 4;
const STREAM_MS = 5 * 60000;      // FR-VID-007: a stream nobody attends to stops after 5 minutes
const HIGHLIGHT_MS = 5 * 60000;   // FR-DET-010: a camera stays highlighted for 5 minutes after a detection
const OPTIMAL_KV = 7;             // FR-FEN-003: optimal above, not at, 7.0 kV

// Pages of one station: /stations/:id/cameras and so on. The last value is the product the station must have.
const PAGES = { cameras: ['Cameras', 'camera', 'vision'], live: ['Live video', 'play', 'vision'], detections: ['Detections', 'paw', 'vision'], fence: ['Electric fence', 'fence', 'fence'], alerts: ['Alerts', 'alert', null] };

/** "/" is the company dashboard for an Executive Admin and the first assigned station for everyone else. */
export default function Dashboard({ user, onLogout, forests = false }) {
  const { stationId, section } = useParams(), company = can(user, 'company');
  setViewer(company);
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
  return <ConsoleShell user={user} onLogout={onLogout}><section className="bs-panel bs-page-state"><EmptyState title="No forest data for this account" hint="Your role manages Executive Admin accounts only. Forests, cameras, fences and live video belong to the Executive Admin."/></section></ConsoleShell>;
}

function FirstStation({ user, onLogout }) {
  const { scenario } = useScope();
  const stations = useResource(`stations:${scenario}`, (options) => stationSource.listStations(options));
  const id = stations.data?.[0]?.id;
  useWorkspaceReady(!id && Boolean(stations.data || stations.error), !stations.error);
  if (id) return <Station id={id} home user={user} onLogout={onLogout}/>;
  return <ConsoleShell user={user} onLogout={onLogout} page="home"><section className="bs-panel bs-page-state">
    {stations.error ? <ErrorState error={stations.error} onRetry={stations.retry}/> : stations.data ? <EmptyState title="No base stations yet" hint="Base stations in your forests will appear here."/> : <LoadingRows rows={6}/>}
  </section></ConsoleShell>;
}

const NETWORK = { connected: ['Connected', 'ok'], weak: ['Weak connection', 'warn'], disconnected: ['Not connected', 'bad'] };
const missing = <em>Not available</em>;
const kv = (value) => (value === null ? null : `${value.toFixed(1)} kV`);

function StationDashboard({ id, section, scope, home, user, onLogout }) {
  const navigate = useNavigate(), { link, stationLink } = useScope(), now = useNow();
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
  const offline = info?.status === 'offline';
  const streams = useStreams(id, offline);
  // The first screen is ready when every panel has its data or its error.
  const panels = [hasVision && cameras, hasVision && detections, hasVision && visionNodes, hasFence && fence, hasFence && fenceNodes, products.length > 0 && alerts].filter(Boolean);
  useWorkspaceReady(info ? panels.every((panel) => panel.data || panel.error) : Boolean(station.error), !station.error && panels.every((panel) => !panel.error));

  const showVision = hasVision && view !== 'fence', showFence = hasFence && view !== 'vision';
  const shownAlerts = { ...alerts, data: alerts.data?.filter((alert) => !alert.product || (alert.product === 'vision' ? showVision : showFence)) ?? null };
  const latest = {};        // the newest detection of each camera, if it is recent enough to highlight
  for (const item of detections.data?.items || []) {
    const at = Date.parse(item.detectedAt);
    if (item.cameraId && now - at < HIGHLIGHT_MS && !(Date.parse(latest[item.cameraId]?.detectedAt) >= at)) latest[item.cameraId] = item;
  }
  const searchItems = [
    ...(showVision ? cameras.data || [] : []).map((camera) => ({ key: `c${camera.id}`, title: camera.id, detail: `Camera · ${camera.name || 'No name'}`, to: open('cameras') })),
    ...(showVision ? detections.data?.items || [] : []).map((item) => ({ key: `d${item.id}`, title: item.species, detail: `Detection · ${item.cameraId || 'Unknown camera'}`, to: open('detections') })),
    ...(showVision ? visionNodes.data || [] : []).map((node) => ({ key: `n${node.id}`, title: node.id, detail: 'Camera node', to: open('cameras') })),
    ...(showFence ? fenceNodes.data || [] : []).map((node) => ({ key: `n${node.id}`, title: node.id, detail: 'Fence node', to: open('fence') })),
  ];
  const available = products.length ? Object.keys(PAGES).filter((key) => !PAGES[key][2] || products.includes(PAGES[key][2])) : [];
  const sections = [!home && products.length > 0 && ['overview', 'Overview', 'station', open(), !section], ...available.map((key) => [key, PAGES[key][0], PAGES[key][1], open(key), section === key]), ...(products.length && !section ? [['map', 'Map', 'map'], ['system', 'System Health', 'pulse']] : [])].filter(Boolean);
  const shell = { user, onLogout, page: home ? 'home' : 'station', products, alerts: products.length ? shownAlerts : null, searchItems, sections };

  if (!info) return <ConsoleShell {...shell}><section className="bs-panel bs-page-state">
    {station.loading ? <LoadingRows rows={6}/> : <ErrorState error={station.error} title={station.error?.kind === 'not-found' ? `Base station ${id} was not found` : undefined} onRetry={station.retry}><Link className="bs-button" to={link('/stations')}>All base stations</Link></ErrorState>}
  </section></ConsoleShell>;

  if (section && !available.includes(section)) return <Navigate to={open()} replace/>;
  const { system } = info, [network, networkTone] = NETWORK[system.network] || [];
  const markers = [
    { id: 'station', type: 'station', title: info.name || info.id, status: { online: 'Online', offline: 'Offline', unknown: 'Status unknown' }[info.status], tone: { online: 'ok', offline: 'bad', unknown: 'muted' }[info.status], location: info.location },
    ...(showVision ? cameras.data || [] : []).map((row) => ({ id: row.id, type: 'camera', title: `${row.id} · ${row.name || 'Camera'}`, status: { online: 'Online', offline: 'Offline', unknown: 'Status unknown' }[row.status], tone: { online: 'ok', offline: 'bad', unknown: 'muted' }[row.status], location: row.location, recent: Boolean(latest[row.id]), detail: latest[row.id] ? `${latest[row.id].species} seen ${ago(latest[row.id].detectedAt)}` : '' })),
    ...(showFence ? fenceNodes.data || [] : []).map((row) => ({ id: row.id, type: 'fence', title: row.id, status: NODE_STATUS[row.status][0], tone: NODE_STATUS[row.status][1], location: row.location, detail: ago(row.lastHeartbeatAt) ? `Last heard from ${ago(row.lastHeartbeatAt)}` : '' })),
  ];
  const wire = { line: showFence ? fence.data?.line : null, lineTone: fence.data?.breakDistanceM != null ? 'bad' : fence.data?.outgoingKv == null ? 'muted' : 'ok' };
  return <ConsoleShell {...shell}>
    <div className="bs-crumbs">
      <nav aria-label="Breadcrumb"><Link to={link('/stations')}>Base Stations</Link><Icon name="right" size={14}/><span>{info.forestName || 'Forest not available'}</span><Icon name="right" size={14}/>{section ? <><Link to={open()}>{info.name || info.id}</Link><Icon name="right" size={14}/><h1>{PAGES[section][0]}</h1></> : <h1>{info.name || info.id}</h1>}</nav>
      <div className="bs-crumb-status"><StationStatus status={info.status}/><span className="bs-divider"/><span>Last update: {ago(info.lastSyncAt) || 'not available'}</span>
        {hasVision && hasFence && (!section || section === 'alerts') && <div className="bs-switch" role="group" aria-label="Show">{[['all', 'All'], ['vision', 'Vision'], ['fence', 'Fence']].map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>}</div>
    </div>
    {offline && <div className="bs-banner" role="alert"><Icon name="antenna" size={26}/><div><b>This base station is offline</b><span>Showing the last data it sent{ago(info.lastSyncAt) ? `, ${ago(info.lastSyncAt)}` : ''}. Live video is not available.</span></div></div>}
    {station.error && <div className="bs-stale" role="status">{describeError(station.error).title}. Station details may be out of date. <button type="button" onClick={station.retry}>Try again</button></div>}

    {!products.length ? <section className="bs-panel bs-page-state"><EmptyState title="No products on this base station" hint="It has neither Zovive Vision nor Zovive Fence, so there is nothing to show."/></section>
    : section === 'cameras' ? <><Cameras resource={cameras} streams={streams} offline={offline} latest={latest} full/><VisionNodes resource={visionNodes}/></>
    : section === 'live' ? <div className="bs-watch"><Cameras resource={cameras} streams={streams} offline={offline} latest={latest} full/><Detections resource={detections} full/></div>
    : section === 'detections' ? <Detections resource={detections} full/>
    : section === 'fence' ? <><Fence fence={fence} nodes={fenceNodes}/><LiveMap title="Fence map" markers={markers.filter((row) => row.type !== 'camera')} {...wire}/></>
    : section === 'alerts' ? <ActiveAlerts resource={shownAlerts}/> : <>
      <div className="bs-stats">
        {showVision && <Stat to={open('cameras')} icon="camera" resource={cameras} label="Cameras online" value={(rows) => `${rows.filter((row) => row.status === 'online').length} of ${rows.length}`} tone={(rows) => (rows.every((row) => row.status === 'online') ? 'ok' : 'warn')} note={(rows) => { const down = rows.filter((row) => row.status !== 'online').length; return !rows.length ? 'No cameras yet' : down ? `${down} not working` : 'All working'; }}/>}
        {showFence && <Stat to={open('fence')} icon="bolt" resource={fence} label="Fence power" value={(data) => kv(data.outgoingKv)} tone={(data) => (data.breakDistanceM !== null ? 'bad' : data.outgoingKv > OPTIMAL_KV ? 'ok' : 'warn')} note={(data) => (data.breakDistanceM !== null ? 'Wire is cut' : data.outgoingKv > OPTIMAL_KV ? 'Optimal' : 'Below optimal')}/>}
        <Stat to={open('alerts')} icon="alert" resource={shownAlerts} label="Active alerts" value={(rows) => newestAlerts(rows).length} tone={(rows, count) => (!count ? 'ok' : newestAlerts(rows)[0].severity === 'critical' ? 'bad' : 'warn')} note={(rows, count) => (count ? 'Needs attention' : 'All clear')}/>
        {showVision && <Stat to={open('live')} icon="play" tone="info" resource={cameras} label="Live streams" value={(rows) => rows.filter((row) => row.status === 'online' && (row.live || streams.state[row.id]?.url)).length} note={(rows) => `of ${rows.filter((row) => row.status === 'online').length} cameras available`}/>}
        {showVision && <Stat to={open('detections')} icon="paw" tone="info" resource={detections} label="Detections today" value={(data) => data.todayCount} note={() => 'Since midnight'}/>}
      </div>
      {showVision && <Cameras resource={cameras} streams={streams} offline={offline} latest={latest}/>}
      <div className={`bs-columns ${showVision ? '' : 'is-single'}`}>
        {showVision && <Detections resource={detections}/>}
        <ActiveAlerts resource={shownAlerts}/>
      </div>
      {showFence && <Fence fence={fence} nodes={fenceNodes}/>}
      {showVision && <VisionNodes resource={visionNodes}/>}
      <LiveMap markers={markers} {...wire}/>
      <SystemHealth info={info} cameras={showVision ? cameras : null} nodes={visionNodes.data} fence={showFence ? fence : null} streaming={streams.count} network={network} networkTone={networkTone}/>
    </>}
    <section className="bs-panel bs-system" aria-label="Connection">
      <div><Icon name="link" size={26}/><span>Network · {network ? <b className={`is-${networkTone}`}>{network}</b> : missing}</span></div>
      <div><Icon name="gauge" size={26}/><span>Upload speed · {system.uploadMbps !== null ? `${system.uploadMbps} Mbps` : missing}</span></div>
      <div><Icon name="clock" size={26}/><span>Running for · {uptime(system.uptimeSeconds) || missing}</span></div>
    </section>
    {section !== 'alerts' && <AlertPopup rows={shownAlerts.data} review={open('alerts')}/>}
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
  return <div className="bs-popup" role="alertdialog" aria-label="Critical alert"><Icon name="alert" size={28}/><div><b>{alert.title}</b><span>{[alert.detail, ago(alert.createdAt)].filter(Boolean).join(' · ')}</span>
    <button type="button" className="bs-button" onClick={() => { setClosed([...closed, alert.id]); navigate(review); }}>Review</button></div>
    <button type="button" className="bs-icon-button" aria-label="Close" onClick={() => setClosed([...closed, alert.id])}><Icon name="close"/></button></div>;
}

/**
 * Streams this person has started, by camera id: { busy } | { url, until } | { error } | { ended }.
 * Nothing streams before Go live, and each stream stops by itself at `until`.
 */
function useStreams(stationId, offline) {
  const [state, setState] = useState({}), controller = useRef(null), open = useRef(new Set());
  const set = (cameraId, value) => setState((old) => ({ ...old, [cameraId]: value }));
  const release = (cameraId) => { if (open.current.delete(cameraId)) stationSource.stopStream(stationId, cameraId).catch(() => { /* the server also stops unattended streams */ }); };
  useEffect(() => {
    controller.current = new AbortController();
    return () => { controller.current.abort(); [...open.current].forEach(release); };
  }, []);
  const start = async (cameraId) => {
    const { signal } = controller.current;
    set(cameraId, { busy: true });
    try {
      const { streamUrl } = await stationSource.startStream(stationId, cameraId, { signal });
      if (signal.aborted) return;
      open.current.add(cameraId);
      set(cameraId, { url: streamUrl, until: Date.now() + STREAM_MS });
    } catch (error) { if (!signal.aborted) set(cameraId, { error }); }
  };
  const stop = (cameraId, ended = false) => { release(cameraId); set(cameraId, ended ? { ended } : undefined); };
  const keep = (cameraId) => setState((old) => (old[cameraId]?.url ? { ...old, [cameraId]: { ...old[cameraId], until: Date.now() + STREAM_MS } } : old));
  const live = Object.keys(state).filter((cameraId) => state[cameraId]?.url);
  useEffect(() => { if (offline) live.forEach((cameraId) => stop(cameraId)); }, [offline]);
  return { state, start, stop, keep, count: live.length, fail: (cameraId) => { release(cameraId); set(cameraId, { error: new Error('Playback failed') }); } };
}

function Cameras({ resource, streams, offline, latest, full = false }) {
  const [all, setAll] = useState(false);
  const rows = resource.data || [], shown = all || full ? rows : rows.slice(0, CAMERAS_SHOWN);
  const canStart = offline ? [] : shown.filter((camera) => camera.status === 'online' && !streams.state[camera.id]?.url && !streams.state[camera.id]?.busy);
  const live = rows.filter((camera) => streams.state[camera.id]?.url);
  return <section className="bs-panel" id="cameras"><div className="bs-panel-head"><h2>Cameras</h2>
    {rows.length > 0 && <div className="bs-head-actions">{!full && rows.length > CAMERAS_SHOWN && <button type="button" className="bs-button" onClick={() => setAll(!all)}>{all ? 'Show less' : `+${rows.length - CAMERAS_SHOWN} more`}</button>}
      {live.length > 1 && <button type="button" className="bs-button" onClick={() => live.forEach((camera) => streams.stop(camera.id))}><Icon name="stop" size={20}/>Stop all</button>}
      <button type="button" className="bs-button is-primary" disabled={!canStart.length} title="Start every online camera shown below" onClick={() => canStart.forEach((camera) => streams.start(camera.id))}><Icon name="play" size={20}/>Go live all</button></div>}</div>
    <Resource resource={resource} what="Cameras" rows={4} empty={{ title: 'No cameras yet', hint: 'Cameras connected to this base station will appear here.' }}>{() => <div className="bs-cameras">{shown.map((camera) => <CameraTile key={camera.id} camera={camera} stream={streams.state[camera.id]} streams={streams} offline={offline} detection={latest[camera.id]}/>)}</div>}</Resource>
  </section>;
}

function Countdown({ until, onEnd }) {
  const now = useNow(1000), left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => { if (!left) onEnd(); }, [left]);
  return <b className={left <= 60 ? 'is-ending' : ''} title="Live video stops when this reaches zero">Stops in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>;
}

function CameraTile({ camera, stream = {}, streams, offline, detection }) {
  const [badImage, setBadImage] = useState(null);
  const online = camera.status === 'online' && !offline, live = online && Boolean(stream.url);
  const image = camera.snapshotUrl && camera.snapshotUrl !== badImage ? camera.snapshotUrl : null;
  const note = stream.error ? 'Live video could not start' : stream.ended ? 'Stopped after 5 minutes without activity' : '';
  let body;
  if (!online) body = <div className="bs-tile-state"><Icon name="antenna" size={48}/><b className={camera.status === 'unknown' && !offline ? '' : 'is-bad'}>{camera.status === 'unknown' && !offline ? 'Status not available' : 'Camera offline'}</b><span>{ago(camera.lastSeenAt) ? `Last seen ${ago(camera.lastSeenAt)}` : 'Last seen time not available'}</span></div>;
  else if (live) body = <><video src={stream.url} poster={image || undefined} autoPlay muted loop playsInline onError={() => streams.fail(camera.id)} aria-label={`Live video from ${camera.id}`}/>
    <div className="bs-tile-live"><button type="button" className="bs-button" onClick={() => streams.keep(camera.id)}>Keep watching</button><button type="button" className="bs-button" onClick={() => streams.stop(camera.id)}><Icon name="stop" size={18}/>Stop live</button></div></>;
  else body = <>{image ? <img src={image} alt={`Latest picture from ${camera.id}`} onError={() => setBadImage(image)}/> : !note && <div className="bs-tile-state is-behind"><Icon name="camera" size={40}/><span>No picture available</span></div>}
    <div className={`bs-tile-action ${image ? 'is-dim' : ''}`}>{note && <span role={stream.error ? 'alert' : 'status'}><b>{note}</b></span>}<button type="button" className="bs-button is-primary" disabled={stream.busy} aria-label={`Go live, ${camera.id}`} onClick={() => streams.start(camera.id)}><Icon name="play" size={18}/>{stream.busy ? 'Connecting…' : stream.error ? 'Try again' : 'Go live'}</button></div></>;
  return <article className={`bs-tile ${detection ? 'is-detected' : ''}`}>{body}
    <div className="bs-tags">{live ? <><b className="is-live">LIVE</b><Countdown until={stream.until} onEnd={() => streams.stop(camera.id, true)}/></> : online && image && <b>Picture{ago(camera.snapshotAt) ? ` · ${ago(camera.snapshotAt)}` : ''}</b>}{detection && <b className="is-detection">{detection.species} detected</b>}</div>
    <footer><span>{camera.id} · {camera.name || 'Name not available'}</span><Signal level={online ? camera.signal : 0}/></footer></article>;
}

function Detections({ resource, full = false }) {
  const [all, setAll] = useState(false);
  const total = resource.data?.items.length || 0;
  return <section className="bs-panel" id="detections"><div className="bs-panel-head"><h2>Latest detections</h2>{!full && total > ROWS_SHOWN && <button type="button" className="bs-link" onClick={() => setAll(!all)}>{all ? 'Show less' : 'View all'}</button>}</div>
    <Resource resource={resource} what="Detections" isEmpty={(data) => !data.items.length} empty={{ title: 'No detections yet', hint: 'Animals seen by the cameras will appear here.' }}>{(data) => <div className="bs-detections">{data.items.slice(0, all || full ? undefined : ROWS_SHOWN).map((item) => <details key={item.id}><summary><Thumb url={item.imageUrl}/><span><b>{item.species} · <em>{item.confidence === null ? '—' : `${Math.round(item.confidence)}%`}</em></b><small>{item.cameraId || 'Unknown camera'} · {clock(item.detectedAt) || 'Time not available'}</small></span><Icon name="right" size={18}/></summary>
      <dl><dt>Record</dt><dd>{item.id}</dd><dt>Detected</dt><dd>{item.detectedAt && ago(item.detectedAt) ? `${new Date(item.detectedAt).toLocaleString()} (${ago(item.detectedAt)})` : 'Not available'}</dd><dt>Confidence</dt><dd>{item.confidence === null ? 'Not available' : `${item.confidence}%`}</dd><dt>Picture</dt><dd>{item.imageUrl ? 'Available' : 'Not available'}</dd></dl></details>)}</div>}</Resource>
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

function Fence({ fence, nodes }) {
  return <section className="bs-panel" id="fence"><div className="bs-panel-head"><h2>Electric fence</h2></div>
    <Resource resource={fence} what="Fence readings" isEmpty={(data) => data.outgoingKv === null && data.returnKv === null && !data.sectors.length} empty={{ title: 'No fence readings yet', hint: 'Power and sector status will appear here.' }}>{(data) => <>
      {data.breakDistanceM !== null && <div className="bs-banner" role="alert"><Icon name="alert" size={26}/><div><b>The fence wire is cut</b><span>{Math.round(data.breakDistanceM).toLocaleString()} m from the base station</span></div></div>}
      <div className="bs-readings">
        <div><span>Power going out</span><strong>{kv(data.outgoingKv) || '—'}</strong>{data.outgoingKv === null ? <Status tone="muted">Not available</Status> : data.outgoingKv > OPTIMAL_KV ? <Status tone="ok">Optimal</Status> : <Status tone="warn">Below optimal</Status>}</div>
        <div><span>Power coming back</span><strong>{kv(data.returnKv) || '—'}</strong>{data.returnKv === null && <Status tone="muted">Not available</Status>}</div>
        {data.sectors.map((row) => { const [label, tone] = SECTOR_STATUS[row.status]; return <div key={row.id} className={`is-sector is-${tone}`}><span>{row.name || row.id}</span><Status tone={tone}>{label}</Status></div>; })}
      </div></>}</Resource>
    <h3 className="bs-subhead">Fence nodes</h3>
    <Resource resource={nodes} what="Fence nodes" empty={{ title: 'No fence nodes yet', hint: 'Fence nodes will appear here.' }}>{(rows) => <ul className="bs-fence-nodes">{rows.map((node) => { const [label, tone] = NODE_STATUS[node.status]; return <li key={node.id}><span><b>{node.id}</b><small>{ago(node.lastHeartbeatAt) ? `Last heard from ${ago(node.lastHeartbeatAt)}` : 'Last contact not available'}</small></span><Status tone={tone}>{label}</Status></li>; })}</ul>}</Resource>
  </section>;
}

function VisionNodes({ resource }) {
  return <section className="bs-panel" id="vision-nodes"><div className="bs-panel-head"><h2>Camera nodes</h2></div>
    <Resource resource={resource} what="Camera nodes" empty={{ title: 'No camera nodes yet', hint: 'Camera nodes will appear here.' }}>{(rows) => <div className="bs-node-cards">{rows.map((node) => {
      const low = node.batteryPercent !== null && node.batteryPercent <= LOW_BATTERY, failed = node.parts.camera === 'failed';
      const flags = [node.status === 'not-responding' && ['Not responding', 'bad'], failed && ['Camera failed', 'bad'], low && ['Battery low', 'warn'], node.status === 'weak-signal' && ['Weak signal', 'warn']].filter(Boolean);
      return <article key={node.id} className={flags.length ? `is-${flags[0][1]}` : ''}>
        <header><b>{node.id}</b><span>{flags.map(([label, tone]) => <i key={label} className={`is-${tone}`}>{label}</i>)}</span></header>
        <dl>{[['camera', 'Camera'], ['computer', 'Computer'], ['antenna', 'Antenna'], ['power', 'Solar and battery']].map(([part, name]) => { const [label, tone] = PART_STATUS[node.parts[part]]; return <div key={part}><dt>{name}</dt><dd><Status tone={tone}>{label}</Status></dd></div>; })}</dl>
        <footer><span className={low ? 'is-warn' : ''}><Icon name="battery" size={20}/>{node.batteryPercent === null ? 'Battery not available' : `${node.batteryPercent}%`}</span><span><Icon name="sun" size={18}/>{node.charging === null ? 'Not available' : node.charging ? 'Charging' : 'Not charging'}</span><Signal level={node.signal} named/></footer>
      </article>; })}</div>}</Resource>
  </section>;
}

/** FR-DSH-024 to 027: station computer, fence, cameras and network. */
function SystemHealth({ info, cameras, nodes, fence, streaming, network, networkTone }) {
  const { storageUsedPercent: storage, temperatureC } = info.system, rows = cameras?.data, charge = nodes?.filter((node) => node.charging !== null) || [];
  return <section className="bs-panel" id="system"><div className="bs-panel-head"><h2>System Health</h2></div><div className="bs-health">
    <div><h3><Icon name="computer" size={20}/>Station computer</h3><dl><dt>Storage used</dt><dd>{storage === null ? missing : `${storage}%`}</dd><dt>Temperature</dt><dd>{temperatureC === null ? missing : `${temperatureC} °C`}</dd></dl></div>
    {fence && <div><h3><Icon name="fence" size={20}/>Electric fence</h3><dl><dt>Power going out</dt><dd>{kv(fence.data?.outgoingKv ?? null) || missing}</dd><dt>Power coming back</dt><dd>{kv(fence.data?.returnKv ?? null) || missing}</dd></dl></div>}
    {cameras && <div><h3><Icon name="camera" size={20}/>Wildlife cameras</h3><dl><dt>Online</dt><dd>{rows ? `${rows.filter((row) => row.status === 'online').length} of ${rows.length}` : missing}</dd><dt>You are watching</dt><dd>{streaming ? `${streaming} live` : 'None'}</dd><dt>Solar charging</dt><dd>{charge.length ? `${charge.filter((node) => node.charging).length} of ${charge.length}` : missing}</dd></dl></div>}
    <div><h3><Icon name="link" size={20}/>Network</h3><dl><dt>Status</dt><dd>{network ? <Status tone={networkTone}>{network}</Status> : missing}</dd><dt>Signal</dt><dd><Signal level={info.signal} named/></dd></dl></div>
  </div></section>;
}
