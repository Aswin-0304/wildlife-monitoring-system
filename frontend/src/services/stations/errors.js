/** Every data source fails with this error; `kind` selects the message the user sees. */
export class StationDataError extends Error {
  constructor(kind, detail = '') {
    super(detail || kind);
    this.name = 'StationDataError';
    this.kind = kind;
  }
}

const COPY = {
  'not-connected': ['Data not connected yet', 'Information from the forest will appear here once the data service is connected.'],
  network: ['Cannot reach the service', 'Check the connection, then try again.'],
  timeout: ['The service is too slow', 'It did not answer in time. Try again in a moment.'],
  unauthorized: ['Data service sign-in failed', 'The connection to the data provider needs to be renewed.'],
  forbidden: ['No access to this data', 'Your account does not have permission to view it.'],
  'not-found': ['Data not available', 'There is no record of this.'],
  server: ['The service has a problem', 'Something went wrong on our side. Try again in a moment.'],
  unavailable: ['Temporarily unavailable', 'The service is being restarted or updated. Try again in a few minutes.'],
  refused: ['The request was refused', 'Check the details, then try again.'],
  busy: ['Too many requests', 'Wait a moment, then try again.'],
  offline: ['You are offline', 'Connect to the network, then try again.'],
  invalid: ['Data could not be read', 'The service sent something in an unexpected format.'],
};

/** Title and advice for any failed request, from api.js or a station source. `reference` helps support find it in the server's log. */
export function describeError(error) {
  const kind = error?.kind === 'network' && navigator.onLine === false ? 'offline' : error?.kind;
  const [title, hint] = COPY[kind] || ['Something went wrong', 'This data could not be loaded.'];
  return { title, hint: error?.reference ? `${hint} Reference: ${error.reference}.` : hint };
}

export const kindForStatus = (status) => {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 429) return 'busy';
  if (status === 502 || status === 503) return 'unavailable';
  if (status >= 400 && status < 500) return 'refused';   // the server says why; see explain()
  return 'server';
};

/** One line for a failed change: the source's own reason when it gave one, otherwise the plain description. */
export function explain(error) {
  if (error instanceof StationDataError) {
    if (error.message && error.message !== error.kind && error.kind === 'invalid') return `${error.message.replace(/\.$/, '')}.`;
    const { title, hint } = describeError(error);
    return `${title}. ${hint}`;
  }
  if (['network', 'timeout', 'server', 'unavailable', 'busy'].includes(error?.kind)) { const { title, hint } = describeError(error); return `${title}. ${hint}`; }
  return error?.message || 'The change could not be saved.';
}
