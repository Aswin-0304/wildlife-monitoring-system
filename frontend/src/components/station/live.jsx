// Live video pieces shared by a station's Live video page and the unified Live monitoring page.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { recordActivity } from '../../api.js';
import { stationSource } from '../../services/stations/index.js';
import Icon from './Icon.jsx';
import { explain } from '../../services/stations/errors.js';
import { EmptyState, ErrorState, LoadingRows, Signal, ago, clock, useNow } from './parts.jsx';

export const STREAM_MS = 5 * 60000;      // FR-VID-007: a stream nobody attends to stops after 5 minutes
export const HIGHLIGHT_MS = 5 * 60000;   // FR-DET-010: a camera stays highlighted for 5 minutes after a detection

/** The key a camera's stream is kept under. On the unified page cameras of several stations share the screen. */
export const cameraKey = (camera) => camera.key || camera.id;

/**
 * Streams this person has started, by camera key: { busy } | { url, tracks, until, ms } | { error } | { ended, minutes }.
 * Nothing streams before Go live, and each stream stops by itself at `until`.
 * `stationId` is used for cameras that do not name their own station. `forestOf(stationId)` names the forest for the
 * Audit Log (FR-AUD-012), and `timeoutOf(stationId)` gives the site's stream timeout in minutes (FR-SET-014, FR-VID-008).
 */
export function useStreams(stationId, offline = false, { forestOf = () => null, timeoutOf = () => null } = {}) {
  const [state, setState] = useState({}), controller = useRef(null), open = useRef(new Map());
  const helpers = useRef({ forestOf, timeoutOf });
  helpers.current = { forestOf, timeoutOf };
  const set = (key, value) => setState((old) => ({ ...old, [key]: value }));
  const msFor = (id) => { const minutes = Number(helpers.current.timeoutOf(id)); return Number.isFinite(minutes) && minutes > 0 ? minutes * 60000 : STREAM_MS; };
  const note = (at, action, details, result = 'SUCCESS') => recordActivity({ action, forest: helpers.current.forestOf(at.stationId), target: `${at.stationId}/${at.cameraId}`, details, result });
  const release = (key, why = 'stopped by the viewer') => {
    const at = open.current.get(key);
    if (!at) return;
    open.current.delete(key);
    stationSource.stopStream(at.stationId, at.cameraId).catch(() => { /* the server also stops unattended streams */ });
    note(at, 'LIVE_VIEW_ENDED', `Live video of ${at.cameraId} at ${at.stationId} ended after ${Math.max(1, Math.round((Date.now() - at.since) / 1000))} s, ${why}`);
  };
  useEffect(() => {
    controller.current = new AbortController();
    return () => { controller.current.abort(); [...open.current.keys()].forEach((key) => release(key, 'the page was closed')); };
  }, []);
  const start = async (camera) => {
    const { signal } = controller.current, key = cameraKey(camera), at = { stationId: camera.stationId || stationId, cameraId: camera.id, since: Date.now() };
    set(key, { busy: true });
    try {
      const { streamUrl, tracks } = await stationSource.startStream(at.stationId, at.cameraId, { signal });
      if (signal.aborted) return;
      open.current.set(key, at);
      const ms = msFor(at.stationId);
      set(key, { url: streamUrl, tracks, ms, until: Date.now() + ms });
      note(at, 'LIVE_VIEW_STARTED', `Started live video of ${at.cameraId} at ${at.stationId}`);
    } catch (error) {
      if (signal.aborted) return;
      set(key, { error });
      note(at, 'LIVE_VIEW_STARTED', `Live video of ${at.cameraId} at ${at.stationId} could not start`, 'FAILURE');
    }
  };
  const stop = (key, ended = false) => { const minutes = Math.round((state[key]?.ms || STREAM_MS) / 60000); release(key, ended ? `unattended for ${minutes} minutes` : undefined); set(key, ended ? { ended, minutes } : undefined); };
  const keep = (key) => setState((old) => (old[key]?.url ? { ...old, [key]: { ...old[key], until: Date.now() + (old[key].ms || STREAM_MS) } } : old));
  const live = Object.keys(state).filter((key) => state[key]?.url);
  useEffect(() => { if (offline) live.forEach((key) => stop(key)); }, [offline]);
  return { state, start, stop, keep, live, count: live.length, fail: (key) => { release(key, 'playback failed'); set(key, { error: new Error('Playback failed') }); } };
}

/** The newest detection of each camera, if it is recent enough to highlight. `keyOf` names the camera of a detection. */
export function recentByCamera(items, now, keyOf = (item) => item.cameraId) {
  const latest = {};
  (items || []).forEach((item) => {
    const at = Date.parse(item.detectedAt), key = item.cameraId && keyOf(item);
    if (key && now - at < HIGHLIGHT_MS && !(Date.parse(latest[key]?.detectedAt) >= at)) latest[key] = item;
  });
  return latest;
}

export function Countdown({ until, onEnd }) {
  const now = useNow(1000), left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => { if (!left) onEnd(); }, [left]);
  return <b className={left <= 60 ? 'is-ending' : ''} title="Live video stops when this reaches zero">Stops in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>;
}

/** A track's box at `time` seconds: straight between its two nearest frames, none outside them. */
const boxAt = (frames, time) => {
  if (!frames.length || time < frames[0].t || time > frames[frames.length - 1].t) return null;
  const next = frames.findIndex((frame) => frame.t >= time), b = frames[next], a = frames[Math.max(0, next - 1)];
  const part = b.t === a.t ? 0 : (time - a.t) / (b.t - a.t), mix = (key) => a[key] + (b[key] - a[key]) * part;
  return { x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') };
};

/**
 * FR-DET-003 / FR-DET-004: a box around each animal, labelled with species and confidence.
 * Boxes are fractions of the picture (0 to 1). The picture fills its tile like CSS `object-fit: cover`, so the boxes are
 * placed the same way. For video, `tracks` move the boxes with the playing time.
 */
const NONE = [];
export function BoxOverlay({ media, boxes = NONE, tracks = NONE }) {
  const ref = useRef(null), [size, setSize] = useState(null), [natural, setNatural] = useState(null), [time, setTime] = useState(0);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    const watch = new ResizeObserver(() => setSize((old) => (old?.w === box.clientWidth && old?.h === box.clientHeight ? old : { w: box.clientWidth, h: box.clientHeight })));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const element = media.current;
    if (!element) return undefined;
    const read = () => { const w = element.videoWidth || element.naturalWidth, h = element.videoHeight || element.naturalHeight; if (w && h) setNatural((old) => (old?.w === w && old?.h === h ? old : { w, h })); };
    read();
    element.addEventListener('load', read); element.addEventListener('loadedmetadata', read);
    let timer = null;
    if (tracks.length) timer = setInterval(() => setTime(element.currentTime || 0), 80);
    return () => { element.removeEventListener('load', read); element.removeEventListener('loadedmetadata', read); clearInterval(timer); };
  }, [media.current, tracks.length ? tracks : null]);

  const shown = [...boxes, ...tracks.map((track) => ({ ...track, box: boxAt(track.frames, time) }))].filter((row) => row.box);
  let placed = [];
  if (size && natural && shown.length) {
    const scale = Math.max(size.w / natural.w, size.h / natural.h), dx = (size.w - natural.w * scale) / 2, dy = (size.h - natural.h * scale) / 2;
    placed = shown.map((row) => {
      const left = Math.max(0, dx + row.box.x * natural.w * scale), top = Math.max(0, dy + row.box.y * natural.h * scale);
      const right = Math.min(size.w, dx + (row.box.x + row.box.w) * natural.w * scale), bottom = Math.min(size.h, dy + (row.box.y + row.box.h) * natural.h * scale);
      return right - left > 4 && bottom - top > 4 ? { ...row, style: { left, top, width: right - left, height: bottom - top } } : null;
    }).filter(Boolean);
  }
  return <div className="bs-boxes" ref={ref} aria-hidden={!placed.length}>{placed.map((row, i) => <div key={i} className="bs-box" style={row.style}>
    <span className={row.style.top < 44 ? 'is-inside' : ''} style={row.style.top < 44 ? { top: 44 - row.style.top } : undefined}>{row.species}{row.confidence === null || row.confidence === undefined ? '' : ` ${Math.round(row.confidence)}%`}</span></div>)}</div>;
}

/** One camera: its snapshot with a Go live button, or the live video with its countdown. */
export function CameraTile({ camera, stream = {}, streams, offline, detection, station, focused = false, onFocus }) {
  const [badImage, setBadImage] = useState(null), media = useRef(null), key = cameraKey(camera);
  const online = camera.status === 'online' && !offline, live = online && Boolean(stream.url);
  const image = camera.snapshotUrl && camera.snapshotUrl !== badImage ? camera.snapshotUrl : null;
  const note = stream.error ? 'Live video could not start' : stream.ended ? `Stopped after ${stream.minutes || 5} minutes without activity` : '';
  const focus = onFocus && <button type="button" className="bs-button" aria-pressed={focused} onClick={() => onFocus(key)}><Icon name="expand" size={16}/>{focused ? 'Back to grid' : 'Focus'}</button>;
  let body;
  if (!online) body = <div className="bs-tile-state"><Icon name="camera" size={30}/><b className={camera.status === 'unknown' && !offline ? '' : 'is-bad'}>{offline ? 'Base station offline' : camera.status === 'unknown' ? 'Status not available' : 'Camera offline'}</b><span>{ago(camera.lastSeenAt) ? `Last seen ${ago(camera.lastSeenAt)}` : 'Last seen time not available'}</span></div>;
  else if (live) body = <><video ref={media} src={stream.url} poster={image || undefined} autoPlay muted loop playsInline onError={() => streams.fail(key)} aria-label={`Live video from ${camera.id}`}/>
    <BoxOverlay media={media} tracks={stream.tracks}/>
    <div className="bs-tile-live">{focus}<button type="button" className="bs-button" onClick={() => streams.keep(key)}>Keep watching</button><button type="button" className="bs-button" onClick={() => streams.stop(key)}><Icon name="stop" size={16}/>Stop live</button></div></>;
  else body = <>{image ? <><img ref={media} src={image} alt={`Latest picture from ${camera.id}`} onError={() => setBadImage(image)}/><BoxOverlay media={media} boxes={camera.snapshotBoxes}/></> : !note && <div className="bs-tile-state is-behind"><Icon name="camera" size={30}/><span>No picture available</span></div>}
    <div className={`bs-tile-action ${image ? 'is-dim' : ''}`}>{note && <span role={stream.error ? 'alert' : 'status'}><b>{note}</b></span>}<span className="bs-tile-buttons"><button type="button" className="bs-button" disabled={stream.busy} aria-label={`Go live, ${station ? `${station} ` : ''}${camera.id}`} onClick={() => streams.start(camera)}><Icon name="play" size={18}/>{stream.busy ? 'Connecting…' : stream.error ? 'Try again' : 'Go live'}</button>{focus}</span></div></>;
  return <article className={`bs-tile ${detection ? 'is-detected' : ''} ${focused ? 'is-focused' : ''}`} data-camera={key}>{body}
    <div className="bs-tags">{live ? <><b className="is-live">LIVE</b><Countdown until={stream.until} onEnd={() => streams.stop(key, true)}/></> : online && image && <b>Snapshot{ago(camera.snapshotAt) ? ` · ${ago(camera.snapshotAt)}` : ''}</b>}{detection && <b className="is-detection">{detection.species} detected</b>}</div>
    <footer><span>{station ? `${station} · ` : ''}{camera.id} · {camera.name || 'Name not available'}</span><Signal level={online ? camera.signal : 0}/></footer></article>;
}

export const SPECIES = ['Elephant', 'Tiger', 'Leopard', 'Gaur', 'Sambar deer', 'Spotted deer', 'Wild boar', 'Sloth bear', 'Dhole', 'Unidentified'];

/**
 * The live detections list (FR-DET-005 to 009): photo, species and confidence, newest first, with Confirm, Wrong Species
 * and Focus Cam on every entry. Reviews are saved without leaving the screen. Rows need stationId; stationName and forestId
 * are used when given.
 */
export function Ticker({ rows, resource, canVerify, onFocus, forestOf, several = false, limit = 30 }) {
  const [reviews, setReviews] = useState({}), [open, setOpen] = useState(null), [species, setSpecies] = useState(''), [busy, setBusy] = useState(null), [problem, setProblem] = useState(null);
  const shown = [...(rows || [])].sort((a, b) => String(b.detectedAt || '').localeCompare(String(a.detectedAt || ''))).slice(0, limit);
  const keyOf = (item) => `${item.stationId}/${item.id}`;
  const review = async (item, action, chosen) => {
    const key = keyOf(item);
    setBusy(key); setProblem(null);
    try {
      const saved = await stationSource.reviewDetection(item.stationId, item.id, { action, species: chosen });
      setReviews((old) => ({ ...old, [key]: saved.review })); setOpen(null);
      recordActivity({ action: action === 'confirm' ? 'DETECTION_CONFIRMED' : 'DETECTION_CORRECTED', forest: forestOf(item), target: item.id,
        details: action === 'confirm' ? `Confirmed ${item.species} on ${item.cameraId || 'a camera'} at ${item.stationId}` : `Corrected ${item.species} to ${chosen} on ${item.cameraId || 'a camera'} at ${item.stationId}` });
    } catch (error) { setProblem({ key, text: explain(error) }); }
    finally { setBusy(null); }
  };
  return <section className="bs-panel bs-ticker"><div className="bs-panel-head"><h2>Detections</h2></div>
    {resource.data === null ? (resource.error ? <ErrorState error={resource.error} onRetry={resource.retry}/> : <LoadingRows rows={5}/>)
      : !shown.length ? <EmptyState title="No detections yet" hint="Animals seen by the cameras will appear here."/>
      : <ol>{shown.map((item) => {
        const key = keyOf(item), done = reviews[key] || item.review;
        return <li key={key}>
          <div className="bs-ticker-row"><Thumb url={item.imageUrl}/><span><b>{done?.status === 'corrected' ? done.species : item.species}</b><small>{[several && (item.stationName || item.stationId), item.cameraId].filter(Boolean).join(' · ') || 'Unknown camera'}</small></span>
            <span><em>{item.confidence === null ? '—' : `${Math.round(item.confidence)}%`}</em><time dateTime={item.detectedAt || undefined}>{clock(item.detectedAt) || '—'}</time></span></div>
          {done && <p className={`bs-review is-${done.status}`}>{done.status === 'confirmed' ? 'Confirmed' : `Corrected from ${item.species}`}{done.by ? ` by ${done.by}` : ''}</p>}
          <div className="bs-ticker-actions">
            {canVerify && !done && <><button type="button" className="bs-button is-small" disabled={busy === key} onClick={() => review(item, 'confirm')}>Confirm</button>
              <button type="button" className="bs-button is-small" aria-expanded={open === key} disabled={busy === key} onClick={() => { setOpen(open === key ? null : key); setSpecies(''); }}>Wrong species</button></>}
            {onFocus && <button type="button" className="bs-button is-small" onClick={() => onFocus(item)}><Icon name="expand" size={14}/>Focus cam</button>}
          </div>
          {open === key && <form className="bs-ticker-fix" onSubmit={(event) => { event.preventDefault(); if (species) review(item, 'correct', species); }}>
            <label>Correct species<select value={species} onChange={(event) => setSpecies(event.target.value)} required><option value="">Choose…</option>{SPECIES.filter((name) => name.toLowerCase() !== item.species.toLowerCase()).map((name) => <option key={name}>{name}</option>)}</select></label>
            <button type="submit" className="bs-button is-small is-primary" disabled={!species || busy === key}>{busy === key ? 'Saving…' : 'Save'}</button><button type="button" className="bs-button is-small" onClick={() => setOpen(null)}>Cancel</button></form>}
          {problem?.key === key && <p className="bs-feedback is-error" role="alert">{problem.text}</p>}
        </li>; })}</ol>}
  </section>;
}

function Thumb({ url }) {
  const [bad, setBad] = useState(null);
  return <span className="bs-thumb">{url && url !== bad ? <img src={url} alt="" onError={() => setBad(url)}/> : <Icon name="paw" size={22}/>}</span>;
}
