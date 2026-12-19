import '@fontsource-variable/dm-sans';
import '@fontsource-variable/work-sans';
import '@fontsource/inter/800.css';
import { Fragment, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { can, roleLabel } from '../../auth/roles.js';
import { useResource } from '../../hooks/useResource.js';
import { setViewer, stationSource, usingMockData } from '../../services/stations/index.js';
import { SCENARIOS, currentScenario } from '../../services/stations/mockSource.js';
import Icon from './Icon.jsx';
import { ErrorState, ago, productsLabel, useScope } from './parts.jsx';
import './station.css';

const THEME_KEY = 'zovive.theme';
const savedTheme = () => { try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };

/**
 * Sidebar, top bar and frame of every page after sign-in.
 * page       the menu entry that is open: 'overview', 'forests', 'live', 'detections', 'alerts', 'stations', 'cameras',
 *            'fence', 'repairs', 'analytics', 'reports' or 'settings'.
 * station    the base station on screen ({ id, products }); the menu then opens that station's pages.
 * stationHome  that station is this person's "/" (everyone but the Executive Admin).
 * jumps      parts of this page the menu can scroll to: 'nodes', 'map', 'system'.
 * crumbs     [label, link] pairs for the top bar; the last one is this page.
 * searchItems  what the search box finds; without them it finds base stations.
 * alerts     the resource behind the bell, on pages that have station alerts.
 */
export default function ConsoleShell({ user, onLogout, page = '', station = null, stationHome = false, jumps = [], crumbs = [], alerts, searchItems, footer, children }) {
  const navigate = useNavigate(), location = useLocation(), { scenario, link, stationLink } = useScope();
  const operational = can(user, 'forest-data'), admin = can(user, 'administration'), company = can(user, 'company');
  setViewer(company);
  const [theme, setTheme] = useState(savedTheme), [menu, setMenu] = useState(''), [navOpen, setNavOpen] = useState(false);
  const [query, setQuery] = useState(''), [searched, setSearched] = useState(false), [signingOut, setSigningOut] = useState(false);
  const toggle = (name) => setMenu((open) => (open === name ? '' : name));

  useEffect(() => { try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage unavailable */ } }, [theme]);
  useEffect(() => { setNavOpen(false); setMenu(''); }, [location.pathname]);
  useEffect(() => {
    const outside = (event) => { if (!event.target.closest?.('[data-menu]')) setMenu(''); };
    const escape = (event) => { if (event.key === 'Escape') { setMenu(''); setNavOpen(false); } };
    document.addEventListener('mousedown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, []);

  // Pages without their own search items let the search find base stations, loaded the first time someone searches.
  const ownSearch = !searchItems && operational;
  const stations = useResource(ownSearch && searched ? `search-stations:${scenario}` : null, (options) => stationSource.listStations(options));
  const findable = searchItems || (stations.data || []).map((row) => ({ key: row.id, title: row.name || row.id, detail: [row.id, row.forestName].filter(Boolean).join(' · '), to: stationLink(row.id) }));

  const jump = (id) => { setNavOpen(false); setMenu(''); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const signOut = () => { if (!signingOut) { setSigningOut(true); onLogout(); } };
  const pickScenario = (value) => { setMenu(''); const next = new URLSearchParams(location.search); if (value === 'normal') next.delete('scenario'); else next.set('scenario', value); navigate({ pathname: location.pathname, search: next.toString() }); };
  const words = query.trim().toLowerCase();
  const results = words ? findable.filter((item) => `${item.title} ${item.detail}`.toLowerCase().includes(words)).slice(0, 8) : [];
  const choose = (item) => { setQuery(''); setMenu(''); if (item.to) navigate(item.to); else jump(item.section); };
  const active = alerts?.data?.filter((alert) => alert.active) || [];
  const current = currentScenario();

  const vision = Boolean(station?.products?.includes('vision')), fence = Boolean(station?.products?.includes('fence'));
  const at = (part) => stationLink(station.id, {}, part);
  const groups = operational ? [
    [station ? productsLabel(station.products) || 'Base station' : company ? 'All forests' : 'Monitoring', [
      ['overview', 'Dashboard', 'grid', station && !stationHome ? at() : link('/')],
      company && !station && ['forests', 'Forests', 'forest', link('/forests')],
      ['live', 'Live monitoring', 'live', vision ? at('live') : '/live'],
      ['detections', 'Detections', 'scan', vision ? at('detections') : '/detections'],
      ['alerts', 'Alerts', 'alert', station ? at('alerts') : '/alerts'],
    ]],
    ['Infrastructure', [
      ['stations', 'Base stations', 'station', link('/stations')],
      ['cameras', 'Cameras', 'camera', vision ? at('cameras') : '/cameras'],
      fence && ['fence', 'Electric fence', 'fence', at('fence')],
      jumps.includes('nodes') && ['nodes', 'Nodes', 'nodes'],
      jumps.includes('map') && ['map', 'Map', 'map'],
      jumps.includes('system') && ['system', 'System Health', 'pulse'],
      ['repairs', 'Repairs', 'wrench', link('/repairs')],
    ]],
    ['Workspace', [
      ['analytics', 'Analytics', 'chart', '/analytics'],
      admin && ['reports', 'Reports', 'report', '/reports'],
      admin && ['settings', 'Settings', 'settings', '/settings'],
    ]],
  ] : [];
  const entry = ([key, label, icon, to]) => (to
    ? <Link key={key} to={to} className={`bs-nav-item ${page === key ? 'is-active' : ''}`} aria-current={page === key ? 'page' : undefined}><Icon name={icon} size={22}/>{label}</Link>
    : <button type="button" key={key} className="bs-nav-item" onClick={() => jump(key)}><Icon name={icon} size={22}/>{label}</button>);

  return <div className="bs-app" data-theme={theme}>
    <aside className={`bs-side ${navOpen ? 'is-open' : ''}`} aria-label="Main menu">
      <Link to={link('/')} className="bs-brand" aria-label="ZOVIVE, back to the dashboard"><span className="bs-mark" aria-hidden="true">Z</span><span><b>ZOVIVE</b><small>Wildlife Intelligence</small></span></Link>
      <nav className="bs-nav" aria-label="Main">{groups.map(([label, items]) => <Fragment key={label}><span className="bs-nav-label">{label}</span>{items.filter(Boolean).map(entry)}</Fragment>)}</nav>
      <img className="bs-elephants" src="/images/dashboard/elephants.webp" alt="" width="201" height="83" draggable="false"/>
    </aside>
    {navOpen && <button type="button" className="bs-scrim" aria-label="Close menu" onClick={() => setNavOpen(false)}/>}

    <div className="bs-body">
      <header className="bs-top">
        <button type="button" className="bs-icon-button bs-menu-button" onClick={() => setNavOpen((open) => !open)} aria-label="Menu" aria-expanded={navOpen}><Icon name="menu"/></button>
        <nav className="bs-crumbs" aria-label="Breadcrumb">{crumbs.filter(Boolean).map(([label, to], index, list) => <Fragment key={index}>
          {index > 0 && <span className="bs-crumb-sep" aria-hidden="true">/</span>}
          {index === list.length - 1 ? <span className="is-current" aria-current="page">{label}</span>
            : to ? <Link to={to} className={index === 0 ? 'bs-back' : ''}>{index === 0 && <Icon name="back" size={15}/>}{label}</Link> : <span>{label}</span>}
        </Fragment>)}</nav>
        {operational && <div className="bs-search" data-menu><Icon name="search" size={19}/>
          <input type="search" aria-label="Search" value={query} onChange={(event) => { setQuery(event.target.value); setMenu('search'); }} onFocus={() => { setSearched(true); setMenu('search'); }}
            onKeyDown={(event) => { if (event.key === 'Enter' && results[0]) choose(results[0]); }} placeholder={station ? 'Search cameras, nodes, detections…' : 'Search base stations…'}/>
          {menu === 'search' && words && <div className="bs-pop bs-search-pop">{results.map((item) => <button type="button" key={item.key} onClick={() => choose(item)}><b>{item.title}</b><small>{item.detail}</small></button>)}
            {!results.length && <p>{ownSearch && stations.loading && !stations.data ? 'Loading base stations…' : `Nothing matches “${query}”.`}</p>}</div>}
        </div>}
        <div className="bs-top-actions">
          {usingMockData && operational && <div className="bs-anchor" data-menu><button type="button" className="bs-mock" onClick={() => toggle('mock')} aria-expanded={menu === 'mock'} title="The dashboard shows sample data, not real equipment">Mock data <Icon name="down" size={12}/></button>
            {menu === 'mock' && <div className="bs-pop"><div className="bs-pop-title">Preview a situation</div>{SCENARIOS.map(([key, label]) => <button type="button" key={key} aria-pressed={current === key} onClick={() => pickScenario(key)}>{label}{current === key && <Icon name="right" size={14}/>}</button>)}</div>}</div>}
          {operational && (alerts ? <div className="bs-anchor" data-menu><button type="button" className="bs-icon-button" onClick={() => toggle('alerts')} aria-label={`Alerts, ${alerts.data ? `${active.length} active` : 'not available'}`} aria-expanded={menu === 'alerts'}><Icon name="bell"/>{active.length > 0 && <i className="bs-count">{active.length}</i>}</button>
            {menu === 'alerts' && <div className="bs-pop bs-alert-pop"><div className="bs-pop-title">Active alerts</div>{alerts.data === null ? (alerts.loading ? <p>Loading alerts…</p> : <ErrorState error={alerts.error} title="Alerts not available" onRetry={alerts.retry}/>) : active.length ? active.map((alert) => <div className={`bs-alert is-${alert.severity}`} key={alert.id}><b>{alert.title}</b><small>{[alert.detail, ago(alert.createdAt)].filter(Boolean).join(' · ')}</small></div>) : <p>No active alerts.</p>}</div>}</div>
            : <Link className="bs-icon-button" to="/alerts" aria-label="Alerts"><Icon name="bell"/></Link>)}
          <button type="button" className="bs-icon-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Use the light theme' : 'Use the dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}><Icon name="contrast" size={20}/></button>
          <div className="bs-anchor" data-menu><button type="button" className="bs-avatar" onClick={() => toggle('user')} aria-label="Account" aria-expanded={menu === 'user'}>{(user.username || '?').charAt(0).toUpperCase()}</button>
            {menu === 'user' && <div className="bs-pop"><div className="bs-account"><span className="bs-avatar" aria-hidden="true">{(user.username || '?').charAt(0).toUpperCase()}</span><span><b>{user.username}</b><small>{roleLabel(user.role)}{user.email ? ` · ${user.email}` : ''}</small></span></div><hr/>
              {operational && <><Link to="/cameras">Camera records</Link><Link to="/analytics">Analytics</Link></>}{admin && <><Link to="/reports">Reports</Link><Link to="/settings">Settings</Link></>}{(operational || admin) && <hr/>}
              <button type="button" onClick={signOut} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}<Icon name="logout" size={17}/></button></div>}</div>
        </div>
      </header>
      <main className="bs-main">{children}</main>
      {footer && <footer className="bs-foot">{footer}</footer>}
    </div>
  </div>;
}
