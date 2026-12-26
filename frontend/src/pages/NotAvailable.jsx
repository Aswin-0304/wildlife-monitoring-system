import { Link, Navigate, useLocation } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { can, roleLabel } from '../auth/roles.js';
import { RecordPage } from '../components/station/records.jsx';
import { Message, useScope } from '../components/station/parts.jsx';

/** Every address of the application. Anything else does not exist for anyone. */
const KNOWN = /^\/(stations(\/[^/]+(\/[^/]+)?)?|repairs|forests|map|history|audit|devices|users|live|detections|alerts|cameras|analytics|reports|settings)\/?$/;

/**
 * Shown instead of a page this account may not open, or an address that does not exist. It only explains: who may open what is
 * decided by auth/roles.js and enforced by the server. Someone who has just signed in is taken to their own first page instead,
 * because the address may be the one a previous person on this computer left open.
 */
export default function NotAvailable({ user, onLogout, website = false }) {
  const { pathname, state } = useLocation(), { link } = useScope();
  const operational = can(user, 'forest-data'), home = operational ? link('/') : '/users';
  const known = KNOWN.test(pathname);
  useWorkspaceReady(true);
  if (state?.afterSignIn) return <Navigate to={home} replace/>;
  const [title, hint] = !known ? ['Page not found', 'This address does not exist in ZOVIVE. It may have been typed wrongly, or the page has moved.']
    : website ? ['This page is on the website', 'The base station application does not have this page. Sign in to the ZOVIVE website to use it.']
      : ['You do not have access to this page', `Your role, ${roleLabel(user.role, user.forests)}, does not include it. ${operational ? 'If you need it for your work, ask your administrator.' : 'It works with accounts only and sees no forest data.'}`];
  return <RecordPage user={user} onLogout={onLogout} title={known ? 'Page not available' : 'Page not found'}>
    <section className="bs-panel bs-page-state"><Message guide title={title} hint={hint}><Link className="bs-button is-primary" to={home}>{operational ? 'Back to the dashboard' : 'Back to Users'}</Link></Message></section>
  </RecordPage>;
}
