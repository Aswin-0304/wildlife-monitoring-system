import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, useScope } from '../components/station/parts.jsx';
import { RecordPage, RecordState, useRecords } from '../components/station/records.jsx';
import { sightings } from '../components/station/sightings.js';
import { VerifyActions, showsVerify } from '../components/station/verify.jsx';
import { POLL_MS, stationSource } from '../services/stations/index.js';
import { formatDateTime, useWorkspace } from '../settings/workspace.js';

const NO_FILTERS = { species: '', from: '', to: '' }, PAGE = 20;

/**
 * Every animal sighting of the person's forests: the same records as Events & history. Only the Executive Admin confirms a
 * detection or corrects its species (FR-DET-007, 008); what the camera reported always stays visible.
 */
export default function Detections({ user, onLogout }) {
  const { scenario, stationLink } = useScope();
  const [filters, setFilters] = useState(NO_FILTERS), [page, setPage] = useState(0);
  const events = useRecords(`detections:${scenario}`, stationSource.getEvents, POLL_MS);
  const rows = useMemo(() => events.data && sightings(events.data, filters), [events.data, filters]);
  const canVerify = showsVerify(user);
  useWorkspace();   // redraw when the company's formats arrive
  const filter = (name) => (event) => { setFilters({ ...filters, [name]: event.target.value }); setPage(0); };
  const filtered = Object.values(filters).some(Boolean);
  const pages = Math.max(1, Math.ceil((rows?.length || 0) / PAGE)), at = Math.min(page, pages - 1);

  return <RecordPage user={user} onLogout={onLogout} page="detections" title="Detections" sub="Animals seen by the cameras of your forests."
    side={rows && <span className="bs-chip is-info">{rows.length} {filtered ? 'matching' : 'in total'}</span>}>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Records</h2>{rows && <span className="is-muted" role="status">{rows.length} {rows.length === 1 ? 'record' : 'records'}</span>}</div>
      <div className="bs-filters is-three">
        <label>Species<input type="search" value={filters.species} onChange={filter('species')} placeholder="Search species"/></label>
        <label>From<input type="date" value={filters.from} max={filters.to || undefined} onChange={filter('from')}/></label>
        <label>To<input type="date" value={filters.to} min={filters.from || undefined} onChange={filter('to')}/></label>
        <button type="button" className="bs-button" onClick={() => { setFilters(NO_FILTERS); setPage(0); }} disabled={!filtered}>Clear</button>
      </div>
      <RecordState records={{ ...events, data: rows }} what="Detections" empty={filtered ? ['No detection matches', 'Change or clear the filters.'] : ['No detections yet', 'Animals seen by the cameras will appear here.']}>{(all) => <>
        <DataTable>
          <thead><tr><th>Species</th><th className="is-num">Confidence</th><th>Base station</th><th>Camera</th><th>Detected</th>{canVerify && <th><span className="bs-sr">Actions</span></th>}</tr></thead>
          <tbody>{all.slice(at * PAGE, at * PAGE + PAGE).map((row) => <tr key={row.id}>
            <td><b>{row.species || 'Unknown species'}</b>{row.review && <small className={`is-${row.review.status === 'confirmed' ? 'ok' : 'warn'}`}>{row.review.status === 'confirmed' ? 'Confirmed' : `Corrected from ${row.originalSpecies}`}{row.review.by ? ` by ${row.review.by}` : ''}</small>}</td>
            <td className="is-num">{row.confidence === null ? '—' : `${Math.round(row.confidence)}%`}</td>
            <td>{row.stationId ? <Link to={stationLink(row.stationId)}>{row.stationId}</Link> : '—'}<small>{row.forestName}</small></td><td>{row.cameraId || '—'}</td><td>{formatDateTime(row.at) || '—'}</td>
            {canVerify && <td>{row.detectionId && <span className="bs-row-actions"><VerifyActions item={{ ...row, id: row.detectionId, species: row.originalSpecies || 'Unknown' }} done={row.review} onSaved={events.retry}/></span>}</td>}</tr>)}</tbody>
        </DataTable>
        {pages > 1 && <div className="bs-pager bs-history-pager"><button type="button" className="bs-button" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</button><span>Page {at + 1} of {pages}</span><button type="button" className="bs-button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button></div>}
      </>}</RecordState>
    </section>
  </RecordPage>;
}
