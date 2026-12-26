import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

/** A confirmation dialog for destructive or security-sensitive actions. */
export function ConfirmDialog({ title, confirmLabel, danger = true, busy, error, onConfirm, onClose, children, disabled = false }) {
  const box = useRef(null);
  useEffect(() => {
    const dialog = box.current, opener = document.activeElement;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); opener?.focus?.(); };
  }, []);
  return <dialog ref={box} className="bs-modal" aria-label={title} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2>{title}</h2><button type="button" className="bs-icon-button" aria-label="Close" onClick={onClose} disabled={busy}><Icon name="close" size={18}/></button></header>
    <form className="bs-confirm" onSubmit={(event) => { event.preventDefault(); onConfirm(); }}>{children}
      {error && <div className="bs-feedback is-error" role="alert">{error}</div>}
      <footer><button type="button" className="bs-button" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className={`bs-button ${danger ? 'is-danger' : 'is-primary'}`} aria-busy={Boolean(busy)} disabled={busy || disabled}>{busy ? 'Working…' : confirmLabel}</button></footer></form>
  </dialog>;
}

/**
 * A yes-or-no question in the app's own dialog, in place of the browser's box: `const [ask, question] = useAsk()`, show
 * {question} on the page, then `if (!(await ask({ title, text, confirm }))) return;`.
 */
export function useAsk() {
  const [open, setOpen] = useState(null);
  const ask = (options) => new Promise((resolve) => { setOpen({ ...options, resolve }); });
  const answer = (yes) => { open.resolve(yes); setOpen(null); };
  return [ask, open && <ConfirmDialog title={open.title} confirmLabel={open.confirm} danger={open.danger !== false} onConfirm={() => answer(true)} onClose={() => answer(false)}><p>{open.text}</p></ConfirmDialog>];
}
