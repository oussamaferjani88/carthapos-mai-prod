import { describe, expect, it } from 'vitest';

import { NOTE_MAX_LENGTH } from './demoData';
import {
  createInitialDemoState,
  demoReducer,
  selectCart,
  selectCartTotals,
  selectKpis,
  selectLastReceipt,
  selectNotice,
  selectProducts,
  selectSales,
  selectTable,
  splitCents,
  type DemoAction,
  type DemoState,
} from './demoState';

function run(...actions: DemoAction[]): DemoState {
  return actions.reduce<DemoState>((state, action) => demoReducer(state, action), createInitialDemoState('sales'));
}

const add = (productId: string): DemoAction => ({ type: 'cart/add', productId });

describe('restaurant service in the demo', () => {
  it('sends the order to the kitchen: lines marked sent, a confirmation notice', () => {
    const sent = run(add('p1'), add('p1'), add('p13'), { type: 'order/sendToKitchen' });
    expect(selectCart(sent).map((line) => [line.productId, line.sent])).toEqual([
      ['p1', 2],
      ['p13', 1],
    ]);
    expect(selectNotice(sent)?.code).toBe('sent-to-kitchen');

    // A dish added afterwards is still to send; sending again only sends it.
    const more = demoReducer(sent, add('p1'));
    expect(selectCart(more)[0]).toMatchObject({ quantity: 3, sent: 2 });
    const again = demoReducer(more, { type: 'order/sendToKitchen' });
    expect(selectCart(again)[0]).toMatchObject({ quantity: 3, sent: 3 });

    // Nothing new: says so instead of sending twice; an empty order is refused.
    expect(selectNotice(demoReducer(again, { type: 'order/sendToKitchen' }))?.code).toBe('nothing-to-send');
    expect(selectNotice(run({ type: 'order/sendToKitchen' }))?.code).toBe('empty-cart');
  });

  it('keeps a trimmed, capped note per line; an empty note removes it', () => {
    const noted = run(add('p13'), { type: 'cart/setNote', productId: 'p13', note: '  sans moutarde  ' });
    expect(selectCart(noted)[0]!.note).toBe('sans moutarde');
    const long = demoReducer(noted, { type: 'cart/setNote', productId: 'p13', note: 'x'.repeat(200) });
    expect(selectCart(long)[0]!.note).toHaveLength(NOTE_MAX_LENGTH);
    const cleared = demoReducer(long, { type: 'cart/setNote', productId: 'p13', note: '   ' });
    expect(selectCart(cleared)[0]).not.toHaveProperty('note');
    // Same note again, or a line that is not there: unchanged.
    expect(demoReducer(noted, { type: 'cart/setNote', productId: 'p13', note: 'sans moutarde' })).toBe(noted);
    expect(demoReducer(noted, { type: 'cart/setNote', productId: 'p99', note: 'x' })).toBe(noted);
  });

  it('sets the table and covers, refusing impossible values', () => {
    expect(selectTable(run())).toEqual({ number: 12, covers: 4 });
    expect(selectTable(run({ type: 'order/setTable', table: 7, covers: 2 }))).toEqual({ number: 7, covers: 2 });
    for (const [table, covers] of [
      [0, 2],
      [100, 2],
      [7, 0],
      [7, 21],
      [7.5, 2],
      [Number.NaN, 2],
    ] as const) {
      const refused = run({ type: 'order/setTable', table, covers });
      expect(selectTable(refused)).toEqual({ number: 12, covers: 4 });
      expect(selectNotice(refused)?.code).toBe('invalid-quantity');
    }
  });

  it('splits cents into equal parts that add up exactly', () => {
    expect(splitCents(1000, 2)).toEqual([500, 500]);
    expect(splitCents(1001, 2)).toEqual([501, 500]);
    expect(splitCents(7, 3)).toEqual([3, 2, 2]);
    expect(splitCents(500, 1)).toEqual([500]);
  });

  it('"Diviser" records two payments of half the total, and counts the order once', () => {
    const before = run(add('p1'), add('p13'), add('p13'));
    const total = selectCartTotals(before).totalCents;
    const split = demoReducer(before, { type: 'pay/split', time: '12:30', parts: 2 });

    const [second, first] = selectSales(split);
    expect([first!.id, second!.id]).toEqual(['#6', '#7']);
    expect(first!.amountCents + second!.amountCents).toBe(total);
    expect(Math.abs(first!.amountCents - second!.amountCents)).toBeLessThanOrEqual(1);
    expect(selectSales(split)).toHaveLength(7);

    // Stock, orders, covers and revenue move once, by the whole order.
    expect(selectProducts(split).find((product) => product.id === 'p13')!.stock).toBe(22 - 2);
    expect(selectKpis(split).orders).toBe(24);
    expect(selectKpis(split).covers).toBe(41 + 4);
    expect(selectKpis(split).revenueCents).toBe(124750 + total);
    expect(selectCart(split)).toEqual([]);
    expect(selectLastReceipt(split)?.parts).toEqual([first!.amountCents, second!.amountCents]);
    expect(selectNotice(split)?.code).toBe('split-paid');
  });

  it('a normal checkout has no parts and adds the covers; tables open counts the order in progress', () => {
    const open = run(add('p1'));
    expect(selectKpis(run()).tablesOpen).toBe(6);
    expect(selectKpis(open).tablesOpen).toBe(7);
    const paid = demoReducer(open, { type: 'pay/checkout', time: '12:00' });
    expect(selectLastReceipt(paid)).not.toHaveProperty('parts');
    expect(selectKpis(paid).covers).toBe(45);
    expect(selectKpis(paid).tablesOpen).toBe(6);
    expect(selectNotice(paid)).toBeNull();
  });
});
