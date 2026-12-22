import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import '@/i18n/config';

import type { Placement } from '../../contract/layoutDocument';
import { COMPTOIR } from '../../designs/comptoir';
import { DESIGNS } from '../../designs/registry';
import { applyDesign } from '../../designs/applyDesign';
import { createEmptyDocument } from '../../contract/emptyDocument';
import { registerBuilderI18n } from '../../i18n/register';
import { BuilderProvider } from '../../store/BuilderProvider';
import { useBuilderDispatch, useBuilderDocument } from '../../store/builderContext';
import { useActivePage } from '../../store/selectors';
import { applyTemplate } from '../../templates/sectorTemplates';
import { ticketSideOf, withTicketSide } from '../../templates/ticketSide';
import { ticketOptions } from '../../widgets/ticketOptions';
import { WidgetRenderer } from '../../widgets/WidgetRenderer';
import { TicketSettings } from './TicketSettings';

beforeAll(() => registerBuilderI18n());
afterEach(cleanup);

const cafe = () => applyTemplate(createEmptyDocument(), 'cafe');

/** The settings beside the real ticket block, both on the live document. */
function Harness() {
  const dispatch = useBuilderDispatch();
  const page = useActivePage();
  const tokens = useBuilderDocument().tokens;
  const cart = page.instances.find((instance) => instance.type === 'cart');
  return (
    <>
      <button type="button" onClick={() => dispatch({ type: 'ui/setCurrentPage', pageId: 'sales' })}>sales</button>
      <button type="button" onClick={() => dispatch({ type: 'history/undo' })}>undo</button>
      {cart ? <TicketSettings instance={cart} /> : null}
      {cart ? <WidgetRenderer instance={cart} tokens={tokens} mode="light" enabled label="Ticket" disabledLabel="" interactive /> : null}
      <output data-testid="side">{cart ? ticketSideOf(page.placements.desktop ?? Object.values(page.placements)[0]!, cart.instanceId) : ''}</output>
      <output data-testid="print">{String(tokens.receipt.printAuto)}</output>
    </>
  );
}

function open() {
  render(<BuilderProvider document={applyDesign(cafe(), COMPTOIR)}><Harness /></BuilderProvider>);
  fireEvent.click(screen.getByText('sales'));
}

describe('« Ticket » settings change the real ticket', () => {
  it('adds and removes payments, and always keeps one', () => {
    open();
    expect(screen.queryByTestId('comptoir-pay-other')).toBeNull();
    fireEvent.click(screen.getByTestId('ticket-payOther'));
    expect(screen.getByTestId('comptoir-pay-other')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('ticket-payCard'));
    fireEvent.click(screen.getByTestId('ticket-payOther'));
    expect(screen.queryByTestId('comptoir-pay-card')).toBeNull();
    expect(screen.getByTestId('ticket-payCash')).toBeDisabled();
    expect(ticketOptions({ payCash: false, payCard: false }).payCash).toBe(true); // a hand-edited design too
  });

  it('shows or hides the buttons under the total and the VAT line', () => {
    open();
    for (const [setting, part] of [['btnDiscount', 'discount'], ['btnHold', 'hold'], ['btnClear', 'clear']]) {
      expect(screen.getByTestId(`comptoir-${part}`)).toBeInTheDocument();
      fireEvent.click(screen.getByTestId(`ticket-${setting}`));
      expect(screen.queryByTestId(`comptoir-${part}`)).toBeNull();
    }
    const vat = () => screen.getByTestId('ticket-total').parentElement!.parentElement!.childElementCount;
    const before = vat();
    fireEvent.click(screen.getByTestId('ticket-showVat'));
    expect(vat()).toBe(before - 1);
  });

  it('moves the ticket to the other side in one undoable step, and saves automatic printing', () => {
    open();
    expect(screen.getByTestId('side').textContent).toBe('right');
    fireEvent.click(screen.getByTestId('ticket-side-left'));
    expect(screen.getByTestId('side').textContent).toBe('left');
    fireEvent.click(screen.getByText('undo'));
    expect(screen.getByTestId('side').textContent).toBe('right');
    fireEvent.click(screen.getByTestId('ticket-printAuto'));
    expect(screen.getByTestId('print').textContent).toBe('true');
  });
});

describe('moving the ticket', () => {
  const overlaps = (boxes: readonly Placement[]) =>
    boxes.some((a, i) => boxes.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));

  it.each(DESIGNS.map((design) => [design.id, design] as const))('%s: no block overlaps, and it comes back exactly', (_id, design) => {
    const sales = applyDesign(cafe(), design).pages.find((page) => page.pageId === 'sales')!;
    const cart = sales.instances.find((instance) => instance.type === 'cart')!.instanceId;
    for (const boxes of Object.values(sales.placements)) {
      if (!boxes?.some((box) => box.instanceId === cart)) continue;
      const left = withTicketSide(boxes, cart, 'left');
      const right = withTicketSide(left, cart, 'right');
      expect(overlaps(left)).toBe(false);
      expect(overlaps(right)).toBe(false);
      if (left !== boxes) expect(ticketSideOf(left, cart)).toBe('left');
      if (ticketSideOf(boxes, cart) === 'right') expect(right).toEqual(boxes);
    }
  });
});
