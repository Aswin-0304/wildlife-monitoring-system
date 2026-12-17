import { useEffect, useState } from 'react';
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
export const clock = (iso) => toDate(iso)?.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) ?? null;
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

const SIGNAL = ['No signal', 'Weak', 'Medium', 'Strong'];
export function Signal({ level, named = false }) {
  if (level === null) return <span className="bs-signal-none">{named ? 'Signal not available' : '—'}</span>;
  const bars = Math.min(3, Math.max(0, Math.round(level)));
  return <span className="bs-signal-wrap" title={`Signal: ${SIGNAL[bars]}`}><span className={`bs-signal ${bars === 3 ? 'is-strong' : bars === 1 ? 'is-weak' : ''}`} role="img" aria-label={`Signal: ${SIGNAL[bars]}`}>{[1, 2, 3].map((bar) => <i key={bar} className={bars >= bar ? 'is-on' : ''}/>)}</span>{named && <small aria-hidden="true">{SIGNAL[bars]}</small>}</span>;
}

/** A status is always a colour and a word together. */
export const Status = ({ tone, children }) => <b className={`bs-dot-label is-${tone}`}>{children}</b>;
export const StationStatus = ({ status }) => <Status tone={{ online: 'ok', offline: 'bad' }[status] || 'muted'}>{{ online: 'Online', offline: 'Offline' }[status] || 'Status unknown'}</Status>;
export const Products = ({ products }) => <span className="bs-products">{products.length ? products.map((key) => <i key={key}><Icon name={key === 'fence' ? 'fence' : 'eye'} size={16}/>{PRODUCT_NAMES[key]}</i>) : 'No products'}</span>;

/** One figure. `value` returns null when the data has no such value; `tone` may depend on the figure; `to` is the page it opens. */
export function Stat({ icon, tone = '', resource, label, value, note, to }) {
  const { data, loading } = resource, waiting = loading && data === null;
  const figure = data === null ? null : value(data);
  const Card = to ? Link : 'article';
  return <Card {...(to && { to })} className={`bs-panel bs-stat is-${typeof tone === 'function' ? (figure === null ? '' : tone(data, figure)) : tone}`}><span className="bs-stat-icon"><Icon name={icon} size={34}/></span><div><strong>{figure ?? (waiting ? '…' : '—')}</strong><span>{label}</span><small>{figure === null ? (waiting ? 'Loading' : 'Not available') : note(data, figure)}</small></div></Card>;
}

/** `to` wraps a row in a link to its station. */
export function AlertRows({ rows, to }) {
  return <ul className="bs-rows">{rows.map((row) => { const body = <><span><b>{row.title}</b><small>{[row.detail, row.forestName, row.stationId, ago(row.createdAt)].filter(Boolean).join(' · ')}</small></span><Status tone={row.severity === 'critical' ? 'bad' : 'warn'}>{row.severity === 'critical' ? 'Critical' : 'Warning'}</Status></>; return <li key={row.id}>{to && row.stationId ? to(row, body) : <div>{body}</div>}</li>; })}</ul>;
}
/** Active alerts, critical ones first, then the newest. */
export const newestAlerts = (rows) => [...rows].filter((row) => row.active).sort((a, b) => (b.severity === 'critical') - (a.severity === 'critical') || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
