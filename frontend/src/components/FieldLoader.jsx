import { useLayoutEffect } from 'react';

const part = (name) => document.querySelector(`#field-loader .${name}`);

/**
 * Drives the one loading screen of the app. Its markup and styles are in index.html, so it is painted before the bundle
 * arrives and keeps the same animation running until the first screen is ready.
 * state: 'on' | 'leave' (fading out) | 'off'. over="forest" lets the login forest show through.
 */
export default function FieldLoader({ state, status, note = '', over = '' }) {
  useLayoutEffect(() => {
    const loader = document.getElementById('field-loader');
    if (!loader) return;
    loader.dataset.over = over;
    loader.dataset.state = state;
  }, [state, over]);
  useLayoutEffect(() => {
    const line = part('fl-status');
    if (!line || !status || line.textContent === status) return;
    const text = document.createElement('span');
    text.textContent = status;
    line.replaceChildren(text);
  }, [status]);
  useLayoutEffect(() => { const line = part('fl-note'); if (line) line.textContent = note; }, [note]);
  return null;
}
