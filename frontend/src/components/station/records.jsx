import { useState } from 'react';
import { useWorkspaceReady } from '../../auth/entry.jsx';
import { useResource } from '../../hooks/useResource.js';
import ConsoleShell from './ConsoleShell.jsx';
import Icon from './Icon.jsx';
import { LoadingRows, PageHead, useScope } from './parts.jsx';
import { explain } from '../../services/stations/errors.js';

/**
 * Pages that keep records in the monitoring service's own database (the Spring Boot REST API):
 * detections, alerts, cameras, analytics and reports. They share the console frame and these states.
 */
export function RecordPage({ user, onLogout, page, title, sub, side, children }) {
  const { link } = useScope();
  return <ConsoleShell user={user} onLogout={onLogout} page={page} crumbs={[['Dashboard', link('/')], [title]]}>
    <PageHead title={title} sub={sub}>{side}</PageHead>{children}
  </ConsoleShell>;
}

/** Loads one list from the REST API; the page counts as open once it has its data or its error. */
export function useRecords(key, load) {
  const records = useResource(key, () => load());
  useWorkspaceReady(Boolean(records.data || records.error), !records.error);
  return records;
}

/** Loading, error and empty states for a record list. The service's own message is shown when it fails. */
export function RecordState({ records, what, empty, rows = 5, children }) {
  if (records.data === null) return records.loading ? <LoadingRows rows={rows}/>
    : <div className="bs-state bs-state-error" role="alert"><Icon name="alert" size={34}/><b>{what} not available</b><p>{records.error?.message || 'The monitoring service could not be reached.'}</p><div className="bs-state-actions"><button type="button" className="bs-button" onClick={records.retry}>Try again</button></div></div>;
  if (!records.data.length) return <div className="bs-state"><Icon name="empty" size={34}/><b>{empty[0]}</b><p>{empty[1]}</p></div>;
  return children(records.data);
}

/** A change sent to the service: busy while it runs, then a success or error line. */
export function useChange(after) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  const run = async (action, done) => {
    setBusy(true); setMessage(null);
    try { await action(); setMessage({ ok: true, text: done }); after?.(); return true; }
    catch (error) { setMessage({ ok: false, text: explain(error) }); return false; }
    finally { setBusy(false); }
  };
  const note = message && <div className={`bs-feedback ${message.ok ? '' : 'is-error'}`} role={message.ok ? 'status' : 'alert'}>{message.text}</div>;
  return { busy, run, note };
}

const TONE = { NEW: 'bad', UNDER_REVIEW: 'warn', RESOLVED: 'ok', ACTIVE: 'ok', INACTIVE: 'muted' };
const WORD = { NEW: 'New', UNDER_REVIEW: 'Under review', RESOLVED: 'Resolved', ACTIVE: 'Active', INACTIVE: 'Inactive' };
export const RecordStatus = ({ value }) => <span className={`bs-pill is-${TONE[value] || 'muted'}`}>{WORD[value] || value || 'Unknown'}</span>;
export const statusWord = (value) => WORD[value] || value;
