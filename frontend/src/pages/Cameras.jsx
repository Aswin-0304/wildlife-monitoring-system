import { Link } from 'react-router-dom';
import { CertificateStatus, DEVICE_STATE, SampleChip } from '../components/station/fleet.jsx';
import { RecordPage, RecordState, useRecords } from '../components/station/records.jsx';
import { ago, useScope } from '../components/station/parts.jsx';
import { setViewer, stationSource } from '../services/stations/index.js';

/**
 * Camera records, read-only (FR-REG-001, 002). Cameras are not added by hand: a camera appears here once fleet
 * provisioning has registered it at a base station. Blocking, removing or replacing is done in the station's device
 * inventory on Base stations. Live pictures are on each base station's Cameras page.
 */
export default function Cameras({ user, onLogout }) {
  setViewer(user);
  const { link } = useScope();
  const records = useRecords('camera-records', async () => (await stationSource.listDevices()).filter((row) => row.product === 'vision'));
  const rows = records.data || [], connected = rows.filter((row) => row.connection === 'connected').length;

  return <RecordPage user={user} onLogout={onLogout} page="cameras" title="Camera records"
    sub="Cameras registered through fleet provisioning. They appear here automatically; manage them from the base station's device inventory."
    side={records.data && <><SampleChip/><span className={`bs-chip is-${connected === rows.length ? 'ok' : 'warn'}`}>{connected} of {rows.length} connected</span></>}>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Cameras</h2>{records.data && <span className="is-muted" role="status">{rows.length} {rows.length === 1 ? 'camera' : 'cameras'}</span>}</div>
      <RecordState records={records} what="Cameras" empty={['No cameras registered', 'Cameras appear here once a base station has registered them.']}>{(list) => <div className="bs-table-wrap"><table className="bs-table bs-fleet-table">
        <thead><tr><th>Camera</th><th>Base station</th><th>Forest</th><th>State</th><th>Connection</th><th>Certificate</th></tr></thead>
        <tbody>{list.map((row) => { const [word, tone] = DEVICE_STATE[row.registry] || DEVICE_STATE.active;
          return <tr key={row.key}><td><b>{row.id}</b>{row.serial && <small className="is-muted" style={{ display: 'block' }}>{row.serial}</small>}</td>
            <td>{row.stationId ? <Link to={link('/stations', { station: row.stationId })}>{row.stationId}</Link> : '—'}</td>
            <td>{row.forestName || '—'}</td><td><span className={`bs-chip is-${tone}`}>{word}</span></td>
            <td>{row.connection === 'connected' ? 'Connected' : row.connection === 'disconnected' ? `Disconnected${row.lastSeenAt ? `, seen ${ago(row.lastSeenAt)}` : ''}` : 'Not known'}</td>
            <td><CertificateStatus status={row.certificateStatus} expiresAt={row.certificateExpiresAt}/></td></tr>; })}</tbody>
      </table></div>}</RecordState>
    </section>
  </RecordPage>;
}
