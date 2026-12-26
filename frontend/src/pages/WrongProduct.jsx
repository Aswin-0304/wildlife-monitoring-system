import { consoleTheme, useWorkspaceReady } from '../auth/entry.jsx';
import { roleLabel } from '../auth/roles.js';

// Shown by the base station application to accounts it does not serve (Super Admin, Executive Admin): they use the website.
export default function WrongProduct({ user, onLogout }) {
  useWorkspaceReady(true);
  return <main className="page-opening is-failed" data-theme={consoleTheme()} role="alert"><div>
    <b>This application is for Forest Admins and Rangers</b>
    <span>You are signed in as {roleLabel(user.role, user.forests)}. Please use the ZOVIVE website instead.</span>
    <button type="button" onClick={() => onLogout()}>Sign out</button>
  </div></main>;
}
