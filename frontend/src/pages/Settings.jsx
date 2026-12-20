import { useEffect, useMemo, useState } from 'react';
import { settingsApi } from '../api.js';
import { useWorkspaceReady } from '../auth/entry.jsx';
import Icon from '../components/station/Icon.jsx';
import { ErrorState, LoadingRows } from '../components/station/parts.jsx';
import { RecordPage } from '../components/station/records.jsx';
import { formatDateTime, setWorkspace } from '../settings/workspace.js';

// The values the cloud accepts (kept in step with SettingsService on the server, which checks them again: FR-SET-009).
const LANGUAGES = [['en-IN', 'English (India)'], ['en-GB', 'English (United Kingdom)'], ['en-US', 'English (United States)'], ['hi-IN', 'Hindi'], ['ta-IN', 'Tamil'], ['kn-IN', 'Kannada'], ['ml-IN', 'Malayalam']];
const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'D MMM YYYY'];
const RANGES = { eventRetentionDays: [30, 3650], alertRetentionDays: [30, 3650], repairRetentionDays: [90, 3650], auditRetentionDays: [365, 3650], sessionTimeoutMinutes: [5, 480], maxLoginAttempts: [3, 10], lockoutMinutes: [5, 1440] };
const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['Asia/Kolkata', 'UTC']; } })();
const FIELDS = ['organisationName', 'timezone', 'language', 'dateFormat', 'timeFormat', 'newAlertNotifications', 'criticalAlertsOnly', ...Object.keys(RANGES), 'automaticArchiving'];
const pick = (values) => Object.fromEntries(FIELDS.map((key) => [key, values[key]]));

/** Check in the browser what the server will check, so most mistakes are shown before saving. */
function check(form) {
  const problems = {};
  if (!String(form.organisationName).trim()) problems.organisationName = 'Enter the organisation name.';
  Object.entries(RANGES).forEach(([key, [low, high]]) => { const value = Number(form[key]); if (form[key] === '' || !Number.isInteger(value) || value < low || value > high) problems[key] = `Enter a whole number from ${low} to ${high}.`; });
  return problems;
}

/**
 * Global Admin Settings, Executive Admin only (SRS FR-HQ-007, FR-SET-001 to 012). Only company-wide settings live here:
 * Base Station settings belong to each station (FR-SET-002). Nothing changes until Save Changes (FR-SET-008).
 */
export default function Settings({ user, onLogout }) {
  const [saved, setSaved] = useState(null), [form, setForm] = useState(null), [loadError, setLoadError] = useState(null);
  const [problems, setProblems] = useState({}), [busy, setBusy] = useState(false), [message, setMessage] = useState(null), [attempt, setAttempt] = useState(0);
  useWorkspaceReady(Boolean(saved || loadError), !loadError);
  useEffect(() => {
    let gone = false;
    setLoadError(null);
    settingsApi.get().then((values) => { if (!gone) { setSaved(values); setForm(pick(values)); } }).catch((error) => { if (!gone) setLoadError(error); });
    return () => { gone = true; };
  }, [attempt]);

  const dirty = useMemo(() => Boolean(saved && form) && FIELDS.some((key) => String(form[key]) !== String(saved[key])), [saved, form]);
  // Leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (key, number = false) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : number ? (event.target.value === '' ? '' : Number(event.target.value)) : event.target.value;
    setForm((old) => ({ ...old, [key]: value })); setMessage(null);
    if (problems[key]) setProblems(({ [key]: _gone, ...rest }) => rest);
  };
  const save = async (event) => {
    event.preventDefault();
    const found = check(form);
    // The entered values stay as they are when something is wrong (FR-SET-011).
    if (Object.keys(found).length) { setProblems(found); setMessage({ ok: false, text: 'Some settings are not valid. Nothing was saved.' }); return; }
    setBusy(true); setMessage(null);
    try {
      const values = await settingsApi.save({ ...form, organisationName: form.organisationName.trim() });
      setSaved(values); setForm(pick(values)); setProblems({});
      setWorkspace(values);
      setMessage({ ok: true, text: 'Settings saved. They apply across the web application now.' });
    } catch (error) {
      setProblems(error.problems || {});
      setMessage({ ok: false, text: error.message || 'The settings could not be saved. Nothing was changed.' });
    } finally { setBusy(false); }
  };
  const cancel = () => {
    if (!window.confirm('Discard your unsaved changes?')) return;
    setForm(pick(saved)); setProblems({}); setMessage(null);
  };

  const field = (key, label, input, hint) => <label className={problems[key] ? 'has-problem' : ''}>{label}{input}{problems[key] ? <small className="bs-problem" role="alert">{problems[key]}</small> : hint && <small>{hint}</small>}</label>;
  const number = (key, label, unit, hint) => field(key, label, <span className="bs-unit"><input type="number" inputMode="numeric" min={RANGES[key][0]} max={RANGES[key][1]} step="1" value={form[key]} onChange={set(key, true)} aria-invalid={Boolean(problems[key])}/><i>{unit}</i></span>, hint || `${RANGES[key][0]} to ${RANGES[key][1]} ${unit}`);
  const toggle = (key, label, hint, disabled = false) => <label className="bs-toggle"><input type="checkbox" checked={Boolean(form[key])} onChange={set(key)} disabled={disabled}/><span><b>{label}</b><small>{hint}</small></span></label>;

  return <RecordPage user={user} onLogout={onLogout} page="settings" title="Admin Settings" sub="Company-wide settings for the web application. Each Base Station's own settings are on that station's pages.">
    {!form ? <section className="bs-panel bs-page-state">{loadError ? <ErrorState error={loadError} title="Settings not available" onRetry={() => setAttempt((value) => value + 1)}/> : <LoadingRows rows={6}/>}</section>
      : <form className="bs-settings" onSubmit={save} noValidate>
        {message && <div className={`bs-feedback is-banner ${message.ok ? '' : 'is-error'}`} role={message.ok ? 'status' : 'alert'}>{message.text}<button type="button" aria-label="Close message" onClick={() => setMessage(null)}><Icon name="close" size={16}/></button></div>}
        <fieldset disabled={busy} className="bs-settings-grid">
          <section className="bs-panel"><div className="bs-panel-head"><h2>General</h2></div><div className="bs-settings-body">
            {field('organisationName', 'Organisation name', <input value={form.organisationName} onChange={set('organisationName')} maxLength="120" aria-invalid={Boolean(problems.organisationName)}/>, 'Shown in the browser tab.')}
            {field('timezone', 'Time zone', <select value={form.timezone} onChange={set('timezone')}>{(ZONES.includes(form.timezone) ? ZONES : [form.timezone, ...ZONES]).map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, ' ')}</option>)}</select>, 'Every date and time is shown in this zone.')}
            {field('language', 'Language', <select value={form.language} onChange={set('language')}>{LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>, 'Used for month names and numbers. Screen text is in English for now.')}
            <div className="bs-settings-pair">
              {field('dateFormat', 'Date format', <select value={form.dateFormat} onChange={set('dateFormat')}>{DATE_FORMATS.map((format) => <option key={format} value={format}>{format}</option>)}</select>)}
              {field('timeFormat', 'Time format', <select value={form.timeFormat} onChange={set('timeFormat')}><option value="24h">24-hour (14:30)</option><option value="12h">12-hour (2:30 PM)</option></select>)}
            </div>
          </div></section>

          <section className="bs-panel"><div className="bs-panel-head"><h2>Notifications</h2></div><div className="bs-settings-body">
            {toggle('newAlertNotifications', 'New-alert notifications', 'Count new alerts on the bell at the top of every page.')}
            {toggle('criticalAlertsOnly', 'Critical alerts only', 'Show only critical alerts on the bell. Warnings stay on the Alerts pages.')}
            <p className="bs-note">Email alerts and daily summaries are a planned enhancement.</p>
          </div></section>

          <section className="bs-panel"><div className="bs-panel-head"><h2>Data retention</h2></div><div className="bs-settings-body">
            <div className="bs-settings-pair">{number('eventRetentionDays', 'Events', 'days')}{number('alertRetentionDays', 'Alerts', 'days')}</div>
            <div className="bs-settings-pair">{number('repairRetentionDays', 'Repair records', 'days')}{number('auditRetentionDays', 'Audit log', 'days', 'At least 365 days, so every live-video view is kept for a year.')}</div>
            {toggle('automaticArchiving', 'Automatic archiving', 'Older records are archived instead of deleted. Audit entries are never edited.')}
          </div></section>

          <section className="bs-panel"><div className="bs-panel-head"><h2>Security</h2></div><div className="bs-settings-body">
            {number('sessionTimeoutMinutes', 'Session timeout', 'minutes', 'Sign out after this long without activity.')}
            <div className="bs-settings-pair">{number('maxLoginAttempts', 'Maximum sign-in attempts', 'attempts', 'Failed attempts in a row before the account locks.')}{number('lockoutMinutes', 'Lockout duration', 'minutes', 'How long a locked account stays locked.')}</div>
          </div></section>
        </fieldset>
        <footer className="bs-settings-bar">
          <span>{dirty ? <b className="bs-unsaved">Unsaved changes</b> : saved.updatedAt ? `Last saved ${formatDateTime(saved.updatedAt)}${saved.updatedBy ? ` by ${saved.updatedBy}` : ''}` : 'Default settings'}</span>
          <button type="button" className="bs-button" onClick={cancel} disabled={!dirty || busy}>Cancel</button>
          <button type="submit" className="bs-button is-primary" disabled={!dirty || busy}>{busy ? <><span className="bs-spinner" aria-hidden="true"/>Saving…</> : 'Save changes'}</button>
        </footer>
      </form>}
  </RecordPage>;
}
