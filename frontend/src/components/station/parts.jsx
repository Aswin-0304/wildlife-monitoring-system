import { describeError } from '../../services/stations/errors.js';
import Icon from './Icon.jsx';

export const PRODUCT_NAMES = { vision: 'Zovive Vision', fence: 'Zovive Fence' };

const toDate = (iso) => { const date = iso ? new Date(iso) : null; return date && !Number.isNaN(date.getTime()) ? date : null; };
export function ago(iso) {
  const date = toDate(iso);
  if (!date) return null;
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
}
export const clock = (iso) => toDate(iso)?.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) ?? null;
export const uptime = (seconds) => (seconds === null ? null : `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`);

export function ErrorState({ error, onRetry, title, children }) {
  const copy = describeError(error);
  return <div className="bs-state bs-state-error" role="alert"><Icon name="alert" size={34}/><b>{title || copy.title}</b><p>{title ? `${copy.title}. ${copy.hint}` : copy.hint}</p>
    <div className="bs-state-actions">{onRetry && <button type="button" className="bs-button" onClick={onRetry}>Try again</button>}{children}</div></div>;
}
export const EmptyState = ({ title, hint }) => <div className="bs-state"><Icon name="empty" size={34}/><b>{title}</b><p>{hint}</p></div>;
export const LoadingRows = ({ rows = 3 }) => <div className="bs-loading" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <span key={i}/>)}</div>;

/** Chooses loading, error, empty or content for one resource. Old data stays visible, with a note, if a refresh fails. */
export function Resource({ resource, what, empty, rows, isEmpty = (data) => !data.length, children }) {
  const { data, error, loading, loadedAt, retry } = resource;
  if (data === null) return loading ? <LoadingRows rows={rows}/> : <ErrorState error={error} title={`${what} not available`} onRetry={retry}/>;
  return <>
    {error && <div className="bs-stale" role="status">Could not refresh. Showing data from {ago(new Date(loadedAt).toISOString())}. <button type="button" onClick={retry}>Try again</button></div>}
    {isEmpty(data) ? <EmptyState {...empty}/> : children(data)}
  </>;
}

export function Signal({ level }) {
  if (level === null) return <span className="bs-signal-none" title="Signal not available">—</span>;
  return <span className={`bs-signal ${level >= 3 ? 'is-strong' : ''}`} role="img" aria-label={`Signal ${level} of 3`}>{[1, 2, 3].map((bar) => <i key={bar} className={level >= bar ? 'is-on' : ''}/>)}</span>;
}
