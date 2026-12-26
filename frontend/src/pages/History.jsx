import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import { EmptyState, ErrorState, LoadingRows, PageHead, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';
import { describeError } from '../services/stations/errors.js';
import { formatDateTime } from '../settings/workspace.js';

const PAGE = 20;
const TYPES = [['', 'All types'], ['sighting', 'Animal sightings'], ['fence-breach', 'Fence breaches'], ['fence-touch', 'Fence touches'], ['alert', 'Alerts']];
const NO_FILTERS = { type: '', forest: '', station: '', words: '', from: '', to: '', order: 'newest' };
const day = (value) => (value ? new Date(`${value}T00:00:00`).getTime() : null);

/** One chronological log of camera and fence events and alerts (FR-DSH-008 to 011), searchable in the person's forests (FR-HIS-001). */
export default function History({ user, onLogout }) {
  setViewer(user);
  const { scenario, link, stationLink } = useScope();
  const events = useResource(`history-events:${scenario}`, stationSource.getEvents, POLL_MS);
  const alerts = useResource(`history-alerts:${scenario}`, stationSource.getAllAlerts, POLL_MS);
  const stations = useResource(`history-stations:${scenario}`, stationSource.listStations);
  useWorkspaceReady(Boolean((events.data || events.error) && (alerts.data || alerts.error)), !events.error && !alerts.error);
  const [filters, setFilters] = useState(NO_FILTERS), [page, setPage] = useState(0);
  const set = (key) => (event) => { setFilters({ ...filters, [key]: event.target.value, ...(key === 'forest' ? { station: '' } : {}) }); setPage(0); };
  const stationRows = stations.data || [], forestOf = Object.fromEntries(stationRows.map((row) => [row.id, row.forestId]));
  const forests = [...new Map(stationRows.map((row) => [row.forestId, row.forestName || row.forestId])).entries()];

  const rows = useMemo(() => [
    ...(events.data || []).map((row) => ({ ...row, type: row.kind, source: row.product === 'vision' ? 'Camera Node' : 'Fence Node' })),
    ...(alerts.data || []).map((row) => ({ id: `A-${row.id}`, type: 'alert', source: 'Alert', product: row.product, stationId: row.stationId, forestName: row.forestName, at: row.createdAt, title: row.title, detail: row.detail, severity: row.severity, active: row.active })),
  ], [events.data, alerts.data]);
  const words = filters.words.trim().toLowerCase(), from = day(filters.from), to = day(filters.to);
  const shown = rows.filter((row) => (!filters.type || row.type === filters.type)
      && (!filters.forest || forestOf[row.stationId] === filters.forest) && (!filters.station || row.stationId === filters.station)
      && (!words || [row.species, row.title, row.detail, row.cameraId, row.nodeId, row.stationId, row.forestName].filter(Boolean).join(' ').toLowerCase().includes(words))
      && (from === null || Date.parse(row.at) >= from) && (to === null || Date.parse(row.at) < to + 86400000))
    .sort((a, b) => (filters.order === 'newest' ? -1 : 1) * String(a.at || '').localeCompare(String(b.at || '')));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), at = Math.min(page, pages - 1), slice = shown.slice(at * PAGE, at * PAGE + PAGE);
  const chips = [filters.type && TYPES.find(([key]) => key === filters.type)[1], filters.forest && (forests.find(([id]) => id === filters.forest)?.[1] || filters.forest), filters.station, filters.words && `“${filters.words}”`, filters.from && `From ${filters.from}`, filters.to && `To ${filters.to}`].filter(Boolean);
  const failed = events.error || alerts.error, loading = events.data === null || alerts.data === null;

  return <ConsoleShell user={user} onLogout={onLogout} page="history" crumbs={[['Dashboard', link('/')], ['Events & history']]}>
    <PageHead title="Events & history" sub="Animal sightings, fence events and alerts from your forests, in one list."/>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Search</h2>{!loading && <span className="is-muted" role="status">{shown.length} {shown.length === 1 ? 'result' : 'results'}</span>}</div>
      <div className="bs-filters bs-history-filters">
        <label>Search<input type="search" value={filters.words} onChange={set('words')} placeholder="Species, camera, node, station"/></label>
        <label>Type<select value={filters.type} onChange={set('type')}>{TYPES.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>
        {forests.length > 1 && <label>Forest<select value={filters.forest} onChange={set('forest')}><option value="">All forests</option>{forests.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <label>Base station<select value={filters.station} onChange={set('station')}><option value="">All stations</option>{stationRows.filter((row) => !filters.forest || row.forestId === filters.forest).map((row) => <option key={row.id} value={row.id}>{row.name || row.id}</option>)}</select></label>
        <label>From<input type="date" value={filters.from} max={filters.to || undefined} onChange={set('from')}/></label>
        <label>To<input type="date" value={filters.to} min={filters.from || undefined} onChange={set('to')}/></label>
        <label>Order<select value={filters.order} onChange={set('order')}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
        <button type="button" className="bs-button" disabled={!chips.length && filters.order === 'newest'} onClick={() => { setFilters(NO_FILTERS); setPage(0); }}>Reset filters</button>
      </div>
      {chips.length > 0 && <div className="bs-chips" aria-label="Active filters">{chips.map((chip) => <span key={chip} className="bs-badge">{chip}</span>)}</div>}
    </section>
    {failed && !loading && <div className="bs-stale" role="status">{describeError(failed).title}. Some results may be missing. <button type="button" onClick={() => { events.retry(); alerts.retry(); }}>Try again</button></div>}
    <section className="bs-panel">
      {loading ? (failed ? <ErrorState error={failed} onRetry={() => { events.retry(); alerts.retry(); }}/> : <LoadingRows rows={6}/>)
        : !shown.length ? <EmptyState guide title={rows.length ? 'Nothing matches' : 'No events yet'} hint={rows.length ? 'Change or reset the filters.' : 'Sightings, fence events and alerts will appear here.'}/>
        : <><ol className="bs-history">{slice.map((row) => <li key={row.id}>
            {row.type === 'sighting' ? <Thumb url={row.imageUrl}/> : <span className={`bs-history-icon is-${row.type === 'alert' ? (row.severity === 'critical' ? 'bad' : 'warn') : row.type === 'fence-breach' ? 'bad' : 'info'}`}><Icon name={row.type === 'alert' ? 'alert' : 'fence'} size={22}/></span>}
            <div><span className="bs-badge">[{row.source}]</span><b>{summary(row)}</b><small>{[row.stationId && <Link key="s" to={stationLink(row.stationId)}>{row.stationId}</Link>, row.forestName, row.cameraId || row.nodeId].filter(Boolean).reduce((all, part, i) => (i ? [...all, ' · ', part] : [part]), [])}</small></div>
            <time dateTime={row.at || undefined}>{formatDateTime(row.at) || 'Time not available'}</time></li>)}</ol>
          {pages > 1 && <div className="bs-pager bs-history-pager"><button type="button" className="bs-button" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</button><span>Page {at + 1} of {pages}</span><button type="button" className="bs-button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button></div>}</>}
    </section>
  </ConsoleShell>;
}

/** FR-DSH-010: species and confidence for sightings, the distance for a wire break. */
function summary(row) {
  if (row.type === 'sighting') return `${row.species || 'Unknown species'}${row.confidence === null || row.confidence === undefined ? '' : `, ${Math.round(row.confidence)}%`}`;
  if (row.type === 'fence-breach') return `${row.title || 'Wire break'}${row.breakDistanceM === null || row.breakDistanceM === undefined ? '' : `, ${Math.round(row.breakDistanceM).toLocaleString()} m from the station`}`;
  if (row.type === 'alert') return `${row.title}${row.detail ? `: ${row.detail}` : ''}${row.active ? '' : ' (resolved)'}`;
  return row.title || 'Fence event';
}

function Thumb({ url }) {
  const [bad, setBad] = useState(null);
  return <span className="bs-thumb">{url && url !== bad ? <img src={url} alt="" onError={() => setBad(url)}/> : <Icon name="paw" size={22}/>}</span>;
}
