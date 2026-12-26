import { useState } from 'react';
import { recordActivity } from '../../api.js';
import { explain } from '../../services/stations/errors.js';
import { stationSource } from '../../services/stations/index.js';
import { useResource } from '../../hooks/useResource.js';
import { useAsk } from './dialog.jsx';
import { Resource } from './parts.jsx';

const BLANK = { name: '', region: '' };

/**
 * FR-FOR-001 and FR-USR-020: the Executive Admin creates and edits forests and decides which forest each base station
 * belongs to. Forest Admins and Rangers are then assigned to these forests on the Users page.
 */
export default function ForestManager({ stations, scenario, onChanged }) {
  const forests = useResource(`manage-forests:${scenario}`, stationSource.getForests);
  const [form, setForm] = useState(BLANK), [editing, setEditing] = useState(null), [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  const rows = stations.data || [];
  const done = (text) => { setMessage({ ok: true, text }); forests.retry(); onChanged(); };
  const run = async (work) => { setBusy(true); setMessage(null); try { await work(); } catch (error) { setMessage({ ok: false, text: explain(error) }); } finally { setBusy(false); } };

  const create = (event) => { event.preventDefault(); if (!form.name.trim()) return; run(async () => {
    const forest = await stationSource.createForest({ name: form.name.trim(), region: form.region.trim() });
    recordActivity({ action: 'FOREST_CREATED', forest: forest.id, target: forest.id, details: `Created forest ${forest.name}${forest.region ? ` (${forest.region})` : ''}` });
    setForm(BLANK); done(`${forest.name} created. Assign base stations and people to it.`);
  }); };
  const rename = (event, forest) => { event.preventDefault(); if (!editing.name.trim()) return; run(async () => {
    await stationSource.updateForest(forest.id, { name: editing.name.trim(), region: editing.region.trim() });
    recordActivity({ action: 'FOREST_UPDATED', forest: forest.id, target: forest.id, details: `Forest ${forest.name} → ${editing.name.trim()}${editing.region.trim() !== (forest.region || '') ? `, region ${forest.region || 'none'} → ${editing.region.trim() || 'none'}` : ''}` });
    setEditing(null); done('Forest saved.');
  }); };
  const [ask, question] = useAsk();
  const move = async (station, forestId) => {
    const target = forests.data.find((forest) => forest.id === forestId), name = `${station.name || station.id} to ${target?.name || forestId}`;
    if (await ask({ title: `Move ${station.name || station.id}?`, text: `Move ${name}? People of the old forest lose access to it.`, confirm: 'Move', danger: false })) sendMove(station, forestId, target);
  };
  const sendMove = (station, forestId, target) => run(async () => {
    await stationSource.moveStation(station.id, forestId);
    recordActivity({ action: 'STATION_FOREST_CHANGED', forest: forestId, target: station.id, details: `Moved ${station.id} from ${station.forestName || station.forestId} to ${target?.name || forestId}` });
    done(`${station.name || station.id} now belongs to ${target?.name || forestId}.`);
  });

  return <section className="bs-panel" id="manage-forests"><div className="bs-panel-head"><h2>Manage forests</h2></div>{question}
    {message && <div className={`bs-feedback ${message.ok ? '' : 'is-error'}`} role={message.ok ? 'status' : 'alert'}>{message.text}</div>}
    <form className="bs-form" onSubmit={create}>
      <label>New forest name<input value={form.name} maxLength="80" onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Sample Forest D"/></label>
      <label>Region<input value={form.region} maxLength="80" onChange={(event) => setForm({ ...form, region: event.target.value })} placeholder="Optional"/></label>
      <div className="bs-form-actions"><button type="submit" className="bs-button is-primary" disabled={busy || !form.name.trim()}>Create forest</button></div>
    </form>
    <Resource resource={forests} what="Forests" empty={{ title: 'No forests yet', hint: 'Create the first one above.' }}>{(list) => <ul className="bs-forest-admin">{list.map((forest) => <li key={forest.id}>
      {editing?.id === forest.id ? <form className="bs-inline-form" onSubmit={(event) => rename(event, forest)}>
        <label>Name<input value={editing.name} maxLength="80" onChange={(event) => setEditing({ ...editing, name: event.target.value })} autoFocus/></label>
        <label>Region<input value={editing.region} maxLength="80" onChange={(event) => setEditing({ ...editing, region: event.target.value })}/></label>
        <button type="submit" className="bs-button is-small is-primary" disabled={busy || !editing.name.trim()}>Save</button><button type="button" className="bs-button is-small" onClick={() => setEditing(null)}>Cancel</button></form>
        : <div className="bs-forest-head"><span><b>{forest.name}</b><small>{[forest.id, forest.region].filter(Boolean).join(' · ')}</small></span><button type="button" className="bs-button is-small" aria-label={`Edit ${forest.name}`} onClick={() => setEditing({ id: forest.id, name: forest.name || '', region: forest.region || '' })}>Edit</button></div>}
      <ul>{rows.filter((station) => station.forestId === forest.id).map((station) => <li key={station.id}><span>{station.name || station.id}<small>{station.id}</small></span>
        <label><span className="bs-sr">Forest of {station.id}</span><select value={forest.id} disabled={busy} onChange={(event) => move(station, event.target.value)}>{list.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label></li>)}
        {!rows.some((station) => station.forestId === forest.id) && <li className="is-muted">No base stations yet. Move one here from another forest.</li>}</ul>
    </li>)}</ul>}</Resource>
  </section>;
}
