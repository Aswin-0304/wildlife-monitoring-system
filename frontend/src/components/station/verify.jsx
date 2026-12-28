// Confirm and Wrong species in the live detections list (SRS FR-DET-006 to 008). Uses the station service's own
// reviewDetection. The server decides who may do it and writes the Audit Log entry itself.
import { useState } from 'react';
import { reviewsDetections } from '../../auth/roles.js';
import { stationSource } from '../../services/stations/index.js';
import { explain } from '../../services/stations/errors.js';
import { ConfirmDialog } from './dialog.jsx';

const SPECIES = ['Elephant', 'Tiger', 'Leopard', 'Gaur', 'Sambar deer', 'Spotted deer', 'Wild boar', 'Sloth bear', 'Dhole', 'Unidentified'];

export const showsVerify = reviewsDetections;

/** The two buttons of one detection; `done` is its review so far. onSaved gets the review the service answers with. */
export function VerifyActions({ item, done, onSaved }) {
  const [asking, setAsking] = useState(false), [species, setSpecies] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const what = `${item.species}, ${item.cameraId || 'unknown camera'}, ${item.stationId}`;
  const same = (name) => name.trim().toLowerCase() === String(item.species).toLowerCase();
  const send = async (action, chosen) => {
    setBusy(true); setProblem('');
    try {
      const saved = await stationSource.reviewDetection(item.stationId, item.id, { action, species: chosen });
      setAsking(false); onSaved(saved.review);
    } catch (error) { setProblem(explain(error)); }
    finally { setBusy(false); }
  };
  return <>
    <button type="button" className="bs-button is-small" aria-label={`Confirm ${what}`} disabled={busy || done?.status === 'confirmed'} onClick={() => send('confirm')}>Confirm</button>
    <button type="button" className="bs-button is-small" aria-label={`Wrong species: ${what}`} disabled={busy} onClick={() => { setSpecies(''); setProblem(''); setAsking(true); }}>Wrong species</button>
    {problem && !asking && <p className="bs-feedback is-error" role="alert">{problem}</p>}
    {asking && <ConfirmDialog title="Correct the species" confirmLabel="Save correction" danger={false} busy={busy} disabled={!species.trim() || same(species)} error={problem} onClose={() => setAsking(false)} onConfirm={() => send('correct', species.trim())}>
      <dl className="bs-correction"><div><dt>Predicted species</dt><dd>{item.species}</dd></div><div><dt>Confidence</dt><dd>{item.confidence === null ? 'Not available' : `${Math.round(item.confidence)}%`}</dd></div></dl>
      <label>Correct species<input value={species} maxLength="80" list="verify-species" required autoComplete="off" onChange={(event) => setSpecies(event.target.value)} placeholder="Choose or type"/></label>
      <datalist id="verify-species">{SPECIES.filter((name) => !same(name)).map((name) => <option key={name} value={name}/>)}</datalist>
    </ConfirmDialog>}
  </>;
}
