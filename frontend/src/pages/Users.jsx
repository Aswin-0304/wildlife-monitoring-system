import { useEffect, useMemo, useRef, useState } from 'react';
import { settingsApi, usersApi } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { can, roleLabel, ROLE_ORDER } from '../auth/roles.js';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import Icon from '../components/station/Icon.jsx';
import { EmptyState, Message, PageHead, ago, useScope } from '../components/station/parts.jsx';
import { RecordStatus } from '../components/station/records.jsx';
import { useResource } from '../hooks/useResource.js';
import { formatDateTime, setWorkspace, useWorkspace, workspace } from '../settings/workspace.js';
import { setViewer, stationSource } from '../services/stations/index.js';

// SRS FR-USR-019 and the "Granted" cells of the section 2.2 matrix.
const PERMISSIONS = [
  ['VERIFY_DETECTIONS', 'Confirm or correct animal detections'],
  ['FLAG_NODES', 'Flag camera nodes for inspection'],
  ['MANAGE_REPAIRS', 'Create and update repairs'],
  ['SITE_SETTINGS', 'Change site settings'],
];
const whatRoleDoes = (role) => ({
  EXECUTIVE_ADMIN: `Controls every forest, station and setting, and the ${roleLabel('FOREST_ADMIN')} and ${roleLabel('RANGER')} accounts.`,
  FOREST_ADMIN: `Runs the forests you choose below and their ${roleLabel('RANGER')} accounts.`,
  RANGER: 'Monitors the forests you choose below. Can do more only where you grant it.',
})[role];
const BLANK = { username: '', fullName: '', email: '', phone: '', role: '', password: '', forests: [], permissions: [], reason: '' };
const when = (iso) => formatDateTime(iso);

/**
 * Accounts, for every role that manages others (SRS FR-USR-015 to 023, FR-ACC-001). The list and every action come
 * from the server, which allows only what the signed-in role may do; controls a role may not use are not shown.
 */
export default function Users({ user, onLogout }) {
  setViewer(user);
  const { link } = useScope(), { refreshSession } = useAuth();
  const [version, setVersion] = useState(0), reload = () => setVersion((value) => value + 1);
  const directory = useResource(`users:${version}`, () => usersApi.list());
  const forests = useResource(can(user, 'forest-data') ? 'user-forests' : null, (options) => stationSource.getForests(options));
  const history = useResource(can(user, 'account-history') ? `user-history:${version}` : null, () => usersApi.history());
  useWorkspaceReady(Boolean(directory.data || directory.error), !directory.error);

  const [filters, setFilters] = useState({ q: '', role: '', status: '', forest: '' });
  const [editing, setEditing] = useState(null), [confirming, setConfirming] = useState(null), [assigning, setAssigning] = useState(false);
  const [message, setMessage] = useState(null), [renaming, setRenaming] = useState(false);
  const { rangerTitle, forestAdminTitle } = useWorkspace(); // re-draws every role name when a role is renamed
  const namesRoles = user.role === 'EXECUTIVE_ADMIN' || user.role === 'FOREST_ADMIN';
  const done = (text) => { setMessage({ ok: true, text }); reload(); };

  const data = directory.data, rows = data?.users || [];
  const forestName = useMemo(() => Object.fromEntries((forests.data || []).map((row) => [row.id, row.name || row.id])), [forests.data]);
  const nameOf = (id) => forestName[id] || id;
  // Forests the signed-in admin can hand out: its own for a Forest Admin, all it can see for an Executive Admin.
  const choices = data?.assignableForests ? data.assignableForests.map((id) => ({ id, name: nameOf(id) })) : (forests.data || []);
  const words = filters.q.trim().toLowerCase();
  const shown = rows.filter((row) => (!words || [row.username, row.fullName, row.email, row.phone].filter(Boolean).join(' ').toLowerCase().includes(words))
    && (!filters.role || row.role === filters.role) && (!filters.status || row.status === filters.status) && (!filters.forest || row.forests.includes(filters.forest)));
  const filtered = Object.values(filters).some(Boolean);
  const roles = ROLE_ORDER.filter((role) => rows.some((row) => row.role === role));
  const rowForests = [...new Set(rows.flatMap((row) => row.forests))].sort();
  const set = (name) => (event) => setFilters({ ...filters, [name]: event.target.value });
  const creatable = data?.creatableRoles || [];
  // FR-USR-022: a forest can be taken away on its own; a Forest Admin only takes away its own forests.
  const removable = (id) => !data?.assignableForests || data.assignableForests.includes(id);
  const resets = rows.filter((row) => row.passwordResetRequestedAt);

  return <ConsoleShell user={user} onLogout={onLogout} page="users" crumbs={[['Dashboard', link('/')], ['Users']]}>
    <PageHead title="Users" sub={user.role === 'SUPER_ADMIN' ? 'Executive Admin accounts.' : user.role === 'FOREST_ADMIN' ? `The ${roleLabel('RANGER', user.forests)} and ${forestAdminTitle} accounts of your forests.` : `${forestAdminTitle} and ${rangerTitle} accounts in every forest.`}>
      {namesRoles && <button type="button" className="bs-button" aria-expanded={renaming} onClick={() => setRenaming(!renaming)}>Role names</button>}
      {data?.canAssignForestAdmins && <button type="button" className="bs-button" onClick={() => setAssigning(true)}><Icon name="forest" size={17}/>Assign a {forestAdminTitle}</button>}
      {creatable.length > 0 && <button type="button" className="bs-button is-primary" onClick={() => setEditing({ ...BLANK, role: creatable[0] })}><Icon name="users" size={17}/>Add user</button>}
    </PageHead>
    {message && <div className={`bs-feedback is-banner ${message.ok ? '' : 'is-error'}`} role={message.ok ? 'status' : 'alert'}>{message.text}<button type="button" aria-label="Close message" onClick={() => setMessage(null)}><Icon name="close" size={16}/></button></div>}

    {renaming && <RoleNames user={user} forests={user.role === 'FOREST_ADMIN' ? (user.forests || []) : (forests.data || []).map((row) => row.id)} nameOf={nameOf}
      onClose={() => setRenaming(false)} onSaved={(text) => setMessage({ ok: true, text })}/>}
    {resets.length > 0 && <div className="bs-banner is-warn" role="status"><Icon name="users" size={24}/><div><b>{resets.length === 1 ? '1 person asked' : `${resets.length} people asked`} for a new password</b><span>{resets.map((row) => row.fullName || row.username).join(', ')}. Use Edit to set a new password and tell them in person or by phone.</span></div></div>}
    <section className="bs-panel">
      <div className="bs-panel-head"><h2>Accounts</h2>{data && <span className="is-muted" role="status">{filtered ? `${shown.length} of ${rows.length}` : `${rows.length} ${rows.length === 1 ? 'account' : 'accounts'}`}</span>}</div>
      {rows.length > 0 && <div className="bs-filters bs-user-filters">
        <label>Search<input type="search" value={filters.q} onChange={set('q')} placeholder="Name, email or phone"/></label>
        {roles.length > 1 && <label>Role<select value={filters.role} onChange={set('role')}><option value="">All roles</option>{roles.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</select></label>}
        <label>Status<select value={filters.status} onChange={set('status')}><option value="">Any status</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></label>
        {rowForests.length > 0 && <label>Forest<select value={filters.forest} onChange={set('forest')}><option value="">All forests</option>{rowForests.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}</select></label>}
        {filtered && <button type="button" className="bs-link bs-reset" onClick={() => setFilters({ q: '', role: '', status: '', forest: '' })}>Reset filters</button>}
      </div>}
      {data === null ? (directory.loading ? <div className="bs-loading" role="status" aria-label="Loading"><span/><span/><span/></div>
        : <Message error guide title="Accounts not available" hint={directory.error?.message || 'The service could not be reached.'}><button type="button" className="bs-button" onClick={directory.retry}>Try again</button></Message>)
        : !rows.length ? <EmptyState guide title="No accounts yet" hint={creatable.length ? 'Accounts you add will appear here.' : 'There are no accounts you manage.'}/>
        : !shown.length ? <EmptyState title="No account matches" hint="Change the search or the filters."><button type="button" className="bs-button" onClick={() => setFilters({ q: '', role: '', status: '', forest: '' })}>Reset filters</button></EmptyState>
        : <ul className="bs-user-list">{shown.map((row) => <li key={row.id} className={row.status === 'INACTIVE' ? 'is-inactive' : ''}>
          <span className="bs-account"><span className="bs-avatar" aria-hidden="true">{(row.fullName || row.username).charAt(0).toUpperCase()}</span><span><b>{row.fullName || row.username}</b><small>{row.fullName ? `${row.username} · ` : ''}{row.email}{row.phone ? ` · ${row.phone}` : ''}</small></span></span>
          <span><i className="bs-badge">{roleLabel(row.role, row.forests)}</i>{row.permissions.length > 0 && <small>{row.permissions.length} extra {row.permissions.length === 1 ? 'permission' : 'permissions'}</small>}</span>
          <span className="bs-user-forests">{row.role === 'EXECUTIVE_ADMIN' ? <small>All forests</small> : row.forests.length ? row.forests.map((id) => <i key={id}>{nameOf(id)}{row.canEdit && removable(id) && <button type="button" className="bs-chip-x" aria-label={`Remove ${row.username} from ${nameOf(id)}`} title="Remove access to this forest" onClick={() => setConfirming({ kind: 'remove-forest', row, forest: id, forestLabel: nameOf(id), remaining: row.forests.filter((other) => other !== id && removable(other)) })}>×</button>}</i>) : <small className="is-warn">No forest assigned</small>}</span>
          <span><RecordStatus value={row.status}/><small>{row.lastSignInAt ? `Last sign-in ${ago(row.lastSignInAt)}` : 'Never signed in'}</small>{row.passwordResetRequestedAt && <small className="is-warn" data-reset>Asked for a new password {ago(row.passwordResetRequestedAt)}</small>}</span>
          <span className="bs-user-actions">{row.canEdit ? <>
            <button type="button" className="bs-button" aria-label={`Edit ${row.username}`} onClick={() => setEditing({ ...BLANK, ...row, phone: row.phone || '', fullName: row.fullName || '', id: row.id, original: row })}>Edit</button>
            <button type="button" className="bs-button" aria-label={`${row.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'} ${row.username}`} onClick={() => setConfirming({ kind: row.status === 'ACTIVE' ? 'deactivate' : 'reactivate', row })}>{row.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}</button>
            {row.canDelete && <button type="button" className="bs-button is-danger" aria-label={`Delete ${row.username}`} onClick={() => setConfirming({ kind: 'delete', row })}>Delete</button>}
          </> : <small>View only</small>}</span>
        </li>)}</ul>}
    </section>

    {history.data && <section className="bs-panel"><div className="bs-panel-head"><h2>Account history</h2><span className="is-muted">Latest {Math.min(history.data.length, 30)}</span></div>
      {history.data.length ? <ul className="bs-rows">{history.data.slice(0, 30).map((row) => <li key={row.id}><div><span><b>{row.details}</b><small>{[`${row.actor} → ${row.target}`, when(row.at), row.makerComment && `Reason: ${row.makerComment}`].filter(Boolean).join(' · ')}</small></span><i className="bs-badge">{row.action.replace('ACCOUNT_', '').replace(/_/g, ' ').toLowerCase()}</i></div></li>)}</ul>
        : <EmptyState title="No changes yet" hint="Every change to an account is recorded here."/>}</section>}

    {editing && <UserEditor value={editing} creatable={creatable} choices={choices} nameOf={nameOf} canGrant={Boolean(data?.canGrantPermissions)} assignable={data?.assignableForests}
      onClose={() => setEditing(null)} onSaved={(text, self) => { setEditing(null); done(text); if (self) refreshSession?.(); }}/>}
    {confirming && <Confirm {...confirming} onClose={() => setConfirming(null)} onDone={(text) => { setConfirming(null); done(text); }}/>}
    {assigning && <AssignForestAdmin choices={choices} onClose={() => setAssigning(false)} onDone={(text) => { setAssigning(false); done(text); }}/>}
  </ConsoleShell>;
}

/** A modal that closes with Escape and gives focus back to what opened it. */
function Modal({ title, onClose, children, wide = false }) {
  const box = useRef(null);
  useEffect(() => {
    const dialog = box.current, opener = document.activeElement;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); opener?.focus?.(); };
  }, []);
  return <dialog ref={box} className={`bs-modal ${wide ? 'is-wide' : ''}`} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header><h2>{title}</h2><button type="button" className="bs-icon-button" aria-label="Close" onClick={onClose}><Icon name="close" size={18}/></button></header>{children}</dialog>;
}

/** Create or edit. Nothing is sent until Save; Cancel discards (SRS FR-USR-023). */
function UserEditor({ value, creatable, choices, nameOf, canGrant, assignable, onClose, onSaved }) {
  const creating = !value.id, [form, setForm] = useState(value), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const set = (name) => (event) => setForm({ ...form, [name]: event.target.value });
  const toggle = (name, item) => setForm({ ...form, [name]: form[name].includes(item) ? form[name].filter((x) => x !== item) : [...form[name], item] });
  const limited = form.role === 'FOREST_ADMIN' || form.role === 'RANGER';
  // A Forest Admin changes only its own forests; others on the account are kept and shown as fixed.
  const fixed = !creating && assignable ? form.forests.filter((id) => !assignable.includes(id)) : [];
  const original = value.original;
  const changes = creating ? null : Object.fromEntries([
    ['username', form.username.trim() !== original.username && form.username.trim()],
    ['fullName', form.fullName.trim() !== (original.fullName || '') && form.fullName.trim()],
    ['email', form.email.trim().toLowerCase() !== original.email && form.email.trim()],
    ['phone', form.phone.trim() !== (original.phone || '') && form.phone.trim()],
    ['password', Boolean(form.password) && form.password],
    ['forests', limited && [...form.forests].sort().join() !== [...original.forests].sort().join() && form.forests.filter((id) => !fixed.includes(id))],
    ['permissions', form.role === 'RANGER' && canGrant && [...form.permissions].sort().join() !== [...original.permissions].sort().join() && form.permissions],
  ].filter(([key, change]) => change !== false && !(key !== 'fullName' && key !== 'phone' && change === '')));
  const dirty = creating ? Object.keys(BLANK).some((key) => key !== 'role' && String(form[key]) !== String(BLANK[key])) : Object.keys(changes).length > 0;

  const save = async (event) => {
    event.preventDefault();
    if (limited && !form.forests.length) { setError('Choose at least one forest.'); return; }
    if (!creating && !dirty) { onClose(); return; }
    setBusy(true); setError('');
    try {
      if (creating) {
        const created = await usersApi.create({ username: form.username, fullName: form.fullName, email: form.email, phone: form.phone, role: form.role, password: form.password, forests: limited ? form.forests : [], permissions: form.role === 'RANGER' && canGrant ? form.permissions : [], reason: form.reason });
        onSaved(`${roleLabel(created.role)} account created for ${created.username}. Share the password with them privately.`);
      } else {
        const updated = await usersApi.update(value.id, { ...changes, reason: form.reason });
        onSaved(`Changes to ${updated.username} saved.`);
      }
    } catch (failure) { setError(failure.message || 'The changes could not be saved.'); setBusy(false); }
  };

  return <Modal title={creating ? 'Add user' : `Edit ${value.original.fullName || value.original.username}`} onClose={onClose} wide>
    <form className="bs-user-form" onSubmit={save} noValidate={false}>
      <fieldset disabled={busy}>
        {creating ? <label className="is-full">Role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value, permissions: [], forests: event.target.value === 'EXECUTIVE_ADMIN' ? [] : form.forests })}>{creatable.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</select><small>{whatRoleDoes(form.role)}</small></label>
          : <p className="is-full bs-user-role">Role: <b>{roleLabel(form.role)}</b> <small>A role cannot be changed. Create a new account for a different role.</small></p>}
        <label>Full name<input value={form.fullName} onChange={set('fullName')} maxLength="120" autoComplete="off"/></label>
        <label>Username<input required value={form.username} onChange={set('username')} minLength="3" maxLength="64" pattern="[A-Za-z0-9._\-]+" autoComplete="off" title="3–64 letters, numbers, dots, underscores or hyphens"/></label>
        <label>Email<input required type="email" value={form.email} onChange={set('email')} maxLength="254" autoComplete="off"/></label>
        <label>Phone<input type="tel" value={form.phone} onChange={set('phone')} maxLength="32" pattern="\+?[0-9 \(\)\-]{6,32}" placeholder="Optional" autoComplete="off"/></label>
        <label className="is-full">{creating ? 'Password' : 'New password'}<input type="password" required={creating} value={form.password} onChange={set('password')} minLength="16" maxLength="72" autoComplete="new-password" placeholder={creating ? 'At least 16 characters' : 'Leave empty to keep the current password'}/>{!creating && <small>Setting a new password signs this person out everywhere.</small>}</label>
        {limited && <fieldset className="is-full bs-checks"><legend>Forests</legend>
          {fixed.map((id) => <label key={id} className="is-fixed"><input type="checkbox" checked disabled/>{nameOf(id)} <small>(another Forest Admin's forest)</small></label>)}
          {choices.length ? choices.map((forest) => <label key={forest.id}><input type="checkbox" checked={form.forests.includes(forest.id)} onChange={() => toggle('forests', forest.id)}/>{forest.name || forest.id}</label>) : <small>No forests to choose from yet.</small>}</fieldset>}
        {form.role === 'RANGER' && canGrant && <fieldset className="is-full bs-checks"><legend>Extra permissions</legend>
          {PERMISSIONS.map(([key, label]) => <label key={key}><input type="checkbox" checked={form.permissions.includes(key)} onChange={() => toggle('permissions', key)}/>{label}</label>)}</fieldset>}
        <label className="is-full">Reason for the change<textarea value={form.reason} onChange={set('reason')} maxLength="500" rows="2" placeholder="Optional. Kept in the account history."/></label>
      </fieldset>
      {error && <div className="bs-feedback is-error is-full" role="alert">{error}</div>}
      <footer className="is-full">{dirty && <span className="bs-unsaved">Unsaved changes</span>}<button type="button" className="bs-button" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="bs-button is-primary" aria-busy={Boolean(busy)} disabled={busy || (!creating && !dirty)}>{busy ? 'Saving…' : creating ? 'Create account' : 'Save changes'}</button></footer>
    </form>
  </Modal>;
}

const CONFIRM = {
  deactivate: ['Deactivate', 'They will be signed out at once and cannot sign in until the account is reactivated. Their history is kept.', 'deactivated'],
  reactivate: ['Reactivate', 'They will be able to sign in again with their current password.', 'reactivated'],
  delete: ['Delete', 'The account is removed for good. This cannot be undone. The account history keeps a record of it.', 'deleted'],
  'remove-forest': ['Remove access', 'They lose access to this forest and its base stations at once. Their other forests and the account stay as they are.', 'removed from the forest'],
};

function Confirm({ kind, row, forest, forestLabel, remaining, onClose, onDone }) {
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [verb, explain, past] = CONFIRM[kind], name = row.fullName || row.username;
  const go = async () => {
    setBusy(true); setError('');
    try {
      if (kind === 'delete') await usersApi.remove(row.id, reason.trim());
      else if (kind === 'remove-forest') await usersApi.update(row.id, { forests: remaining, reason: reason.trim() });
      else await usersApi.update(row.id, { active: kind === 'reactivate', reason: reason.trim() });
      onDone(kind === 'remove-forest' ? `${name} no longer has access to ${forestLabel}.` : `${name} has been ${past}.`);
    } catch (failure) { setError(failure.message || 'That did not work.'); setBusy(false); }
  };
  return <Modal title={kind === 'remove-forest' ? `Remove ${name} from ${forestLabel}?` : `${verb} ${name}?`} onClose={onClose}>
    <div className="bs-confirm"><p><b>{name}</b> ({roleLabel(row.role)}, {row.email})</p><p>{explain}</p>
      <label>Reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength="500" rows="2" placeholder="Optional. Kept in the account history." disabled={busy}/></label>
      {error && <div className="bs-feedback is-error" role="alert">{error}</div>}
      <footer><button type="button" className="bs-button" onClick={onClose} disabled={busy}>Cancel</button><button type="button" className={`bs-button ${kind === 'reactivate' ? 'is-primary' : 'is-danger'}`} aria-busy={Boolean(busy)} onClick={go} disabled={busy}>{busy ? 'Working…' : verb}</button></footer></div>
  </Modal>;
}

/** FR-USR-020: a Forest Admin adds one or more of its own forests to an existing Forest Admin. */
function AssignForestAdmin({ choices, onClose, onDone }) {
  const [identifier, setIdentifier] = useState(''), [picked, setPicked] = useState([]), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async (event) => {
    event.preventDefault();
    if (!picked.length) { setError('Choose at least one of your forests.'); return; }
    setBusy(true); setError('');
    try { const account = await usersApi.assignForestAdmin(identifier.trim(), picked, reason.trim()); onDone(`${account.fullName || account.username} now also looks after ${picked.length === 1 ? 'that forest' : 'those forests'}.`); }
    catch (failure) { setError(failure.message || 'That did not work.'); setBusy(false); }
  };
  return <Modal title="Assign an existing Forest Admin" onClose={onClose}>
    <form className="bs-confirm" onSubmit={go}><p>Give another Forest Admin access to one or more of your forests. Only an Executive Admin can create Forest Admin accounts.</p>
      <label>Their username or email<input required value={identifier} onChange={(event) => setIdentifier(event.target.value)} autoComplete="off" disabled={busy}/></label>
      <fieldset className="bs-checks" disabled={busy}><legend>Your forests</legend>{choices.map((forest) => <label key={forest.id}><input type="checkbox" checked={picked.includes(forest.id)} onChange={() => setPicked(picked.includes(forest.id) ? picked.filter((x) => x !== forest.id) : [...picked, forest.id])}/>{forest.name || forest.id}</label>)}</fieldset>
      <label>Reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength="500" rows="2" placeholder="Optional. Kept in the account history." disabled={busy}/></label>
      {error && <div className="bs-feedback is-error" role="alert">{error}</div>}
      <footer><button type="button" className="bs-button" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="bs-button is-primary" aria-busy={Boolean(busy)} disabled={busy}>{busy ? 'Saving…' : 'Assign'}</button></footer></form>
  </Modal>;
}

/**
 * Role names. Only the wording changes: accounts keep their rights and forests. The Executive Admin names the Ranger and
 * Forest Admin roles for the whole company; a forest can also have its own Ranger name, set by its Forest Admin or the
 * Executive Admin. Forests without one use the company name. Every change is recorded in the Audit Log.
 */
function RoleNames({ user, forests, nameOf, onClose, onSaved }) {
  const names = useWorkspace(), exec = user.role === 'EXECUTIVE_ADMIN';
  const save = async (call, text) => { const next = await call(); setWorkspace({ ...workspace(), ...next }); onSaved(text(next)); };
  return <section className="bs-panel bs-role-names"><div className="bs-panel-head"><h2>Role names</h2><button type="button" className="bs-button is-small" onClick={onClose}>Close</button></div>
    <p className="is-muted">Only the wording changes: accounts keep the same rights and forests. Every change is recorded in the Audit Log.</p>
    {exec && <>
      <h3>Whole company</h3>
      <NameRow label="Ranger role" value={names.rangerTitle} fallback="Ranger"
        onSave={(title) => save(() => settingsApi.renameRole('RANGER', title), (next) => `The Ranger role is now called ${next.rangerTitle} wherever a forest has no name of its own.`)}/>
      <NameRow label="Forest Admin role" value={names.forestAdminTitle} fallback="Forest Admin"
        onSave={(title) => save(() => settingsApi.renameRole('FOREST_ADMIN', title), (next) => `The Forest Admin role is now called ${next.forestAdminTitle} on every screen.`)}/>
    </>}
    <h3>Ranger role in each forest</h3>
    <p className="is-muted">{exec ? 'A forest can use its own name. Its Forest Admin can change it too.' : 'Each of your forests can use its own name. Leave it empty to use the company name.'} The company name is {names.rangerTitle}.</p>
    {forests.length === 0 ? <p className="is-muted">No forests to name.</p> : forests.map((id) => <NameRow key={id} label={nameOf(id)} value={(names.forestRangerTitles || {})[id] || ''} fallback="" placeholder={names.rangerTitle} optional
      onSave={(title) => save(() => settingsApi.renameForestRanger(id, title), (next) => (next.forestRangerTitles || {})[id] ? `In ${nameOf(id)}, the Ranger role is now called ${next.forestRangerTitles[id]}.` : `${nameOf(id)} uses the company name again: ${next.rangerTitle}.`)}/>)}
  </section>;
}

/** One name and its Save button. The server checks the name again and explains any problem. */
function NameRow({ label, value, fallback, placeholder, optional, onSave }) {
  const [title, setTitle] = useState(value), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  useEffect(() => { setTitle(value); }, [value]);
  const clean = title.trim().replace(/\s+/g, ' ');
  const local = optional && !clean ? '' : clean.length < 2 || clean.length > 40 ? 'Use 2 to 40 characters.' : '';
  const save = async (event) => {
    event.preventDefault();
    if (local || clean === value) return;
    setBusy(true); setProblem('');
    try { await onSave(clean); } catch (failure) { setProblem(failure?.problems?.title || failure?.message || 'The name could not be saved. Try again.'); } finally { setBusy(false); }
  };
  return <form className="bs-inline-form bs-name-row" onSubmit={save}>
    <label>{label}<input value={title} maxLength={40} placeholder={placeholder} onChange={(event) => { setTitle(event.target.value); setProblem(''); }} aria-invalid={Boolean(local || problem)}/></label>
    <button type="submit" className="bs-button is-small is-primary" aria-busy={Boolean(busy)} disabled={busy || Boolean(local) || clean === value}>{busy ? 'Saving…' : 'Save'}</button>
    {optional ? value && <button type="button" className="bs-button is-small" disabled={busy} onClick={() => setTitle('')}>Use company name</button>
      : <button type="button" className="bs-button is-small" disabled={busy || title === fallback} onClick={() => setTitle(fallback)}>Use "{fallback}"</button>}
    {(local || problem) && <small className="is-bad" role="alert">{problem || local}</small>}
  </form>;
}
