import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAlertMarks } from '../components/station/alertMarks.js';
import Icon from '../components/station/Icon.jsx';
import { ago, useScope } from '../components/station/parts.jsx';
import { RecordPage, RecordState, useRecords } from '../components/station/records.jsx';
import { POLL_MS, stationSource } from '../services/stations/index.js';
import { formatDateTime } from '../settings/workspace.js';

const VIEWS = [['all', 'All'], ['unread', 'Unread'], ['read', 'Read']];
const title = (row) => row.title || 'Alert';
const SEVERITY = { critical: ['Critical', 'bad'], warning: ['Warning', 'warn'] };

/** Alerts as an inbox: unread alerts stand out, opening one marks it read, and ticked alerts can be marked read or unread together. */
export default function Alerts({ user, onLogout }) {
  const { scenario, stationLink } = useScope();
  // The same alerts and read marks as the bell, which is given this list.
  const records = useRecords(`alerts:${scenario}`, stationSource.getAllAlerts, POLL_MS);
  const [read, mark] = useAlertMarks('read', user.username);
  const [view, setView] = useState('all'), [query, setQuery] = useState(''), [picked, setPicked] = useState(new Set()), [open, setOpen] = useState(null);

  const rows = useMemo(() => [...(records.data || [])].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [records.data]);
  const words = query.trim().toLowerCase();
  const inView = (row) => view === 'all' || (view === 'unread') === !read.has(row.id);
  const shown = rows.filter((row) => inView(row) && (!words || [title(row), row.detail, row.stationId, row.forestName].join(' ').toLowerCase().includes(words)));
  const unread = rows.filter((row) => !read.has(row.id)).length;
  const count = { all: rows.length, unread, read: rows.length - unread };

  const chosen = shown.filter((row) => picked.has(row.id)), all = shown.length > 0 && chosen.length === shown.length;
  const pick = (id) => setPicked((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const toggleOpen = (row) => { setOpen(open === row.id ? null : row.id); if (!read.has(row.id)) mark([row.id], true); };
  const readMark = (list, isRead) => { mark(list.map((row) => row.id), isRead); setPicked(new Set()); };
  const choose = (key) => { setView(key); setPicked(new Set()); };

  return <RecordPage user={user} onLogout={onLogout} page="alerts" title="Alerts" alerts={records} sub="Alerts from the base stations of your forests. Open one to read it, or tick several to mark them together."
    side={records.data && <span className={`bs-chip is-${unread ? 'bad' : 'ok'}`}>{unread} unread</span>}>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Inbox</h2>
      <div className="bs-switch" role="group" aria-label="Show">{VIEWS.map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => choose(key)}>{label}{records.data && ` (${count[key]})`}</button>)}</div></div>

      <div className="bs-filters bs-inbox-bar">
        <label className="bs-inbox-all"><input type="checkbox" checked={all} ref={(box) => { if (box) box.indeterminate = chosen.length > 0 && !all; }} onChange={() => setPicked(all ? new Set() : new Set(shown.map((row) => row.id)))} disabled={!shown.length}/>{chosen.length ? `${chosen.length} selected` : 'Select all'}</label>
        {chosen.length > 0 && <>
          {chosen.some((row) => !read.has(row.id)) && <button type="button" className="bs-button" onClick={() => readMark(chosen, true)}>Mark as read</button>}
          {chosen.some((row) => read.has(row.id)) && <button type="button" className="bs-button" onClick={() => readMark(chosen, false)}>Mark as unread</button>}
        </>}
        {unread > 0 && !chosen.length && <button type="button" className="bs-button" onClick={() => readMark(rows, true)}>Mark all as read</button>}
        <label className="bs-inbox-search">Search<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Alert, station or forest"/></label>
      </div>

      <RecordState records={{ ...records, data: records.data && shown }} what="Alerts"
        empty={words ? ['No matching alerts', 'Try other words.'] : view === 'unread' ? ['All caught up', 'There are no unread alerts.'] : ['No alerts here', 'Problems that need attention will appear here.']}>
        {(list) => <ul className="bs-inbox">{list.map((row) => { const isRead = read.has(row.id), isOpen = open === row.id;
          return <li key={row.id} className={`${isRead ? '' : 'is-unread'} ${isOpen ? 'is-open' : ''}`}>
            <div className="bs-inbox-line">
              <input type="checkbox" checked={picked.has(row.id)} onChange={() => pick(row.id)} aria-label={`Select ${title(row)}, ${row.stationId || 'no station'}`}/>
              <button type="button" className="bs-inbox-row" aria-expanded={isOpen} onClick={() => toggleOpen(row)}>
                <i className="bs-inbox-dot" aria-label={isRead ? undefined : 'Unread'}/>
                <span><b>{title(row)}</b><small>{[row.detail, row.stationId, row.forestName].filter(Boolean).join(' · ')}</small></span>
                <i className={`bs-badge is-${SEVERITY[row.severity][1]}`}>{SEVERITY[row.severity][0]}</i>
                <time dateTime={row.createdAt || undefined} title={formatDateTime(row.createdAt) || ''}>{ago(row.createdAt) || formatDateTime(row.createdAt) || '—'}</time>
                <Icon name="down" size={16}/>
              </button>
            </div>
            {isOpen && <div className="bs-inbox-detail">
              <dl><dt>Received</dt><dd>{formatDateTime(row.createdAt) || 'Not available'}</dd><dt>Status</dt><dd>{row.active ? 'Active' : 'Resolved'}</dd><dt>Base station</dt><dd>{row.stationId ? <Link to={stationLink(row.stationId, {}, 'alerts')}>{row.stationId}</Link> : 'None'}</dd><dt>Forest</dt><dd>{row.forestName || 'Not available'}</dd></dl>
              <button type="button" className="bs-button" onClick={() => { mark([row.id], false); setOpen(null); }}>Mark as unread</button>
            </div>}
          </li>; })}</ul>}
      </RecordState>
    </section>
  </RecordPage>;
}
