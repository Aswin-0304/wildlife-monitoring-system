import { useState } from 'react';
import { auditApi } from '../api.js';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { can, roleLabel } from '../auth/roles.js';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import { DataTable, EmptyState, Message, LoadingRows, PageHead, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { stationSource } from '../services/stations/index.js';
import { formatDateTime } from '../settings/workspace.js';

// FR-AUD-005: what each action means, in plain words.
const ACTIONS = {
  ACCOUNT_CREATED: 'Created an account', ACCOUNT_UPDATED: 'Changed an account', ACCOUNT_DEACTIVATED: 'Deactivated an account', ACCOUNT_REACTIVATED: 'Reactivated an account',
  ACCOUNT_DELETED: 'Deleted an account', FOREST_ADMIN_ASSIGNED: 'Added a Forest Admin to forests', SETTINGS_UPDATED: 'Changed the Admin Settings', ROLE_RENAMED: 'Renamed a role', PASSWORD_CHANGED: 'Changed their own password', PASSWORD_RESET_REQUESTED: 'Asked for a new password',
  LIVE_VIEW_STARTED: 'Started live video', LIVE_VIEW_ENDED: 'Ended live video', DETECTION_CONFIRMED: 'Confirmed a detection', DETECTION_CORRECTED: 'Corrected a species',
  DETECTION_CREATED: 'Added a detection record', DETECTION_UPDATED: 'Changed a detection record', DETECTION_DELETED: 'Deleted a detection record',
  CAMERA_CREATED: 'Added a camera record', CAMERA_UPDATED: 'Changed a camera record', CAMERA_DELETED: 'Deleted a camera record', ALERT_CREATED: 'Added an alert', ALERT_UPDATED: 'Changed an alert',
  NODE_FLAGGED: 'Flagged a node to site', REPAIR_CREATED: 'Opened a repair', REPAIR_UPDATED: 'Updated a repair', TECHNICIAN_ASSIGNED: 'Assigned a technician',
  DEVICE_ASSIGNED: 'Placed a new device', DEVICE_BLOCKED: 'Blocked a device', DEVICE_UNBLOCKED: 'Unblocked a device', DEVICE_REMOVED: 'Removed a device', DEVICE_REPLACED: 'Replaced a device',
  SITE_SETTINGS_CHANGED: 'Changed site settings', FOREST_CREATED: 'Created a forest', FOREST_UPDATED: 'Changed a forest', STATION_FOREST_CHANGED: 'Moved a base station to another forest',
};
export const actionWords = (code) => ACTIONS[code] || String(code || '').toLowerCase().replace(/_/g, ' ').replace(/^./, (first) => first.toUpperCase());
const NO_FILTERS = { q: '', action: '', forest: '', from: '', to: '' };
const SIZE = 25;

/** The Audit Log (FR-AUD-003 to 012). Read only: entries are never edited or deleted (FR-RET-003, 004). */
export default function AuditLog({ user, onLogout }) {
  const { link } = useScope();
  const [filters, setFilters] = useState(NO_FILTERS), [page, setPage] = useState(0);
  const log = useResource(`audit:${JSON.stringify(filters)}:${page}`, () => auditApi.list({ ...filters, page, size: SIZE }));
  const forests = useResource(can(user, 'forest-data') ? 'audit-forests' : null, stationSource.getForests);
  useWorkspaceReady(Boolean(log.data || log.error), !log.error);
  const set = (key) => (event) => { setFilters({ ...filters, [key]: event.target.value }); setPage(0); };
  const data = log.data, pages = data ? Math.max(1, Math.ceil(data.total / SIZE)) : 1;
  const filtered = Object.values(filters).some(Boolean);
  const scope = can(user, 'company') ? 'Everything that happened in all forests, and account changes below the Executive Admin.' : can(user, 'forest-data') ? 'Everything that happened in your forests.' : 'Changes to Executive Admin accounts.';
  const forestName = (id) => forests.data?.find((row) => row.id === id)?.name || id;

  return <ConsoleShell user={user} onLogout={onLogout} page="audit" crumbs={[['Dashboard', link('/')], ['Audit log']]}>
    <PageHead title="Audit log" sub={`${scope} Entries cannot be changed or deleted.`}/>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Search</h2>{data && <span className="is-muted" role="status">{data.total} {data.total === 1 ? 'entry' : 'entries'}</span>}</div>
      <div className="bs-filters bs-history-filters">
        <label>Search<input type="search" value={filters.q} onChange={set('q')} placeholder="Person, item, details or reason"/></label>
        <label>Action<select value={filters.action} onChange={set('action')}><option value="">All actions</option>{(data?.actions || []).map((code) => <option key={code} value={code}>{actionWords(code)}</option>)}</select></label>
        {(forests.data || []).length > 1 && <label>Forest<select value={filters.forest} onChange={set('forest')}><option value="">All forests</option>{forests.data.map((row) => <option key={row.id} value={row.id}>{row.name || row.id}</option>)}</select></label>}
        <label>From<input type="date" value={filters.from} max={filters.to || undefined} onChange={set('from')}/></label>
        <label>To<input type="date" value={filters.to} min={filters.from || undefined} onChange={set('to')}/></label>
        <button type="button" className="bs-button" disabled={!filtered} onClick={() => { setFilters(NO_FILTERS); setPage(0); }}>Reset filters</button>
      </div></section>
    <section className="bs-panel">
      {!data ? (log.error ? <Message error guide title="Audit log not available" hint={log.error.message}><button type="button" className="bs-button" onClick={log.retry}>Try again</button></Message> : <LoadingRows rows={6}/>)
        : !data.entries.length ? <EmptyState guide title={filtered ? 'Nothing matches' : 'No entries yet'} hint={filtered ? 'Change or reset the filters.' : 'Changes and live video views will be recorded here.'}/>
        : <><DataTable className="bs-audit">
          <thead><tr><th>When</th><th>Who</th><th>What</th><th>Affected</th><th>Details</th><th>Reason given</th><th>Result</th></tr></thead>
          <tbody>{data.entries.map((entry) => <tr key={entry.id}>
            <td>{formatDateTime(entry.at)}</td>
            <td><b>{entry.actor}</b><small>{entry.actorRole ? roleLabel(entry.actorRole, entry.forests ? entry.forests.split(',') : null) : ''}</small></td>
            <td>{actionWords(entry.action)}</td>
            <td>{entry.target || '—'}<small>{entry.forests ? entry.forests.split(',').map(forestName).join(', ') : entry.targetRole ? roleLabel(entry.targetRole) : 'Whole company'}</small></td>
            <td className="bs-audit-details">{entry.details || '—'}</td>
            <td>{entry.makerComment || <span className="is-muted">None</span>}</td>
            <td><span className={`bs-pill is-${entry.result === 'SUCCESS' ? 'ok' : 'bad'}`}>{entry.result === 'SUCCESS' ? 'Done' : 'Failed'}</span></td>
          </tr>)}</tbody></DataTable>
          {pages > 1 && <div className="bs-pager bs-history-pager"><button type="button" className="bs-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span><button type="button" className="bs-button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</button></div>}</>}
    </section>
  </ConsoleShell>;
}
