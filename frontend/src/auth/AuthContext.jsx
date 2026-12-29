import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi, liveApi, refreshCsrf, resetCsrf } from '../api.js';
import { describeError } from '../services/stations/errors.js';

const AuthContext = createContext(null);

// Set when the user signs out and removed once the server has confirmed the logout. While it exists the app never
// restores a session from the auth cookie, and the next page load retries the server logout. Other tabs listen for it.
const PENDING_LOGOUT_KEY = 'zovive.auth.pendingLogout';
const storage = {
  get: () => { try { return localStorage.getItem(PENDING_LOGOUT_KEY); } catch { return null; } },
  set: () => { try { localStorage.setItem(PENDING_LOGOUT_KEY, String(Date.now())); } catch { /* storage unavailable */ } },
  clear: () => { try { localStorage.removeItem(PENDING_LOGOUT_KEY); } catch { /* storage unavailable */ } },
};

// UI-only flag for this tab (no credentials): the user signed out here, so the login page opens ready to use instead of
// replaying the cinematic intro, in which the card waits off-screen until the ranger's rope pulls it in.
const SIGNED_OUT_KEY = 'zovive.auth.signedOut';
export const signedOutThisTab = () => { try { return sessionStorage.getItem(SIGNED_OUT_KEY) === '1'; } catch { return false; } };
const markSignedOut = (on) => { try { if (on) sessionStorage.setItem(SIGNED_OUT_KEY, '1'); else sessionStorage.removeItem(SIGNED_OUT_KEY); } catch { /* storage unavailable */ } };

// UI-only hint for this browser (no credentials): someone was signed in here the last time. Then the loading screen is
// shown while the server confirms the session; without it the login page opens at once and the check runs behind it.
const RETURNING_KEY = 'zovive.auth.returning';
const wasSignedIn = () => { try { return localStorage.getItem(RETURNING_KEY) === '1' && !storage.get(); } catch { return false; } };
const markReturning = (on) => { try { if (on) localStorage.setItem(RETURNING_KEY, '1'); else localStorage.removeItem(RETURNING_KEY); } catch { /* storage unavailable */ } };

/** A request still unanswered after this long usually means the server is starting up: say so. */
const SLOW_MS = 5000;

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [connectionError, setConnectionError] = useState(null);   // { kind, title, hint, reference } while the server cannot be asked
  const [ended, setEnded] = useState(false);                        // the server ended the session while it was in use
  const [returning, setReturning] = useState(wasSignedIn);
  const [stage, setStage] = useState('connecting');   // 'connecting' to the server, then 'verifying' the session
  const [waiting, setWaiting] = useState({ count: 0, slow: false });
  // Incremented on every sign-in/sign-out so a slow /me or login response can never resurrect an older session.
  const epochRef = useRef(0);
  const logoutRef = useRef(null);
  const checkRef = useRef(null);

  // Tells the page when a request is taking unusually long (a sleeping server), without touching the request itself.
  const watched = useCallback(async (work) => {
    setWaiting((old) => ({ ...old, count: old.count + 1 }));
    const timer = setTimeout(() => setWaiting((old) => ({ ...old, slow: true })), SLOW_MS);
    try { return await work(); } finally {
      clearTimeout(timer);
      setWaiting((old) => ({ count: old.count - 1, slow: old.count > 1 && old.slow }));
    }
  }, []);

  // One server logout at a time; a second click (or a sign-in) joins the request already in flight.
  const serverLogout = useCallback(() => {
    if (!logoutRef.current) {
      // Logout is CSRF-protected: start from a freshly fetched token so it always matches the current XSRF-TOKEN cookie.
      resetCsrf();
      logoutRef.current = authApi.logout()
        .then(() => { storage.clear(); return true; })
        .catch(() => false) // keep the marker: the cookie is cleared on the next successful attempt
        .finally(() => { logoutRef.current = null; resetCsrf(); });
    }
    return logoutRef.current;
  }, []);

  const checkSession = useCallback(async () => {
    const epoch = epochRef.current;
    setStage('connecting');   // an earlier error stays on screen until the server has answered
    try {
      if (storage.get()) {
        await refreshCsrf();
        await serverLogout();
        if (storage.get()) throw Object.assign(new Error('The server could not be reached.'), { status: 0, kind: 'network' });
        if (epoch === epochRef.current) { setUser(null); setConnectionError(null); }
        return null;
      }
      await refreshCsrf();
      setStage('verifying');
      const account = await authApi.me();
      if (epoch !== epochRef.current || storage.get()) return null;
      markReturning(true);
      setConnectionError(null);
      setUser(account);
      return account;
    } catch (error) {
      // The answer to an older check must not disturb a sign-in that has started since.
      if (epoch !== epochRef.current) return null;
      setUser(null);
      if (error.status === 401) { markReturning(false); setReturning(false); setConnectionError(null); }
      else setConnectionError({ kind: error.kind || 'server', reference: error.reference, ...describeError(error) });
      return null;
    } finally {
      setReady(true);
    }
  }, [serverLogout]);

  const refreshSession = useCallback(() => {
    const check = watched(checkSession).finally(() => { if (checkRef.current === check) checkRef.current = null; });
    checkRef.current = check;
    return check;
  }, [checkSession, watched]);

  const signOut = useCallback(async (reason) => {
    // The marker is written before the request, so a reload or another tab can never restore this session meanwhile,
    // and the epoch bump discards any /me response still in flight.
    epochRef.current += 1;
    storage.set();
    markSignedOut(true);
    markReturning(false); setReturning(false);
    await liveApi.endAll();   // the record of live video closes while the server still knows who is asking
    // Wait (with the Sign out button in its loading state) for the server to revoke the JWT and expire the HttpOnly
    // cookie. If it cannot be reached in time the marker stays: the session still ends here, is never restored from the
    // cookie, and the server logout is retried on the next page load or when the connection returns.
    const confirmed = await serverLogout();
    // The protected layout unmounts in the same render, and the login entry replaces the current history entry; any
    // protected entry reached with Back is redirected before it renders (user is null).
    epochRef.current += 1;
    setUser(null);
    navigate('/login', { replace: true, state: { signedOut: true, ...(typeof reason === 'string' && { reason }) } });
    return confirmed;
  }, [navigate, serverLogout]);

  useEffect(() => {
    refreshSession();
    const expired = () => { epochRef.current += 1; markReturning(false); setReturning(false); setUser(null); };
    // The server no longer accepts the session (expired, deactivated or a new password). Not while signing out.
    const refused = () => { if (storage.get()) return; setEnded(true); expired(); };
    // Another tab signed out (marker added) - end this tab's session too.
    const crossTab = (event) => { if (event.key === PENDING_LOGOUT_KEY && event.newValue) expired(); };
    // A page restored from the back/forward cache may still show a session that has since ended. Hide protected content
    // at once (boot screen; no session at all if a sign-out is pending) and only show it again once the server confirms.
    const restored = (event) => {
      if (!event.persisted) return;
      epochRef.current += 1;
      if (storage.get()) setUser(null);
      setReturning(wasSignedIn());
      setReady(false);
      refreshSession();
    };
    // A sign-out whose server call failed (offline, server down) is retried as soon as the connection is back, so the
    // auth cookie is revoked and cleared without waiting for the next page load.
    const online = () => { if (storage.get()) serverLogout(); };
    window.addEventListener('zovive:unauthorized', refused);
    window.addEventListener('storage', crossTab);
    window.addEventListener('pageshow', restored);
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('zovive:unauthorized', refused);
      window.removeEventListener('storage', crossTab);
      window.removeEventListener('pageshow', restored);
      window.removeEventListener('online', online);
    };
  }, [refreshSession]);

  const signIn = useCallback((identifier, password, rememberMe) => watched(async () => {
    setConnectionError(null);
    // The form can be used while the session check is still waiting for the server. If that check has an earlier sign-out
    // to finish, it finishes first, exactly as when the form only appeared afterwards.
    if (storage.get() && checkRef.current) await checkRef.current;
    // A logout response that lands after a new login would expire the new cookie, so let it finish first.
    if (logoutRef.current) await logoutRef.current;
    const epoch = ++epochRef.current;
    const result = await authApi.login(identifier, password, rememberMe);
    if (epoch !== epochRef.current) return null;
    storage.clear();
    markSignedOut(false);
    markReturning(true);
    setEnded(false);
    setUser(result.user);
    return result.user;
  }), [watched]);

  // While `checking`, nothing protected and no login form is shown: a session probably exists and the server is asked first.
  const checking = !ready && (returning || Boolean(user));
  const slow = waiting.slow;
  const value = useMemo(() => ({ user, checking, stage, slow, returning, ended, connectionError, refreshSession, signIn, signOut }),
    [user, checking, stage, slow, returning, ended, connectionError, refreshSession, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
