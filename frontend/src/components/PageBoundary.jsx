import { Component } from 'react';
import { Opened } from '../auth/entry.jsx';
import ErrorScreen from './ErrorScreen.jsx';
import FieldLoader from './FieldLoader.jsx';

const LOADING = /dynamically imported module|importing a module script|failed to load module|unable to preload|loading chunk/i;
const RELOADED_KEY = 'zovive.reloaded-at', ONCE_MS = 60000;
/** After an update the old page asks for files that are gone. One reload fetches the new version; never twice in a row. */
function reloadOnce() {
  try {
    if (navigator.onLine === false || Date.now() - Number(sessionStorage.getItem(RELOADED_KEY)) < ONCE_MS) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    window.location.reload();
  } catch { /* storage unavailable: the person reloads with the button */ }
}

/**
 * Shows an error page instead of a blank screen when a page stops working or its code cannot be downloaded.
 * `page` is the address: opening another page tries again. `whole` is for the guard around the entire application, which
 * also has to take the loading screen away.
 */
export default class PageBoundary extends Component {
  state = { kind: null };
  static getDerivedStateFromError(error) { return { kind: LOADING.test(String(error?.message)) ? (navigator.onLine === false ? 'offline' : 'outdated') : 'crashed' }; }
  componentDidCatch() { if (this.state.kind === 'outdated') reloadOnce(); }
  componentDidUpdate(before) { if (this.state.kind && before.page !== this.props.page) this.setState({ kind: null }); }
  componentDidMount() { window.addEventListener('online', this.back); }
  componentWillUnmount() { window.removeEventListener('online', this.back); }
  back = () => { if (this.state.kind === 'offline') window.location.reload(); };
  render() {
    const { kind } = this.state;
    if (!kind) return this.props.children;
    return <><Opened/>{this.props.whole && <FieldLoader state="off"/>}<ErrorScreen kind={kind} actions={<>
      <button type="button" onClick={() => window.location.reload()}>Reload</button>
      {window.location.pathname !== '/' && <button type="button" className="is-plain" onClick={() => window.location.assign('/')}>Back to the dashboard</button>}</>}/></>;
  }
}
