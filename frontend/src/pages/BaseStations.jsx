import { Link, useSearchParams } from 'react-router-dom';
import { useWorkspaceReady } from '../auth/entry.jsx';
import { can } from '../auth/roles.js';
import { STATION_APP } from '../build.js';
import ConsoleShell from '../components/station/ConsoleShell.jsx';
import { CertificateStatus, OnboardingPanel, REGISTRATION, RegistrationStatus, SampleChip, StationDetails } from '../components/station/fleet.jsx';
import Icon from '../components/station/Icon.jsx';
import { DataTable, EmptyState, ErrorState, PageHead, Resource, Signal, Stat, StationStatus, ago, useScope } from '../components/station/parts.jsx';
import { useResource } from '../hooks/useResource.js';
import { POLL_MS, setViewer, stationSource } from '../services/stations/index.js';

/**
 * Base stations and fleet provisioning (SRS FR-DEV-001 to 016, FR-REG-001, 002): the inventory with registration and
 * certificate status, and a details view (?station=ID) with the connected devices and their lifecycle actions. In the
 * station application the details view also shows local device onboarding.
 */
export default function BaseStations({ user, onLogout }) {
  const company = can(user, 'company');
  setViewer(user);
  const { scenario, link, stationLink } = useScope(), [params, setParams] = useSearchParams();
  const stations = useResource(`stations:${scenario}`, stationSource.listStations, POLL_MS);
  const devices = useResource(`devices:${scenario}`, stationSource.listDevices, POLL_MS);
  useWorkspaceReady(Boolean(stations.data || stations.error), !stations.error);
  // The filters and the open station live in the address, so Back and shared links keep them.
  const filter = (name) => params.get(name) || '';
  const set = (name, value) => setParams((old) => { const next = new URLSearchParams(old); if (value) next.set(name, value); else next.delete(name); return next; }, { replace: name !== 'station' });
  const clear = () => setParams(scenario ? { scenario } : {}, { replace: true });
  const rows = stations.data || [], words = filter('q').trim().toLowerCase();
  const forests = [...new Map(rows.filter((row) => row.forestId).map((row) => [row.forestId, row.forestName || row.forestId]))];
  const shown = rows.filter((row) => (!words || [row.id, row.name, row.forestName].join(' ').toLowerCase().includes(words)) && (!filter('product') || row.products.includes(filter('product')))
    && (!filter('forest') || row.forestId === filter('forest')) && (!filter('status') || row.status === filter('status')) && (!filter('registration') || row.registration?.status === filter('registration')));
  const nodes = (id, product) => (devices.data || []).filter((row) => row.stationId === id && row.product === product && ['active', 'blocked', 'new'].includes(row.registry));
  const figures = { ...stations, data: stations.data && {
    total: rows.length, online: rows.filter((row) => row.status === 'online').length, offline: rows.filter((row) => row.status === 'offline').length,
    pending: rows.filter((row) => ['pending', 'failed'].includes(row.registration?.status)).length } };

  const title = company ? 'All base stations' : 'My base stations', openId = filter('station');
  const open = rows.find((row) => row.id === openId);
  const crumbs = open ? [['Dashboard', link('/')], [title, link('/stations')], [open.name || open.id]] : [['Dashboard', link('/')], [title]];
  return <ConsoleShell user={user} onLogout={onLogout} page="stations" crumbs={crumbs} searchItems={rows.map((row) => ({ key: row.id, title: row.name || row.id, detail: [row.id, row.forestName].filter(Boolean).join(' · '), to: stationLink(row.id) }))}>
    <PageHead title={open ? open.name || open.id : title} sub={open ? `${open.id} · ${open.forestName || 'No forest assigned'}` : 'Every base station you can see: its forest, registration, certificate, connected nodes and connection.'}>
      {open ? <StationStatus status={open.status} chip/> : stations.data && <span className={`bs-chip is-${figures.data.online === rows.length ? 'ok' : 'warn'}`}>{figures.data.online} of {rows.length} online</span>}</PageHead>

    {openId ? (open ? <StationDetails user={user} station={open} devices={devices} onBack={() => set('station', '')}>{STATION_APP && <OnboardingPanel stationId={open.id}/>}</StationDetails>
      : stations.data ? <section className="bs-panel"><EmptyState guide title="Base station not found" hint="It may have been retired, or it is not in your forests."/><div className="bs-state-actions bs-clear"><button type="button" className="bs-button" onClick={() => set('station', '')}>All base stations</button></div></section>
      : stations.error ? <section className="bs-panel"><ErrorState error={stations.error} onRetry={stations.retry}/></section> : <section className="bs-panel"><p className="bs-settings-note" role="status">Loading…</p></section>)
    : <>
      <div className="bs-stats">
        <Stat icon="station" resource={figures} label="Total stations" value={(data) => data.total} note={() => (company ? 'In every forest' : 'In your forests')}/>
        <Stat icon="pulse" tone="ok" resource={figures} label="Online" value={(data) => data.online} note={(data) => (data.total ? `${Math.round((data.online / data.total) * 100)}% of stations` : 'No stations')}/>
        <Stat icon="alert" tone={(data) => (data.offline ? 'bad' : 'ok')} resource={figures} label="Offline" value={(data) => data.offline} note={(data) => (data.offline ? 'Not reporting now' : 'All reporting')}/>
        <Stat icon="clock" tone={(data) => (data.pending ? 'warn' : 'ok')} resource={figures} label="Pending registration" value={(data) => data.pending} note={(data) => (data.pending ? 'Waiting for the cloud' : 'All registered')}/>
      </div>
      <section className="bs-panel"><div className="bs-panel-head"><h2>Base station inventory</h2><SampleChip/>{stations.data && <span className="is-muted" role="status">Showing {shown.length} of {rows.length}</span>}</div>
        {rows.length > 0 && <div className="bs-filters bs-fleet-filters">
          <label>Search<input type="search" value={filter('q')} onChange={(event) => set('q', event.target.value)} placeholder="Name, ID or forest"/></label>
          <label>Product<select value={filter('product')} onChange={(event) => set('product', event.target.value)}><option value="">All products</option><option value="vision">Zovive Vision</option><option value="fence">Zovive Fence</option></select></label>
          <label>Forest<select value={filter('forest')} onChange={(event) => set('forest', event.target.value)}><option value="">All forests</option>{forests.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Status<select value={filter('status')} onChange={(event) => set('status', event.target.value)}><option value="">Any status</option><option value="online">Online</option><option value="offline">Offline</option><option value="unknown">Unknown</option></select></label>
          <label>Registration<select value={filter('registration')} onChange={(event) => set('registration', event.target.value)}><option value="">Any registration</option>{Object.entries(REGISTRATION).filter(([key]) => key !== 'unknown').map(([key, [word]]) => <option key={key} value={key}>{word}</option>)}</select></label>
        </div>}
        <Resource resource={stations} guide what="Base stations" empty={{ title: 'No base stations yet', hint: 'Base stations you can access will appear here.' }}>{() => (shown.length ? <DataTable className="bs-fleet-table">
          <thead><tr><th>Base station</th><th>Forest</th><th>Registration</th><th>Certificate</th><th>Connected nodes</th><th>Status</th><th aria-label="Open"/></tr></thead>
          <tbody>{shown.map((row) => { const vision = nodes(row.id, 'vision'), fence = nodes(row.id, 'fence'), on = (list) => list.filter((item) => item.connection === 'connected').length;
            return <tr key={row.id}>
              <td><button type="button" className="bs-link-button" onClick={() => set('station', row.id)}><b>{row.name || row.id}</b></button><small>{row.id}</small></td>
              <td>{row.forestName || <span className="is-muted">Not assigned</span>}</td>
              <td><RegistrationStatus status={row.registration?.status}/></td>
              <td><CertificateStatus status={row.registration?.certificate?.status} expiresAt={row.registration?.certificate?.expiresAt}/></td>
              <td>{devices.data ? <span className="bs-node-counts">{row.products.includes('vision') && <small>Vision {on(vision)}/{vision.length}</small>}{row.products.includes('fence') && <small>Fence {on(fence)}/{fence.length}</small>}</span> : '…'}</td>
              <td><StationStatus status={row.status}/><small>Last seen: {ago(row.lastSyncAt) || 'not available'}</small><Signal level={row.signal}/></td>
              <td><span className="bs-row-actions bs-fleet-actions"><button type="button" className="bs-button is-small" aria-label={`Details, ${row.name || row.id}`} onClick={() => set('station', row.id)}>Details</button>
                {row.registration?.status !== 'pending' && <>{row.products.includes('vision') && <Link className="bs-button is-small" aria-label={`Open Vision, ${row.name || row.id}`} to={stationLink(row.id, { view: 'vision' })}><Icon name="eye" size={15}/>Open Vision</Link>}
                  {row.products.includes('fence') && <Link className="bs-button is-small" aria-label={`Open Fence, ${row.name || row.id}`} to={stationLink(row.id, { view: 'fence' })}><Icon name="fence" size={15}/>Open Fence</Link>}</>}</span></td>
            </tr>; })}</tbody></DataTable>
          : <div><EmptyState title="No station matches" hint="Change the search or the filters."/><div className="bs-state-actions bs-clear"><button type="button" className="bs-button" onClick={clear}>Clear filters</button></div></div>)}</Resource>
      </section>
    </>}
  </ConsoleShell>;
}
