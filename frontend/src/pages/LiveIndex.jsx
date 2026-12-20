import { useEffect, useState } from 'react';
import { useWorkspaceReady } from '../auth/entry.jsx';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import { CameraTile, recentByCamera, useStreams } from '../components/station/live.jsx';
import { EmptyState, ErrorState, LoadingRows, PageHead, clock, useNow, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';

const LAYOUTS = [1, 4, 9, 12];   // FR-VID-006
const TICKER_ROWS = 30;
const keyOf = (stationId, cameraId) => `${stationId}/${cameraId}`;

/** One list from every station; a station whose data fails is named instead of hiding the rest. */
async function fromEach(stations, load) {
  const results = await Promise.allSettled(stations.map((station) => load(station)));
  return { rows: results.flatMap((result, i) => (result.status === 'fulfilled' ? result.value.map((row) => ({ ...row, stationId: stations[i].id, stationName: stations[i].name || stations[i].id, key: keyOf(stations[i].id, row.id) })) : [])),
    failed: stations.filter((_, i) => results[i].status === 'rejected').map((station) => station.name || station.id) };
}

/**
 * Unified surveillance (FR-VID-003 to 009, FR-DET-002): the cameras of every base station this person may see on one
 * video wall (left 70%), with the newest detections beside it (right 30%).
 */
export default function LiveIndex({ user, onLogout }) {
  setViewer(user);
  const { scenario, link } = useScope(), now = useNow();
  const stations = useResource(`stations:${scenario}`, (options) => stationSource.listStations(options), POLL_MS);
  const vision = (stations.data || []).filter((row) => row.products.includes('vision'));
  const [forest, setForest] = useState('all'), [stationId, setStationId] = useState('all'), [layout, setLayout] = useState(4), [page, setPage] = useState(0), [focus, setFocus] = useState(null);
  const forests = [...new Map(vision.map((row) => [row.forestId, row.forestName || row.forestId])).entries()];
  const inForest = vision.filter((row) => forest === 'all' || row.forestId === forest);
  const chosen = inForest.filter((row) => stationId === 'all' || row.id === stationId);
  const chosenKey = chosen.map((row) => `${row.id}:${row.status}`).join(',');
  const cameras = useResource(stations.data ? `wall-cameras:${scenario}:${chosenKey}` : null, (options) => fromEach(chosen, (station) => stationSource.getCameras(station.id, options)), POLL_MS);
  const detections = useResource(stations.data ? `wall-detections:${scenario}:${chosenKey}` : null,
    (options) => fromEach(chosen, (station) => stationSource.getDetections(station.id, options).then((data) => data.items)), POLL_MS);
  useWorkspaceReady(Boolean(stations.data || stations.error), !stations.error);

  const offlineStations = new Set(vision.filter((row) => row.status === 'offline').map((row) => row.id));
  const streams = useStreams(null);
  const all = cameras.data?.rows || [];
  const pages = Math.max(1, Math.ceil(all.length / layout)), at = Math.min(page, pages - 1);
  const shown = all.slice(at * layout, at * layout + layout);
  const latest = recentByCamera(detections.data?.rows, now, (item) => keyOf(item.stationId, item.cameraId));
  const isOnline = (camera) => camera.status === 'online' && !offlineStations.has(camera.stationId);
  const canStart = shown.filter((camera) => isOnline(camera) && !streams.state[camera.key]?.url && !streams.state[camera.key]?.busy);
  const liveShown = shown.filter((camera) => streams.state[camera.key]?.url);

  // Streams of stations that went offline, or that are no longer in the chosen set, stop.
  useEffect(() => { streams.live.forEach((key) => { const [id] = key.split('/'); if (offlineStations.has(id) || !chosen.some((row) => row.id === id)) streams.stop(key); }); }, [chosenKey]);
  useEffect(() => { setPage(0); setFocus(null); }, [forest, stationId, layout]);
  // Focus Cam brings a camera to centre stage and restarts its 5-minute countdown.
  const onFocus = (key) => { if (focus === key) { setFocus(null); return; } setFocus(key); streams.keep(key); };
  const showCamera = (item) => {
    const key = keyOf(item.stationId, item.cameraId), index = all.findIndex((camera) => camera.key === key);
    if (index < 0) return;
    setPage(Math.floor(index / layout)); setFocus(key); streams.keep(key);
    setTimeout(() => document.querySelector(`[data-camera="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
  };

  const failed = [...(cameras.data?.failed || [])];
  return <ConsoleShell user={user} onLogout={onLogout} page="live" crumbs={[['Dashboard', link('/')], ['Live monitoring']]}>
    <PageHead title="Live monitoring" sub="Every camera you may watch, on one screen. Live video stops by itself after 5 minutes without activity.">
      {stations.data && <span className="bs-chip is-info" aria-live="polite">{streams.count} live {streams.count === 1 ? 'stream' : 'streams'}</span>}</PageHead>
    {stations.data === null ? <section className="bs-panel bs-page-state">{stations.loading ? <LoadingRows rows={4}/> : <ErrorState error={stations.error} onRetry={stations.retry}/>}</section>
      : !vision.length ? <section className="bs-panel bs-page-state"><EmptyState title="No camera stations" hint="None of your base stations has Zovive Vision, so there is no video to watch."/></section>
      : <>
        <div className="bs-map-filters bs-wall-bar">
          {forests.length > 1 && <label>Forest<select value={forest} onChange={(event) => { setForest(event.target.value); setStationId('all'); }}><option value="all">All forests</option>{forests.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
          <label>Base station<select value={stationId} onChange={(event) => setStationId(event.target.value)}><option value="all">All stations</option>{inForest.map((row) => <option key={row.id} value={row.id}>{row.name || row.id}{row.status === 'offline' ? ' (offline)' : ''}</option>)}</select></label>
          <div className="bs-switch" role="group" aria-label="Cameras on screen">{LAYOUTS.map((size) => <button key={size} type="button" aria-pressed={layout === size} onClick={() => setLayout(size)}>{size}</button>)}</div>
          <span className="bs-wall-actions">
            {liveShown.length > 0 && <button type="button" className="bs-button" onClick={() => liveShown.forEach((camera) => streams.stop(camera.key))}><Icon name="stop" size={18}/>Stop all</button>}
            <button type="button" className="bs-button is-primary" disabled={!canStart.length} title="Start every online camera on screen" onClick={() => canStart.forEach((camera) => streams.start(camera))}><Icon name="play" size={18}/>Go live all</button>
          </span>
        </div>
        <div className="bs-watch">
          <section className="bs-panel">
            <div className="bs-panel-head"><h2>Cameras</h2>{all.length > layout && <div className="bs-head-actions bs-pager">
              <button type="button" className="bs-button" disabled={at === 0} onClick={() => { setPage(at - 1); setFocus(null); }} aria-label="Previous cameras"><span className="bs-flip"><Icon name="right" size={16}/></span></button>
              <span>{at * layout + 1}–{Math.min(all.length, at * layout + layout)} of {all.length}</span>
              <button type="button" className="bs-button" disabled={at >= pages - 1} onClick={() => { setPage(at + 1); setFocus(null); }} aria-label="Next cameras"><Icon name="right" size={16}/></button></div>}</div>
            {failed.length > 0 && <p className="bs-wall-note" role="status">Cameras of {failed.join(', ')} could not be loaded.</p>}
            {cameras.data === null ? (cameras.error ? <ErrorState error={cameras.error} onRetry={cameras.retry}/> : <LoadingRows rows={4}/>)
              : !all.length ? <EmptyState title="No cameras" hint={failed.length ? 'Try again in a moment.' : 'The chosen base stations have no cameras yet.'}/>
              : <div className={`bs-cameras bs-wall is-${layout} ${focus && shown.some((camera) => camera.key === focus) ? 'has-focus' : ''}`}>{shown.map((camera) => <CameraTile key={camera.key} camera={camera} station={chosen.length > 1 ? camera.stationName : null}
                  stream={streams.state[camera.key]} streams={streams} offline={offlineStations.has(camera.stationId)} detection={latest[camera.key]} focused={focus === camera.key} onFocus={onFocus}/>)}</div>}
          </section>
          <Ticker resource={detections} onPick={showCamera} several={chosen.length > 1}/>
        </div>
      </>}
  </ConsoleShell>;
}

/** FR-DET-005: the newest detections first, with picture, species and confidence. Picking one brings its camera forward. */
function Ticker({ resource, onPick, several }) {
  const rows = [...(resource.data?.rows || [])].sort((a, b) => String(b.detectedAt || '').localeCompare(String(a.detectedAt || ''))).slice(0, TICKER_ROWS);
  return <section className="bs-panel bs-ticker"><div className="bs-panel-head"><h2>Detections</h2></div>
    {resource.data === null ? (resource.error ? <ErrorState error={resource.error} onRetry={resource.retry}/> : <LoadingRows rows={5}/>)
      : !rows.length ? <EmptyState title="No detections yet" hint="Animals seen by the cameras will appear here."/>
      : <ol>{rows.map((item) => <li key={`${item.stationId}/${item.id}`}><button type="button" onClick={() => onPick(item)} title="Show this camera">
        <Thumb url={item.imageUrl}/><span><b>{item.species}</b><small>{[several && item.stationName, item.cameraId].filter(Boolean).join(' · ') || 'Unknown camera'}</small></span>
        <span><em>{item.confidence === null ? '—' : `${Math.round(item.confidence)}%`}</em><time dateTime={item.detectedAt || undefined}>{clock(item.detectedAt) || '—'}</time></span></button></li>)}</ol>}
  </section>;
}

function Thumb({ url }) {
  const [bad, setBad] = useState(null);
  return <span className="bs-thumb">{url && url !== bad ? <img src={url} alt="" onError={() => setBad(url)}/> : <Icon name="paw" size={22}/>}</span>;
}
