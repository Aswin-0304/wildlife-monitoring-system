import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import { EmptyState, ErrorState, LoadingRows, PRODUCT_NAMES, Resource, Signal, ago, clock, uptime } from '../components/station/parts.jsx';
import StationMap from '../components/station/StationMap.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, stationSource } from '../services/stations/index.js';
import { describeError } from '../services/stations/errors.js';

const CAMERAS_SHOWN = 4, ROWS_SHOWN = 3;

/** "/" opens the first station the account can see; "/stations/:id" opens a specific one. */
export default function Dashboard({ user, onLogout }) {
  const { stationId } = useParams(), { search } = useLocation();
  const stations = useResource(stationId ? null : `stations${search}`, (options) => stationSource.listStations(options));
  const id = stationId || stations.data?.[0]?.id;
  useWorkspaceReady(!id && Boolean(stations.data || stations.error), !stations.error);
  if (id) return <StationDashboard key={id + search} id={id} scope={search} user={user} onLogout={onLogout}/>;
  return <ConsoleShell user={user} onLogout={onLogout}><section className="bs-panel bs-page-state">
    {stations.error ? <ErrorState error={stations.error} title="Dashboard not available" onRetry={stations.retry}/> : stations.data ? <EmptyState title="No base stations yet" hint="Base stations you can access will appear here."/> : <LoadingRows rows={6}/>}
  </section></ConsoleShell>;
}

function StationDashboard({ id, scope, user, onLogout }) {
  const [view, setView] = useState('all');
  const load = (name, wanted, fetcher) => useResource(wanted ? `${name}:${id}${scope}` : null, fetcher, POLL_MS);
  const station = load('station', true, (options) => stationSource.getStation(id, options));
  const info = station.data, products = info?.products || [];
  // Data for a product the station does not have is never requested, so it can never be shown.
  const hasVision = products.includes('vision'), hasFence = products.includes('fence');
  const cameras = load('cameras', hasVision, (options) => stationSource.getCameras(id, options));
  const detections = load('detections', hasVision, (options) => stationSource.getDetections(id, options));
  const visionNodes = load('vision-nodes', hasVision, (options) => stationSource.getNodes(id, 'vision', options));
  const fenceNodes = load('fence-nodes', hasFence, (options) => stationSource.getNodes(id, 'fence', options));
  const alerts = load('alerts', products.length > 0, (options) => stationSource.getAlerts(id, options));
  const streams = useStreams(id);
  // The first screen is ready when every panel has its data or its error.
  const panels = [hasVision && cameras, hasVision && detections, hasVision && visionNodes, hasFence && fenceNodes, products.length > 0 && alerts].filter(Boolean);
  useWorkspaceReady(info ? panels.every((panel) => panel.data || panel.error) : Boolean(station.error), !station.error && panels.every((panel) => !panel.error));

  const showVision = hasVision && view !== 'fence', showFence = hasFence && view !== 'vision';
  const shownAlerts = { ...alerts, data: alerts.data?.filter((alert) => !alert.product || products.includes(alert.product)) ?? null };
  const offline = info?.status === 'offline';
  const searchItems = [
    ...(showVision ? cameras.data || [] : []).map((camera) => ({ key: camera.id, title: camera.id, detail: `Camera · ${camera.name || 'No name'}`, section: 'cameras' })),
    ...(showVision ? detections.data?.items || [] : []).map((item) => ({ key: item.id, title: item.species, detail: `Detection · ${item.cameraId || 'Unknown camera'}`, section: 'detections' })),
    ...[...(showVision ? visionNodes.data || [] : []), ...(showFence ? fenceNodes.data || [] : [])].map((node) => ({ key: node.id, title: node.id, detail: `${PRODUCT_NAMES[node.product]} node`, section: 'nodes' })),
  ];
  const shell = { user, onLogout, products, view, onView: setView, alerts: products.length ? shownAlerts : null, searchItems, dashboardPath: `/stations/${encodeURIComponent(id)}` };

  if (!info) return <ConsoleShell {...shell}><section className="bs-panel bs-page-state">
    {station.loading ? <LoadingRows rows={6}/> : <ErrorState error={station.error} title={station.error?.kind === 'not-found' ? `Base station ${id} was not found` : 'Base station not available'} onRetry={station.retry}><Link className="bs-button" to="/stations">All base stations</Link></ErrorState>}
  </section></ConsoleShell>;

  return <ConsoleShell {...shell}>
    <div className="bs-crumbs">
      <Link to={{ pathname: '/stations', search: scope }}><Icon name="back" size={20}/> All base stations</Link><span className="bs-divider"/>
      <nav aria-label="Breadcrumb"><span>{view !== 'all' ? PRODUCT_NAMES[view] : products.map((key) => PRODUCT_NAMES[key]).join(' + ') || 'Product not available'}</span><Icon name="right" size={14}/><span>{info.region || 'Region not available'}</span><Icon name="right" size={14}/><h1>{info.id}</h1></nav>
      <div className="bs-crumb-status"><b className={`bs-dot-label is-${{ online: 'ok', offline: 'bad', unknown: 'muted' }[info.status]}`}>{{ online: 'Online', offline: 'Offline', unknown: 'Status unknown' }[info.status]}</b><span className="bs-divider"/><span>Last sync: {ago(info.lastSyncAt) || 'not available'}</span>
        {hasVision && hasFence && <button type="button" className="bs-button" onClick={() => setView(view === 'fence' ? 'all' : 'fence')}><Icon name={view === 'fence' ? 'back' : 'open'} size={18}/>{view === 'fence' ? 'SHOW BOTH' : 'OPEN IN FENCE'}</button>}</div>
    </div>
    {offline && <div className="bs-banner" role="alert"><Icon name="antenna" size={26}/><div><b>This base station is offline</b><span>Showing the last data it sent{ago(info.lastSyncAt) ? `, ${ago(info.lastSyncAt)}` : ''}. Live video is not available.</span></div></div>}
    {station.error && <div className="bs-stale" role="status">{describeError(station.error).title}. Station details may be out of date. <button type="button" onClick={station.retry}>Try again</button></div>}

    {!products.length ? <section className="bs-panel bs-page-state"><EmptyState title="No products on this base station" hint="It has no Zovive Vision or Zovive Fence access, so there is nothing to show."/></section> : <>
      <div className="bs-stats">
        {showVision && <Stat icon="camera" resource={cameras} label="Cameras" value={(rows) => rows.length} note={(rows) => { const online = rows.filter((row) => row.status === 'online').length; return <span className={`bs-dot-label is-${rows.length && online === rows.length ? 'ok' : 'warn'}`}>{online} online</span>; }}/>}
        {showFence && <Stat icon="fence" resource={fenceNodes} label="Fence Nodes" value={(rows) => rows.length} note={(rows) => { if (rows.length && rows.every((row) => row.status === 'unknown')) return 'Status not available'; const ok = rows.filter((row) => row.status === 'ok').length; return <span className={`bs-dot-label is-${rows.length && ok === rows.length ? 'ok' : 'warn'}`}>{ok} OK</span>; }}/>}
        <Stat icon="alert" tone="bad" resource={shownAlerts} label="Active Alerts" value={(rows) => rows.filter((row) => row.active && (view === 'all' || !row.product || row.product === view)).length} note={(rows, count) => (count ? 'Needs attention' : 'All clear')}/>
        {showVision && <Stat icon="play" tone="info" resource={cameras} label="Live Streams" value={(rows) => rows.filter((row) => row.status === 'online' && (row.live || streams.state[row.id]?.url)).length} note={(rows) => `of ${rows.filter((row) => row.status === 'online').length} available`}/>}
        {showVision && <Stat icon="paw" tone="ok" resource={detections} label="Detections Today" value={(data) => data.todayCount} note={() => 'Since midnight'}/>}
      </div>
      {showVision && <Cameras resource={cameras} streams={streams} offline={offline}/>}
      <div className={`bs-columns ${showVision ? '' : 'is-single'}`}>
        {showVision && <Detections resource={detections}/>}
        <section className="bs-panel" id="nodes"><div className="bs-panel-head"><h2>Node Health</h2></div><div className={`bs-node-groups ${showVision && showFence ? 'is-both' : ''}`}>
          {showVision && <NodeGroup product="vision" resource={visionNodes}/>}{showFence && <NodeGroup product="fence" resource={fenceNodes}/>}
        </div></section>
      </div>
      <StationMap cameras={showVision ? cameras.data : undefined} fenceNodes={showFence ? fenceNodes.data : undefined} detections={showVision ? detections.data?.items ?? null : undefined}
        alerts={shownAlerts.data?.filter((row) => row.active && (view === 'all' || !row.product || row.product === view)) ?? null}/>
    </>}
    <section className="bs-panel bs-system" id="system" aria-label="System health">
      <div><Icon name="link" size={28}/><span>VPN · {info.system.vpn ? <b className={info.system.vpn === 'connected' ? 'is-ok' : 'is-bad'}>{info.system.vpn === 'connected' ? 'Connected' : 'Disconnected'}</b> : <em>Not available</em>}</span></div>
      <div><Icon name="gauge" size={28}/><span>Bandwidth · {info.system.bandwidthMbps !== null ? `${info.system.bandwidthMbps} Mbps` : <em>Not available</em>}</span></div>
      <div><Icon name="database" size={28}/><span>Last upload · {ago(info.system.lastUploadAt) || <em>Not available</em>}</span></div>
      <div><Icon name="clock" size={28}/><span>Station uptime · {uptime(info.system.uptimeSeconds) || <em>Not available</em>}</span></div>
    </section>
  </ConsoleShell>;
}

function Stat({ icon, tone = '', resource, label, value, note }) {
  const { data, loading } = resource;
  const count = data === null ? null : value(data);
  return <article className={`bs-panel bs-stat is-${tone}`}><span className="bs-stat-icon"><Icon name={icon} size={34}/></span><div><strong>{count ?? (loading && data === null ? '…' : '—')}</strong><span>{label}</span><small>{count === null ? (loading && data === null ? 'Loading' : 'Not available') : note(data, count)}</small></div></article>;
}

/** Streams the user has started, by camera id: { busy } | { url } | { error }. */
function useStreams(stationId) {
  const [state, setState] = useState({}), controller = useRef(null);
  useEffect(() => { controller.current = new AbortController(); return () => controller.current.abort(); }, []);
  const set = (cameraId, value) => setState((old) => ({ ...old, [cameraId]: value }));
  const start = async (cameraId) => {
    const { signal } = controller.current;
    set(cameraId, { busy: true });
    try { const { streamUrl } = await stationSource.startStream(stationId, cameraId, { signal }); if (!signal.aborted) set(cameraId, { url: streamUrl }); }
    catch (error) { if (!signal.aborted) set(cameraId, { error }); }
  };
  return { state, start, fail: (cameraId) => set(cameraId, { error: new Error('Playback failed') }) };
}

function Cameras({ resource, streams, offline }) {
  const [all, setAll] = useState(false);
  const rows = resource.data || [], shown = all ? rows : rows.slice(0, CAMERAS_SHOWN);
  const canStart = offline ? [] : shown.filter((camera) => camera.status === 'online' && !camera.live && !streams.state[camera.id]?.url && !streams.state[camera.id]?.busy);
  return <section className="bs-panel" id="cameras"><div className="bs-panel-head"><h2>Cameras</h2>
    {rows.length > 0 && <div className="bs-head-actions">{rows.length > CAMERAS_SHOWN && <button type="button" className="bs-button" onClick={() => setAll(!all)}>{all ? 'Show less' : `+${rows.length - CAMERAS_SHOWN} more`}</button>}<button type="button" className="bs-button is-primary" disabled={!canStart.length} title="Start every online camera shown below" onClick={() => canStart.forEach((camera) => streams.start(camera.id))}><Icon name="play" size={20}/>GO LIVE</button></div>}</div>
    <Resource resource={resource} what="Cameras" rows={4} empty={{ title: 'No cameras yet', hint: 'Cameras connected to this base station will appear here.' }}>{() => <div className="bs-cameras">{shown.map((camera) => <CameraTile key={camera.id} camera={camera} stream={streams.state[camera.id]} onStart={() => streams.start(camera.id)} onFail={() => streams.fail(camera.id)} offline={offline}/>)}</div>}</Resource>
  </section>;
}

function CameraTile({ camera, stream = {}, onStart, onFail, offline }) {
  const [badImage, setBadImage] = useState(null);
  const online = camera.status === 'online' && !offline;
  const streamUrl = online && !stream.error ? stream.url || (camera.live ? camera.streamUrl : null) : null;
  const live = online && !stream.error && (camera.live || Boolean(streamUrl));
  const image = camera.snapshotUrl && camera.snapshotUrl !== badImage ? camera.snapshotUrl : null;
  let body;
  if (!online) body = <div className="bs-tile-state"><Icon name="antenna" size={48}/><b className="is-bad">{camera.status === 'unknown' && !offline ? 'Status not available' : 'Camera offline'}</b><span>{ago(camera.lastSeenAt) ? `Last seen ${ago(camera.lastSeenAt)}` : 'Last seen time not available'}</span></div>;
  else body = <>
    {streamUrl ? <video src={streamUrl} poster={image || undefined} autoPlay muted loop playsInline onError={onFail} aria-label={`Video from ${camera.id}`}/> : image ? <img src={image} alt={`Latest picture from ${camera.id}`} onError={() => setBadImage(image)}/> : !stream.error && <div className="bs-tile-state is-behind"><Icon name="camera" size={40}/><span>No picture available</span></div>}
    {!live && <div className={`bs-tile-action ${image ? 'is-dim' : ''}`}>{stream.error && <span role="alert"><b>Live video could not start</b></span>}<button type="button" className="bs-button is-primary" disabled={stream.busy} onClick={onStart}><Icon name="play" size={18}/>{stream.busy ? 'Connecting…' : stream.error ? 'Try again' : 'Go live'}</button></div>}
  </>;
  return <article className={`bs-tile ${live && camera.tracking ? 'is-tracking' : ''}`}>{body}
    {online && <div className="bs-tags">{live ? <><b className="is-live">LIVE</b>{camera.tracking && <b>TRACKING</b>}</> : image && <b>SNAPSHOT{ago(camera.snapshotAt) ? ` · ${ago(camera.snapshotAt)}` : ''}</b>}</div>}
    <footer><span>{camera.id} · {camera.name || 'Name not available'}</span>{live && camera.tracking && <i className="bs-rec" title="Tracking an animal"/>}<Signal level={online ? camera.signal : 0}/></footer></article>;
}

function Detections({ resource }) {
  const [all, setAll] = useState(false);
  const total = resource.data?.items.length || 0;
  return <section className="bs-panel" id="detections"><div className="bs-panel-head"><h2>Detections</h2>{total > ROWS_SHOWN && <button type="button" className="bs-link" onClick={() => setAll(!all)}>{all ? 'Show less' : 'View all'}</button>}</div>
    <Resource resource={resource} what="Detections" isEmpty={(data) => !data.items.length} empty={{ title: 'No detections yet', hint: 'Animals seen by the cameras will appear here.' }}>{(data) => <div className="bs-detections">{data.items.slice(0, all ? undefined : ROWS_SHOWN).map((item) => <details key={item.id}><summary><Thumb url={item.imageUrl}/><span><b>{item.species} · <em>{item.confidence === null ? '—' : `${Math.round(item.confidence)}%`}</em></b><small>{item.cameraId || 'Unknown camera'} · {clock(item.detectedAt) || 'Time not available'}</small></span><Icon name="right" size={18}/></summary>
      <dl><dt>Record</dt><dd>{item.id}</dd><dt>Detected</dt><dd>{item.detectedAt && ago(item.detectedAt) ? `${new Date(item.detectedAt).toLocaleString()} (${ago(item.detectedAt)})` : 'Not available'}</dd><dt>Confidence</dt><dd>{item.confidence === null ? 'Not available' : `${item.confidence}%`}</dd><dt>Picture</dt><dd>{item.imageUrl ? 'Available' : 'Not available'}</dd></dl></details>)}</div>}</Resource>
  </section>;
}

function Thumb({ url }) {
  const [bad, setBad] = useState(null);
  return <span className="bs-thumb">{url && url !== bad ? <img src={url} alt="" onError={() => setBad(url)}/> : <Icon name="paw" size={26}/>}</span>;
}

const NODE_STATUS = { ok: ['OK', 'ok'], 'no-heartbeat': ['NO HEARTBEAT', 'bad'], 'antenna-weak': ['ANTENNA WEAK', 'warn'], unknown: ['NOT AVAILABLE', 'muted'] };
function NodeGroup({ product, resource }) {
  return <div className="bs-nodes"><h3><Icon name={product === 'fence' ? 'fence' : 'camera'} size={18}/>{product === 'fence' ? 'Fence nodes' : 'Camera nodes'}</h3>
    <Resource resource={resource} what={product === 'fence' ? 'Fence nodes' : 'Camera nodes'} empty={{ title: 'No nodes yet', hint: `${PRODUCT_NAMES[product]} nodes will appear here.` }}>{(rows) => <ul>{rows.map((node) => { const [label, tone] = NODE_STATUS[node.status]; return <li key={node.id} className={`is-${tone}`} title={`Last heartbeat: ${ago(node.lastHeartbeatAt) || 'not available'}`}><span>{node.id}{product === 'fence' && <small>{node.voltageKv === null ? '— kV' : `${node.voltageKv} kV`}</small>}</span><svg viewBox="0 0 120 24" aria-hidden="true"><path d={tone === 'ok' || tone === 'warn' ? 'M0 12h32l5-3 4 3 4-10 6 19 4-11 5 4 8-5 6 3h46' : 'M0 12h120'}/></svg><b className={`bs-dot-label is-${tone}`}>{label}</b></li>; })}</ul>}</Resource>
  </div>;
}
