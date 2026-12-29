import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { can, roleLabel } from '../auth/roles.js';
import { printReport } from '../desktop.js';
import { formatDate, formatDateTime } from '../settings/workspace.js';
import { DataTable, Resource, Stat, Status, ago, useScope } from '../components/station/parts.jsx';
import { dayOf, sightings } from '../components/station/sightings.js';
import { RecordPage, RecordState, useRecords } from '../components/station/records.jsx';
import { useResource } from '../hooks/useResource.js';
import { stationSource } from '../services/stations/index.js';

const NO_FILTERS = { species: '', from: '', to: '' };

/** Analytics and reports on one page: charts of the detection records, which Executive and Forest Admins can also print as a report. */
export default function Analytics({ user, onLogout }) {
  const report = can(user, 'reports');
  const [filters, setFilters] = useState(NO_FILTERS);
  const { scenario } = useScope();
  // The same events as Events & history, so every page counts the same detections.
  const events = useRecords(`analytics-events:${scenario}`, stationSource.getEvents);
  const records = { ...events, data: useMemo(() => events.data && sightings(events.data, filters), [events.data, filters]) };
  const rows = records.data || [], filter = (name) => (event) => setFilters({ ...filters, [name]: event.target.value });

  const bySpecies = useMemo(() => {
    const counts = {};
    rows.forEach((row) => { const name = row.species || 'Unknown'; counts[name] = (counts[name] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([species, count]) => ({ species, count }));
  }, [rows]);
  // Records without a valid time are left out of the per-day chart instead of breaking the page.
  const byDay = useMemo(() => {
    const counts = {};
    rows.forEach((row) => { const day = dayOf(row.at); if (day) counts[day] = (counts[day] || 0) + 1; });
    return Object.entries(counts).sort().map(([day, count]) => ({ day, count }));
  }, [rows]);
  const scored = rows.filter((row) => typeof row.confidence === 'number');
  const average = scored.length ? (scored.reduce((sum, row) => sum + row.confidence, 0) / scored.length).toFixed(1) : null;
  const figures = { ...records, data: records.data && { count: rows.length, species: bySpecies.length, average, top: bySpecies[0] } };
  const filtered = Object.values(filters).some(Boolean);
  const chart = (title, body) => <section className="bs-panel"><div className="bs-panel-head"><h2>{title}</h2></div>
    <RecordState records={records} what="Detections" empty={filtered ? ['Nothing in this selection', 'Change or clear the filters.'] : ['No detections yet', 'Charts appear once detections are recorded.']}>{() => <div className="bs-chart"><ResponsiveContainer width="100%" height={270}>{body}</ResponsiveContainer></div>}</RecordState></section>;

  return <RecordPage user={user} onLogout={onLogout} page="analytics" title={report ? 'Analytics & reports' : 'Analytics'}
    sub={report ? 'Animal detections and the electric fence, by day and by station. Choose a period and print it as a report.' : 'Animal detections and the electric fence, by day and by station.'}
    side={report && records.data && <button type="button" className="bs-button no-print" onClick={printReport}>Print report</button>}>
    {report && <header className="bs-print-head print-only">
      <h1>Wildlife report</h1>
      <dl><div><dt>Forests</dt><dd>{(user.forests || []).join(', ') || 'All forests'}</dd></div>
        <div><dt>Period</dt><dd>{filters.from || filters.to ? `${filters.from || 'first record'} to ${filters.to || 'today'}` : 'All records'}</dd></div>
        <div><dt>Species</dt><dd>{filters.species || 'All species'}</dd></div>
        <div><dt>Printed</dt><dd>{formatDateTime(new Date().toISOString())} by {user.username} ({roleLabel(user.role, user.forests)})</dd></div></dl>
    </header>}
    <section className="bs-panel no-print"><div className="bs-panel-head"><h2>Selection</h2></div><div className="bs-filters is-three">
      <label>Species<input type="search" value={filters.species} onChange={filter('species')} placeholder="All species"/></label>
      <label>From<input type="date" value={filters.from} onChange={filter('from')}/></label>
      <label>To<input type="date" value={filters.to} onChange={filter('to')}/></label>
      <button type="button" className="bs-button no-print" onClick={() => setFilters(NO_FILTERS)} disabled={!filtered}>Clear</button>
    </div></section>
    <div className="bs-stats">
      <Stat art="detections-today" resource={figures} label="Detections" value={(data) => data.count} note={() => (filtered ? 'In this selection' : 'All records')}/>
      <Stat icon="paw" resource={figures} label="Species" value={(data) => data.species} note={(data) => (data.top ? `Most often: ${data.top.species}` : 'None yet')}/>
      <Stat icon="gauge" tone={(data) => (data.average === null ? 'muted' : data.average >= 80 ? 'ok' : 'warn')} resource={figures} label="Average confidence" value={(data) => (data.average === null ? null : `${data.average}%`)} note={() => 'Of the detection model'}/>
    </div>
    <div className="bs-grid-2">
      {chart('Detections per species', <BarChart data={bySpecies} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="species" tickLine={false}/><YAxis allowDecimals={false} tickLine={false}/><Tooltip/><Bar dataKey="count" name="Detections" fill="var(--primary)" isAnimationActive={false} radius={[6, 6, 0, 0]} maxBarSize={44}/></BarChart>)}
      {chart('Detections per day', <LineChart data={byDay} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="day" tickLine={false} tickFormatter={dayWords}/><YAxis allowDecimals={false} tickLine={false}/><Tooltip labelFormatter={dayWords}/><Line type="monotone" dataKey="count" name="Detections" stroke="var(--primary)" isAnimationActive={false} strokeWidth={2.5} dot={{ r: 3 }}/></LineChart>)}
    </div>
    <FenceAnalytics events={events} from={filters.from} to={filters.to}/>
  </RecordPage>;
}

const dayWords = (day) => formatDate(`${day}T12:00:00`);
const KINDS = { 'fence-breach': 'Wire breaks', 'fence-touch': 'Animal touches' };

/**
 * Fence analytics (SRS FR-FEN): wire breaks and animal touches from the events log, within the chosen dates, and each
 * fence station's power now. Station data comes from the same source as the station pages (sample data until the API).
 */
function FenceAnalytics({ events, from, to }) {
  const { scenario } = useScope();
  // Current power of every fence station; an offline station has no fresh reading.
  const power = useResource(`analytics-fence-power:${scenario}`, async (options) => {
    const stations = (await stationSource.listStations(options)).filter((station) => station.products.includes('fence'));
    return Promise.all(stations.map(async (station) => ({ station, fence: station.status === 'offline' ? null : await stationSource.getFence(station.id, options).catch(() => null) })));
  });

  const rows = useMemo(() => (events.data || []).filter((row) => KINDS[row.kind])
    .filter((row) => { const day = dayOf(row.at); return day && (!from || day >= from) && (!to || day <= to); }), [events.data, from, to]);
  const byDay = useMemo(() => {
    const days = {};
    rows.forEach((row) => { const day = dayOf(row.at); days[day] = days[day] || { day, 'Wire breaks': 0, 'Animal touches': 0 }; days[day][KINDS[row.kind]] += 1; });
    return Object.values(days).sort((a, b) => a.day.localeCompare(b.day));
  }, [rows]);
  const breaks = rows.filter((row) => row.kind === 'fence-breach'), distances = breaks.map((row) => row.breakDistanceM).filter((value) => typeof value === 'number');
  const figures = { ...events, data: events.data && { breaks: breaks.length, touches: rows.length - breaks.length, distance: distances.length ? Math.round(distances.reduce((a, b) => a + b, 0) / distances.length) : null } };
  const stations = power.data || [], live = stations.filter((row) => row.fence);
  const powerFigure = { ...power, data: power.data && { live: live.length, all: stations.length } };
  const perStation = stations.map(({ station, fence }) => {
    const mine = rows.filter((row) => row.stationId === station.id);
    return { station, fence, breaks: mine.filter((row) => row.kind === 'fence-breach').length, touches: mine.filter((row) => row.kind === 'fence-touch').length, last: mine[0]?.at || null };
  });
  const chartData = live.map(({ station, fence }) => ({ station: station.id, Outgoing: fence.outgoingKv, Return: fence.returnKv }));
  const filtered = Boolean(from || to);

  return <>
    <h2 className="bs-section-title">Electric fence</h2>
    <div className="bs-stats">
      <Stat icon="fence" resource={figures} label="Wire breaks" tone={(data) => (data.breaks ? 'bad' : 'ok')} value={(data) => data.breaks} note={() => (filtered ? 'In this selection' : 'Last 14 days')}/>
      <Stat icon="paw" resource={figures} label="Animal touches" tone="warn" value={(data) => data.touches} note={() => 'Animals that touched the wire'}/>
      <Stat icon="map" resource={figures} label="Average break distance" value={(data) => (data.distance === null ? null : `${data.distance} m`)} note={() => 'From the base station'}/>
      <Stat icon="bolt" resource={powerFigure} label="Fence stations reporting" tone={(data) => (data.live === data.all ? 'ok' : 'warn')} value={(data) => `${data.live} of ${data.all}`} note={() => 'With a power reading now'}/>
    </div>
    <div className="bs-grid-2">
      <section className="bs-panel"><div className="bs-panel-head"><h2>Fence events per day</h2></div>
        <Resource resource={events} what="Fence events" isEmpty={() => !byDay.length} empty={{ title: filtered ? 'Nothing in this selection' : 'No fence events', hint: filtered ? 'Change or clear the dates.' : 'Wire breaks and animal touches will appear here.' }}>
          {() => <div className="bs-chart"><ResponsiveContainer width="100%" height={270}><BarChart data={byDay} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="day" tickLine={false} tickFormatter={dayWords}/><YAxis allowDecimals={false} tickLine={false}/><Tooltip labelFormatter={dayWords}/><Legend/>
            <Bar dataKey="Wire breaks" stackId="fence" fill="var(--bad)" isAnimationActive={false} maxBarSize={44}/><Bar dataKey="Animal touches" stackId="fence" fill="var(--warn)" isAnimationActive={false} radius={[6, 6, 0, 0]} maxBarSize={44}/></BarChart></ResponsiveContainer></div>}
        </Resource></section>
      <section className="bs-panel"><div className="bs-panel-head"><h2>Fence power now</h2><span className="is-muted">kV, outgoing and return</span></div>
        <Resource resource={power} what="Fence power" isEmpty={() => !chartData.length} empty={{ title: 'No power readings', hint: 'Fence stations report their power when online.' }}>
          {() => <div className="bs-chart"><ResponsiveContainer width="100%" height={270}><BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="station" tickLine={false}/><YAxis tickLine={false} domain={[0, 10]}/><Tooltip formatter={(value) => `${value} kV`}/><Legend/>
            <Bar dataKey="Outgoing" fill="var(--primary)" isAnimationActive={false} radius={[6, 6, 0, 0]} maxBarSize={36}/><Bar dataKey="Return" fill="var(--ok)" isAnimationActive={false} radius={[6, 6, 0, 0]} maxBarSize={36}/></BarChart></ResponsiveContainer></div>}
        </Resource></section>
    </div>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Fence by station</h2></div>
      <Resource resource={power} what="Fence stations" isEmpty={() => !perStation.length} empty={{ title: 'No fence stations', hint: 'Stations with Zovive Fence will appear here.' }}>
        {() => <DataTable><thead><tr><th>Base station</th><th>Forest</th><th>Power now</th><th>Wire</th><th>Wire breaks</th><th>Animal touches</th><th>Last fence event</th></tr></thead>
          <tbody>{perStation.map(({ station, fence, breaks: b, touches, last }) => <tr key={station.id}>
            <td><b>{station.id}</b></td><td>{station.forestName || '—'}</td>
            <td>{fence ? `${fence.outgoingKv ?? '—'} kV out · ${fence.returnKv ?? '—'} kV back` : 'No reading (offline)'}</td>
            <td>{!fence ? <Status tone="muted">Unknown</Status> : fence.breakDistanceM != null ? <Status tone="bad">Broken at {fence.breakDistanceM} m</Status> : <Status tone="ok">Whole</Status>}</td>
            <td>{b}</td><td>{touches}</td><td>{last ? ago(last) : '—'}</td></tr>)}</tbody></DataTable>}
      </Resource></section>
  </>;
}
