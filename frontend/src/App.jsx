import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import { EntryProvider, MAX_WAIT_MS, REVEAL_MS, useLayer, useSteadyFrames } from './auth/entry.jsx';
import { allowed, can, readsAudit, hasAdminPages } from './auth/roles.js';
import FieldLoader from './components/FieldLoader.jsx';
import OfflineNotice from './components/OfflineNotice.jsx';
import PageBoundary from './components/PageBoundary.jsx';
import ServiceProblem from './components/ServiceProblem.jsx';
import LoginPage from './pages/LoginPage.jsx';
import IdleWatch from './settings/IdleWatch.jsx';
import { STATION_APP } from './build.js';
const loadDashboard = () => import('./pages/Dashboard.jsx');
const preloadDashboard = () => { loadDashboard().catch(() => { /* asked for again, and reported, when it is opened */ }); };
const Dashboard = lazy(loadDashboard);
const BaseStations = lazy(() => import('./pages/BaseStations.jsx'));
const Repairs = lazy(() => import('./pages/Repairs.jsx'));
const Detections = lazy(() => import('./pages/Detections.jsx'));
const Alerts = lazy(() => import('./pages/Alerts.jsx'));
const Cameras = lazy(() => import('./pages/Cameras.jsx'));
const Analytics = lazy(() => import('./pages/Analytics.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const LiveIndex = lazy(() => import('./pages/LiveIndex.jsx'));
const MapPage = lazy(() => import('./pages/MapPage.jsx'));
const Users = lazy(() => import('./pages/Users.jsx'));
const History = lazy(() => import('./pages/History.jsx'));
const AuditLog = lazy(() => import('./pages/AuditLog.jsx'));
const NotAvailable = lazy(() => import('./pages/NotAvailable.jsx'));
const Devices = lazy(() => import('./pages/Devices.jsx'));
const StationSettings = STATION_APP ? lazy(() => import('./pages/StationSettings.jsx')) : null;

function AppRouter() {
  const location = useLocation();
  const { user, checking, stage, slow, signOut, returning, connectionError, refreshSession } = useAuth();
  const signOutIdle = useCallback(() => signOut('idle'), [signOut]);
  // Someone who was signed in is not sent to the login page just because the server cannot be asked.
  const problem = !checking && !user && returning ? connectionError : null;
  const atLogin = !checking && !user && !problem && location.pathname === '/login';
  const inside = Boolean(user) && !checking;
  // 'ready' once the opened page has its data, 'partial' if part of it failed, 'waiting' if it takes too long.
  const [opened, setOpened] = useState(null);
  if (!inside && opened) setOpened(null);
  const report = useCallback((value) => setOpened((old) => old || value), []);
  useEffect(() => {
    if (!inside) return undefined;
    const timer = setTimeout(() => report('waiting'), MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, [inside, report]);
  useEffect(() => { if (checking) preloadDashboard(); }, [checking]);

  // The login page and the loading screen are layers over the workspace: it is built behind them and then shown.
  const [started, setStarted] = useState(false);          // the first render keeps index.html's loading screen, then fades it
  useEffect(() => setStarted(true), []);
  const painted = useSteadyFrames(inside && Boolean(opened));
  const login = useLayer(atLogin, painted, REVEAL_MS);
  const boot = useLayer(checking || !started, atLogin || Boolean(problem) || painted, REVEAL_MS);
  const covered = login.phase === 'hold' || boot.phase === 'hold', revealing = inside && (login.phase === 'leave' || boot.phase === 'leave');
  const entry = useMemo(() => ({ report, settled: inside && !login.phase && !boot.phase }), [report, inside, login.phase, boot.phase]);

  let page = null;
  if (checking || atLogin || problem) page = null;
  else if (!user) page = <Navigate to="/login" replace state={{ from: location }}/>;
  else if (location.pathname === '/login') page = <Navigate to={location.state?.from?.pathname || '/'} replace state={{ afterSignIn: true }}/>;
  // A role without forest data only ever gets the message that says so.
  // A Super Admin manages Executive Admin accounts and sees no forest data (SRS 2.2), so its only page is Users.
  else if (!can(user, 'forest-data')) page = <Suspense fallback={null}>{can(user, 'accounts')
    ? <Routes><Route path="/users" element={<Users user={user} onLogout={signOut}/>}/><Route path="/audit" element={<AuditLog user={user} onLogout={signOut}/>}/><Route path="/" element={<Navigate to="/users" replace/>}/><Route path="*" element={<NotAvailable user={user} onLogout={signOut}/>}/></Routes>
    : <Dashboard user={user} onLogout={signOut}/>}</Suspense>;
  // Every page after sign-in has the same console frame (components/station/ConsoleShell.jsx).
  else {
    const props = { user, onLogout: signOut }, admin = can(user, 'administration');
    // A page this role does not have says so; one that only the website has says that.
    const closed = <NotAvailable {...props}/>, elsewhere = <NotAvailable {...props} website/>;
    page = <Suspense fallback={<main className="page-opening" role="status">Opening dashboard…</main>}><Routes>
      <Route path="/" element={<Dashboard {...props}/>}/><Route path="/stations" element={<BaseStations {...props}/>}/>
      <Route path="/repairs" element={<Repairs {...props}/>}/><Route path="/forests" element={can(user, 'company') ? <Dashboard {...props} forests/> : closed}/>
      <Route path="/stations/:stationId/:section?" element={<Dashboard {...props}/>}/>
      <Route path="/map" element={<MapPage {...props}/>}/>
      <Route path="/history" element={<History {...props}/>}/>
      <Route path="/audit" element={!readsAudit(user) ? closed : !hasAdminPages(user) ? elsewhere : <AuditLog {...props}/>}/>
      <Route path="/devices" element={allowed(user, 'devices') ? <Devices {...props}/> : closed}/>
      <Route path="/users" element={!can(user, 'accounts') ? closed : !hasAdminPages(user) ? elsewhere : <Users {...props}/>}/>
      <Route path="/live" element={<LiveIndex {...props}/>}/><Route path="/detections" element={<Detections {...props}/>}/><Route path="/alerts" element={<Alerts {...props}/>}/>
      <Route path="/cameras" element={<Cameras {...props}/>}/><Route path="/analytics" element={<Analytics {...props}/>}/>
      <Route path="/reports" element={<Navigate to="/analytics" replace/>}/><Route path="/settings" element={STATION_APP ? <StationSettings {...props}/> : admin ? <Settings {...props}/> : closed}/>
      <Route path="*" element={closed}/>
    </Routes></Suspense>;
  }

  const status = painted && opened === 'ready' ? 'Workspace ready' : inside ? 'Preparing your dashboard' : stage === 'verifying' ? 'Verifying field access' : 'Connecting to the wildlife intelligence workspace';
  const loader = boot.phase || (login.phase && inside ? login.phase : null);
  return <EntryProvider value={entry}>
    <IdleWatch user={inside ? user : null} onIdle={signOutIdle}/>
    {page && <div className={`workspace-stage ${covered ? 'is-covered' : ''} ${covered && opened ? 'is-painting' : ''} ${revealing ? 'is-revealing' : ''}`} inert={covered ? '' : undefined}><PageBoundary page={location.pathname}>{page}</PageBoundary></div>}
    {problem && <ServiceProblem error={problem} onRetry={refreshSession}/>}
    {inside && <OfflineNotice/>}
    {login.phase && <div key={login.run} className={`login-layer ${inside ? 'is-entered' : ''} ${login.phase === 'leave' ? 'is-leaving' : ''}`}><LoginPage entered={inside} onIntent={preloadDashboard}/></div>}
    <FieldLoader state={loader === 'hold' ? 'on' : loader || 'off'} over={boot.phase ? '' : 'forest'} status={loader ? status : ''}
      note={checking && slow ? 'The server is starting after a quiet period. This can take up to a minute.' : ''}/>
  </EntryProvider>;
}

export default function App() {
  return <AuthProvider><AppRouter/></AuthProvider>;
}
