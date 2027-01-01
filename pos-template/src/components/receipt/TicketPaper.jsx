/** A ticket on screen, drawn by the code that prints it (lib/ticketPage.js), away from the page's own styles. */
import { useEffect, useMemo, useRef } from 'react';

import { isRtl } from '@/lib/i18n';
import { ticketBody, ticketCss } from '../../lib/ticketPage';

export default function TicketPaper({ lines, style, paperWidth = 80, zoom = 1, onPart, className }) {
  const host = useRef(null);
  // The texts are escaped by ticketBody.
  const html = useMemo(() => `<style>${ticketCss({ paperWidth, style, rtl: isRtl() })}
.ticket { zoom: ${zoom}; } ${onPart ? '.ticket [data-part] { cursor: pointer; } .ticket [data-part]:hover { outline: 1px dashed rgba(0,0,0,.35); outline-offset: 1px; }' : ''}</style><div class="ticket">${ticketBody(lines)}</div>`, [lines, style, paperWidth, zoom, onPart]);

  useEffect(() => {
    const root = host.current.shadowRoot ?? host.current.attachShadow({ mode: 'open' });
    root.innerHTML = html;
  }, [html]);

  useEffect(() => {
    if (!onPart) return undefined;
    const node = host.current;
    const touch = (event) => {
      const part = event.composedPath().find((one) => one.dataset?.part)?.dataset.part;
      if (part) onPart(part);
    };
    node.addEventListener('click', touch);
    return () => node.removeEventListener('click', touch);
  }, [onPart]);

  return <div ref={host} className={className} data-testid="ticket-paper" />;
}
