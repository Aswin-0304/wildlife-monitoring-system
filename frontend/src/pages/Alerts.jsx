import { useState } from 'react';
import { api, fmt } from '../api.js';
import { RecordPage, RecordState, RecordStatus, statusWord, useChange, useRecords } from '../components/station/records.jsx';

const STATUSES = ['NEW', 'UNDER_REVIEW', 'RESOLVED'];

/** Alert records in the monitoring service, with their review status. */
export default function Alerts({ user, onLogout }) {
  const [filter, setFilter] = useState('');
  const records = useRecords('alerts', () => api.alerts());
  const change = useChange(records.retry);
  const rows = records.data || [], shown = filter ? rows.filter((row) => row.status === filter) : rows;
  const count = (status) => rows.filter((row) => row.status === status).length;
  const update = (row, status) => change.run(() => api.updateAlertStatus(row.id, status), `Alert ${row.id} is now “${statusWord(status)}”.`);

  return <RecordPage user={user} onLogout={onLogout} page="alerts" title="Alert records" sub="Alerts raised by detections, and where each one is in its review."
    side={records.data && <><span className={`bs-chip is-${count('NEW') ? 'bad' : 'ok'}`}>{count('NEW')} new</span><span className="bs-chip is-warn">{count('UNDER_REVIEW')} under review</span></>}>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Alerts</h2>
      <div className="bs-switch" role="group" aria-label="Show">{[['', 'All'], ...STATUSES.map((status) => [status, statusWord(status)])].map(([key, label]) => <button type="button" key={key || 'all'} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}{records.data && ` (${key ? count(key) : rows.length})`}</button>)}</div></div>
      {change.note}
      <RecordState records={{ ...records, data: records.data && shown }} what="Alerts" empty={filter ? [`No ${statusWord(filter).toLowerCase()} alerts`, 'Choose another status to see more.'] : ['No alerts yet', 'Alerts raised by detections will appear here.']}>{(list) => <div className="bs-table-wrap"><table className="bs-table">
        <thead><tr><th>ID</th><th>Alert</th><th>Detection</th><th>Created</th><th>Status</th><th>Change status</th></tr></thead>
        <tbody>{list.map((row) => <tr key={row.id}><td>{row.id}</td><td><b>{row.alertType || 'Alert'}</b></td><td>{row.detectionId ?? '—'}</td><td>{fmt(row.createdAt)}</td><td><RecordStatus value={row.status}/></td>
          <td><select aria-label={`Status of alert ${row.id}`} value={row.status} disabled={change.busy} onChange={(event) => update(row, event.target.value)}>{STATUSES.map((status) => <option key={status} value={status}>{statusWord(status)}</option>)}</select></td></tr>)}</tbody>
      </table></div>}</RecordState>
    </section>
  </RecordPage>;
}
