import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { can } from '../auth/roles.js';
import { Stat } from '../components/station/parts.jsx';
import { RecordPage, RecordState, useRecords } from '../components/station/records.jsx';

const NO_FILTERS = { species: '', from: '', to: '' };

/** Analytics and reports on one page: charts of the detection records, which Executive and Forest Admins can also print as a report. */
export default function Analytics({ user, onLogout }) {
  const report = can(user, 'reports');
  const [filters, setFilters] = useState(NO_FILTERS);
  const records = useRecords(`analytics:${JSON.stringify(filters)}`, () => api.detections(filters));
  const rows = records.data || [], filter = (name) => (event) => setFilters({ ...filters, [name]: event.target.value });

  const bySpecies = useMemo(() => {
    const counts = {};
    rows.forEach((row) => { const name = row.species || 'Unknown'; counts[name] = (counts[name] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([species, count]) => ({ species, count }));
  }, [rows]);
  // Records without a valid time are left out of the per-day chart instead of breaking the page.
  const byDay = useMemo(() => {
    const counts = {};
    rows.forEach((row) => { const day = typeof row.detectedAt === 'string' ? row.detectedAt.slice(0, 10) : ''; if (/^\d{4}-\d{2}-\d{2}$/.test(day)) counts[day] = (counts[day] || 0) + 1; });
    return Object.entries(counts).sort().map(([day, count]) => ({ day, count }));
  }, [rows]);
  const scored = rows.filter((row) => typeof row.confidence === 'number');
  const average = scored.length ? (scored.reduce((sum, row) => sum + row.confidence, 0) / scored.length).toFixed(1) : null;
  const figures = { ...records, data: records.data && { count: rows.length, species: bySpecies.length, average, top: bySpecies[0] } };
  const filtered = Object.values(filters).some(Boolean);
  const chart = (title, body) => <section className="bs-panel"><div className="bs-panel-head"><h2>{title}</h2></div>
    <RecordState records={records} what="Detections" empty={filtered ? ['Nothing in this selection', 'Change or clear the filters.'] : ['No detections yet', 'Charts appear once detections are recorded.']}>{() => <div className="bs-chart"><ResponsiveContainer width="100%" height={270}>{body}</ResponsiveContainer></div>}</RecordState></section>;

  return <RecordPage user={user} onLogout={onLogout} page="analytics" title={report ? 'Analytics & reports' : 'Analytics'}
    sub={report ? 'How often animals are detected, by species and by day. Choose a period and print it as a report.' : 'How often animals are detected, by species and by day.'}
    side={report && records.data && <button type="button" className="bs-button no-print" onClick={() => window.print()}>Print report</button>}>
    <section className="bs-panel"><div className="bs-panel-head"><h2>Selection</h2></div><div className="bs-filters is-three">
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
      {chart('Detections per species', <BarChart data={bySpecies} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="species" tickLine={false}/><YAxis allowDecimals={false} tickLine={false}/><Tooltip/><Bar dataKey="count" name="Detections" isAnimationActive={false} radius={[6, 6, 0, 0]} maxBarSize={44}/></BarChart>)}
      {chart('Detections per day', <LineChart data={byDay} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="day" tickLine={false}/><YAxis allowDecimals={false} tickLine={false}/><Tooltip/><Line type="monotone" dataKey="count" name="Detections" isAnimationActive={false} strokeWidth={2.5} dot={{ r: 3 }}/></LineChart>)}
    </div>
  </RecordPage>;
}
