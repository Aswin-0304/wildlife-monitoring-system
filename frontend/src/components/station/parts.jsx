import { formatTime } from '../../settings/workspace.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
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
export const clock = (iso) => (toDate(iso) ? formatTime(toDate(iso)) : null);
/** The current time, updated every `ms`, for things that change by themselves such as a highlight that ends. */
export function useNow(ms = 10000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(timer); }, [ms]);
  return now;
}
/** Builds links that keep the previewed mock situation, and a key that changes with it. */
export function useScope() {
  const scenario = new URLSearchParams(useLocation().search).get('scenario') || '';
  const link = (pathname, extra = {}) => ({ pathname, search: new URLSearchParams({ ...(scenario && { scenario }), ...extra }).toString() });
  return { scenario, link, stationLink: (id, extra, page) => link(`/stations/${encodeURIComponent(id)}${page ? `/${page}` : ''}`, extra) };
}
export const uptime = (seconds) => (seconds === null ? null : `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`);

/**
 * What a list or a page says when it has nothing to show. `guide` lets the ranger present it: for a page's main content
 * only, once per page. It is a still picture of the approved ranger, so it needs no 3D and works on every computer.
 */
export function Message({ icon = 'empty', error = false, guide = false, title, hint, children }) {
  const text = <><b>{title}</b>{hint && <p>{hint}</p>}{children && <div className="bs-state-actions">{children}</div>}</>;
  return <div className={`bs-state ${error ? 'bs-state-error' : ''} ${guide ? 'has-guide' : ''}`} role={error ? 'alert' : undefined}>
    {guide ? <><img className="bs-guide" src="/images/dashboard/ranger-seated.webp" alt="" width="168" height="299" draggable="false"/><div className="bs-guide-card">{text}</div></>
      : <><Icon name={error ? 'alert' : icon} size={34}/>{text}</>}</div>;
}
export function ErrorState({ error, onRetry, title, guide, children }) {
  const copy = describeError(error), more = [onRetry && <button key="again" type="button" className="bs-button" onClick={onRetry}>Try again</button>, children].filter(Boolean);
  return <Message error guide={guide} title={title || copy.title} hint={title ? `${copy.title}. ${copy.hint}` : copy.hint}>{more.length > 0 && more}</Message>;
}
export const EmptyState = ({ title, hint, icon, guide, children }) => <Message icon={icon} guide={guide} title={title} hint={hint}>{children}</Message>;

/**
 * Every data table. Where there is little room each row becomes a card, so every cell is given the name of its column, and the table
 * keeps its meaning for screen readers (styles: .bs-cards in station.css).
 */
export function DataTable({ className = '', children }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const table = box.current, names = [...table.tHead.rows[0].cells].map((cell) => (cell.getAttribute('aria-label') || cell.querySelector('.bs-sr') ? '' : cell.textContent));
    const role = (nodes, value) => { for (const node of nodes) node.setAttribute('role', value); };
    role([table], 'table'); role([table.tHead, ...table.tBodies], 'rowgroup'); role(table.rows, 'row'); role(table.tHead.rows[0].cells, 'columnheader');
    for (const body of table.tBodies) for (const row of body.rows) { role(row.cells, 'cell'); [...row.cells].forEach((cell, at) => { cell.dataset.label = names[at] || ''; }); }
  });
  return <div className="bs-table-box"><div className="bs-table-wrap bs-cards"><table ref={box} className={`bs-table ${className}`}>{children}</table></div></div>;
}
export const LoadingRows = ({ rows = 3 }) => <div className="bs-loading" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <span key={i}/>)}</div>;

/** Chooses loading, error, empty or content for one resource. Old data stays visible, with a note, if a refresh fails. */
export function Resource({ resource, what, empty, rows, guide, isEmpty = (data) => !data.length, children }) {
  const { data, error, loading, loadedAt, retry } = resource;
  if (data === null) return loading ? <LoadingRows rows={rows}/> : <ErrorState guide={guide} error={error} title={`${what} not available`} onRetry={retry}/>;
  return <>
    {error && <div className="bs-stale" role="status">Could not refresh. Showing data from {ago(new Date(loadedAt).toISOString())}. <button type="button" onClick={retry}>Try again</button></div>}
    {isEmpty(data) ? <EmptyState guide={guide} {...empty}/> : children(data)}
  </>;
}

const SIGNAL = ['No signal', 'Weak', 'Medium', 'Strong'];
export function Signal({ level, named = false }) {
  if (level === null) return <span className="bs-signal-none">{named ? 'Signal not available' : '—'}</span>;
  const bars = Math.min(3, Math.max(0, Math.round(level)));
  return <span className="bs-signal-wrap" title={`Signal: ${SIGNAL[bars]}`}><span className={`bs-signal ${bars === 3 ? 'is-strong' : bars === 1 ? 'is-weak' : ''}`} role="img" aria-label={`Signal: ${SIGNAL[bars]}`}>{[1, 2, 3].map((bar) => <i key={bar} className={bars >= bar ? 'is-on' : ''}/>)}</span>{named && <small aria-hidden="true">{SIGNAL[bars]}</small>}</span>;
}

/** A status is always a colour and a word together. */
export const Status = ({ tone, children }) => <b className={`bs-dot-label is-${tone}`}>{children}</b>;
const STATION_TONES = { online: ['ok', 'Online'], offline: ['bad', 'Offline'] };
export const StationStatus = ({ status, chip = false }) => { const [tone, word] = STATION_TONES[status] || ['muted', 'Status unknown']; return chip ? <span className={`bs-chip is-${tone}`}>{word}</span> : <Status tone={tone}>{word}</Status>; };
export const Products = ({ products }) => <span className="bs-products">{products.length ? products.map((key) => <i key={key}><Icon name={key === 'fence' ? 'fence' : 'eye'} size={16}/>{PRODUCT_NAMES[key]}</i>) : 'No products'}</span>;
/** "Vision + Fence", the way the reference names a station's products. */
export const productsLabel = (products) => products.map((key) => ({ vision: 'Vision', fence: 'Fence' }[key])).filter(Boolean).join(' + ');

/** Page title with what belongs next to it (status, last update, actions). */
export const PageHead = ({ title, sub, children }) => <div className="bs-head"><h1>{title}</h1>{children && <div className="bs-head-side">{children}</div>}{sub && <p>{sub}</p>}</div>;

/**
 * One figure. `value` returns null when the data has no such value; `tone` may depend on the figure; `to` is the page it opens.
 * `art` is one of the five detailed pictures in /images/dashboard; without it the line icon `icon` is shown.
 */
export function Stat({ icon, art, tone = '', resource, label, value, note, to }) {
  const { data, loading } = resource, waiting = loading && data === null;
  const figure = data === null ? null : value(data);
  const shade = typeof tone === 'function' ? (figure === null ? 'muted' : tone(data, figure)) : tone;
  const Card = to ? Link : 'article';
  return <Card {...(to && { to })} className={`bs-panel bs-stat is-${shade}${art === 'active-alerts' && figure ? ' is-alert' : ''}`}>
    <span className="bs-stat-label">{label}</span>
    <strong className="bs-stat-value">{figure ?? (waiting ? '…' : '—')}</strong>
    <small className="bs-stat-note">{figure === null ? (waiting ? 'Loading' : 'Not available') : note(data, figure)}</small>
    {art ? <img className={`bs-stat-art is-${art}`} src={`/images/dashboard/${art}.webp`} alt="" draggable="false"/> : <span className="bs-stat-icon"><Icon name={icon} size={30}/></span>}
  </Card>;
}

/** Equipment health as the reference shows it: a mark and a word, in the colour of the state. */
const FLAG_MARK = { ok: '●', warn: '▲', bad: '×', muted: '●' };
export const Flag = ({ tone, children }) => <b className={`bs-flag is-${tone}`}><i aria-hidden="true">{FLAG_MARK[tone]}</i>{children}</b>;

/** `to` wraps a row in a link to its station. */
export function AlertRows({ rows, to }) {
  return <ul className="bs-rows">{rows.map((row) => { const body = <><span><b>{row.title}</b><small>{[row.detail, row.forestName, row.stationId, ago(row.createdAt)].filter(Boolean).join(' · ')}</small></span><Status tone={row.severity === 'critical' ? 'bad' : 'warn'}>{row.severity === 'critical' ? 'Critical' : 'Warning'}</Status></>; return <li key={row.id}>{to && row.stationId ? to(row, body) : <div>{body}</div>}</li>; })}</ul>;
}
/** Active alerts, critical ones first, then the newest. */
export const newestAlerts = (rows) => [...rows].filter((row) => row.active).sort((a, b) => (b.severity === 'critical') - (a.severity === 'critical') || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
