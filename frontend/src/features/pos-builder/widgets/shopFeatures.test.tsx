import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '@/i18n/config';
import { registerBuilderI18n } from '../i18n/register';
import { CartComptoir } from './variants/CartComptoir';
import { CartOrder } from './variants/CartOrder';
import { SalesContext, unitsInCart, type SalesView } from './salesData';
import { TicketArea } from './TicketArea';
import { ShopFeaturesContext, shopFeatures } from './shopFeatures';
import { TICKET_DEFAULTS } from './ticketOptions';

registerBuilderI18n();
afterEach(cleanup);

const tickets = [
  ['comptoir', CartComptoir, 'comptoir-table'],
  ['order', CartOrder, 'order-table'],
] as const;

describe('the picture shows only what the shop will have', () => {
  it.each(tickets)('%s ticket: a table only in a shop with tables, and only when wanted', (_name, Ticket, testId) => {
    const draw = (modules: readonly string[], showTable = true) => {
      cleanup();
      render(
        <ShopFeaturesContext.Provider value={shopFeatures(modules)}>
          <Ticket
            currency="DT"
            currencyPosition="after"
            showTotals
            showGlyphs
            showEmptyState
            showAutoPrint
            options={{ ...TICKET_DEFAULTS, showTable }}
          />
        </ShopFeaturesContext.Provider>,
      );
      return screen.queryByTestId(testId) !== null;
    };
    expect(draw(['tables'])).toBe(true);
    expect(draw([])).toBe(false);
    expect(draw(['tables'], false)).toBe(false);
    expect(screen.queryByTestId('order-send')).toBeNull();
    expect(screen.queryByTestId('order-split')).toBeNull();
  });
});

describe('envoyer en cuisine', () => {
  const shop = (modules: readonly string[], ownSend = false) => {
    cleanup();
    render(<ShopFeaturesContext.Provider value={shopFeatures(modules)}><TicketArea ownSend={ownSend}><p>ticket</p></TicketArea></ShopFeaturesContext.Provider>);
    return screen.queryByTestId('kitchen-send') !== null;
  };
  it('is under every ticket of a shop with a kitchen, once', () => {
    expect([shop(['kitchen']), shop(['kitchen'], true), shop(['tables'])]).toEqual([true, false, false]);
  });

  it('counts the new dishes only, and says when all of them are sent', () => {
    const dispatch = vi.fn();
    const draw = (sent: number) => {
      cleanup();
      const sales = {
        dispatch, capabilities: { sendToKitchen: true }, products: [{ id: '1', kitchen: true }, { id: '2', kitchen: false }],
        cart: [{ productId: '1~3', quantity: 3, sent }, { productId: '2', quantity: 5 }],
      } as unknown as SalesView;
      render(<SalesContext.Provider value={sales}><TicketArea><p>ticket</p></TicketArea></SalesContext.Provider>);
    };
    draw(1);
    expect(screen.getByTestId('kitchen-send-count')).toHaveTextContent('2');
    fireEvent.click(screen.getByTestId('kitchen-send'));
    expect(dispatch).toHaveBeenCalledWith({ type: 'order/sendToKitchen' });
    draw(3);
    expect(screen.getByTestId('kitchen-send')).toBeDisabled();
    expect(screen.getByTestId('kitchen-send')).toHaveTextContent(/Tout est en cuisine|Everything is in the kitchen/);
  });
});

describe('sur place, à emporter, livraison', () => {
  it('is above the ticket only in a shop that takes orders away', () => {
    const draw = (modules: readonly string[]) => {
      cleanup();
      render(<ShopFeaturesContext.Provider value={shopFeatures(modules)}><TicketArea><p>ticket</p></TicketArea></ShopFeaturesContext.Provider>);
      return screen.queryByTestId('order-type-bar') !== null;
    };
    expect(draw(['takeaway'])).toBe(true);
    expect(draw(['tables'])).toBe(false);
    expect(screen.getByText('ticket')).toBeInTheDocument();
  });

  it('on the till it changes the order, and asks for the customer only when the order leaves', () => {
    const dispatch = vi.fn();
    const onOrderContact = vi.fn();
    const draw = (type: 'dine_in' | 'delivery') => {
      cleanup();
      const sales = { dispatch, onOrderContact, capabilities: { takeaway: true }, order: { type, name: 'Ines', phone: '', address: '' } } as unknown as SalesView;
      render(<SalesContext.Provider value={sales}><TicketArea><p>ticket</p></TicketArea></SalesContext.Provider>);
    };
    draw('dine_in');
    expect(screen.queryByTestId('order-contact')).toBeNull();
    fireEvent.click(screen.getByTestId('order-type-delivery'));
    expect(dispatch).toHaveBeenCalledWith({ type: 'order/setType', orderType: 'delivery' });
    draw('delivery');
    expect(screen.getByTestId('order-contact')).toHaveTextContent('Ines');
    fireEvent.click(screen.getByTestId('order-contact'));
    expect(onOrderContact).toHaveBeenCalledTimes(1);
  });

  it('counts a product once, whatever was chosen with it', () => {
    const line = (productId: string, quantity: number) => ({ productId, quantity, name: '', emoji: '', unitPriceCents: 0 });
    expect(unitsInCart([line('1', 2), line('1~3.7', 1), line('12', 5)], '1')).toBe(3);
  });
});

describe('the ticket’s customer', () => {
  it('is above the ticket only in a shop that keeps its customers; points only with loyalty', () => {
    const draw = (modules: readonly string[]) => {
      cleanup();
      render(<ShopFeaturesContext.Provider value={shopFeatures(modules)}><TicketArea><p>ticket</p></TicketArea></ShopFeaturesContext.Provider>);
      return screen.queryByTestId('customer-bar') !== null;
    };
    expect([draw(['customer-management']), draw(['loyalty']), draw([])]).toEqual([true, false, false]);
  });

  it('shows the points, the rewards within reach, then the one used', () => {
    const customerActions = { choose: vi.fn(), clear: vi.fn(), chooseReward: vi.fn(), clearReward: vi.fn() };
    const draw = (reward: { name: string; amount: string } | null, loyalty = true) => {
      cleanup();
      const sales = { dispatch: vi.fn(), customerActions, capabilities: { customers: true, loyalty }, customer: { name: 'Salma', points: 60, rewards: 2, reward } } as unknown as SalesView;
      render(<SalesContext.Provider value={sales}><TicketArea><p>ticket</p></TicketArea></SalesContext.Provider>);
    };
    draw(null, false);
    expect(screen.queryByTestId('ticket-points')).toBeNull();
    expect(screen.queryByTestId('ticket-reward')).toBeNull();
    draw(null);
    expect(screen.getByTestId('ticket-points')).toHaveTextContent('60 points');
    fireEvent.click(screen.getByTestId('ticket-reward'));
    expect(customerActions.chooseReward).toHaveBeenCalledTimes(1);
    draw({ name: 'Café offert', amount: '3.50 DT' });
    expect(screen.getByTestId('ticket-reward')).toHaveTextContent('Café offert−3.50 DT');
    fireEvent.click(screen.getByTestId('ticket-reward-clear'));
    expect(customerActions.clearReward).toHaveBeenCalledTimes(1);
  });
});
