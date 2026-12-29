import { useResource } from '../../hooks/useResource.js';
import { stationSource } from '../../services/stations/index.js';
import { useAlertMarks } from './alertMarks.js';
import Icon from './Icon.jsx';
import { ago } from './parts.jsx';

/**
 * The on-screen pop-up for a critical alert (FR-ALR-005), on every page: the newest one that was not read or closed yet.
 * Each site has its own switch for it (FR-SET-020); a site whose settings cannot be read shows its alerts.
 */
export default function AlertPopup({ alerts, stationId, username, read, scenario, onReview }) {
  const [closed, close] = useAlertMarks('closed', username);
  const siteOf = (alert) => alert.stationId || stationId || null;
  const waiting = (alerts || []).filter((alert) => alert.active && alert.severity === 'critical' && !read.has(alert.id) && !closed.has(alert.id))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const sites = [...new Set(waiting.map(siteOf).filter(Boolean))].sort();
  const switches = useResource(sites.length ? `popup-sites:${scenario}:${sites.join(',')}` : null, async (options) => Object.fromEntries(await Promise.all(sites.map((id) =>
    stationSource.getSiteSettings(id, options).then((site) => [id, site.values.onScreenAlerts !== false]).catch(() => [id, true])))));
  const alert = sites.length && !switches.data ? null : waiting.find((row) => switches.data?.[siteOf(row)] !== false);
  if (!alert) return null;
  return <div className="bs-popup" role="alertdialog" aria-label="Critical alert"><Icon name="alert" size={26}/><div><b>{alert.title}</b><span>{[alert.detail, siteOf(alert), alert.forestName, ago(alert.createdAt)].filter(Boolean).join(' · ')}</span>
    <button type="button" className="bs-button is-primary" onClick={() => { close([alert.id]); onReview(alert); }}>Review</button></div>
    <button type="button" className="bs-icon-button" aria-label="Close" onClick={() => close([alert.id])}><Icon name="close"/></button></div>;
}
