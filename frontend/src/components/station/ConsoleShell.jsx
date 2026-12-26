import { useWorkspace } from '../../settings/workspace.js';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/work-sans';
import '@fontsource/inter/800.css';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { allowed, can, readsAudit, roleLabel } from '../../auth/roles.js';
import { useResource } from '../../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource, usingMockData } from '../../services/stations/index.js';
import { SCENARIOS, currentScenario, hasMockChanges, resetMockChanges } from '../../services/stations/mock/mockSource.js';
import { useAsk } from './dialog.jsx';
import Icon from './Icon.jsx';
import { STATION_APP } from '../../build.js';
import { ErrorState, ago, productsLabel, useScope } from './parts.jsx';
import './station.css';

const THEME_KEY = 'zovive.theme';
const savedTheme = () => { try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };

const PLAIN_TITLE = 'ZOVIVE · Wildlife Intelligence', PLAIN_COLOUR = '#07130e';   // as in index.html
const barColour = (value) => document.querySelector('meta[name=theme-color]')?.setAttribute('content', value);
let shownPath = null;   // the page shown before this one: every page brings its own frame

/**
 * Sidebar, top bar and frame of every page after sign-in.
 * page       the menu entry that is open: 'overview', 'forests', 'live', 'detections', 'alerts', 'stations', 'cameras',
 *            'fence', 'repairs', 'analytics' or 'settings'.
 * station    the base station on screen ({ id, products }); the menu then opens that station's pages.
 * stationHome  that station is this person's "/" (everyone but the Executive Admin).
 * jumps      parts of this page the menu can scroll to: 'nodes', 'map', 'system'.
 * crumbs     [label, link] pairs for the top bar; the last one is this page.
 * searchItems  what the search box finds; without them it finds base stations.
 * alerts     the resource behind the bell, on pages that have station alerts.
 */
export default function ConsoleShell({ user, onLogout, page = '', station = null, stationHome = false, jumps = [], crumbs = [], alerts: givenAlerts, searchItems, footer, children }) {
  const navigate = useNavigate(), location = useLocation(), { scenario, link, stationLink } = useScope();
  const operational = can(user, 'forest-data'), admin = can(user, 'administration'), company = can(user, 'company');
  setViewer(user);
  const [theme, setTheme] = useState(savedTheme), [menu, setMenu] = useState(''), [navOpen, setNavOpen] = useState(false);
  const [query, setQuery] = useState(''), [searched, setSearched] = useState(false), [signingOut, setSigningOut] = useState(false);
  const [ask, question] = useAsk(), side = useRef(null), menuButton = useRef(null), main = useRef(null);
  const toggle = (name) => setMenu((open) => (open === name ? '' : name));

  useEffect(() => { try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage unavailable */ } }, [theme]);
  useEffect(() => { setNavOpen(false); setMenu(''); }, [location.pathname]);
  // Browser title and phone bar follow the page and the theme; the sign-in page gets its own back.
  const heading = crumbs.filter(Boolean).at(-1)?.[0];
  useEffect(() => { document.title = heading ? `${heading} · ZOVIVE` : PLAIN_TITLE; return () => { document.title = PLAIN_TITLE; }; }, [heading]);
  useEffect(() => { barColour(theme === 'dark' ? '#0b1618' : '#eef4f5'); return () => barColour(PLAIN_COLOUR); }, [theme]);
  // A new page starts at its top, with the keyboard at its content.
  useEffect(() => {
    if (shownPath && shownPath !== location.pathname) { window.scrollTo(0, 0); main.current?.focus({ preventScroll: true }); }
    shownPath = location.pathname;
  }, [location.pathname]);
  // The phone menu keeps the keyboard until it is closed (the page behind it is switched off).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (navOpen) (side.current?.querySelector('.is-active') || side.current?.querySelector('a'))?.focus();
    else if (wasOpen.current && side.current?.contains(document.activeElement)) menuButton.current?.focus();
    wasOpen.current = navOpen;
    if (!navOpen) return undefined;
    const wide = window.matchMedia('(min-width: 901px)'), close = () => setNavOpen(false);
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, [navOpen]);
  useEffect(() => {
    const outside = (event) => { if (!event.target.closest?.('[data-menu]')) setMenu(''); };
    const escape = (event) => { if (event.key === 'Escape') { setMenu(''); setNavOpen(false); } };
    document.addEventListener('mousedown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, []);

  // Pages without their own search items let the search find base stations, loaded the first time someone searches.
  const ownSearch = !searchItems && operational;
  // The bell works on every page: a page that already loads alerts passes them in, any other page loads them here.
  const ownAlerts = useResource(givenAlerts === undefined && operational ? `bell-alerts:${station?.id || 'all'}:${scenario}` : null,
    (options) => (station ? stationSource.getAlerts(station.id, options) : stationSource.getAllAlerts(options)), POLL_MS);
  const alerts = givenAlerts === undefined ? (operational ? ownAlerts : null) : givenAlerts;
  const stations = useResource(ownSearch && searched ? `search-stations:${scenario}` : null, (options) => stationSource.listStations(options));
  const findable = searchItems || (stations.data || []).map((row) => ({ key: row.id, title: row.name || row.id, detail: [row.id, row.forestName].filter(Boolean).join(' · '), to: stationLink(row.id) }));

  const jump = (id) => { setNavOpen(false); setMenu(''); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const signOut = () => { if (!signingOut) { setSigningOut(true); onLogout(); } };
  const pickScenario = (value) => { setMenu(''); const next = new URLSearchParams(location.search); if (value === 'normal') next.delete('scenario'); else next.set('scenario', value); navigate({ pathname: location.pathname, search: next.toString() }); };
  const words = query.trim().toLowerCase();
  const results = words ? findable.filter((item) => `${item.title} ${item.detail}`.toLowerCase().includes(words)).slice(0, 8) : [];
  const choose = (item) => { setQuery(''); setMenu(''); if (item.to) navigate(item.to); else jump(item.section); };
  // Admin Settings decide which alerts the bell shows and whether it counts new ones (SRS FR-SET-004).
  const { newAlertNotifications, criticalAlertsOnly } = useWorkspace();
  const active = alerts?.data?.filter((alert) => alert.active && (!criticalAlertsOnly || alert.severity === 'critical')) || [];
  // Read marks stay on this device, per account, until the alert itself is resolved.
  const readKey = `zovive.read-alerts.${user.username}`;
  const [read, setRead] = useState(() => { try { return JSON.parse(localStorage.getItem(readKey)) || []; } catch { return []; } });
  const markRead = (ids) => setRead((old) => { const next = [...new Set([...old, ...ids])].slice(-500); try { localStorage.setItem(readKey, JSON.stringify(next)); } catch { /* storage unavailable */ } return next; });
  const unread = newAlertNotifications ? active.filter((alert) => !read.includes(alert.id)) : [];
  // Each alert opens the alerts of its base station, on the product it came from; without a station, the alerts page.
  const alertTarget = (alert) => { const id = alert.stationId || station?.id; return id ? stationLink(id, alert.product ? { view: alert.product } : {}, alert.product === 'fence' ? 'fence' : 'alerts') : link('/alerts'); };
  const openAlert = (alert) => { markRead([alert.id]); setMenu(''); navigate(alertTarget(alert)); };
  const current = currentScenario();

  const vision = Boolean(station?.products?.includes('vision')), fence = Boolean(station?.products?.includes('fence'));
  const at = (part) => stationLink(station.id, {}, part);
  const groups = operational ? [
    [station ? productsLabel(station.products) || 'Base station' : company ? 'All forests' : 'Monitoring', [
      ['overview', 'Dashboard', 'grid', station && !stationHome ? at() : link('/')],
      company && !station && ['forests', 'Forests', 'forest', link('/forests')],
      ['live', 'Live monitoring', 'live', vision ? at('live') : link('/live')],
      ['detections', 'Detections', 'scan', vision ? at('detections') : '/detections'],
      ['alerts', 'Alerts', 'alert', station ? at('alerts') : '/alerts'],
      ['history', 'Events & history', 'clock', link('/history')],
      // The station application has one Settings page, which links to each base station's site settings.
      !STATION_APP && station && allowed(user, 'site-settings') && ['settings-site', 'Site settings', 'settings', at('settings')],
    ]],
    ['Infrastructure', [
      ['stations', 'Base stations', 'station', link('/stations')],
      ['cameras', 'Cameras', 'camera', vision ? at('cameras') : '/cameras'],
      fence && ['fence', 'Electric fence', 'fence', at('fence')],
      jumps.includes('nodes') && ['nodes', 'Nodes', 'nodes'],
      ['map-page', 'Map', 'map', link('/map')],
      allowed(user, 'devices') && ['devices', 'Devices', 'nodes', link('/devices')],
      jumps.includes('system') && ['system', 'System Health', 'pulse'],
      ['repairs', 'Repairs', 'wrench', link('/repairs')],
    ]],
    ['Workspace', [
      ['analytics', can(user, 'reports') ? 'Analytics & reports' : 'Analytics', 'chart', '/analytics'],
      !STATION_APP && can(user, 'accounts') && ['users', 'Users', 'users', '/users'],
      !STATION_APP && readsAudit(user) && ['audit', 'Audit log', 'report', '/audit'],
      STATION_APP ? ['station-settings', 'Settings', 'settings', '/settings'] : admin && ['settings', 'Settings', 'settings', '/settings'],
    ]],
  ] : can(user, 'accounts') ? [['Administration', [['users', 'Users', 'users', '/users'], readsAudit(user) && ['audit', 'Audit log', 'report', '/audit']]]] : [];
  const activeEntry = (key) => page === key || (STATION_APP && key === 'station-settings' && page === 'settings-site');
  const entry = ([key, label, icon, to]) => (to
    ? <Link key={key} to={to} className={`bs-nav-item ${activeEntry(key) ? 'is-active' : ''}`} aria-current={activeEntry(key) ? 'page' : undefined}><Icon name={icon} size={22}/>{label}</Link>
    : <button type="button" key={key} className="bs-nav-item" onClick={() => jump(key)}><Icon name={icon} size={22}/>{label}</button>);

  return <div className="bs-app" data-theme={theme}>
    <a className="bs-skip no-print" href="#content" onClick={(event) => { event.preventDefault(); main.current?.focus(); }}>Skip to content</a>{question}
    <aside ref={side} className={`bs-side no-print ${navOpen ? 'is-open' : ''}`} aria-label="Main menu">
      <Link to={link('/')} className="bs-brand" aria-label="ZOVIVE, back to the dashboard"><span className="bs-mark" aria-hidden="true">Z</span><span><b>ZOVIVE</b><small>Wildlife Intelligence</small></span></Link>
      <nav className="bs-nav" aria-label="Main">{groups.map(([label, items]) => <Fragment key={label}><span className="bs-nav-label">{label}</span>{items.filter(Boolean).map(entry)}</Fragment>)}</nav>
      <img className="bs-elephants" src="/images/dashboard/elephants.webp" alt="" width="201" height="83" draggable="false"/>
    </aside>
    {navOpen && <button type="button" className="bs-scrim" aria-label="Close menu" onClick={() => setNavOpen(false)}/>}

    <div className="bs-body" inert={navOpen ? '' : undefined}>
      <header className="bs-top no-print">
        <button ref={menuButton} type="button" className="bs-icon-button bs-menu-button" onClick={() => setNavOpen((open) => !open)} aria-label="Menu" aria-expanded={navOpen}><Icon name="menu"/></button>
        <nav className="bs-crumbs" aria-label="Breadcrumb">{crumbs.filter(Boolean).map(([label, to], index, list) => <Fragment key={index}>
          {index > 0 && <span className="bs-crumb-sep" aria-hidden="true">/</span>}
          {index === list.length - 1 ? <span className="is-current" aria-current="page">{label}</span>
            : to ? <Link to={to} title={label} className={index === 0 ? 'bs-back' : ''}>{index === 0 && <Icon name="back" size={15}/>}{label}</Link> : <span title={label}>{label}</span>}
        </Fragment>)}</nav>
        {operational && <div className="bs-search" data-menu><Icon name="search" size={19}/>
          <input type="search" aria-label="Search" value={query} onChange={(event) => { setQuery(event.target.value); setMenu('search'); }} onFocus={() => { setSearched(true); setMenu('search'); }}
            onKeyDown={(event) => { if (event.key === 'Enter' && results[0]) choose(results[0]); }} placeholder={station ? 'Search cameras, nodes, detections…' : 'Search base stations…'}/>
          {menu === 'search' && words && <div className="bs-pop bs-search-pop">{results.map((item) => <button type="button" key={item.key} onClick={() => choose(item)}><b>{item.title}</b><small>{item.detail}</small></button>)}
            {!results.length && <p>{ownSearch && stations.loading && !stations.data ? 'Loading base stations…' : `Nothing matches “${query}”.`}</p>}</div>}
        </div>}
        <div className="bs-top-actions">
          {usingMockData && operational && <div className="bs-anchor" data-menu><button type="button" className="bs-mock" onClick={() => toggle('mock')} aria-expanded={menu === 'mock'} title="The dashboard shows sample data, not real equipment">Mock data <Icon name="down" size={12}/></button>
            {menu === 'mock' && <div className="bs-pop"><div className="bs-pop-title">Preview a situation</div>{SCENARIOS.map(([key, label]) => <button type="button" key={key} aria-pressed={current === key} onClick={() => pickScenario(key)}>{label}{current === key && <Icon name="right" size={14}/>}</button>)}
              {hasMockChanges() && <><div className="bs-pop-title">Changes you made</div><button type="button" onClick={async () => { setMenu(''); if (await ask({ title: 'Reset sample changes?', text: 'Undo every change made to the sample data in this browser?', confirm: 'Reset' })) { resetMockChanges(); window.location.reload(); } }}>Reset sample changes</button></>}</div>}</div>}
          {operational && (alerts ? <div className="bs-anchor" data-menu><button type="button" className="bs-icon-button" onClick={() => toggle('alerts')} aria-label={`Alerts, ${alerts.data ? `${unread.length} unread of ${active.length}` : 'not available'}`} aria-expanded={menu === 'alerts'}><Icon name="bell"/>{unread.length > 0 && <i className="bs-count">{unread.length}</i>}</button>
            {menu === 'alerts' && <div className="bs-pop bs-alert-pop"><div className="bs-pop-title bs-alert-pop-head"><span>{criticalAlertsOnly ? 'Critical alerts' : 'Alerts'}{unread.length > 0 && ` · ${unread.length} unread`}</span>{unread.length > 0 && <button type="button" className="bs-link" onClick={() => markRead(unread.map((alert) => alert.id))}>Mark all as read</button>}</div>
              {alerts.data === null ? (alerts.loading ? <p>Loading alerts…</p> : <ErrorState error={alerts.error} title="Alerts not available" onRetry={alerts.retry}/>) : active.length ? active.map((alert) => { const seen = !newAlertNotifications || read.includes(alert.id); return <div className={`bs-alert is-${alert.severity} ${seen ? 'is-read' : ''}`} key={alert.id}>
                <button type="button" className="bs-alert-open" onClick={() => openAlert(alert)}><b>{!seen && <i className="bs-unread" aria-label="Unread"/>}{alert.title}</b><small>{[alert.detail, alert.forestName, ago(alert.createdAt)].filter(Boolean).join(' · ')}</small></button>
                {!seen && <button type="button" className="bs-alert-read" onClick={() => markRead([alert.id])} aria-label={`Mark ${alert.title} as read`} title="Mark as read"><Icon name="check" size={16}/></button>}</div>; }) : <p>{criticalAlertsOnly ? 'No critical alerts.' : 'No active alerts.'}</p>}
              <Link className="bs-alert-all" to={station ? stationLink(station.id, {}, 'alerts') : link('/alerts')} onClick={() => setMenu('')}>See all alerts</Link></div>}</div>
            : <Link className="bs-icon-button" to="/alerts" aria-label="Alerts"><Icon name="bell"/></Link>)}
          <button type="button" className="bs-icon-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Use the light theme' : 'Use the dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}><Icon name="contrast" size={20}/></button>
          <div className="bs-anchor" data-menu><button type="button" className="bs-avatar" onClick={() => toggle('user')} aria-label="Account" aria-expanded={menu === 'user'}>{(user.username || '?').charAt(0).toUpperCase()}</button>
            {menu === 'user' && <div className="bs-pop"><div className="bs-account"><span className="bs-avatar" aria-hidden="true">{(user.username || '?').charAt(0).toUpperCase()}</span><span><b>{user.username}</b><small>{roleLabel(user.role, user.forests)}{user.email ? ` · ${user.email}` : ''}</small></span></div><hr/>
              {operational && <><Link to="/cameras">Camera records</Link><Link to="/analytics">{can(user, 'reports') ? 'Analytics & reports' : 'Analytics'}</Link></>}{(admin || STATION_APP) && <Link to="/settings">Settings</Link>}{(operational || admin || STATION_APP) && <hr/>}
              <button type="button" onClick={signOut} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}<Icon name="logout" size={17}/></button></div>}</div>
        </div>
      </header>
      <main className="bs-main" id="content" ref={main} tabIndex={-1}>{children}</main>
      {footer && <footer className="bs-foot">{footer}</footer>}
    </div>
  </div>;
}
