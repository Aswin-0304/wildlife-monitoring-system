import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEntrySettled } from '../../auth/entry.jsx';
import { usingMockData } from '../../services/stations/index.js';
import Icon from './Icon.jsx';

// Background pictures. Both public services are fine for development; choose a contracted one for the real service by
// setting VITE_MAP_TILES_URL and VITE_MAP_TILES_CREDIT (a key in there is public, so restrict it to our website).
const env = import.meta.env;
const TILES = {
  map: [env.VITE_MAP_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', env.VITE_MAP_TILES_CREDIT || '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors', 19],
  satellite: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Imagery © Esri, Maxar, Earthstar Geographics', 18],
};
const GLYPH = {
  station: 'M3 21h18M6 21V9h12v12M10 21v-5h4v5M12 9V4M9 5.500a4.500 4.500 0 0 1 6 0',
  camera: 'M3 6h13v12H3ZM16 10l5-3v10l-5-3',
  fence: 'M5 21V7l2-3 2 3v14M15 21V7l2-3 2 3v14M2 11h20M2 17h20',
};
const TONES = [['ok', 'Working'], ['warn', 'Needs attention'], ['bad', 'Not working'], ['muted', 'Status unknown']];
const KINDS = { station: 'Base stations', camera: 'Cameras', fence: 'Fence nodes' };

// Names come from the data provider, so they are added as text, never as HTML.
const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });
function pin({ type, tone, recent }) {
  const node = make('span', `bs-pin is-${type} is-${tone} ${recent ? 'is-recent' : ''}`);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); path.setAttribute('d', GLYPH[type]); svg.append(path); node.append(svg);
  return node;
}

/**
 * Street and satellite map that can be moved and zoomed.
 * markers: [{ id, type: 'station'|'camera'|'fence', tone, title, status, detail, recent, location, to }]; line: fence wire as [lat, lng][].
 * compact: a small map with `summary` ([tone, text] rows) beside it, for the dashboard. `wide` spans both columns of a grid.
 */
export default function LiveMap({ title = 'Map', markers, line = null, lineTone = 'ok', compact = false, summary = [], wide = false, tall = false }) {
  const navigate = useNavigate(), settled = useEntrySettled();
  const box = useRef(null), map = useRef(null), layers = useRef(null), fitted = useRef(''), go = useRef(navigate);
  go.current = navigate;
  const [ready, setReady] = useState(false), [problem, setProblem] = useState(''), [base, setBase] = useState('map');
  // Full screen shows the whole panel on its own, the map filling the screen; Escape or the button closes it.
  const panel = useRef(null), [full, setFull] = useState(false);
  useEffect(() => {
    const changed = () => { setFull(document.fullscreenElement === panel.current); setTimeout(() => map.current?.view.invalidateSize(), 60); };
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : panel.current.requestFullscreen?.())?.catch?.(() => {});
  const placed = markers.filter((row) => row.location), key = JSON.stringify([placed, line, lineTone]);

  useEffect(() => {
    if (!settled) return undefined;
    let gone = false;
    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([{ default: L }]) => {
      if (gone) return;
      const view = L.map(box.current, { scrollWheelZoom: false, zoomControl: false }).setView([15, 78], 5);
      view.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>');
      L.control.zoom({ position: 'bottomright' }).addTo(view);
      L.control.scale({ imperial: false }).addTo(view);
      // The wheel scrolls the page until the map has been clicked, and again once the pointer leaves it.
      view.on('click', () => view.scrollWheelZoom.enable());
      view.on('mouseout', () => view.scrollWheelZoom.disable());
      const resize = new ResizeObserver(() => view.invalidateSize());
      resize.observe(box.current);
      map.current = { L, view, resize };
      layers.current = L.layerGroup().addTo(view);
      setReady(true);
    }).catch(() => { if (!gone) setProblem('The map could not be opened. Reload the page to try again.'); });
    return () => { gone = true; map.current?.resize.disconnect(); map.current?.view.remove(); map.current = null; fitted.current = ''; setReady(false); };
  }, [settled]);

  useEffect(() => {
    if (!ready) return undefined;
    const { L, view } = map.current, [address, credit, maxNativeZoom] = TILES[base];
    let loaded = false;
    setProblem('');
    const tiles = L.tileLayer(address, { attribution: credit, maxNativeZoom, maxZoom: 19, className: base === 'map' ? 'is-streets' : '' }).addTo(view);
    tiles.on('tileload', () => { if (!loaded) { loaded = true; setProblem(''); } });
    tiles.on('tileerror', () => { if (!loaded) setProblem('The map background could not be loaded. Positions are still shown.'); });
    return () => { tiles.remove(); };
  }, [ready, base]);

  const fit = () => {
    const spots = [...placed.map((row) => [row.location.lat, row.location.lng]), ...(line || [])];
    if (spots.length) map.current?.view.fitBounds(spots, { padding: [44, 44], maxZoom: 15 });
  };
  useEffect(() => {
    if (!ready) return;
    const { L } = map.current;
    // A refresh must not close the details someone is reading, so the open one is opened again.
    let open = null;
    layers.current.eachLayer((layer) => { if (layer.isPopupOpen?.()) open = layer.options.pinId; });
    layers.current.clearLayers();
    if (line?.length > 1) L.polyline(line, { className: `bs-wire is-${lineTone}`, weight: 4 }).addTo(layers.current);
    placed.forEach((row) => {
      const body = make('div', 'bs-map-card');
      body.append(make('b', '', row.title), make('span', `bs-dot-label is-${row.tone}`, row.status));
      if (row.detail) body.append(make('small', '', row.detail));
      if (row.to) { const button = make('button', 'bs-button', 'Open'); button.type = 'button'; button.onclick = () => go.current(row.to); body.append(button); }
      const size = row.type === 'station' ? 40 : 32;
      const marker = L.marker([row.location.lat, row.location.lng], { icon: L.divIcon({ html: pin(row), className: '', iconSize: [size, size] }), pinId: row.id, alt: `${row.title}, ${row.status}`, zIndexOffset: row.type === 'station' ? 500 : 0 }).bindPopup(body, { minWidth: 170 }).addTo(layers.current);
      const spot = marker.getElement(); spot?.setAttribute('aria-label', `${row.title}, ${row.status}`); spot?.setAttribute('title', row.title);
      if (row.id === open) marker.openPopup();
    });
    const ids = placed.map((row) => row.id).join();
    if (ids && ids !== fitted.current) { fitted.current = ids; fit(); }
  }, [ready, key]);

  const missing = markers.length - placed.length, types = Object.keys(KINDS).filter((type) => markers.some((row) => row.type === type));
  const legend = <div className="bs-map-legend">{compact ? summary.map(([tone, text]) => <span key={text}><i className={`is-${tone}`}/>{text}</span>)
    : <>{types.map((type) => <span key={type}><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={GLYPH[type]}/></svg>{KINDS[type]}</span>)}{line?.length > 1 && <span><i className="is-line"/>Fence wire</span>}{TONES.filter(([tone]) => markers.some((row) => row.tone === tone)).map(([tone, label]) => <span key={tone}><i className={`is-${tone}`}/>{label}</span>)}</>}
    <em>{[missing > 0 && `${missing} without a location`, usingMockData && 'Sample positions, not real sites'].filter(Boolean).join(' · ')}</em></div>;
  return <section ref={panel} className={`bs-panel bs-map-panel ${wide ? 'is-wide' : ''} ${tall ? 'is-tall' : ''} ${full ? 'is-full' : ''}`} id="map">
    <div className="bs-panel-head"><h2>{title}</h2><div className="bs-head-actions">
      {!compact && <div className="bs-switch" role="group" aria-label="Map type">{[['map', 'Map'], ['satellite', 'Satellite']].map(([name, label]) => <button type="button" key={name} aria-pressed={base === name} onClick={() => setBase(name)}>{label}</button>)}</div>}
      <button type="button" className="bs-button" onClick={fit} disabled={!ready || !placed.length}><Icon name="fit" size={18}/>Show all</button>
      {document.fullscreenEnabled && <button type="button" className="bs-button" onClick={toggleFull} aria-pressed={full}><Icon name={full ? 'shrink' : 'expand'} size={18}/>{full ? 'Exit full screen' : 'Full screen'}</button>}</div></div>
    <div className={`bs-map-wrap ${compact && !full ? 'is-compact' : ''}`}><div className="bs-map"><div ref={box} className="bs-map-canvas" role="region" aria-label={title}/>
      {!ready && !problem && <div className="bs-map-note is-loading">Loading map…</div>}
      {problem ? <div className="bs-map-note" role="status">{problem}</div> : ready && !placed.length && <div className="bs-map-note" role="status">No locations available yet</div>}</div>
    {legend}</div>
  </section>;
}
