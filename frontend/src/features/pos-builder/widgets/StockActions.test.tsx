import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '@/i18n/config';
import { registerBuilderI18n } from '../i18n/register';
import { shopFeatures, ShopFeaturesContext } from './shopFeatures';
import { StockActions } from './StockActions';
import { StockContext, type StockView } from './stockData';

registerBuilderI18n();
afterEach(cleanup);
const shown = () => ['receive', 'count'].map((id) => screen.queryByTestId(`stock-action-${id}`) !== null);

describe('the stock jobs', () => {
  it('in the editor: a picture, deliveries only for a shop that chose suppliers', () => {
    const draw = (modules: readonly string[]) => {
      cleanup();
      render(<ShopFeaturesContext.Provider value={shopFeatures(modules)}><StockActions /></ShopFeaturesContext.Provider>);
      return shown();
    };
    expect([draw(['suppliers']), draw([])]).toEqual([[true, true], [false, true]]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('on the till: real buttons for what the till has', () => {
    const count = vi.fn();
    const view: StockView = { source: 'live', rows: [], busy: false, canWrite: true, dispatch: vi.fn(), actions: { count } };
    render(<StockContext.Provider value={view}><StockActions /></StockContext.Provider>);
    expect(shown()).toEqual([false, true]);
    fireEvent.click(screen.getByRole('button'));
    expect(count).toHaveBeenCalledOnce();
  });
});
