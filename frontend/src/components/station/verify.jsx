// Confirm and Wrong species in the live detections list (SRS FR-DET-006 to 008). Uses the station service's own
// reviewDetection and the existing Audit Log call; what is stored and who may do it is decided by those services.
import { useState } from 'react';
import { recordActivity } from '../../api.js';
import { allowed, roleOf } from '../../auth/roles.js';
import { STATION_APP } from '../../build.js';
import { stationSource } from '../../services/stations/index.js';
import { explain } from '../../services/stations/errors.js';
import { ConfirmDialog } from './dialog.jsx';

const SPECIES = ['Elephant', 'Tiger', 'Leopard', 'Gaur', 'Sambar deer', 'Spotted deer', 'Wild boar', 'Sloth bear', 'Dhole', 'Unidentified'];

/** Correcting a species is an administrator's task on the website, so the buttons are shown there only. */
export const showsVerify = (user) => !STATION_APP && allowed(user, 'verify') && roleOf(user) !== 'RANGER';

/** The two buttons of one detection that nobody has checked yet. onSaved gets the review the service answers with. */
export function VerifyActions({ item, forestId, onSaved }) {
  const [asking, setAsking] = useState(false), [species, setSpecies] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const camera = item.cameraId || 'a camera', what = `${item.species}, ${item.cameraId || 'unknown camera'}, ${item.stationId}`;
  const send = async (action, chosen) => {
    setBusy(true); setProblem('');
    try {
      const saved = await stationSource.reviewDetection(item.stationId, item.id, { action, species: chosen });
      recordActivity({ action: action === 'confirm' ? 'DETECTION_CONFIRMED' : 'DETECTION_CORRECTED', forest: forestId, target: item.id,
        details: action === 'confirm' ? `Confirmed ${item.species} on ${camera} at ${item.stationId}` : `Corrected ${item.species} to ${chosen} on ${camera} at ${item.stationId}` });
      setAsking(false); onSaved(saved.review);
    } catch (error) { setProblem(explain(error)); }
    finally { setBusy(false); }
  };
  return <>
    <button type="button" className="bs-button is-small" aria-label={`Confirm ${what}`} disabled={busy} onClick={() => send('confirm')}>Confirm</button>
    <button type="button" className="bs-button is-small" aria-label={`Wrong species: ${what}`} disabled={busy} onClick={() => { setSpecies(''); setProblem(''); setAsking(true); }}>Wrong species</button>
    {problem && !asking && <p className="bs-feedback is-error" role="alert">{problem}</p>}
    {asking && <ConfirmDialog title="Correct the species" confirmLabel="Save correction" danger={false} busy={busy} disabled={!species} error={problem} onClose={() => setAsking(false)} onConfirm={() => send('correct', species)}>
      <dl className="bs-correction"><div><dt>Predicted species</dt><dd>{item.species}</dd></div><div><dt>Confidence</dt><dd>{item.confidence === null ? 'Not available' : `${Math.round(item.confidence)}%`}</dd></div></dl>
      <label>Correct species<select value={species} onChange={(event) => setSpecies(event.target.value)} required><option value="">Choose…</option>{SPECIES.filter((name) => name.toLowerCase() !== item.species.toLowerCase()).map((name) => <option key={name}>{name}</option>)}</select></label>
    </ConfirmDialog>}
  </>;
}
