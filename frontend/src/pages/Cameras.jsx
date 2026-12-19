import { useState } from 'react';
import { api } from '../api.js';
import Icon from '../components/station/Icon.jsx';
import { RecordPage, RecordState, RecordStatus, useChange, useRecords } from '../components/station/records.jsx';

const EMPTY = { cameraName: '', location: '', status: 'ACTIVE' };

/** Camera records in the monitoring service. Live pictures are on each base station's Cameras page. */
export default function Cameras({ user, onLogout }) {
  const [form, setForm] = useState(EMPTY);
  const records = useRecords('cameras', () => api.cameras());
  const change = useChange(records.retry);
  const rows = records.data || [], active = rows.filter((row) => row.status === 'ACTIVE').length;

  const add = async (event) => {
    event.preventDefault();
    const camera = { ...form, cameraName: form.cameraName.trim(), location: form.location.trim() };
    if (await change.run(() => api.addCamera(camera), `Camera “${camera.cameraName}” added.`)) setForm(EMPTY);
  };
  const toggle = (row) => { const status = row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'; change.run(() => api.updateCamera(row.id, { ...row, status }), `${row.cameraName} is now ${status === 'ACTIVE' ? 'active' : 'inactive'}.`); };
  const remove = (row) => { if (window.confirm(`Delete the record of camera ${row.cameraName}? This cannot be undone.`)) change.run(() => api.deleteCamera(row.id), `Camera ${row.cameraName} deleted.`); };

  return <RecordPage user={user} onLogout={onLogout} page="cameras" title="Camera records" sub="The list of cameras kept by the monitoring service. Live video is opened from a base station."
    side={records.data && <span className={`bs-chip is-${active === rows.length ? 'ok' : 'warn'}`}>{active} of {rows.length} active</span>}>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Add a camera</h2></div>
      <form className="bs-form" onSubmit={add}>
        <label>Camera name<input required maxLength="120" value={form.cameraName} onChange={(event) => setForm({ ...form, cameraName: event.target.value })} placeholder="e.g. North trail"/></label>
        <label>Location<input maxLength="200" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="Optional"/></label>
        <label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></label>
        <div className="bs-form-actions"><button type="submit" className="bs-button is-primary" disabled={change.busy}><Icon name="camera" size={17}/>{change.busy ? 'Saving…' : 'Add camera'}</button></div>
      </form>{change.note}
    </section>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Cameras</h2>{records.data && <span className="is-muted" role="status">{rows.length} {rows.length === 1 ? 'camera' : 'cameras'}</span>}</div>
      <RecordState records={records} what="Cameras" empty={['No cameras registered', 'Add the first camera with the form above.']}>{(list) => <div className="bs-table-wrap"><table className="bs-table">
        <thead><tr><th>ID</th><th>Name</th><th>Location</th><th>Status</th><th><span className="bs-sr">Actions</span></th></tr></thead>
        <tbody>{list.map((row) => <tr key={row.id}><td>{row.id}</td><td><b>{row.cameraName}</b></td><td>{row.location || '—'}</td><td><RecordStatus value={row.status}/></td>
          <td><span className="bs-row-actions"><button type="button" className="bs-button is-small" disabled={change.busy} onClick={() => toggle(row)}>{row.status === 'ACTIVE' ? 'Set inactive' : 'Set active'}</button><button type="button" className="bs-button is-small is-danger" disabled={change.busy} onClick={() => remove(row)}><Icon name="close" size={14}/>Delete</button></span></td></tr>)}</tbody>
      </table></div>}</RecordState>
    </section>
  </RecordPage>;
}
