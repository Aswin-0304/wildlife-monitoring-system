import { useState } from 'react';
import { authApi } from '../api.js';
import { roleLabel } from '../auth/roles.js';
import Icon from '../components/station/Icon.jsx';
import { RecordPage, RecordState, useChange, useRecords } from '../components/station/records.jsx';
import { usingMockData } from '../services/stations/index.js';

const EMPTY = { username: '', email: '', password: '', role: 'FOREST_OFFICER' };

/** Executive Admin only: the workspace's connections and the accounts that can sign in. */
export default function Settings({ user, onLogout }) {
  const [form, setForm] = useState(EMPTY), [created, setCreated] = useState([]);
  const accounts = useRecords('accounts', () => authApi.users());
  const change = useChange();
  const set = (name) => (event) => setForm({ ...form, [name]: event.target.value });
  const list = accounts.data ? [...accounts.data, ...created.filter((row) => !accounts.data.some((item) => item.id === row.id))] : null;

  const submit = async (event) => {
    event.preventDefault();
    let account = null;
    const saved = await change.run(async () => { account = await authApi.createUser(form); }, `Account created for ${form.username}. Share the initial password through a secure channel.`);
    if (saved) { setCreated((rows) => [...rows, account]); setForm(EMPTY); }
  };

  return <RecordPage user={user} onLogout={onLogout} page="settings" title="Settings" sub="Workspace connections and the accounts of your team.">
    <div className="bs-grid-2">
      <section className="bs-panel"><div className="bs-panel-head"><h2>Workspace</h2></div><div className="bs-health"><div><dl>
        <dt>Signed in as</dt><dd>{user.username} · {roleLabel(user.role)}</dd>
        <dt>Sign-in</dt><dd><b className="bs-dot-label is-ok">Protected session cookie</b></dd>
        <dt>Records service</dt><dd>Spring Boot REST API</dd>
        <dt>Forest equipment data</dt><dd>{usingMockData ? <b className="bs-dot-label is-warn">Sample data</b> : 'Data provider'}</dd>
      </dl></div></div><p className="bs-note">Notification preferences are managed by your system administrator.</p></section>

      <section className="bs-panel"><div className="bs-panel-head"><h2>Register a team member</h2></div>
        <form className="bs-form" onSubmit={submit}>
          <label>Username<input required minLength="3" maxLength="64" pattern="[A-Za-z0-9._\-]+" autoComplete="off" value={form.username} onChange={set('username')} placeholder="e.g. ranger-01"/></label>
          <label>Email<input required type="email" maxLength="254" autoComplete="off" value={form.email} onChange={set('email')} placeholder="name@organisation.org"/></label>
          <label>Initial password<input required type="password" minLength="16" maxLength="72" autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="At least 16 characters"/></label>
          <label>Role<select value={form.role} onChange={set('role')}><option value="FOREST_OFFICER">Ranger</option><option value="ADMIN">Executive Admin</option></select></label>
          <div className="bs-form-actions"><button type="submit" className="bs-button is-primary" disabled={change.busy}><Icon name="users" size={17}/>{change.busy ? 'Creating account…' : 'Create account'}</button></div>
        </form>{change.note}
        <p className="bs-note">The new person signs in with the username or email and this password. Passwords are stored only as BCrypt hashes.</p>
      </section>
    </div>

    <section className="bs-panel"><div className="bs-panel-head"><h2>Registered accounts</h2>{list && <span className="is-muted">{list.length} {list.length === 1 ? 'account' : 'accounts'}</span>}</div>
      <RecordState records={{ ...accounts, data: list }} what="Accounts" empty={['No accounts yet', 'Accounts you create appear here.']}>{(rows) => <ul className="bs-rows">{rows.map((row) => <li key={row.id}><div>
        <span className="bs-account"><span className="bs-avatar" aria-hidden="true">{(row.username || '?').charAt(0).toUpperCase()}</span><span><b>{row.username}</b><small>{row.email}</small></span></span><i className="bs-badge">{roleLabel(row.role)}</i></div></li>)}</ul>}</RecordState>
    </section>
  </RecordPage>;
}
