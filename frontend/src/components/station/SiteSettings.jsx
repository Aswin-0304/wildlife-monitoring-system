import { useEffect, useState } from 'react';
import { recordActivity } from '../../api.js';
import { explain } from '../../services/stations/errors.js';
import { stationSource } from '../../services/stations/index.js';
import { SITE_DEFAULTS } from '../../services/stations/mappers.js';
import { ErrorState, LoadingRows, ago } from './parts.jsx';

// FR-SET-013 to 020: each with its range, the product it belongs to, and how to show it.
const FIELDS = [
  { key: 'detectionSensitivity', label: 'Detection sensitivity', unit: '%', min: 50, max: 100, step: 1, product: 'vision', hint: 'How sure the camera must be before it reports an animal. Default 85%.' },
  { key: 'streamTimeoutMinutes', label: 'Live video timeout', unit: 'minutes', min: 1, max: 30, step: 1, product: 'vision', hint: 'Live video stops after this long without activity. Default 5 minutes.' },
  { key: 'streamQuality', label: 'Video quality', options: [['720p', '720p'], ['1080p', '1080p (default)']], product: 'vision', hint: 'Lower quality uses less of the station\u2019s upload.' },
  { key: 'fenceTargetKv', label: 'Fence target power', unit: 'kV', min: 5, max: 10, step: 0.1, product: 'fence', hint: 'Power the energiser aims for. Above 7.0 kV is optimal. Default 8.0 kV.' },
  { key: 'wireCutTriggerV', label: 'Wire cut trigger', unit: 'V drop', min: 100, max: 2000, step: 50, product: 'fence', hint: 'An alarm is raised when the fence voltage drops by this much. Default 500 V.' },
  { key: 'onScreenAlerts', label: 'On-screen alerts', toggle: true, product: null, hint: 'Show a pop-up on this station\u2019s screens for urgent alerts. Default on.' },
];
const STATUS = {
  pending: ['Pending sync', 'warn', 'Waiting for the base station to confirm the change.'],
  applied: ['Applied', 'ok', 'The base station is using these settings.'],
  failed: ['Apply failed / timed out', 'bad', 'The base station did not apply the last change. The settings below are the ones in force.'],
  queued: ['Queued (station offline)', 'muted', 'The base station is offline. The change will be sent when it reconnects.'],
};
const label = (field, value) => (field.toggle ? (value ? 'On' : 'Off') : field.options ? value : `${value} ${field.unit}`);

/** Site operational settings of one base station, confirmed by the station before they count (FR-SET-013). */
export default function SiteSettings({ station, resource, user }) {
  // The answer to a save stands in for the loaded data until the next load arrives, so the status never lags behind.
  const [justSaved, setJustSaved] = useState(null);
  useEffect(() => { setJustSaved(null); }, [resource.data]);
  const data = justSaved || resource.data, fields = FIELDS.filter((field) => !field.product || station.products.includes(field.product));
  const saved = data ? { ...data.values, ...(data.pending || {}) } : null;
  const [form, setForm] = useState(null), [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  useEffect(() => { if (saved && !form) setForm(saved); }, [data]);
  // While a change is on its way, look again every few seconds instead of waiting for the usual refresh.
  useEffect(() => { if (data?.status !== 'pending') return undefined; const timer = setTimeout(resource.retry, 3000); return () => clearTimeout(timer); }, [data]);
  if (!data) return <section className="bs-panel bs-page-state">{resource.loading ? <LoadingRows rows={5}/> : <ErrorState guide error={resource.error} onRetry={resource.retry}/>}</section>;
  if (!form) return null;

  const problems = Object.fromEntries(fields.filter((field) => field.min !== undefined).map((field) => {
    const value = Number(form[field.key]);
    return [field.key, form[field.key] === '' || !Number.isFinite(value) || value < field.min || value > field.max ? `Enter a value from ${field.min} to ${field.max}.` : null];
  }).filter(([, problem]) => problem));
  const changed = fields.filter((field) => String(form[field.key]) !== String(saved[field.key]));
  const set = (key, value) => { setForm({ ...form, [key]: value }); setMessage(null); };
  const save = async (event) => {
    event.preventDefault();
    if (Object.keys(problems).length || !changed.length) return;
    setBusy(true); setMessage(null);
    const values = Object.fromEntries(fields.map((field) => [field.key, field.toggle || field.options ? form[field.key] : Number(form[field.key])]));
    try {
      const next = await stationSource.saveSiteSettings(station.id, values);
      recordActivity({ action: 'SITE_SETTINGS_CHANGED', forest: station.forestId, target: station.id, details: changed.map((field) => `${field.label}: ${label(field, saved[field.key])} → ${label(field, values[field.key])}`).join('; ') });
      setJustSaved(next); setForm({ ...next.values, ...(next.pending || {}) });
      setMessage({ ok: true, text: next.status === 'queued' ? 'Saved. The change is queued until the base station is back online.' : 'Saved. Waiting for the base station to apply it.' });
      resource.retry();
    } catch (error) { setMessage({ ok: false, text: explain(error) }); }
    finally { setBusy(false); }
  };
  const [statusLabel, tone, statusText] = STATUS[data.status];

  return <form className="bs-settings" onSubmit={save} noValidate>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Delivery</h2><span className={`bs-chip is-${tone}`} data-status={data.status}>{statusLabel}</span></div>
      <p className="bs-settings-note">{data.status === 'failed' && data.message ? `${data.message} ` : ''}{statusText}{data.updatedAt ? ` Last change ${ago(data.updatedAt) || ''}${data.updatedBy ? ` by ${data.updatedBy}` : ''}.` : ''}</p></section>
    {message && <div className={`bs-feedback is-banner ${message.ok ? '' : 'is-error'}`} role={message.ok ? 'status' : 'alert'}>{message.text}</div>}
    <fieldset disabled={busy} className="bs-settings-grid">
      <section className="bs-panel"><div className="bs-panel-head"><h2>{station.name || station.id}</h2></div><div className="bs-settings-body">
        {fields.map((field) => <div key={field.key} className="bs-site-field">
          {field.toggle ? <label className="bs-toggle"><input type="checkbox" checked={Boolean(form[field.key])} onChange={(event) => set(field.key, event.target.checked)}/><span><b>{field.label}</b><small>{field.hint}</small></span></label>
            : <label>{field.label}{field.options ? <select value={form[field.key]} onChange={(event) => set(field.key, event.target.value)}>{field.options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
              : <span className="bs-unit"><input type="number" min={field.min} max={field.max} step={field.step} value={form[field.key]} aria-invalid={Boolean(problems[field.key])} onChange={(event) => set(field.key, event.target.value)}/><i>{field.unit}</i></span>}
              <small>{problems[field.key] ? <b className="is-bad" role="alert">{problems[field.key]}</b> : field.hint}</small></label>}
          {data.pending && String(data.pending[field.key]) !== String(data.values[field.key]) && <small className="is-warn">In force now: {label(field, data.values[field.key])}</small>}
        </div>)}
        {station.products.includes('vision') && <p className="bs-settings-note">Night vision is always on for every camera (FR-SET-016).</p>}
        <p className="bs-settings-note">Alerts from the station are never sent by email (FR-SET-024).</p>
      </div></section>
    </fieldset>
    <div className="bs-settings-bar"><span>{changed.length ? `${changed.length} unsaved ${changed.length === 1 ? 'change' : 'changes'}` : 'No unsaved changes'}</span>
      <button type="button" className="bs-button" disabled={busy || !changed.length} onClick={() => { setForm(saved); setMessage(null); }}>Cancel</button>
      <button type="button" className="bs-button" disabled={busy} onClick={() => { setForm({ ...form, ...Object.fromEntries(fields.map((field) => [field.key, SITE_DEFAULTS[field.key]])) }); setMessage(null); }}>Defaults</button>
      <button type="submit" className="bs-button is-primary" aria-busy={Boolean(busy)} disabled={busy || !changed.length || Object.keys(problems).length > 0}>{busy ? 'Saving…' : 'Save changes'}</button></div>
  </form>;
}
