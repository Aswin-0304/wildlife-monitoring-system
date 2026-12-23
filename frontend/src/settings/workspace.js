import { useSyncExternalStore } from 'react';
import { settingsApi } from '../api.js';

/**
 * The Global Admin Settings every screen uses (SRS FR-SET-003, 004, 007): time zone, language,
 * date and time formats, in-app alert preferences and the idle timeout. Loaded after sign-in; defaults until then.
 */
export const DEFAULTS = Object.freeze({ timezone: 'Asia/Kolkata', language: 'en-IN', dateFormat: 'DD/MM/YYYY', timeFormat: '24h', newAlertNotifications: true, criticalAlertsOnly: false, sessionTimeoutMinutes: 30, rangerTitle: 'Ranger', forestAdminTitle: 'Forest Admin', forestRangerTitles: {} });
let current = DEFAULTS;
const listeners = new Set();

export function setWorkspace(value) {
  current = { ...DEFAULTS, ...(value || {}) };
  listeners.forEach((listener) => listener());
}
export const loadWorkspace = () => settingsApi.workspace().then(setWorkspace).catch(() => { /* the defaults stay */ });
export const workspace = () => current;
export const useWorkspace = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => current);

const toDate = (value) => { if (value === null || value === undefined || value === '') return null; const date = new Date(value); return Number.isNaN(date.getTime()) ? null : date; };
function parts(date, options) {
  try { return Object.fromEntries(new Intl.DateTimeFormat(current.language, { timeZone: current.timezone, ...options }).formatToParts(date).map((part) => [part.type, part.value])); }
  catch { return Object.fromEntries(new Intl.DateTimeFormat('en-IN', options).formatToParts(date).map((part) => [part.type, part.value])); }
}

/** A date in the company's date format and time zone. */
export function formatDate(value) {
  const date = toDate(value); if (!date) return null;
  const p = parts(date, { year: 'numeric', month: '2-digit', day: '2-digit' });
  switch (current.dateFormat) {
    case 'MM/DD/YYYY': return `${p.month}/${p.day}/${p.year}`;
    case 'YYYY-MM-DD': return `${p.year}-${p.month}-${p.day}`;
    case 'D MMM YYYY': { const q = parts(date, { year: 'numeric', month: 'short', day: 'numeric' }); return `${q.day} ${q.month} ${q.year}`; }
    default: return `${p.day}/${p.month}/${p.year}`;
  }
}
/** A time of day in the company's 12- or 24-hour format and time zone. */
export function formatTime(value) {
  const date = toDate(value); if (!date) return null;
  const twelve = current.timeFormat === '12h', p = parts(date, { hour: twelve ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: twelve ? 'h12' : 'h23' });
  return twelve ? `${p.hour}:${p.minute} ${String(p.dayPeriod || '').toUpperCase()}`.trim() : `${p.hour}:${p.minute}`;
}
export const formatDateTime = (value) => (toDate(value) ? `${formatDate(value)}, ${formatTime(value)}` : null);
