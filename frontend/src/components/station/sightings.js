/** The local calendar day of a time, as the date fields give it: 2026-12-30. Empty when there is no valid time. */
export function dayOf(iso) {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

/** The animal sightings among the events, newest first, that match the species words and the dates. */
export const sightings = (events, { species = '', from = '', to = '' }) => {
  const words = species.trim().toLowerCase();
  return events.filter((row) => {
    if (row.kind !== 'sighting' || (words && !String(row.species || '').toLowerCase().includes(words))) return false;
    const day = dayOf(row.at);
    return (!from || (day && day >= from)) && (!to || (day && day <= to));
  });
};
