import { useState } from 'react';
import { api } from '../api.js';
import { roleOf } from '../auth/roles.js';
import { useAsk } from '../components/station/dialog.jsx';
import Icon from '../components/station/Icon.jsx';
import { DataTable } from '../components/station/parts.jsx';
import { RecordPage, RecordState, useChange, useRecords } from '../components/station/records.jsx';
import { formatRecordTime, useWorkspace } from '../settings/workspace.js';

const EMPTY = { species: '', confidence: '', location: '', detectedAt: '', cameraId: '' };
const NO_FILTERS = { species: '', from: '', to: '' };

/** Detection records in the monitoring service: filter, change and delete them. Detections come from the cameras only. */
export default function Detections({ user, onLogout }) {
  const [filters, setFilters] = useState(NO_FILTERS), [form, setForm] = useState(EMPTY), [editingId, setEditingId] = useState(null);
  const records = useRecords(`detections:${JSON.stringify(filters)}`, () => api.detections(filters));
  const change = useChange(records.retry), [ask, question] = useAsk();
  const canChange = roleOf(user) !== 'RANGER';   // Rangers read these records; the server refuses their changes too
  useWorkspace();   // redraw when the company's formats arrive
  const set = (name) => (event) => setForm({ ...form, [name]: event.target.value });
  const filter = (name) => (event) => setFilters({ ...filters, [name]: event.target.value });
  const filtered = Object.values(filters).some(Boolean);

  const submit = async (event) => {
    event.preventDefault();
    const payload = { species: form.species.trim(), confidence: Number(form.confidence), location: form.location.trim(), detectedAt: form.detectedAt, cameraId: form.cameraId ? Number(form.cameraId) : null };
    const saved = await change.run(() => api.updateDetection(editingId, payload), `Detection ${editingId} updated.`);
    if (saved) { setForm(EMPTY); setEditingId(null); }
  };
  const edit = (row) => { setEditingId(row.id); setForm({ species: row.species || '', confidence: row.confidence ?? '', location: row.location || '', detectedAt: (row.detectedAt || '').slice(0, 16), cameraId: row.cameraId ?? '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const remove = async (row) => { if (await ask({ title: `Delete detection ${row.id}?`, text: `Delete detection ${row.id} (${row.species})? This cannot be undone.`, confirm: 'Delete' })) change.run(() => api.deleteDetection(row.id), `Detection ${row.id} deleted.`); };

  return <RecordPage user={user} onLogout={onLogout} page="detections" title="Detection records" sub="Animal detections stored by the monitoring service."
    side={records.data && <span className="bs-chip is-info">{records.data.length} {filtered ? 'matching' : 'in total'}</span>}>
    {editingId && <section className="bs-panel"><div className="bs-panel-head"><h2>Change detection {editingId}</h2></div>
      <form className="bs-form" onSubmit={submit}>
        <label>Species<input required maxLength="120" value={form.species} onChange={set('species')} placeholder="e.g. Elephant"/></label>
        <label>Confidence (%)<input required type="number" min="0" max="100" step="0.1" value={form.confidence} onChange={set('confidence')}/></label>
        <label>Location<input maxLength="200" value={form.location} onChange={set('location')} placeholder="Optional"/></label>
        <label>Date and time<input required type="datetime-local" value={form.detectedAt} onChange={set('detectedAt')}/></label>
        <label>Camera ID<input type="number" min="1" value={form.cameraId} onChange={set('cameraId')} placeholder="Optional"/></label>
        <div className="bs-form-actions"><button type="submit" className="bs-button is-primary" aria-busy={Boolean(change.busy)} disabled={change.busy}>{change.busy ? 'Saving…' : 'Save changes'}</button>
          <button type="button" className="bs-button" onClick={() => { setEditingId(null); setForm(EMPTY); }}>Cancel</button></div>
      </form>{change.note}
    </section>}
    {question}{!editingId && change.note}

    <section className="bs-panel"><div className="bs-panel-head"><h2>Records</h2>{records.data && <span className="is-muted" role="status">{records.data.length} {records.data.length === 1 ? 'record' : 'records'}</span>}</div>
      <div className="bs-filters is-three">
        <label>Species<input type="search" value={filters.species} onChange={filter('species')} placeholder="Search species"/></label>
        <label>From<input type="date" value={filters.from} onChange={filter('from')}/></label>
        <label>To<input type="date" value={filters.to} onChange={filter('to')}/></label>
        <button type="button" className="bs-button" onClick={() => setFilters(NO_FILTERS)} disabled={!filtered}>Clear</button>
      </div>
      <RecordState records={records} what="Detections" empty={filtered ? ['No detection matches', 'Change or clear the filters.'] : ['No detections yet', 'Detections sent by the cameras will appear in this list.']}>{(rows) => <DataTable>
        <thead><tr><th>ID</th><th>Species</th><th className="is-num">Confidence</th><th>Location</th><th>Detected</th><th>Camera</th>{canChange && <th><span className="bs-sr">Actions</span></th>}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}><td>{row.id}</td><td><b>{row.species}</b></td><td className="is-num">{row.confidence ?? '—'}{row.confidence != null && '%'}</td><td>{row.location || '—'}</td><td>{formatRecordTime(row.detectedAt) || '—'}</td><td>{row.cameraId ?? '—'}</td>
          {canChange && <td><span className="bs-row-actions"><button type="button" className="bs-button is-small" aria-label={`Edit detection ${row.id}`} onClick={() => edit(row)}>Edit</button><button type="button" className="bs-button is-small is-danger" aria-label={`Delete detection ${row.id}`} disabled={change.busy} onClick={() => remove(row)}><Icon name="close" size={14}/>Delete</button></span></td>}</tr>)}</tbody>
      </DataTable>}</RecordState>
    </section>
  </RecordPage>;
}
