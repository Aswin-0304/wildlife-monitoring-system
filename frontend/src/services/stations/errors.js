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
  network: ['Cannot reach the data service', 'Check the connection, then try again.'],
  timeout: ['The data service is too slow', 'It did not answer in time. Try again in a moment.'],
  unauthorized: ['Data service sign-in failed', 'The connection to the data provider needs to be renewed.'],
  forbidden: ['No access to this data', 'Your account does not have permission to view it.'],
  'not-found': ['Data not available', 'The data service has no record of this.'],
  server: ['The data service has a problem', 'The provider returned an error. Try again in a moment.'],
  invalid: ['Data could not be read', 'The data service sent something in an unexpected format.'],
};

export function describeError(error) {
  const [title, hint] = COPY[error?.kind] || ['Something went wrong', 'This data could not be loaded.'];
  return { title, hint };
}

export const kindForStatus = (status) => {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 408 || status === 504) return 'timeout';
  return 'server';
};

/** One line for a failed change: the source's own reason when it gave one, otherwise the plain description. */
export function explain(error) {
  if (error instanceof StationDataError) {
    if (error.message && error.message !== error.kind && error.kind === 'invalid') return `${error.message.replace(/\.$/, '')}.`;
    const { title, hint } = describeError(error);
    return `${title}. ${hint}`;
  }
  return error?.message || 'The change could not be saved.';
}
