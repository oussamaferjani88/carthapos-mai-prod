import { useEffect, useRef } from 'react';

/** A scanner types a whole code at once, then Enter: nobody types this fast. */
const MAX_GAP_MS = 60;
const MIN_LENGTH = 4;

/**
 * Codes read by a barcode scanner while no field has the focus (the cashier has just
 * touched a button). A field keeps what is scanned into it; an open dialog is left alone.
 */
export function useScanner(onCode) {
  const latest = useRef(onCode);
  latest.current = onCode;
  useEffect(() => {
    let code = '';
    let last = 0;
    const read = (event) => {
      const field = event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]');
      if (field || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('[role="dialog"], [role="alertdialog"]')) { code = ''; return; }
      // When the key was pressed, not when a busy till got to it.
      const now = event.timeStamp;
      if (now - last > MAX_GAP_MS) code = '';
      last = now;
      if (event.key === 'Enter') {
        if (code.length < MIN_LENGTH) return;
        // Otherwise Enter also presses the button touched last.
        event.preventDefault();
        event.stopPropagation();
        latest.current(code);
        code = '';
      } else if (event.key.length === 1) {
        // A space or a letter would press a button or run a shortcut in the middle of a code.
        if (code !== '') { event.preventDefault(); event.stopPropagation(); }
        code += event.key;
      }
    };
    window.addEventListener('keydown', read, true);
    return () => window.removeEventListener('keydown', read, true);
  }, []);
}
