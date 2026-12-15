import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usingMockData } from '../../services/stations/index.js';
import { SCENARIOS, currentScenario } from '../../services/stations/mockSource.js';
import Icon from './Icon.jsx';
import { ErrorState, PRODUCT_NAMES, ago } from './parts.jsx';
import './station.css';

const THEME_KEY = 'zovive.theme';
const savedTheme = () => { try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };

/** Sidebar and top bar. `products`/`view`/`onView` are only given on a station's dashboard. */
export default function ConsoleShell({ user, onLogout, products = [], view = 'all', onView, alerts, searchItems = [], dashboardPath = '/', children }) {
  const navigate = useNavigate(), location = useLocation(), root = useRef(null);
  const [theme, setTheme] = useState(savedTheme), [menu, setMenu] = useState(''), [navOpen, setNavOpen] = useState(false);
  const [query, setQuery] = useState(''), [signingOut, setSigningOut] = useState(false);
  const toggle = (name) => setMenu((open) => (open === name ? '' : name));

  useEffect(() => { try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage unavailable */ } }, [theme]);
  useEffect(() => {
    const outside = (event) => { if (!event.target.closest?.('[data-menu]')) setMenu(''); };
    const escape = (event) => { if (event.key === 'Escape') { setMenu(''); setNavOpen(false); } };
    document.addEventListener('mousedown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, []);

  const jump = (id) => { setNavOpen(false); setMenu(''); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const signOut = () => { if (!signingOut) { setSigningOut(true); onLogout(); } };
  const pickScenario = (value) => { setMenu(''); navigate({ pathname: location.pathname, search: value === 'normal' ? '' : `?scenario=${value}` }); };
  const words = query.trim().toLowerCase();
  const results = words ? searchItems.filter((item) => `${item.title} ${item.detail}`.toLowerCase().includes(words)).slice(0, 8) : [];
  const choose = (item) => { setQuery(''); setMenu(''); if (item.to) navigate({ pathname: item.to, search: location.search }); else jump(item.section); };
  const active = alerts?.data?.filter((alert) => alert.active) || [];
  const scenario = currentScenario();
  const onStation = Boolean(onView), both = products.length > 1;
  const viewName = both && view === 'all' ? 'Vision + Fence' : PRODUCT_NAMES[view === 'all' ? products[0] : view];

  return <div className="bs-app" data-theme={theme} ref={root}>
    <header className="bs-top">
      <button type="button" className="bs-icon-button bs-menu-button" onClick={() => setNavOpen((open) => !open)} aria-label="Menu" aria-expanded={navOpen}><Icon name="menu"/></button>
      <Link to="/" className="bs-brand" aria-label="ZOVIVE Admin dashboard"><svg viewBox="0 0 40 44" aria-hidden="true"><path d="M1 1h38v11L18 32h21v11H1V32l21-20H1Z"/></svg><span><b>ZOVIVE</b><small>{user.role === 'ADMIN' ? 'ADMIN' : 'OFFICER'}</small></span></Link>
      <span className="bs-tagline">Wildlife Protection. Smarter Together.</span>
      <div className="bs-search" data-menu><Icon name="search" size={20}/><input type="search" aria-label="Search" value={query} onChange={(event) => { setQuery(event.target.value); setMenu('search'); }} onFocus={() => setMenu('search')} onKeyDown={(event) => { if (event.key === 'Enter' && results[0]) choose(results[0]); }} placeholder={onStation ? 'Search cameras, nodes, detections…' : 'Search base stations…'}/>
        {menu === 'search' && words && <div className="bs-pop bs-search-pop">{results.map((item) => <button type="button" key={item.key} onClick={() => choose(item)}><b>{item.title}</b><small>{item.detail}</small></button>)}{!results.length && <p>Nothing matches “{query}”.</p>}</div>}
      </div>
      <div className="bs-top-actions">
        {usingMockData && <div className="bs-anchor" data-menu><button type="button" className="bs-mock" onClick={() => toggle('mock')} aria-expanded={menu === 'mock'}>Mock data <Icon name="down" size={12}/></button>
          {menu === 'mock' && <div className="bs-pop"><p>Preview a situation</p>{SCENARIOS.map(([key, label]) => <button type="button" key={key} aria-pressed={scenario === key} onClick={() => pickScenario(key)}>{label}{scenario === key && ' ✓'}</button>)}</div>}</div>}
        {alerts && <div className="bs-anchor" data-menu><button type="button" className="bs-icon-button" onClick={() => toggle('alerts')} aria-label={`Alerts, ${alerts.data ? `${active.length} active` : 'not available'}`} aria-expanded={menu === 'alerts'}><Icon name="bell"/>{active.length > 0 && <i className="bs-count">{active.length}</i>}</button>
          {menu === 'alerts' && <div className="bs-pop bs-alert-pop">{alerts.data === null ? (alerts.loading ? <p>Loading alerts…</p> : <ErrorState error={alerts.error} title="Alerts not available" onRetry={alerts.retry}/>) : active.length ? active.map((alert) => <div className={`bs-alert is-${alert.severity}`} key={alert.id}><b>{alert.title}</b><small>{[alert.detail, ago(alert.createdAt)].filter(Boolean).join(' · ')}</small></div>) : <p>No active alerts.</p>}</div>}</div>}
        <button type="button" className="bs-theme" role="switch" aria-checked={theme === 'light'} aria-label="Light theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name="sun" size={18}/><Icon name="moon" size={18}/><i/></button>
        <div className="bs-anchor" data-menu><button type="button" className="bs-avatar" onClick={() => toggle('user')} aria-label="Account" aria-expanded={menu === 'user'}><Icon name="user"/></button>
          {menu === 'user' && <div className="bs-pop"><p><b>{user.username}</b><br/>{user.email}</p><Link to="/cameras">Camera records</Link><Link to="/analytics">Analytics</Link>{user.role === 'ADMIN' && <><Link to="/reports">Reports</Link><Link to="/settings">Settings</Link></>}<button type="button" onClick={signOut} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button></div>}</div>
      </div>
    </header>
    <aside className={`bs-side ${navOpen ? 'is-open' : ''}`}>
      {onStation && products.length > 0 && <div className="bs-anchor bs-product" data-menu>
        {both ? <button type="button" className="bs-product-button" onClick={() => toggle('product')} aria-expanded={menu === 'product'}><Icon name={view === 'fence' ? 'fence' : 'eye'} size={26}/><span>{viewName}</span><Icon name="down" size={16}/></button>
          : <div className="bs-product-button"><Icon name={products[0] === 'fence' ? 'fence' : 'eye'} size={26}/><span>{viewName}</span></div>}
        {menu === 'product' && <div className="bs-pop">{[['all', 'Vision + Fence'], ...products.map((key) => [key, PRODUCT_NAMES[key]])].map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => { onView(key); setMenu(''); }}>{label}{view === key && ' ✓'}</button>)}</div>}
      </div>}
      <nav aria-label="Main">
        <Link to={{ pathname: dashboardPath, search: location.search }} className={onStation ? 'is-active' : ''} aria-current={onStation ? 'page' : undefined} onClick={() => setNavOpen(false)}><Icon name="home" size={26}/>Dashboard</Link>
        <Link to="/live"><Icon name="play" size={26}/>Live View</Link>
        <Link to="/alerts"><Icon name="alert" size={26}/>Alerts</Link>
        <Link to="/detections"><Icon name="paw" size={26}/>Detections</Link>
        {onStation && <button type="button" onClick={() => jump('nodes')}><Icon name="nodes" size={26}/>Nodes</button>}
        {onStation && <button type="button" onClick={() => jump('map')}><Icon name="map" size={26}/>Map</button>}
        {onStation && <button type="button" onClick={() => jump('system')}><Icon name="pulse" size={26}/>System Health</button>}
      </nav>
      <div className="bs-side-foot"><Forest/><span>For Safer Tomorrows</span><button type="button" onClick={signOut} disabled={signingOut}><Icon name="logout" size={24}/>{signingOut ? 'Signing out…' : 'Logout'}</button></div>
    </aside>
    {navOpen && <button type="button" className="bs-scrim" aria-label="Close menu" onClick={() => setNavOpen(false)}/>}
    <main className="bs-main">{children}</main>
  </div>;
}

const pine = (x, base, h) => [0, 1, 2, 3].map((i) => { const top = base - h + i * h * 0.2, w = h * (0.1 + i * 0.055); return `M${x} ${top}l${w} ${h * 0.34}h${-2 * w}Z`; }).join('') + `M${x - 2} ${base - h * 0.2}h4v${h * 0.25}h-4Z`;
const Forest = () => <svg className="bs-forest" viewBox="0 0 250 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <path className="far" d="M0 120 45 80l35 25 50-60 45 50 30-20 45 45v80H0Z"/><path className="mid" d={[30, 70, 105, 160, 195, 228].map((x, i) => pine(x, 175, 70 + (i % 3) * 14)).join('')}/>
  <path className="near" d={pine(14, 195, 135) + pine(50, 198, 95) + pine(205, 198, 105) + pine(238, 195, 145) + 'M0 182q60-14 125-4t125-4v30H0Z'}/>
</svg>;
