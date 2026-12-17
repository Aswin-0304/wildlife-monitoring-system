import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useEntrySettled } from '../../auth/entry.jsx';
import Icon from './Icon.jsx';

const ForestTerrain3D = lazy(() => import('../ForestTerrain3D.jsx'));

/**
 * 3D map of the station. Marker positions are illustrative: the data has no coordinates yet.
 * Each list is null when its data is unavailable and undefined when the station does not have that product.
 */
export default function StationMap({ cameras, fenceNodes, detections, alerts }) {
  const settled = useEntrySettled(), panel = useRef(null), [near, setNear] = useState(false), [zoom, setZoom] = useState(1), [selected, setSelected] = useState(null);
  // The 3D library is large, so it only loads when the map is about to be seen, and after the sign-in transition.
  useEffect(() => {
    if (!settled) return undefined;
    if (!('IntersectionObserver' in window)) { setNear(true); return undefined; }
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { setNear(true); observer.disconnect(); } }, { rootMargin: '220px' });
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, [settled]);

  const list = [
    ...(cameras || []).map((row) => ({ type: 'camera', label: `${row.id} · ${row.name || 'Camera'}`, status: row.status === 'online' ? 'ACTIVE' : 'OFFLINE', detail: { online: 'Online', offline: 'Offline', unknown: 'Status not available' }[row.status] })),
    ...(fenceNodes || []).map((row) => ({ type: 'fence', label: row.id, status: row.status === 'ok' ? 'ACTIVE' : 'OFFLINE', detail: { ok: 'OK', 'no-heartbeat': 'No heartbeat', 'antenna-weak': 'Antenna weak', unknown: 'Status not available' }[row.status] })),
    ...(detections || []).map((row) => ({ type: 'detection', label: row.species, detail: `Detected by ${row.cameraId || 'an unknown camera'}` })),
    ...(alerts || []).map((row) => ({ type: 'alert', label: row.title, detail: row.detail || 'Active alert' })),
  ];
  // Refreshes usually bring the same records. Keeping the same array stops the 3D scene from being rebuilt each time.
  const key = JSON.stringify(list);
  const markers = useMemo(() => JSON.parse(key), [key]);
  useEffect(() => setSelected(null), [key]);

  const legend = [['camera', 'cameras', cameras], ['fence', 'fence nodes', fenceNodes], ['detection', 'recent detections', detections], ['alert', 'active alerts', alerts]].filter(([, , rows]) => rows !== undefined);
  return <section className="bs-panel" id="map" ref={panel}>
    <div className="bs-panel-head"><h2>Map</h2><div className="bs-head-actions"><button type="button" className="bs-button" aria-label="Zoom out" disabled={zoom <= 0.8} onClick={() => setZoom((value) => Math.max(0.8, Math.round((value - 0.1) * 10) / 10))}>−</button><button type="button" className="bs-button" aria-label="Zoom in" disabled={zoom >= 1.3} onClick={() => setZoom((value) => Math.min(1.3, Math.round((value + 0.1) * 10) / 10))}>+</button></div></div>
    <div className="bs-map">{near ? <Suspense fallback={<div className="bs-map-loading">Loading map…</div>}><ForestTerrain3D markers={markers} zoom={zoom} onMarkerSelect={setSelected}/></Suspense> : <div className="bs-map-loading">Loading map…</div>}
      {selected && <div className="bs-map-selected" role="status"><i className={`is-${selected.type}`}/><span><b>{selected.label}</b><small>{selected.detail}</small></span><button type="button" onClick={() => setSelected(null)} aria-label="Close details">×</button></div>}</div>
    <div className="bs-map-legend">{legend.map(([type, label, rows]) => <span key={type}><i className={`is-${type}`}/>{rows === null ? '—' : rows.length} {label}</span>)}<em><Icon name="map" size={16}/> Positions are illustrative, not real locations</em></div>
  </section>;
}
